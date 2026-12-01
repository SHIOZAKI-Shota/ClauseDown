import fs from 'node:fs'
import git from './igit'
import type { CommitObject } from 'isomorphic-git'
import type { CommitInfo } from '../shared/api'
import { hasHead, hasRemote, ORIGIN, RECORDS_BRANCH, tryResolve } from './git-base'
import { branchLabel, branchOid, mainBranch } from './git-branches'
import { readCommitCached, tagMap, treeOf } from './git-objects'
import { remember } from './memo'

async function blobAt(dir: string, commit: string, path: string): Promise<string | null> {
	try {
		let tree = (await readCommitCached(dir, commit)).tree
		const parts = path.split('/')
		for (let i = 0; i < parts.length; i++) {
			const e = (await treeOf(dir, tree)).get(parts[i])
			if (!e) return null
			if (i === parts.length - 1) return e.type === 'blob' ? e.oid : null
			if (e.type !== 'tree') return null
			tree = e.oid
		}
		return null
	} catch (e) {
		if ((e as { code?: string })?.code === 'NotFoundError') return null
		console.error('[git] 版の中のファイルを読めませんでした', commit, path, e)
		throw e
	}
}

function topoSort(list: CommitInfo[]): CommitInfo[] {
	const byOid = new Map(list.map((c) => [c.oid, c]))
	const children = new Map<string, number>(list.map((c) => [c.oid, 0]))
	for (const c of list) for (const p of c.parents) if (byOid.has(p)) children.set(p, children.get(p)! + 1)
	const ready = list.filter((c) => children.get(c.oid) === 0)
	const out: CommitInfo[] = []
	while (ready.length) {
		ready.sort((a, b) => b.timestamp - a.timestamp)
		const c = ready.shift()!
		out.push(c)
		for (const p of c.parents) {
			if (!byOid.has(p)) continue
			const n = children.get(p)! - 1
			children.set(p, n)
			if (n === 0) ready.push(byOid.get(p)!)
		}
	}
	return out
}

export function shownParentsOf(parentsOf: (oid: string) => readonly string[], shown: ReadonlySet<string>): (oid: string) => string[] {
	const reach = new Map<string, string[]>()
	const collect = (parents: readonly string[]): string[] => {
		const out: string[] = []
		for (const p of parents) for (const s of shown.has(p) ? [p] : through(p)) if (!out.includes(s)) out.push(s)
		return out
	}
	const through = (start: string): string[] => {
		const stack = [start]
		while (stack.length) {
			const oid = stack[stack.length - 1]
			if (reach.has(oid)) {
				stack.pop()
				continue
			}
			const pending = parentsOf(oid).filter((p) => !shown.has(p) && !reach.has(p))
			if (pending.length) stack.push(...pending)
			else {
				reach.set(oid, collect(parentsOf(oid)))
				stack.pop()
			}
		}
		return reach.get(start)!
	}
	return (oid) => collect(parentsOf(oid))
}

const MAX_LOG = 3000

type Graph = Map<string, CommitObject>
type Tip = { name: string; oid: string }

async function collectTips(dir: string, main: string, all: boolean): Promise<Tip[]> {
	const tips: { name: string; ref: string }[] = [{ name: (await git.currentBranch({ fs, dir })) ?? main, ref: 'HEAD' }]
	if (all) {
		for (const b of await git.listBranches({ fs, dir })) {
			if (b !== RECORDS_BRANCH) tips.push({ name: b, ref: `refs/heads/${b}` })
		}
		if (await hasRemote(dir)) {
			for (const b of await git.listBranches({ fs, dir, remote: ORIGIN })) {
				if (b !== 'HEAD' && b !== RECORDS_BRANCH) tips.push({ name: b, ref: `refs/remotes/origin/${b}` })
			}
		}
	}
	const resolved = await Promise.all(tips.map(async (tip) => ({ name: tip.name, oid: await tryResolve(dir, tip.ref) })))
	return resolved.filter((t): t is Tip => !!t.oid)
}

async function walkGraph(dir: string, starts: string[]): Promise<Graph> {
	const graph: Graph = new Map()
	let frontier = [...new Set(starts)]
	while (frontier.length && graph.size < MAX_LOG) {
		const batch = [...new Set(frontier.filter((o) => !graph.has(o)))].slice(0, MAX_LOG - graph.size)
		const read = await Promise.all(batch.map((oid) => readCommitCached(dir, oid).catch(() => null)))
		frontier = []
		batch.forEach((oid, i) => {
			const commit = read[i]
			if (!commit) return
			graph.set(oid, commit)
			for (const p of commit.parent) if (!graph.has(p)) frontier.push(p)
		})
	}
	return graph
}

const graphs = new Map<string, Promise<Graph>>()
const showns = new Map<string, Promise<Set<string>>>()

function cachedGraph(dir: string, starts: string[]): Promise<Graph> {
	const key = `${dir}\0${starts.join(',')}`
	const hit = graphs.get(key)
	if (hit) return hit
	const p = walkGraph(dir, starts)
	p.catch(() => graphs.delete(key))
	return remember(graphs, key, p, 4)
}

function cachedShown(dir: string, graph: Graph, starts: string[], path?: string): Promise<Set<string>> {
	if (!path) return Promise.resolve(new Set(graph.keys()))
	const key = `${dir}\0${starts.join(',')}\0${path}`
	const hit = showns.get(key)
	if (hit) return hit
	const p = shownCommits(dir, graph, path)
	p.catch(() => showns.delete(key))
	return remember(showns, key, p, 16)
}

async function shownCommits(dir: string, graph: Graph, path?: string): Promise<Set<string>> {
	if (!path) return new Set(graph.keys())
	const blobOf = (commit: string) => blobAt(dir, commit, path)
	const entries = [...graph]
	const changed = await Promise.all(
		entries.map(async ([oid, commit]) => {
			const first = commit.parent[0]
			const [mine, before] = await Promise.all([blobOf(oid), first && graph.has(first) ? blobOf(first) : null])
			return mine !== before
		}),
	)
	return new Set(entries.filter((_, i) => changed[i]).map(([oid]) => oid))
}

function firstParentWalk(graph: Graph, shown: Set<string>) {
	const nearestShown = (oid: string): string | null => {
		let cur: string | undefined = oid
		while (cur && graph.has(cur)) {
			if (shown.has(cur)) return cur
			cur = graph.get(cur)!.parent[0]
		}
		return null
	}
	const lineOf = (oid: string | null): Set<string> => {
		const out = new Set<string>()
		let cur: string | undefined = oid ?? undefined
		while (cur && graph.has(cur)) {
			if (shown.has(cur)) out.add(cur)
			cur = graph.get(cur)!.parent[0]
		}
		return out
	}
	return { nearestShown, lineOf }
}

export async function log(dir: string, path?: string, all = false): Promise<CommitInfo[]> {
	if (!(await hasHead(dir))) return []
	const main = await mainBranch(dir)
	const tags = await tagMap(dir)
	const tips = await collectTips(dir, main, all)
	const starts = tips.map((t) => t.oid)
	const graph = await cachedGraph(dir, starts)
	const shown = await cachedShown(dir, graph, starts, path)
	const { nearestShown, lineOf } = firstParentWalk(graph, shown)

	const headOid = await tryResolve(dir, 'HEAD')
	const mainOid = await branchOid(dir, main).catch(() => null)
	const currentLine = lineOf(headOid)
	const mainLine = lineOf(mainOid)
	const tipOf = new Map<string, string[]>()
	for (const t of tips) {
		const at = nearestShown(t.oid)
		if (!at) continue
		if (path && t.name !== main && mainLine.has(at)) continue
		tipOf.set(at, [...new Set([...(tipOf.get(at) ?? []), branchLabel(t.name, main)])])
	}
	const headShown = headOid ? nearestShown(headOid) : null
	const linesOf = new Map<string, string[]>()
	for (const t of tips) {
		if (t.name === RECORDS_BRANCH) continue
		for (const oid of lineOf(t.oid)) {
			const names = linesOf.get(oid) ?? []
			if (!names.includes(t.name)) names.push(t.name)
			linesOf.set(oid, names)
		}
	}

	const shownParents = shownParentsOf((oid) => graph.get(oid)?.parent ?? [], shown)
	const list: CommitInfo[] = [...shown]
		.filter((oid) => graph.has(oid))
		.map((oid) => {
			const c = graph.get(oid)!
			return {
				oid,
				parents: path ? shownParents(oid) : c.parent,
				message: c.message.trim(),
				author: c.author.name,
				timestamp: c.author.timestamp,
				tags: tags.get(oid) ?? [],
				branches: tipOf.get(oid) ?? [],
				head: oid === headShown,
				onCurrent: currentLine.has(oid),
				onMain: mainLine.has(oid),
				lines: linesOf.get(oid) ?? [],
			}
		})
	return topoSort(list)
}

type LastChange = { oid: string; message: string; author: string; timestamp: number } | null
const lastChanges = new Map<string, Promise<LastChange>>()

export async function lastChange(dir: string, path: string): Promise<LastChange> {
	const head = await tryResolve(dir, 'HEAD')
	const key = `${dir}\0${head}\0${path}`
	const hit = lastChanges.get(key)
	if (hit) return hit
	const p = findLastChange(dir, head, path)
	p.catch(() => lastChanges.delete(key))
	return remember(lastChanges, key, p, 64)
}

async function findLastChange(dir: string, head: string | null, path: string): Promise<LastChange> {
	let oid = head
	for (let i = 0; oid && i < 2000; i++) {
		const commit = await readCommitCached(dir, oid)
		const parent = commit.parent[0]
		const mine = await blobAt(dir, oid, path)
		if (mine === null) return null
		if (!parent || (await blobAt(dir, parent, path)) !== mine) {
			return { oid, message: commit.message, author: commit.author.name, timestamp: commit.author.timestamp }
		}
		oid = parent
	}
	return null
}

export async function readAt(dir: string, oid: string, path: string): Promise<string | null> {
	try {
		if (oid === 'HEAD') oid = await git.resolveRef({ fs, dir, ref: 'HEAD' })
		const { blob } = await git.readBlob({ fs, dir, oid, filepath: path })
		return new TextDecoder().decode(blob)
	} catch {
		return null
	}
}
