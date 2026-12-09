import { docStyle, parseLegal, warningLine, type Article, type Item, type LegalDoc, type Paragraph } from './legal-parser'
import { withLinks, type ExtDocs } from './legal-doc'
import { collectRefs, extTitle, type RefHit } from './legal-refs'
import { mermaidSvg, parseFence } from './blocks'
import { checkDefinitions } from './definitions'
import { formatNumber, type NumeralStyle } from './numerals'
import { branchSuffixJa, isLatinDoc, type RefTarget } from './legal-styles'
import { t } from './i18n'
import { findFences } from './md-patterns'

interface LineInfo {
	label: string
	article?: Article
}

function lineInfo(doc: LegalDoc): Map<number, LineInfo> {
	return isLatinDoc(doc) ? latinLineInfo(doc) : jaLineInfo(doc)
}

function jaLineInfo(doc: LegalDoc): Map<number, LineInfo> {
	const out = new Map<number, LineInfo>()
	const style = doc.config.article.numeral as NumeralStyle
	const itemStyle: NumeralStyle = doc.config.item.style === 'kanji' ? 'kanji' : style
	const items = (list: Item[], prefix: string, article?: Article) => {
		for (const it of list) {
			const own = it.level === 1 ? `第${formatNumber(it.number, itemStyle)}号${branchSuffixJa(it.branchPath, itemStyle)}` : it.label
			const label = `${prefix}${own}`
			if (it.line >= 0) out.set(it.line, { label, article })
			items(it.children, label, article)
		}
	}
	const paras = (list: Paragraph[], prefix: string, article?: Article) => {
		for (const p of list) {
			const label = `${prefix}第${formatNumber(p.number, style)}項${branchSuffixJa(p.branchPath, style)}`
			if (p.line >= 0) out.set(p.line, { label, article })
			items(p.items, label, article)
		}
	}
	for (const ch of doc.chapters) {
		if (ch.line >= 0) out.set(ch.line, { label: ch.label ? `${ch.label}${ch.title ? ` ${ch.title}` : ''}` : ch.title || '' })
		paras(ch.intro, ch.label)
		for (const a of ch.articles) {
			out.set(a.line, { label: a.deleted ? `${a.refLabel} 削除` : a.refLabel, article: a })
			paras(a.paragraphs, a.refLabel, a)
		}
	}
	return out
}

function latinLineInfo(doc: LegalDoc): Map<number, LineInfo> {
	const out = new Map<number, LineInfo>()
	const style = docStyle(doc)
	const items = (list: Item[], base: Omit<RefTarget, 'items'>, chain: RefTarget['items'], article?: Article) => {
		for (const it of list) {
			const next = [...chain, { number: it.number, level: it.level, label: it.label }]
			const label = base.articleRef ? style.ref({ ...base, items: next }, doc.config) : next.map((x) => x.label).join('')
			if (it.line >= 0) out.set(it.line, { label, article })
			items(it.children, base, next, article)
		}
	}
	for (const ch of doc.chapters) {
		const head = ch.label ? `${ch.label}${ch.title ? ` ${ch.title}` : ''}` : ch.title || ''
		if (ch.line >= 0) out.set(ch.line, { label: head })
		ch.intro.forEach((p) => {
			const label = [ch.label, p.label].filter(Boolean).join(' ')
			if (p.line >= 0) out.set(p.line, { label })
			items(p.items, { article: { number: 0, branch: 0 }, articleRef: '' }, [], undefined)
		})
		for (const a of ch.articles) {
			out.set(a.line, { label: a.deleted ? style.deletedLine(a.refLabel) : a.refLabel, article: a })
			a.paragraphs.forEach((p, index) => {
				const base = { article: a, articleRef: a.refLabel, paragraph: { number: p.number, label: p.label, index, count: a.paragraphs.length } }
				if (p.line >= 0) out.set(p.line, { label: style.ref({ ...base, items: [] }, doc.config), article: a })
				items(p.items, base, [], a)
			})
		}
	}
	return out
}

export function lineLabels(doc: LegalDoc): Map<number, string> {
	return new Map([...lineInfo(doc)].map(([line, info]) => [line, info.label]))
}

export function numberedText(input: string): string {
	const source = input.replace(/\r\n?/g, '\n')
	const doc = parseLegal(source)
	const labels = lineLabels(doc)
	const lines = source.split('\n')
	const width = String(lines.length).length
	return lines
		.map((l, i) => {
			const label = labels.get(i)
			return `${String(i + 1).padStart(width)}| ${label ? `〔${label}〕` : ''}${l}`
		})
		.join('\n')
}

export interface DocIssue {
	line: number
	severity: 'error' | 'warning'
	message: string
}

export interface BackRef {
	line: number
	label: string
	article: string
}

export function backRefs(input: string, doc: LegalDoc): Map<number, BackRef[]> {
	const labels = [...lineInfo(doc)].sort((a, b) => a[0] - b[0])
	const before = <T>(list: T[], line: number, at: (x: T) => number): T | undefined => {
		let hit: T | undefined
		for (const x of list) {
			if (at(x) > line) break
			hit = x
		}
		return hit
	}
	const out = new Map<number, BackRef[]>()
	for (const r of collectRefs(input, doc)) {
		const target = r.article
		if (!target || r.target || target.line < 0) continue
		const line = r.line
		const info = before(labels, line, (l) => l[0])?.[1]
		const label = info?.label || t().checks.preamble
		const own = info?.article
		if (own === target) continue
		const list = out.get(target.line) ?? []
		if (!list.some((b) => b.line === line)) list.push({ line, label, article: own?.refLabel ?? label })
		out.set(target.line, list)
	}
	return out
}

export function refIssue(r: RefHit): { severity: 'error' | 'warning'; message: string } | null {
	const c = t().checks
	switch (r.status) {
		case 'missingDoc':
			return { severity: 'error', message: c.missingDoc(r.raw, r.alias ?? '') }
		case 'unavailable':
			return { severity: 'error', message: c.extUnavailable(r.raw, r.alias ?? '', r.reason ?? '') }
		case 'missingArticle':
			return { severity: 'error', message: r.alias ? c.extMissingArticle(r.raw, extTitle(r.alias, r.target), r.id ?? '') : c.missingRef(r.raw, r.name) }
		case 'deleted':
			return {
				severity: 'warning',
				message: c.deletedRef(r.raw, r.target ? `${extTitle(r.alias ?? '', r.target)}${r.article!.refLabel}` : r.article!.refLabel),
			}
		default:
			return null
	}
}

export function checkDoc(input: string, ext?: ExtDocs): DocIssue[] {
	const source = input.replace(/\r\n?/g, '\n')
	const doc = withLinks(parseLegal(source), ext)
	const out: DocIssue[] = []
	const starts = [0]
	for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1)
	const lineOf = (index: number) => {
		let lo = 0
		let hi = starts.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (starts[mid] <= index) lo = mid
			else hi = mid - 1
		}
		return lo + 1
	}
	for (const r of collectRefs(source, doc)) {
		const issue = refIssue(r)
		if (issue) out.push({ line: r.line + 1, ...issue })
	}
	for (const f of findFences(source, { indent: true, lang: 'mermaid' })) {
		const fence = parseFence(f.text.replace(/^[ \t]+/gm, ''))
		if (!fence) continue
		const { error } = mermaidSvg(fence.body)
		if (error) out.push({ line: lineOf(f.index), severity: 'warning', message: t().checks.figureError(error) })
	}
	for (const d of checkDefinitions(source)) out.push({ line: d.line, severity: 'error', message: t().checks.definition(d.message) })
	for (const w of doc.warnings) {
		out.push({ line: warningLine(w), severity: 'warning', message: w })
	}
	if (!doc.title) out.push({ line: 1, severity: 'warning', message: t().checks.noTitle })
	for (const ch of doc.chapters) {
		for (const a of ch.articles) {
			if (!a.deleted && !a.paragraphs.some((p) => p.text.trim() || p.items.length)) {
				out.push({ line: a.line + 1, severity: 'warning', message: t().checks.emptyArticle(a.refLabel) })
			}
		}
	}
	return out.sort((a, b) => a.line - b.line)
}
