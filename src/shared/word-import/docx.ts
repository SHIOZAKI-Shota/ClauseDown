import { toCircled, toFullwidth, toIroha, toKanji, toRoman } from '../numerals'
import { attr, child, elements, find, parseXml, type XmlNode } from './xml'

export interface WordParagraph {
	kind: 'p'
	label: string
	text: string
	style: string
	outline: number | null
	align: 'left' | 'center' | 'right'
	indent: number
}

export interface WordTable {
	kind: 'table'
	rows: string[][]
}

export type WordBlock = WordParagraph | WordTable

export interface WordContent {
	blocks: WordBlock[]
	title: string
	images: number
}

interface Level {
	start: number
	format: string
	text: string
	suffix: string
}

interface NumDef {
	abstract: string
	overrides: Map<number, number>
}

interface StyleDef {
	name: string
	basedOn?: string
	outline: number | null
	numId?: string
	ilvl?: number
	align?: WordParagraph['align']
}

const AIUEO = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン'

function formatLevel(n: number, format: string): string {
	switch (format) {
		case 'decimal':
		case 'decimalZero':
			return format === 'decimalZero' && n < 10 ? `0${n}` : String(n)
		case 'decimalFullWidth':
		case 'decimalFullWidth2':
			return toFullwidth(n)
		case 'japaneseCounting':
		case 'japaneseLegal':
		case 'chineseCounting':
		case 'chineseCountingThousand':
		case 'japaneseDigitalTenThousand':
			return toKanji(n)
		case 'ideographDigital':
			return String(n).replace(/\d/g, (d) => '〇一二三四五六七八九'[Number(d)])
		case 'decimalEnclosedCircle':
		case 'decimalEnclosedCircleChinese':
			return toCircled(n)
		case 'decimalEnclosedParen':
			return `(${n})`
		case 'aiueo':
		case 'aiueoFullWidth':
			return AIUEO[(n - 1) % AIUEO.length] ?? String(n)
		case 'iroha':
		case 'irohaFullWidth':
			return toIroha(n)
		case 'lowerLetter':
			return String.fromCharCode(97 + ((n - 1) % 26))
		case 'upperLetter':
			return String.fromCharCode(65 + ((n - 1) % 26))
		case 'lowerRoman':
			return toRoman(n)
		case 'upperRoman':
			return toRoman(n).toUpperCase()
		case 'none':
		case 'bullet':
			return ''
		default:
			return String(n)
	}
}

const intAttr = (n: XmlNode | undefined, name = 'w:val') => {
	const v = attr(n, name)
	return v === undefined ? undefined : Number.parseInt(v, 10)
}

function readNumbering(xml: string | undefined) {
	const abstracts = new Map<string, Map<number, Level>>()
	const nums = new Map<string, NumDef>()
	if (!xml) return { abstracts, nums }
	const root = find(parseXml(xml), 'w:numbering')
	if (!root) return { abstracts, nums }
	for (const a of elements(root, 'w:abstractNum')) {
		const levels = new Map<number, Level>()
		for (const l of elements(a, 'w:lvl')) {
			levels.set(intAttr(l, 'w:ilvl') ?? 0, {
				start: intAttr(child(l, 'w:start')) ?? 1,
				format: attr(child(l, 'w:numFmt'), 'w:val') ?? 'decimal',
				text: attr(child(l, 'w:lvlText'), 'w:val') ?? '',
				suffix: attr(child(l, 'w:suff'), 'w:val') ?? 'tab',
			})
		}
		abstracts.set(attr(a, 'w:abstractNumId') ?? '', levels)
	}
	for (const n of elements(root, 'w:num')) {
		const overrides = new Map<number, number>()
		for (const o of elements(n, 'w:lvlOverride')) {
			const start = intAttr(child(o, 'w:startOverride'))
			if (start !== undefined) overrides.set(intAttr(o, 'w:ilvl') ?? 0, start)
		}
		nums.set(attr(n, 'w:numId') ?? '', { abstract: attr(child(n, 'w:abstractNumId'), 'w:val') ?? '', overrides })
	}
	return { abstracts, nums }
}

function alignOf(pPr: XmlNode | undefined): WordParagraph['align'] | undefined {
	const v = attr(child(pPr, 'w:jc'), 'w:val')
	if (v === undefined) return undefined
	if (v === 'center') return 'center'
	if (v === 'right' || v === 'end') return 'right'
	return 'left'
}

function readStyles(xml: string | undefined): Map<string, StyleDef> {
	const out = new Map<string, StyleDef>()
	if (!xml) return out
	const root = find(parseXml(xml), 'w:styles')
	if (!root) return out
	for (const s of elements(root, 'w:style')) {
		if (attr(s, 'w:type') !== 'paragraph') continue
		const pPr = child(s, 'w:pPr')
		const numPr = child(pPr, 'w:numPr')
		out.set(attr(s, 'w:styleId') ?? '', {
			name: (attr(child(s, 'w:name'), 'w:val') ?? '').toLowerCase(),
			basedOn: attr(child(s, 'w:basedOn'), 'w:val'),
			outline: intAttr(child(pPr, 'w:outlineLvl')) ?? null,
			numId: attr(child(numPr, 'w:numId'), 'w:val'),
			ilvl: intAttr(child(numPr, 'w:ilvl')),
			align: alignOf(pPr),
		})
	}
	return out
}

function styleChain(styles: Map<string, StyleDef>, id: string): StyleDef[] {
	const out: StyleDef[] = []
	const seen = new Set<string>()
	for (let s = styles.get(id); s && !seen.has(id); s = s.basedOn ? styles.get(s.basedOn) : undefined) {
		seen.add(id)
		out.push(s)
		id = s.basedOn ?? ''
	}
	return out
}

const HEADING_NAME_RE = /^heading (\d)$/

class Numberer {
	private counters = new Map<string, number[]>()
	private started = new Set<string>()

	constructor(private defs: ReturnType<typeof readNumbering>) {}

	next(numId: string, ilvl: number): string {
		const num = this.defs.nums.get(numId)
		const levels = num && this.defs.abstracts.get(num.abstract)
		const lvl = levels?.get(ilvl)
		if (!num || !levels || !lvl) return ''
		const key = num.abstract
		const counts = this.counters.get(key) ?? []
		if (!this.started.has(numId)) {
			this.started.add(numId)
			if (num.overrides.size) for (const [l, s] of num.overrides) counts[l] = s - 1
		}
		for (let l = 0; l <= ilvl; l++) if (counts[l] === undefined) counts[l] = (levels.get(l)?.start ?? 1) - (l === ilvl ? 1 : 0)
		counts[ilvl]++
		counts.length = ilvl + 1
		this.counters.set(key, counts)
		const text = lvl.text.replace(/%(\d)/g, (_, d: string) => {
			const l = Number(d) - 1
			return formatLevel(counts[l] ?? 1, levels.get(l)?.format ?? 'decimal')
		})
		if (lvl.format === 'bullet' || !text.trim()) return ''
		return lvl.suffix === 'nothing' ? text : `${text}　`
	}
}

function runText(n: XmlNode, out: { text: string; images: number }) {
	for (const c of n.children) {
		if (typeof c === 'string') continue
		switch (c.name) {
			case 'w:t':
				out.text += c.children.filter((x): x is string => typeof x === 'string').join('')
				break
			case 'w:tab':
				out.text += '　'
				break
			case 'w:br':
			case 'w:cr':
				if (attr(c, 'w:type') !== 'page') out.text += '\n'
				break
			case 'w:noBreakHyphen':
				out.text += '-'
				break
			case 'w:drawing':
			case 'w:pict':
			case 'w:object':
				out.images++
				break
			case 'w:del':
			case 'w:moveFrom':
			case 'w:delText':
			case 'w:instrText':
			case 'w:pPr':
			case 'w:rPr':
			case 'w:footnoteReference':
			case 'w:endnoteReference':
				break
			default:
				runText(c, out)
		}
	}
}

export function readDocx(files: Record<string, string | undefined>): WordContent {
	const doc = files['word/document.xml']
	if (!doc) throw new Error('word/document.xml')
	const styles = readStyles(files['word/styles.xml'])
	const numberer = new Numberer(readNumbering(files['word/numbering.xml']))
	const titleMatch = /<dc:title>([^<]*)<\/dc:title>/.exec(files['docProps/core.xml'] ?? '')
	const body = find(parseXml(doc), 'w:body')
	const blocks: WordBlock[] = []
	let images = 0

	const paragraph = (p: XmlNode): WordParagraph => {
		const pPr = child(p, 'w:pPr')
		const styleId = attr(child(pPr, 'w:pStyle'), 'w:val') ?? 'Normal'
		const chain = styleChain(styles, styleId)
		const numPr = child(pPr, 'w:numPr')
		const numId = attr(child(numPr, 'w:numId'), 'w:val') ?? chain.find((s) => s.numId)?.numId
		const ilvl = intAttr(child(numPr, 'w:ilvl')) ?? chain.find((s) => s.ilvl !== undefined)?.ilvl ?? 0
		const label = numId && numId !== '0' ? numberer.next(numId, ilvl) : ''
		const name = chain[0]?.name ?? ''
		const heading = HEADING_NAME_RE.exec(name)
		const outline = intAttr(child(pPr, 'w:outlineLvl')) ?? chain.find((s) => s.outline !== null)?.outline ?? (heading ? Number(heading[1]) - 1 : null)
		const ind = child(pPr, 'w:ind')
		const out = { text: '', images: 0 }
		runText(p, out)
		images += out.images
		return {
			kind: 'p',
			label,
			text: out.text,
			style: name === 'title' ? 'title' : name,
			outline: name === 'title' ? -1 : outline,
			align: alignOf(pPr) ?? chain.find((s) => s.align)?.align ?? 'left',
			indent: intAttr(ind, 'w:left') ?? intAttr(ind, 'w:start') ?? 0,
		}
	}

	const cellText = (tc: XmlNode): string => {
		const parts: string[] = []
		const walk = (n: XmlNode) => {
			for (const c of elements(n)) {
				if (c.name === 'w:p') {
					const p = paragraph(c)
					const s = `${p.label}${p.text}`.replace(/\s+/g, ' ').trim()
					if (s) parts.push(s)
				} else if (c.name !== 'w:tcPr') walk(c)
			}
		}
		walk(tc)
		return parts.join(' ')
	}

	const table = (tbl: XmlNode): WordTable => {
		const rows: string[][] = []
		const above: (string | undefined)[] = []
		for (const tr of elements(tbl, 'w:tr')) {
			const row: string[] = []
			for (const tc of elements(tr, 'w:tc')) {
				const tcPr = child(tc, 'w:tcPr')
				const span = Math.max(1, intAttr(child(tcPr, 'w:gridSpan')) ?? 1)
				const vm = child(tcPr, 'w:vMerge')
				const cont = vm !== undefined && attr(vm, 'w:val') !== 'restart'
				const text = cellText(tc)
				for (let i = 0; i < span; i++) {
					const col = row.length
					row.push(cont && above[col] !== undefined ? '^' : i < span - 1 ? '>' : text)
				}
			}
			row.forEach((_, i) => (above[i] = ''))
			rows.push(row)
		}
		return { kind: 'table', rows }
	}

	const walk = (n: XmlNode) => {
		for (const c of elements(n)) {
			if (c.name === 'w:p') blocks.push(paragraph(c))
			else if (c.name === 'w:tbl') blocks.push(table(c))
			else if (c.name === 'w:sdt') walk(child(c, 'w:sdtContent') ?? c)
			else if (c.name === 'w:customXml' || c.name === 'w:ins' || c.name === 'w:smartTag') walk(c)
		}
	}
	if (body) walk(body)
	return { blocks, title: titleMatch ? titleMatch[1].trim() : '', images }
}
