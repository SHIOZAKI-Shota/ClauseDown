import { blockLines } from './blocks'
import { isLatinDoc } from './legal-styles'
import { stripInlineProps } from './cd-prop'
import { docStyle, type Article, type Chapter, type Item, type LegalDoc } from './legal-doc'
import { resolveRefs } from './legal-refs'

export function dedent(ls: string[]): string {
	const indents = ls.filter((l) => l.trim()).map((l) => /^ */.exec(l)![0].length)
	const n = indents.length ? Math.min(...indents) : 0
	return ls
		.map((l) => l.slice(n))
		.join('\n')
		.trimEnd()
}

export function chapterHeading(ch: Chapter, doc?: LegalDoc): string {
	const style = doc ? docStyle(doc) : null
	if (ch.kind === 'supplement') return ch.title || (style?.supplementName ?? '附則')
	if (ch.kind === 'appendix') return ch.title || (style?.appendixName ?? '別表')
	return [ch.label, ch.title].filter(Boolean).join(style?.sep ?? '　')
}

export const articleTitle = (a: Article, doc: LegalDoc): string => (a.title ? stripInlineProps(resolveRefs(a.title, doc)) : '')

export function articleLines(a: Article, doc: LegalDoc): string[] {
	if (isLatinDoc(doc)) return latinArticleLines(a, doc)
	const { config } = doc
	const out: string[] = []
	const step = config.paragraph.indent === 'nested' ? 1 : 0
	const pad = (n: number) => '　'.repeat(n)
	const r = (s: string) => stripInlineProps(resolveRefs(s, doc)).replace(/\n/g, '')
	if (config.article.title === 'above' && a.title && !a.deleted) out.push(`（${articleTitle(a, doc)}）`)
	const head = config.article.title === 'inline' && a.title && !a.deleted ? `${a.label}（${articleTitle(a, doc)}）` : a.label
	if (a.deleted) {
		out.push(docStyle(doc).deletedLine(a.label))
		return out
	}
	const pushBlocks = (blocks: string[], level: number) => {
		for (const b of blocks) for (const l of blockLines(b)) out.push(`${pad(level + step)}${l}`)
	}
	const pushItems = (items: Item[]) => {
		for (const it of items) {
			out.push(`${pad(it.level + step)}${it.label}　${r(it.text)}`)
			pushBlocks(it.blocks, it.level + 1)
			pushItems(it.children)
		}
	}
	if (a.paragraphs.length === 0) out.push(head)
	a.paragraphs.forEach((p, idx) => {
		if (idx === 0) {
			if (config.article.title === 'inline' && a.title) {
				out.push(head)
				out.push(p.label ? `${pad(step)}${p.label}　${r(p.text)}` : `${pad(step)}${r(p.text)}`)
			} else {
				out.push(`${head}　${p.label ? p.label + '　' : ''}${r(p.text)}`)
			}
		} else {
			out.push(`${pad(step)}${p.label}　${r(p.text)}`)
		}
		pushBlocks(p.blocks, 1)
		pushItems(p.items)
	})
	return out
}

export const shownTitle = (a: Article, doc: LegalDoc): string => (doc.config.article.title === 'none' || a.deleted ? '' : articleTitle(a, doc))

const LATIN_PAD = '    '

function latinArticleLines(a: Article, doc: LegalDoc): string[] {
	const style = docStyle(doc)
	const out: string[] = []
	const r = (s: string) => stripInlineProps(resolveRefs(s, doc)).replace(/\n/g, ' ')
	const pad = (n: number) => LATIN_PAD.repeat(n)
	if (a.deleted) return [style.deletedLine(a.label)]
	const head = style.head(a.label, shownTitle(a, doc), !!a.paragraphs[0]?.label)
	out.push(...head.lines)
	const withNum = (label: string, text: string) => (label ? `${label} ${text}` : text)
	const pushBlocks = (blocks: string[], level: number) => {
		for (const b of blocks) for (const l of blockLines(b)) out.push(`${pad(level)}${l}`)
	}
	const pushItems = (items: Item[], base: number) => {
		for (const it of items) {
			out.push(`${pad(base + it.level)}${withNum(it.label, r(it.text))}`)
			pushBlocks(it.blocks, base + it.level + 1)
			pushItems(it.children, base)
		}
	}
	if (a.paragraphs.length === 0 && head.runIn) out.push(head.runIn)
	a.paragraphs.forEach((p, idx) => {
		const line = withNum(p.label, r(p.text))
		out.push(idx === 0 && head.runIn ? `${head.runIn} ${line}` : line)
		pushBlocks(p.blocks, 1)
		pushItems(p.items, 0)
	})
	return out
}

export function introLines(ch: Chapter, doc: LegalDoc): string[] {
	const out: string[] = []
	const latin = isLatinDoc(doc)
	const sp = latin ? ' ' : '　'
	const indent = (n: number) => (latin ? LATIN_PAD : '　').repeat(n)
	const r = (s: string) => stripInlineProps(resolveRefs(s, doc)).replace(/\n/g, latin ? ' ' : '')
	const pushBlocks = (blocks: string[], level: number) => {
		for (const b of blocks) for (const l of blockLines(b)) out.push(`${indent(level)}${l}`)
	}
	const pushItems = (items: Item[]) => {
		for (const it of items) {
			out.push(`${indent(it.level)}${it.label}${sp}${r(it.text)}`)
			pushBlocks(it.blocks, it.level + 1)
			pushItems(it.children)
		}
	}
	for (const p of ch.intro) {
		if (p.text || p.label) out.push(p.label ? `${p.label}${sp}${r(p.text)}` : r(p.text))
		pushBlocks(p.blocks, 1)
		pushItems(p.items)
	}
	return out
}
