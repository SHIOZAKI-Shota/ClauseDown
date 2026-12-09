import MarkdownIt from 'markdown-it'
import { blankChain, isSectionMarker, isSignaturesMarker, signaturesMarkerLine } from './mdsig-chain'
import { readConfig } from './config'
import { onLocale, t as tr } from './i18n'
import type { DocLang } from './legal-styles'
import { resolveLegalStyle } from './doc-lang'
import { extractProps } from './cd-prop'
import { CONFIG_MARK_RE, FENCE_OPEN_RE, FRONTMATTER_RE } from './md-patterns'
import type { Article, Chapter, ChapterKind, Item, LegalDoc, Paragraph, RawPart } from './legal-doc'
import { number } from './legal-number'
import { dedent } from './legal-text'

export const md = new MarkdownIt({ html: true, linkify: false })
md.core.ruler.disable(['inline', 'replacements', 'smartquotes', 'text_join'], true)

const ATTR_RE = /\s*\{([^{}]*)\}\s*$/

function parseHeading(content: string): { text: string; id?: string; flags: Set<string> } {
	const flags = new Set<string>()
	let id: string | undefined
	const m = ATTR_RE.exec(content)
	let text = content
	if (m) {
		text = content.slice(0, m.index).trim()
		for (const part of m[1].split(/\s+/).filter(Boolean)) {
			if (part.startsWith('#')) id = part.slice(1)
			else flags.add(part.replace(/^\./, ''))
		}
	}
	return { text: text.trim(), id, flags }
}

function blankFrontmatter(source: string): string {
	return source.replace(FRONTMATTER_RE, (m) => m.replace(/[^\r\n]/g, ''))
}

export function fixedNumber(flags: Iterable<string>): { fixed?: number; branchPath?: number[] } {
	const out: { fixed?: number; branchPath?: number[] } = {}
	for (const f of flags) {
		const n = /^n=(\d+)$/.exec(f)
		if (n) out.fixed = Number(n[1])
		const b = /^b=(\d+(?:\.\d+)*)$/.exec(f)
		if (b) out.branchPath = b[1].split('.').map(Number)
	}
	return out
}

export const ITEM_ATTR_RE = /^\{((?:[nb]=[\d.]+\s*)+)\}\s*/

const parsed = new Map<string, LegalDoc>()
onLocale(() => parsed.clear())
const PARSED_MAX = 4

export function parseLegal(input: string): LegalDoc {
	const hit = parsed.get(input)
	if (hit) {
		parsed.delete(input)
		parsed.set(input, hit)
		return hit
	}
	const doc = parseUncached(input)
	parsed.set(input, doc)
	if (parsed.size > PARSED_MAX) parsed.delete(parsed.keys().next().value!)
	return doc
}

const TOC_LINE_RE = /^\s*(?:\[\[_TOC_\]\]|\[TOC\])\s*$/
const COVER_OPEN_RE = /^\s*:{3,}\s*cover\s*:*\s*$/
const BLOCK_OPEN_RE = /^\s*:{3,}\s*\S/
const BLOCK_CLOSE_RE = /^\s*:{3,}\s*$/

interface FrontParts {
	source: string
	cover?: { line: number; end: number; md: string }
	toc?: number
	warnings: string[]
}

function takeFrontParts(source: string): FrontParts {
	if (!source.includes('cover') && !source.includes('TOC')) return { source, warnings: [] }
	const lines = source.split(/\r?\n/)
	const warnings: string[] = []
	const out: FrontParts = { source, warnings }
	let fence = ''
	let zone: 'before' | 'front' | 'body' = 'before'
	const at = (i: number, m: string) => warnings.push(tr().checks.atLine(i + 1, m))
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]
		const f = FENCE_OPEN_RE.exec(line)
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ''
			continue
		}
		if (f) {
			fence = f[1]
			continue
		}
		if (/^#\s/.test(line) && zone === 'before') zone = 'front'
		else if (/^##\s/.test(line)) zone = 'body'
		if (TOC_LINE_RE.test(line)) {
			if (zone !== 'front') at(i, tr().checks.tocOutside)
			else if (out.toc !== undefined) at(i, tr().checks.tocTwice)
			else {
				out.toc = i
				lines[i] = ''
			}
			continue
		}
		if (!COVER_OPEN_RE.test(line)) continue
		if (zone !== 'front') {
			at(i, tr().checks.coverOutside)
			continue
		}
		let depth = 1
		let end = -1
		for (let j = i + 1; j < lines.length && !/^##?\s/.test(lines[j]); j++) {
			if (BLOCK_CLOSE_RE.test(lines[j])) depth--
			else if (BLOCK_OPEN_RE.test(lines[j])) depth++
			if (depth === 0) {
				end = j
				break
			}
		}
		if (end < 0) {
			at(i, tr().checks.coverUnclosed)
			lines[i] = ''
			continue
		}
		if (out.cover) at(i, tr().checks.coverTwice)
		else out.cover = { line: i, end, md: lines.slice(i + 1, end).join('\n') }
		for (let j = i; j <= end; j++) lines[j] = ''
		i = end
	}
	const eol = source.includes('\r\n') ? '\r\n' : '\n'
	out.source = lines.join(eol)
	return out
}

export function richParts(source: string): RawPart[] {
	const { source: src, at } = extractProps(source)
	const lines = src.split(/\r?\n/)
	const parts: RawPart[] = []
	for (const t of md.parse(src, {})) {
		if (t.level !== 0 || !t.map || t.nesting === -1) continue
		parts.push({ md: lines.slice(t.map[0], t.map[1]).join('\n'), props: at[t.map[0]] })
	}
	return parts
}

export function parseUncached(input: string): LegalDoc {
	const signed = blankChain(input)
	const front = takeFrontParts(blankFrontmatter(signed.text))
	const { source, at } = extractProps(front.source)
	const { config, warnings, links } = readConfig(source)
	warnings.push(...front.warnings)
	const lines = source.split(/\r?\n/)
	const tokens = md.parse(source, {})

	const refs: Record<string, Article> = Object.create(null)
	const { id: styleId, lang } = resolveLegalStyle(config, source)
	const doc: LegalDoc = { title: '', config, warnings, preamble: '', chapters: [], refs, styleId, lang, links }
	if (signed.chain) doc.signatures = signed.chain
	const preambleRanges: [number, number, true?][] = []
	const markerLine = signaturesMarkerLine(source)
	const propsAt = (line: number) => (line >= 0 ? at[line] : undefined)

	let chapter: Chapter | null = null
	let article: Article | null = null
	let listDepth = 0
	const stack: (Paragraph | Item)[] = []
	let currentNode: Paragraph | Item | null = null
	let seenTitle = false

	const newChapter = (kind: ChapterKind, title: string, line: number): Chapter => {
		const ch: Chapter = { kind, title, number: 0, label: '', line, intro: [], articles: [], raw: '', props: propsAt(line) }
		doc.chapters.push(ch)
		return ch
	}

	const lastParagraph = (): Paragraph | Item | null => {
		const list = article ? article.paragraphs : chapter ? chapter.intro : null
		if (!list) return null
		const p = list.at(-1)
		if (!p) return newParagraph(-1)
		let node: Paragraph | Item = p
		while (true) {
			const kids: Item[] = 'items' in node ? node.items : node.children
			const last = kids.at(-1)
			if (!last) break
			node = last
		}
		return node
	}

	const newParagraph = (line: number): Paragraph | null => {
		const p: Paragraph = { number: 0, label: '', text: '', line, items: [], blocks: [], props: propsAt(line) }
		if (article) article.paragraphs.push(p)
		else if (chapter && chapter.kind !== 'closing') chapter.intro.push(p)
		else return null
		return p
	}

	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i]
		const line = t.map ? t.map[0] : -1

		if (t.level === 0 && t.map && t.nesting !== -1 && t.type !== 'heading_open') {
			if (t.type === 'html_block' && isSignaturesMarker(t.content)) {
				if (t.map[0] + 1 === markerLine) {
					if (!chapter && seenTitle) preambleRanges.push([t.map[0], t.map[1], true])
					else if (chapter?.kind === 'closing' || chapter?.kind === 'appendix') (chapter.parts ??= []).push({ md: '', signatures: true })
					else continue
					doc.signatureTable = { line: markerLine }
				}
				continue
			}
			if (t.type === 'html_block' && (CONFIG_MARK_RE.test(t.content) || isSectionMarker(t.content))) continue
			if (!chapter && seenTitle) preambleRanges.push([t.map[0], t.map[1]])
			if (chapter?.kind === 'closing' || chapter?.kind === 'appendix') {
				const part = lines.slice(t.map[0], t.map[1]).join('\n')
				chapter.raw += part + '\n\n'
				;(chapter.parts ??= []).push({ md: part, props: propsAt(t.map[0]) })
			}
		}

		if (t.type === 'heading_open') {
			const inline = tokens[i + 1]
			const h = parseHeading(inline.content)
			i += 2
			if (t.tag === 'h1') {
				if (!seenTitle) {
					doc.title = h.text
					seenTitle = true
				}
				continue
			}
			if (t.tag === 'h2') {
				const kind: ChapterKind = h.flags.has('supplement')
					? 'supplement'
					: h.flags.has('appendix')
						? 'appendix'
						: h.flags.has('closing')
							? 'closing'
							: 'chapter'
				chapter = newChapter(kind, h.text, line)
				article = null
				continue
			}
			if (t.tag === 'h3') {
				if (!chapter || chapter.kind === 'closing' || chapter.kind === 'appendix') chapter = newChapter('none', '', line)
				article = {
					id: h.id,
					title: h.text,
					number: 0,
					branch: h.flags.has('branch') ? 1 : 0,
					deleted: h.flags.has('deleted'),
					...fixedNumber(h.flags),
					label: '',
					refLabel: '',
					line,
					paragraphs: [],
					props: propsAt(line),
				}
				chapter.articles.push(article)
				continue
			}
			warnings.push(tr().checks.atLine(line + 1, tr().checks.headingTooDeep))
			continue
		}

		if (chapter?.kind === 'closing' || chapter?.kind === 'appendix') continue

		if (t.type === 'table_open' || t.type === 'fence') {
			if (t.map) {
				const target = listDepth > 0 ? stack[listDepth] : lastParagraph()
				if (target) {
					target.blocks.push(dedent(lines.slice(t.map[0], t.map[1])))
					const bp = propsAt(t.map[0])
					if (bp) (target.blockProps ??= [])[target.blocks.length - 1] = bp
				}
			}
			if (t.type === 'table_open') while (i < tokens.length && tokens[i].type !== 'table_close') i++
			continue
		}

		switch (t.type) {
			case 'bullet_list_open':
			case 'ordered_list_open':
				listDepth++
				break
			case 'bullet_list_close':
			case 'ordered_list_close':
				listDepth--
				break
			case 'list_item_open': {
				if (listDepth === 1) {
					currentNode = newParagraph(line)
				} else {
					const parent = stack[listDepth - 1]
					if (!parent) {
						currentNode = null
						break
					}
					const item: Item = { level: listDepth - 1, number: 0, label: '', text: '', line, children: [], blocks: [], props: propsAt(line) }
					if ('items' in parent) parent.items.push(item)
					else parent.children.push(item)
					currentNode = item
				}
				if (currentNode) stack[listDepth] = currentNode
				stack.length = listDepth + 1
				break
			}
			case 'list_item_close':
				currentNode = listDepth > 0 ? (stack[listDepth - 1] ?? null) : null
				break
			case 'inline': {
				if (listDepth === 0) {
					const p = newParagraph(line)
					if (p) p.text = t.content
					break
				}
				const node = stack[listDepth]
				if (node) node.text = node.text ? `${node.text}\n${t.content}` : t.content
				break
			}
		}
	}

	doc.preamble = preambleRanges
		.filter((r) => !r[2])
		.map(([a, b]) => lines.slice(a, b).join('\n'))
		.join('\n\n')
	if (preambleRanges.some(([a, , s]) => at[a] || s) || front.toc !== undefined)
		doc.preambleParts = preambleRanges.map(([a, b, s]): RawPart => (s ? { md: '', signatures: true } : { md: lines.slice(a, b).join('\n'), props: at[a] }))
	if (front.toc !== undefined) {
		doc.toc = { line: front.toc }
		const before = preambleRanges.filter(([a]) => a < front.toc!).length
		doc.preambleParts!.splice(before, 0, { md: '', toc: true })
	}
	if (front.cover) doc.cover = { line: front.cover.line, end: front.cover.end, parts: richParts(front.cover.md) }
	number(doc)
	return doc
}

export const docLang = (source: string): DocLang => parseLegal(source).lang
