import type { DocConfig } from './config'
import { t as tr } from './i18n'
import { legalStyle, type ArticleNo, type LegalStyle } from './legal-styles'
import { docStyle, type Article, type Item, type LegalDoc, type Paragraph } from './legal-doc'
import { ITEM_ATTR_RE, fixedNumber } from './legal-parse'

function takeNumber(node: { text: string; number: number; branchPath?: number[] }, prev: number): { n: number; explicit: boolean } {
	const m = ITEM_ATTR_RE.exec(node.text)
	const fixed = m ? fixedNumber(m[1].trim().split(/\s+/)) : {}
	if (m) node.text = node.text.slice(m[0].length)
	const n = fixed.fixed ?? (fixed.branchPath ? prev : prev + 1)
	node.number = n
	node.branchPath = fixed.branchPath
	return { n, explicit: !!m }
}

function numberItems(items: Item[], config: DocConfig, style: LegalStyle) {
	let n = 0
	for (const item of items) {
		n = takeNumber(item, n).n
		item.label = style.itemLabel(item.number, item.branchPath, item.level, config)
		numberItems(item.children, config, style)
	}
}

function numberParagraphs(paras: Paragraph[], config: DocConfig, style: LegalStyle, forceNumbered: boolean, owner: ArticleNo | null, chapterNo: number) {
	let n = 0
	paras.forEach((p, idx) => {
		const taken = takeNumber(p, n)
		n = taken.n
		const numbered = style.paragraphNumbered(idx, paras.length, forceNumbered || taken.explicit, config)
		p.label = numbered ? style.paragraphLabel(n, p.branchPath, owner, chapterNo, config) : ''
		numberItems(p.items, config, style)
	})
}

export function articleLabel(n: number, branch: number, config: DocConfig, path?: number[]): string {
	return legalStyle('ja', config).articleLabel({ number: n, branch, branchPath: path }, 0, config)
}

export function number(doc: LegalDoc) {
	const { config } = doc
	const style = docStyle(doc)
	const perChapter = style.perChapter || config.article.numbering === 'perChapter'
	let chapterNo = 0
	let articleNo = 0
	for (const ch of doc.chapters) {
		if (ch.kind === 'chapter') {
			chapterNo++
			ch.number = chapterNo
			ch.label = style.chapterLabel(chapterNo, config)
			if (perChapter) articleNo = 0
		}
		const reset = ch.kind === 'supplement' && style.resetInSupplement
		const owner = ch.kind === 'chapter' ? ch.number : 0
		let n = reset ? 0 : articleNo
		let prev: Article | null = null
		for (const a of ch.articles) {
			if (a.branchPath) {
				n = a.fixed ?? n
				a.number = n
				a.branch = a.branchPath[0] - 1
			} else if (a.branch > 0 && prev) {
				a.number = prev.number
				a.branch = prev.branch + 1
			} else {
				a.branch = 0
				n = a.fixed ?? n + 1
				a.number = n
			}
			a.label = style.articleLabel(a, owner, config)
			a.refLabel = style.articleRef(a, owner, config, ch.kind === 'supplement')
			numberParagraphs(a.paragraphs, config, style, false, a, owner)
			if (a.id?.includes('#')) doc.warnings.push(tr().checks.atLine(a.line + 1, tr().checks.idHash(a.id)))
			else if (a.id) {
				if (doc.refs[a.id]) doc.warnings.push(tr().checks.duplicateId(a.id))
				else if (doc.links && Object.hasOwn(doc.links, a.id)) doc.warnings.push(tr().checks.atLine(a.line + 1, tr().checks.aliasClash(a.id)))
				doc.refs[a.id] = a
			}
			prev = a
		}
		if (!reset) articleNo = n
		numberParagraphs(ch.intro, config, style, ch.kind === 'supplement' && ch.intro.length > 1, null, owner)
	}
}
