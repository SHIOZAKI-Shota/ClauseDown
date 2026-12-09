import { isExtDoc, type Article, type LegalDoc } from './legal-doc'
import { articleTitle } from './legal-layout'
import { collectRefs, extTitle, refOk, type RefHit } from './legal-refs'

export type RefNodeKind = 'self' | 'doc' | 'article' | 'ext'
export type RefNodeState = 'ok' | 'missing' | 'deleted' | 'unavailable'

export interface RefNode {
	id: string
	kind: RefNodeKind
	group: string
	label: string
	title: string
	state: RefNodeState
	line?: number
	used: boolean
}

export interface RefEdge {
	from: string
	to: string
	kind: 'ref' | 'part'
	broken: boolean
	lines: number[]
}

export interface RefGraph {
	nodes: RefNode[]
	edges: RefEdge[]
	refs: number
}

const SELF = 'self'
const docNode = (alias: string) => `doc:${alias}`
const nodeOf = (a: Article) => `a:${a.line}`

export function refGraph(source: string, doc: LegalDoc, hits: RefHit[] = collectRefs(source, doc)): RefGraph {
	const nodes = new Map<string, RefNode>()
	const edges = new Map<string, RefEdge>()
	const put = (n: Omit<RefNode, 'used'>) => {
		const had = nodes.get(n.id)
		if (had) return had
		const made = { ...n, used: false }
		nodes.set(n.id, made)
		return made
	}
	const link = (from: string, to: string, kind: RefEdge['kind'], broken: boolean, line?: number) => {
		if (from === to) return
		const key = `${kind}:${from}>${to}`
		const e = edges.get(key) ?? { from, to, kind, broken, lines: [] }
		if (line !== undefined && !e.lines.includes(line)) e.lines.push(line)
		edges.set(key, e)
		if (kind === 'ref') nodes.get(from)!.used = nodes.get(to)!.used = true
	}

	const selfTitle = extTitle('', doc)
	put({ id: SELF, kind: 'self', group: '', label: selfTitle, title: selfTitle, state: 'ok' }).used = true
	const extDoc = (alias: string, state: RefNodeState) => {
		const target = doc.ext?.[alias]
		const title = isExtDoc(target) ? extTitle(alias, target) : alias
		const n = put({ id: docNode(alias), kind: 'doc', group: alias, label: title, title, state })
		if (state !== 'ok' && n.state === 'ok') n.state = state
		return n
	}
	for (const alias of Object.keys(doc.links ?? {})) {
		const target = doc.ext?.[alias]
		extDoc(alias, !target || isExtDoc(target) || target.pending ? 'ok' : 'unavailable')
	}
	const own = (a: Article) => {
		put({
			id: nodeOf(a),
			kind: 'article',
			group: '',
			label: a.label,
			title: articleTitle(a, doc),
			state: a.deleted ? 'deleted' : 'ok',
			line: a.line,
		})
		link(nodeOf(a), SELF, 'part', false)
		return nodeOf(a)
	}

	for (const h of hits) {
		const from = h.from.article ? own(h.from.article) : SELF
		let to: string
		if (!h.alias) {
			if (h.article) to = own(h.article)
			else {
				to = `miss:${h.id ?? h.name}`
				put({ id: to, kind: 'article', group: '', label: `[[${h.name}]]`, title: '', state: 'missing' })
			}
		} else if (h.status === 'missingDoc') {
			to = extDoc(h.alias, 'missing').id
		} else if (h.status === 'unavailable' || h.status === 'pending') {
			to = extDoc(h.alias, h.status === 'pending' ? 'ok' : 'unavailable').id
		} else if (h.status === 'doc' || !h.id) {
			to = extDoc(h.alias, 'ok').id
		} else {
			extDoc(h.alias, 'ok').used = true
			const target = h.target
			to = h.article ? `ext:${h.alias}#${h.article.line}` : `ext:${h.alias}#?${h.id}`
			put({
				id: to,
				kind: 'ext',
				group: h.alias,
				label: h.article ? h.article.label : h.id,
				title: h.article && target ? articleTitle(h.article, target) : '',
				state: h.article ? (h.article.deleted ? 'deleted' : 'ok') : 'missing',
			})
			link(to, docNode(h.alias), 'part', false)
		}
		link(from, to, 'ref', !refOk(h.status) && h.status !== 'pending', h.line)
	}
	return { nodes: [...nodes.values()], edges: [...edges.values()], refs: hits.length }
}
