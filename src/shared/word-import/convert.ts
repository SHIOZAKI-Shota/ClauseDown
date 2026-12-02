import { fromKanji } from '../houritsu'
import type { WordBlock, WordContent, WordTable } from './docx'

export type WordWarning =
	| { code: 'images'; count: number }
	| { code: 'divisions'; count: number }
	| { code: 'unnumbered'; count: number }
	| { code: 'noArticles' }

export interface WordConversion {
	title: string
	text: string
	warnings: WordWarning[]
}

const NUM = '[0-9０-９]+|[〇一二三四五六七八九十百千]+'
const SP = '[\\s　]'
const CHAPTER_RE = new RegExp(`^第(${NUM})章${SP}*(.*)$`)
const DIVISION_RE = new RegExp(`^第(?:${NUM})[編節款目](?:${SP}|$)`)
const ARTICLE_RE = new RegExp(`^第(${NUM})条((?:の(?:${NUM}))*)${SP}*(?:[（(]([^（）()]{1,40})[）)])?${SP}*(.*)$`)
const CAPTION_RE = /^[（(]([^（）()]{1,40})[）)]$/
const SUPPLEMENT_RE = /^附[\s　]*則(.*)$/
const APPENDIX_RE = /^(?:別表|別紙|別記|別図|様式)(?:第?[0-9０-９一二三四五六七八九十]+)?(?:[\s　（(].{0,30})?$/
const CLOSING_RE = /(?:証として|証するため|成立を証|締結を証)|^以\s*上$/

type Kind = 'fw' | 'ar' | 'circ' | 'kanji' | 'pnum' | 'kata' | 'pkata' | 'alpha' | 'roman'

const LABELS: [Kind, RegExp][] = [
	['pnum', /^[（(]([0-9０-９]+|[一二三四五六七八九十]+)[）)][\s　]*(.*)$/],
	['pkata', /^[（(]([ア-ン])[）)][\s　]*(.*)$/],
	['roman', /^[（(]((?:i|ii|iii|iv|v|vi|vii|viii|ix|x){2,})[）)][\s　]*(.*)$/],
	['alpha', /^(?:[（(]([a-z])[）)][\s　]*|([a-z])[.)][\s　]+)(.*)$/],
	['circ', /^([①-⑳㉑-㉟])[\s　]*(.*)$/],
	['fw', /^([０-９]+)(?:[\s　]+|[．.、][\s　]*)(.*)$/],
	['ar', /^([0-9]+)(?:[\s　]+|[.．、)）][\s　]*)(.*)$/],
	['kanji', /^([一二三四五六七八九十]+)[\s　]+(.*)$/],
	['kata', /^([ア-ン])[\s　]+(.*)$/],
]

const PARA_KINDS = new Set<Kind>(['fw', 'ar', 'circ'])

const toNumber = (s: string) => (/^[0-9０-９]+$/.test(s) ? Number(s.replace(/[０-９]/g, (c) => String(c.charCodeAt(0) - 0xff10))) : fromKanji(s))
const circledNumber = (c: string) => {
	const code = c.charCodeAt(0)
	return code <= 0x2473 ? code - 0x245f : code - 0x3251 + 21
}
const numeralOf = (s: string): 'kanji' | 'arabic' | 'fullwidth' => (/^[0-9]+$/.test(s) ? 'arabic' : /^[０-９]+$/.test(s) ? 'fullwidth' : 'kanji')

function labelOf(s: string): { kind: Kind; n: number; rest: string } | null {
	for (const [kind, re] of LABELS) {
		const m = re.exec(s)
		if (!m) continue
		const raw = m[1] ?? m[2]
		const rest = (kind === 'alpha' ? m[3] : m[2]) ?? ''
		const n = kind === 'circ' ? circledNumber(raw) : kind === 'kata' || kind === 'pkata' || kind === 'alpha' || kind === 'roman' ? 0 : toNumber(raw)
		return { kind, n, rest }
	}
	return null
}

const escapeLine = (s: string) => s.replace(/^(#|[-*+>|]|:::|```|~~~|\d+[.)]\s)/, '\\$1')
const cell = (s: string) => s.replace(/\|/g, '｜').replace(/^>$/, '＞').replace(/^\^$/, '＾')

function tableLines(t: WordTable, indent: string): string[] {
	if (!t.rows.length) return []
	const width = Math.max(1, ...t.rows.map((r) => r.length))
	const line = (r: string[]) =>
		`${indent}| ${Array.from({ length: width }, (_, i) => (r[i] === '>' || r[i] === '^' ? r[i] : cell(r[i] ?? ''))).join(' | ')} |`
	return [line(t.rows[0]), `${indent}|${' --- |'.repeat(width)}`, ...t.rows.slice(1).map(line)]
}

interface Line {
	text: string
	cont: boolean
	align: 'left' | 'center' | 'right'
	outline: number | null
}

type Item = Line | WordTable

function flatten(blocks: WordBlock[]): Item[] {
	const out: Item[] = []
	for (const b of blocks) {
		if (b.kind === 'table') {
			out.push(b)
			continue
		}
		const parts = `${b.label}${b.text}`.replace(/ /g, ' ').split('\n')
		parts.forEach((p, i) => out.push({ text: p.replace(/[\s　]+$/, '').replace(/^[ \t]+/, ''), cont: i > 0, align: b.align, outline: b.outline }))
	}
	return out
}

export function fromWord(content: WordContent, fallbackTitle: string): WordConversion {
	const items = flatten(content.blocks)
	const out: string[] = []
	const warnings: WordWarning[] = []
	let divisions = 0
	let unnumbered = 0

	const isStructural = (s: string) => CHAPTER_RE.test(s) || ARTICLE_RE.test(s) || SUPPLEMENT_RE.test(s)
	const firstStruct = items.findIndex((x) => !('rows' in x) && isStructural(x.text.replace(/^[\s　]+/, '')))
	let title = ''
	let start = 0
	const limit = firstStruct < 0 ? items.length : firstStruct
	for (let i = 0; i < limit; i++) {
		const x = items[i]
		if ('rows' in x || !x.text.trim()) continue
		if (x.outline === -1 || x.outline === 0 || (x.align === 'center' && x.text.trim().length <= 60)) {
			title = x.text.trim().replace(/[\s　]+/g, '')
			start = i + 1
		}
		break
	}
	if (!title) title = content.title || fallbackTitle

	const cfg = {
		chapter: '' as '' | 'kanji' | 'arabic' | 'fullwidth',
		article: '' as '' | 'kanji' | 'arabic' | 'fullwidth',
		inline: 0,
		above: 0,
		paraKind: '' as Kind | '',
		firstNumbered: false,
		item: '' as Kind | '',
		sub: '' as Kind | '',
	}

	let mode: 'preamble' | 'body' | 'closing' | 'appendix' = 'preamble'
	let articles = 0
	let last = 0
	let para = 0
	let paraKind: Kind | '' = ''
	let stack: Kind[] = []
	let caption = ''
	let inArticle = false
	let lastWasText = false

	const blank = () => {
		if (out.length && out[out.length - 1] !== '') out.push('')
	}
	const listIndent = () => '  '.repeat(stack.length + 1)
	const startParagraph = (text: string) => {
		para++
		stack = []
		out.push(`- ${text}`)
		lastWasText = true
	}
	const nextParagraphNumber = (i: number): number | null => {
		for (let k = i + 1; k < items.length; k++) {
			const y = items[k]
			if ('rows' in y) continue
			const t = y.text.replace(/^[\s　]+/, '')
			if (!t) continue
			if (isStructural(t)) return null
			const l = labelOf(t)
			if (!l) continue
			return PARA_KINDS.has(l.kind) && (!paraKind || paraKind === l.kind) ? l.n : null
		}
		return null
	}
	const resetArticle = () => {
		para = 0
		paraKind = ''
		stack = []
	}

	for (let i = start; i < items.length; i++) {
		const x = items[i]
		if ('rows' in x) {
			if (mode === 'body' && para > 0) out.push(...tableLines(x, para > 0 ? listIndent() : ''))
			else {
				blank()
				out.push(...tableLines(x, ''))
				blank()
			}
			lastWasText = false
			continue
		}
		const s = x.text.replace(/^[\s　]+/, '')
		if (!s) {
			if (mode === 'preamble' || mode === 'closing' || mode === 'appendix') blank()
			lastWasText = false
			continue
		}

		if (mode === 'closing' || mode === 'appendix') {
			if (mode === 'closing' && APPENDIX_RE.test(s)) {
				blank()
				out.push(`## ${s} {appendix}`)
				mode = 'appendix'
				continue
			}
			if (x.cont && lastWasText) out[out.length - 1] += '\\'
			else blank()
			out.push(escapeLine(s))
			lastWasText = true
			continue
		}

		if (x.cont && mode === 'body' && lastWasText) {
			out[out.length - 1] += s
			continue
		}

		const ch = CHAPTER_RE.exec(s)
		if (ch) {
			mode = 'body'
			inArticle = false
			cfg.chapter ||= numeralOf(ch[1])
			blank()
			out.push(`## ${ch[2].trim()}`)
			resetArticle()
			continue
		}
		if (DIVISION_RE.test(s)) {
			divisions++
			continue
		}
		const sup = SUPPLEMENT_RE.exec(s)
		if (sup && s.length <= 30) {
			mode = 'body'
			inArticle = false
			last = 0
			blank()
			out.push(`## ${s} {supplement}`)
			resetArticle()
			continue
		}
		const cap = CAPTION_RE.exec(s)
		if (cap) {
			const next = items.slice(i + 1).find((y) => 'rows' in y || y.text.trim())
			if (next && !('rows' in next) && ARTICLE_RE.test(next.text.replace(/^[\s　]+/, ''))) {
				caption = cap[1]
				continue
			}
		}
		const a = ARTICLE_RE.exec(s)
		if (a) {
			mode = 'body'
			inArticle = true
			articles++
			const n = toNumber(a[1])
			const branches = a[2] ? a[2].split('の').filter(Boolean).map(toNumber) : []
			cfg.article ||= numeralOf(a[1])
			let heading = a[3] ?? ''
			if (heading) cfg.inline++
			else if (caption) {
				heading = caption
				cfg.above++
			}
			caption = ''
			const flags: string[] = []
			if (branches.length) flags.push(`n=${n} b=${branches.join('.')}`)
			else if (n !== last + 1) flags.push(`n=${n}`)
			last = n
			const rest = a[4].trim()
			const deleted = rest === '削除' && !heading
			if (deleted) flags.push('.deleted')
			blank()
			out.push(['###', heading, flags.length ? `{${flags.join(' ')}}` : ''].filter(Boolean).join(' '))
			resetArticle()
			if (rest && !deleted) {
				const l = labelOf(rest)
				if (l && PARA_KINDS.has(l.kind) && l.n === 1) {
					cfg.firstNumbered = true
					paraKind = l.kind
					startParagraph(l.rest)
				} else startParagraph(rest)
			}
			continue
		}

		if (mode === 'preamble') {
			if (APPENDIX_RE.test(s) && articles) {
				blank()
				out.push(`## ${s} {appendix}`)
				mode = 'appendix'
				continue
			}
			if (x.cont && lastWasText) out[out.length - 1] += '\\'
			else blank()
			out.push(escapeLine(s))
			lastWasText = true
			continue
		}

		if (APPENDIX_RE.test(s) && s.length <= 30 && !labelOf(s)) {
			blank()
			out.push(`## ${s} {appendix}`)
			mode = 'appendix'
			continue
		}
		if (CLOSING_RE.test(s) && !labelOf(s)) {
			blank()
			if (/^以\s*上$/.test(s)) {
				out.push(s)
				mode = 'preamble'
				continue
			}
			out.push('## {closing}', escapeLine(s))
			mode = 'closing'
			lastWasText = true
			continue
		}

		const l = labelOf(s)
		if (l && PARA_KINDS.has(l.kind) && (!paraKind || paraKind === l.kind) && !stack.includes(l.kind)) {
			if (l.n === para + 1 && para > 0) {
				paraKind = l.kind
				cfg.paraKind ||= l.kind
				startParagraph(l.rest)
				continue
			}
			if (l.n === 1 && para === 0) {
				paraKind = l.kind
				cfg.paraKind ||= l.kind
				cfg.firstNumbered = true
				startParagraph(l.rest)
				continue
			}
		}
		if (l && (inArticle || para > 0)) {
			if (para === 0) startParagraph('')
			let depth = stack.indexOf(l.kind)
			if (depth < 0) {
				depth = stack.length
				stack.push(l.kind)
			} else stack.length = depth + 1
			if (depth === 0) cfg.item ||= l.kind
			else if (depth === 1) cfg.sub ||= l.kind
			out.push(`${'  '.repeat(depth + 1)}- ${l.rest}`)
			lastWasText = true
			continue
		}
		if (para > 0 && nextParagraphNumber(i) === para + 1) {
			blank()
			out.push(`${listIndent()}${escapeLine(s)}`)
			blank()
			lastWasText = false
			continue
		}
		if (para > 0) unnumbered++
		startParagraph(s)
	}

	if (!articles) warnings.push({ code: 'noArticles' })
	if (unnumbered) warnings.push({ code: 'unnumbered', count: unnumbered })
	if (divisions) warnings.push({ code: 'divisions', count: divisions })
	if (content.images) warnings.push({ code: 'images', count: content.images })

	const contract = cfg.inline > cfg.above
	const PARA: Partial<Record<Kind, string>> = { ar: 'arabic', circ: 'circled', fw: 'fullwidth' }
	const ITEM: Partial<Record<Kind, string>> = { pnum: 'paren', ar: 'paren', circ: 'circled', kanji: 'kanji' }
	const SUB: Partial<Record<Kind, string>> = { pnum: 'paren', roman: 'roman' }
	const pick = <T extends string>(map: Partial<Record<Kind, T>>, k: Kind | '') => (k ? map[k] : undefined)
	const lines = [
		`chapter: { numeral: ${cfg.chapter || (contract ? 'arabic' : 'kanji')} }`,
		`article: { numeral: ${cfg.article || 'arabic'}, title: ${contract ? 'inline' : 'above'} }`,
		`paragraph: { ${cfg.firstNumbered ? 'firstNumbered: true, ' : ''}numeral: ${pick(PARA, cfg.paraKind) ?? (contract ? 'arabic' : 'fullwidth')}${contract ? ', hang: text' : ''} }`,
		`item: { style: ${pick(ITEM, cfg.item) ?? (contract ? 'paren' : 'kanji')} }`,
		`subitem: { style: ${pick(SUB, cfg.sub) ?? 'iroha'} }`,
	]
	const body = out
		.join('\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim()
	const text = `# ${title}\n<!-- clausedown\n${lines.join('\n')}\n-->\n\n${body}\n`
	return { title, text, warnings }
}
