import { recent, remember } from './memo'
import fs from 'node:fs'
import git, { dropCache } from './igit'
import type { CommitObject, TreeEntry } from 'isomorphic-git'
import type { BranchInfo } from '../shared/api'
import { author } from './git-base'
import { repoKey } from './paths'
import { signOpts } from './signing'
import { isMdPath } from '../shared/doc-path'
import type { Analysis } from './git-merge'

interface ObjMemo {
	commits: Map<string, CommitObject>
	trees: Map<string, Map<string, TreeEntry>>
	ancestors: Map<string, Set<string>>
	branches?: { key: string; list: BranchInfo[] }
	tags?: { key: string; map: Map<string, string[]> }
	analyzed: Map<string, Analysis>
}
const MAX_OBJ = 100_000
const memos = new Map<string, ObjMemo>()
export const memoOf = (dir: string): ObjMemo =>
	recent(memos, repoKey(dir), () => ({ commits: new Map(), trees: new Map(), ancestors: new Map(), analyzed: new Map() }), 4)
export function forgetRepo(dir: string) {
	memos.delete(repoKey(dir))
	dropCache(dir)
}

export async function readCommitCached(dir: string, oid: string): Promise<CommitObject> {
	const m = memoOf(dir).commits
	return m.get(oid) ?? remember(m, oid, (await git.readCommit({ fs, dir, oid })).commit, MAX_OBJ)
}

export async function treeOf(dir: string, oid: string): Promise<Map<string, TreeEntry>> {
	const m = memoOf(dir).trees
	const hit = m.get(oid)
	if (hit) return hit
	const { tree } = await git.readTree({ fs, dir, oid })
	return remember(m, oid, new Map(tree.map((e) => [e.path, e])), 20_000)
}

export async function changedDocs(dir: string, a: string | null, b: string | null, prefix = ''): Promise<string[]> {
	if (a === b) return []
	const [ea, eb] = await Promise.all([a ? treeOf(dir, a) : new Map<string, TreeEntry>(), b ? treeOf(dir, b) : new Map<string, TreeEntry>()])
	const out: string[] = []
	for (const name of new Set([...ea.keys(), ...eb.keys()])) {
		if (name.startsWith('.')) continue
		const x = ea.get(name)
		const y = eb.get(name)
		if (x?.oid === y?.oid) continue
		const path = `${prefix}${name}`
		const sub = (e?: TreeEntry) => (e?.type === 'tree' ? e.oid : null)
		const doc = (e?: TreeEntry) => (e?.type === 'blob' && isMdPath(name) ? e.oid : null)
		if (sub(x) !== sub(y)) out.push(...(await changedDocs(dir, sub(x), sub(y), `${path}/`)))
		if (doc(x) !== doc(y)) out.push(path)
	}
	return out
}

const peeled = new Map<string, string>()
export async function peelTag(dir: string, oid: string): Promise<string> {
	const hit = peeled.get(oid)
	if (hit) return hit
	const target = await git.readTag({ fs, dir, oid }).then(
		(r) => r.tag.object,
		() => oid,
	)
	return remember(peeled, oid, target, 20_000)
}

export async function tagRefs(dir: string): Promise<{ tag: string; oid: string }[]> {
	const tags = await git.listTags({ fs, dir })
	return Promise.all(tags.map(async (tag) => ({ tag, oid: await git.resolveRef({ fs, dir, ref: `refs/tags/${tag}` }) })))
}

export async function tagMap(dir: string): Promise<Map<string, string[]>> {
	const refs = await tagRefs(dir)
	const memo = memoOf(dir)
	const key = refs.map((r) => `${r.tag}=${r.oid}`).join('\n')
	if (memo.tags?.key === key) return memo.tags.map
	const map = new Map<string, string[]>()
	for (const r of refs) {
		const oid = await peelTag(dir, r.oid)
		map.set(oid, [...(map.get(oid) ?? []), r.tag])
	}
	memo.tags = { key, map }
	return map
}

export type TreeChanges = Map<string, string | null>

async function patchTree(dir: string, treeOid: string | null, changes: TreeChanges): Promise<string | null> {
	const entries = new Map<string, TreeEntry>(treeOid ? await treeOf(dir, treeOid) : [])
	const subs = new Map<string, TreeChanges>()
	for (const [path, oid] of changes) {
		const i = path.indexOf('/')
		if (i >= 0) {
			const name = path.slice(0, i)
			subs.set(name, (subs.get(name) ?? new Map()).set(path.slice(i + 1), oid))
			continue
		}
		const cur = entries.get(path)
		if (oid === null) entries.delete(path)
		else entries.set(path, { mode: cur?.type === 'blob' ? cur.mode : '100644', path, oid, type: 'blob' })
	}
	for (const [name, list] of subs) {
		const cur = entries.get(name)
		const oid = await patchTree(dir, cur?.type === 'tree' ? cur.oid : null, list)
		if (oid) entries.set(name, { mode: '040000', path: name, oid, type: 'tree' })
		else entries.delete(name)
	}
	if (!entries.size) return null
	return git.writeTree({ fs, dir, tree: [...entries.values()] })
}

export async function commitTree(dir: string, base: string | null, changes: TreeChanges, message: string, parent: string[]) {
	const who = await author(dir)
	const baseTree = base ? (await readCommitCached(dir, base)).tree : null
	const tree = (await patchTree(dir, baseTree, changes)) ?? (await git.writeTree({ fs, dir, tree: [] }))
	if (tree === baseTree && parent.length < 2) return null
	return git.commit({ fs, dir, message, author: who, tree, parent, ...(await signOpts(dir, 'commit')) })
}
