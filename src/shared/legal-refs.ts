import type { RefTarget } from './legal-styles'
import { docStyle, type Article, type Item, type LegalDoc } from './legal-doc'

export const REF_RE = /\[\[([^\]:]+)((?::\d+)*)\]\]/g

function findItem(list: Item[], n: number): Item | undefined {
	return list.find((it) => it.number === n && !it.branchPath)
}

export function refText(a: Article, path: number[], doc: LegalDoc): string {
	const style = docStyle(doc)
	const [para, ...items] = path
	const t: RefTarget = { article: a, articleRef: a.refLabel, items: [] }
	let kids: Item[] = []
	if (para !== undefined) {
		const index = a.paragraphs.findIndex((p) => p.number === para && !p.branchPath)
		const p = index >= 0 ? a.paragraphs[index] : undefined
		const label = p
			? p.label || (a.paragraphs.length > 1 ? style.paragraphLabel(para, undefined, a, 0, doc.config) : '')
			: style.paragraphLabel(para, undefined, a, 0, doc.config)
		t.paragraph = { number: para, label, index: index >= 0 ? index : para - 1, count: a.paragraphs.length }
		kids = p?.items ?? []
	}
	items.forEach((n, i) => {
		const found = findItem(kids, n)
		t.items.push({ number: n, level: i + 1, label: found?.label ?? style.itemLabel(n, undefined, i + 1, doc.config) })
		kids = found?.children ?? []
	})
	return style.ref(t, doc.config)
}

export function resolveRefs(text: string, doc: LegalDoc, onMissing?: (id: string) => string): string {
	return text.replace(REF_RE, (whole, id: string, rest: string) => {
		const a = doc.refs[id.trim()]
		if (!a) return onMissing ? onMissing(id) : whole
		return refText(a, rest ? rest.slice(1).split(':').map(Number) : [], doc)
	})
}
