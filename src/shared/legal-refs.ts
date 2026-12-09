import type { RefTarget } from './legal-styles'
import { stripInlineProps } from './cd-prop'
import { docStyle, isExtDoc, type Article, type Item, type LegalDoc } from './legal-doc'

export const REF_RE = /\[\[([^\]:]+)((?::\d+)*)\]\]/g

export type RefStatus = 'ok' | 'doc' | 'missingDoc' | 'missingArticle' | 'deleted' | 'ambiguous' | 'unavailable' | 'pending'

export interface RefLookup {
	status: RefStatus
	alias?: string
	id?: string
	article?: Article
	target?: LegalDoc
	reason?: string
}

function findItem(list: Item[], n: number): Item | undefined {
	return list.find((it) => it.number === n && !it.branchPath)
}

const pathOf = (rest: string | undefined): number[] => (rest ? rest.slice(1).split(':').map(Number) : [])

export function extTitle(alias: string, target: LegalDoc | undefined): string {
	const title = target?.title ? plainTitle(stripInlineProps(resolveRefs(target.title, { ...target, ext: undefined }))) : ''
	return title || alias
}

function plainTitle(s: string): string {
	return s
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/<([^<>]*)>/g, '$1')
		.replace(/[[\]*_`~<>\\]/g, '')
		.trim()
}

export function lookupRef(name: string, doc: LegalDoc): RefLookup {
	const raw = name.trim()
	const hash = raw.indexOf('#')
	if (hash < 0) {
		const a = doc.refs[raw]
		const isAlias = !!doc.links && Object.hasOwn(doc.links, raw)
		if (a) return { status: isAlias ? 'ambiguous' : a.deleted ? 'deleted' : 'ok', id: raw, article: a }
		if (isAlias) return extLookup(raw, '', doc)
		return { status: 'missingArticle', id: raw }
	}
	const alias = raw.slice(0, hash).trim()
	const id = raw.slice(hash + 1).trim()
	if (!doc.links || !Object.hasOwn(doc.links, alias)) return { status: 'missingDoc', alias, id }
	return extLookup(alias, id, doc)
}

function extLookup(alias: string, id: string, doc: LegalDoc): RefLookup {
	const ext = doc.ext && Object.hasOwn(doc.ext, alias) ? doc.ext[alias] : undefined
	if (!ext) return { status: 'pending', alias, id }
	if (!isExtDoc(ext)) return { status: ext.pending ? 'pending' : 'unavailable', alias, id, reason: ext.missing }
	if (!id) return { status: 'doc', alias, target: ext }
	const a = ext.refs[id]
	if (!a) return { status: 'missingArticle', alias, id, target: ext }
	return { status: a.deleted ? 'deleted' : 'ok', alias, id, article: a, target: ext }
}

export function refText(a: Article, path: number[], doc: LegalDoc, src?: LegalDoc, alias = ''): string {
	const from = src ?? doc
	const own = docStyle(from)
	const [para, ...items] = path
	const t: RefTarget = { article: a, articleRef: a.refLabel, items: [] }
	if (src) t.doc = { title: extTitle(alias, src) }
	let kids: Item[] = []
	if (para !== undefined) {
		const index = a.paragraphs.findIndex((p) => p.number === para && !p.branchPath)
		const p = index >= 0 ? a.paragraphs[index] : undefined
		const label = p
			? p.label || (a.paragraphs.length > 1 ? own.paragraphLabel(para, undefined, a, 0, from.config) : '')
			: own.paragraphLabel(para, undefined, a, 0, from.config)
		t.paragraph = { number: para, label, index: index >= 0 ? index : para - 1, count: a.paragraphs.length }
		kids = p?.items ?? []
	}
	items.forEach((n, i) => {
		const found = findItem(kids, n)
		t.items.push({ number: n, level: i + 1, label: found?.label ?? own.itemLabel(n, undefined, i + 1, from.config) })
		kids = found?.children ?? []
	})
	return docStyle(doc).ref(t, from.config)
}

export function lookupText(hit: RefLookup, path: number[], doc: LegalDoc): string | null {
	if (hit.status === 'doc') return extTitle(hit.alias!, hit.target)
	if (!hit.article) return null
	return refText(hit.article, path, doc, hit.target, hit.alias)
}

export function resolveRefs(text: string, doc: LegalDoc, onMissing?: (id: string) => string): string {
	if (!text.includes('[[')) return text
	return text.replace(REF_RE, (whole, id: string, rest: string) => {
		const out = lookupText(lookupRef(id, doc), pathOf(rest), doc)
		if (out === null) return onMissing ? onMissing(id) : whole
		return out
	})
}

export interface RefHit {
	line: number
	index: number
	length: number
	raw: string
	name: string
	from: { article?: Article }
	alias?: string
	id?: string
	path: number[]
	status: RefStatus
	article?: Article
	target?: LegalDoc
	reason?: string
}

export function lineIndexer(text: string): (index: number) => number {
	const starts = [0]
	for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
	return (index) => {
		let lo = 0
		let hi = starts.length - 1
		while (lo < hi) {
			const mid = (lo + hi + 1) >> 1
			if (starts[mid] <= index) lo = mid
			else hi = mid - 1
		}
		return lo
	}
}

export function collectRefs(source: string, doc: LegalDoc): RefHit[] {
	const text = source.replace(/\r\n?/g, '\n')
	const lineOf = lineIndexer(text)
	const marks: { line: number; article?: Article }[] = []
	for (const ch of doc.chapters) {
		if (ch.line >= 0) marks.push({ line: ch.line })
		for (const a of ch.articles) marks.push({ line: a.line, article: a })
	}
	marks.sort((x, y) => x.line - y.line)
	const ownerOf = (line: number) => {
		let hit: Article | undefined
		for (const m of marks) {
			if (m.line > line) break
			hit = m.article
		}
		return hit
	}
	const out: RefHit[] = []
	for (const r of text.matchAll(REF_RE)) {
		const line = lineOf(r.index)
		if (r[0] === '[[_TOC_]]' && doc.toc && line === doc.toc.line) continue
		const hit = lookupRef(r[1], doc)
		out.push({
			line,
			index: r.index,
			length: r[0].length,
			raw: r[0],
			name: r[1].trim(),
			from: { article: ownerOf(line) },
			alias: hit.alias,
			id: hit.id,
			path: pathOf(r[2]),
			status: hit.status,
			article: hit.article,
			target: hit.target,
			reason: hit.reason,
		})
	}
	return out
}

export const refOk = (s: RefStatus) => s === 'ok' || s === 'doc' || s === 'ambiguous'

export function aliasUses(source: string, alias: string, doc: Pick<LegalDoc, 'refs'>): { index: number; length: number; id: string | null; tail: string }[] {
	const out: { index: number; length: number; id: string | null; tail: string }[] = []
	for (const r of source.matchAll(REF_RE)) {
		const name = r[1].trim()
		const hash = name.indexOf('#')
		if (hash >= 0 ? name.slice(0, hash).trim() !== alias : name !== alias || Object.hasOwn(doc.refs, alias)) continue
		out.push({ index: r.index, length: r[0].length, id: hash >= 0 ? name.slice(hash + 1).trim() : null, tail: r[2] })
	}
	return out
}

export function renameAliasRefs(source: string, from: string, to: string, doc: Pick<LegalDoc, 'refs'>): string {
	let out = ''
	let at = 0
	for (const u of aliasUses(source, from, doc)) {
		const ref = u.id !== null ? `[[${to}#${u.id}${u.tail}]]` : Object.hasOwn(doc.refs, to) ? `[[${to}#]]` : `[[${to}]]`
		out += source.slice(at, u.index) + ref
		at = u.index + u.length
	}
	return out + source.slice(at)
}
