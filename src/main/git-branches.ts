import { remember } from './memo'
import fs from 'node:fs'
import { t } from '../shared/i18n'
import git from './igit'
import http from 'isomorphic-git/http/node'
import type { BranchInfo } from '../shared/api'
import { author, explain, hasHead, hasRemote, onAuth, ORIGIN, RECORDS_BRANCH, tryResolve } from './git-base'
import { signOpts } from './signing'
import { memoOf, readCommitCached } from './git-objects'
import { requireClean } from './git-status'

const DRAFT_PREFIX = '案/'

export async function mainBranch(dir: string): Promise<string> {
	const locals = await git.listBranches({ fs, dir })
	if (locals.includes('main')) return 'main'
	if (locals.includes('master')) return 'master'
	const remotes = (await hasRemote(dir)) ? await git.listBranches({ fs, dir, remote: ORIGIN }) : []
	if (remotes.includes('master') && !remotes.includes('main')) return 'master'
	return 'main'
}

export async function branchName(dir: string) {
	return (await git.currentBranch({ fs, dir })) ?? (await mainBranch(dir))
}

export function branchLabel(name: string, main: string) {
	if (name === main) return t().notify.mainLabel
	return name.startsWith(DRAFT_PREFIX) ? name.slice(DRAFT_PREFIX.length) : name
}

export function draftRef(label: string): string {
	const slug = label
		.trim()
		.replace(/[\s~^:?*[\]\\/]+/g, '-')
		.replace(/\.{2,}/g, '.')
		.replace(/@\{/g, '-')
		.replace(/^[-.]+|[-.]+$/g, '')
		.replace(/\.lock$/i, '-lock')
	if (!slug) throw new Error(t().errors.git.draftName)
	return DRAFT_PREFIX + slug
}

export async function branchOid(dir: string, name: string): Promise<string> {
	const oid = (await tryResolve(dir, `refs/heads/${name}`)) ?? (await tryResolve(dir, `refs/remotes/origin/${name}`))
	if (!oid) throw new Error(t().errors.git.draftNotFound(name))
	return oid
}

export async function mergeBase(dir: string, a: string, b: string) {
	return (await git.findMergeBase({ fs, dir, oids: [a, b] }))[0] as string | undefined
}

const tryParents = (dir: string, oid: string) =>
	readCommitCached(dir, oid).then(
		(c) => c.parent,
		() => null,
	)
const parentsOf = async (dir: string, oid: string) => (await tryParents(dir, oid)) ?? []

export async function ancestors(dir: string, oid: string): Promise<Set<string>> {
	const memo = memoOf(dir).ancestors
	const hit = memo.get(oid)
	if (hit) return hit
	const seen = new Set<string>()
	const stack = [oid]
	let complete = true
	while (stack.length) {
		const o = stack.pop()!
		if (seen.has(o)) continue
		seen.add(o)
		const ps = await tryParents(dir, o)
		if (ps) stack.push(...ps)
		else complete = false
	}
	return complete ? remember(memo, oid, seen, 8) : seen
}

async function onlyIn(dir: string, a: string, b: string, bAnc: Set<string>) {
	const seen = new Set<string>()
	const stack = [a]
	let reaches = false
	while (stack.length && seen.size < 500) {
		const o = stack.pop()!
		if (o === b) reaches = true
		if (seen.has(o) || bAnc.has(o)) continue
		seen.add(o)
		stack.push(...(await parentsOf(dir, o)))
	}
	return { count: seen.size, reaches }
}

export async function countOnlyIn(dir: string, a: string, b: string | null): Promise<number> {
	if (!b) return (await onlyIn(dir, a, '', new Set())).count
	return (await onlyIn(dir, a, b, await ancestors(dir, b))).count
}

export async function currentLabel(dir: string): Promise<string> {
	const cur = await git.currentBranch({ fs, dir })
	return cur ? branchLabel(cur, await mainBranch(dir)) : t().notify.mainLabel
}

export async function listBranches(dir: string): Promise<BranchInfo[]> {
	if (!(await hasHead(dir))) return []
	const main = await mainBranch(dir)
	const current = await git.currentBranch({ fs, dir })
	const locals = (await git.listBranches({ fs, dir })).filter((b) => b !== RECORDS_BRANCH)
	const remotes = (await hasRemote(dir)) ? (await git.listBranches({ fs, dir, remote: ORIGIN })).filter((b) => b !== 'HEAD' && b !== RECORDS_BRANCH) : []
	const mainOid = (await tryResolve(dir, `refs/heads/${main}`)) ?? (await tryResolve(dir, `refs/remotes/origin/${main}`))
	const names = [...new Set([...locals, ...remotes])]
	const oids = await Promise.all(names.map((name) => branchOid(dir, name)))
	const memo = memoOf(dir)
	const key = JSON.stringify([main, current, mainOid, locals, remotes, oids])
	if (memo.branches?.key === key) return memo.branches.list.map((b) => ({ ...b }))
	const mainAnc = mainOid ? await ancestors(dir, mainOid) : new Set<string>()
	const out = await Promise.all(
		names.map(async (name, i): Promise<BranchInfo> => {
			const oid = oids[i]
			const commit = await readCommitCached(dir, oid)
			const isMain = name === main
			let changes = 0
			let mainMoved = false
			if (!isMain && mainOid) {
				const r = await onlyIn(dir, oid, mainOid, mainAnc)
				changes = r.count
				mainMoved = !r.reaches
			}
			return {
				name,
				label: branchLabel(name, main),
				isMain,
				current: name === current,
				local: locals.includes(name),
				remote: remotes.includes(name),
				oid,
				timestamp: commit.author.timestamp,
				author: commit.author.name,
				changes,
				mainMoved,
			}
		}),
	)
	out.sort((a, b) => (a.isMain ? -1 : b.isMain ? 1 : b.timestamp - a.timestamp))
	memo.branches = { key, list: out }
	return out.map((b) => ({ ...b }))
}

export async function createBranch(dir: string, label: string, from?: string): Promise<string> {
	const name = draftRef(label)
	if (!(await hasHead(dir))) {
		const tree = await git.writeTree({ fs, dir, tree: [] })
		await git.commit({ fs, dir, message: t().notify.commits.createRepo, author: await author(dir), tree, parent: [], ...(await signOpts(dir, 'commit')) })
	}
	const exists = (await tryResolve(dir, `refs/heads/${name}`)) || (await tryResolve(dir, `refs/remotes/origin/${name}`))
	if (exists) throw new Error(t().errors.git.draftExists(branchLabel(name, '')))
	const current = await git.currentBranch({ fs, dir })
	if (!from || from === current) {
		await git.branch({ fs, dir, ref: name, checkout: true })
		return name
	}
	await requireClean(dir, t().errors.git.actions.draftFromDraft)
	await git.branch({ fs, dir, ref: name, object: await branchOid(dir, from) })
	await git.checkout({ fs, dir, ref: name })
	return name
}

export async function switchBranch(dir: string, name: string): Promise<void> {
	if ((await git.currentBranch({ fs, dir })) === name) return
	await requireClean(dir, t().errors.git.actions.switch)
	const local = await tryResolve(dir, `refs/heads/${name}`)
	if (!local) await git.branch({ fs, dir, ref: name, object: await branchOid(dir, name) })
	await git.checkout({ fs, dir, ref: name, force: true })
}

export async function deleteBranch(dir: string, name: string): Promise<void> {
	const main = await mainBranch(dir)
	if (name === main) throw new Error(t().errors.git.deleteMain)
	if ((await git.currentBranch({ fs, dir })) === name) {
		await requireClean(dir, t().errors.git.actions.deleteDraft)
		await git.checkout({ fs, dir, ref: main, force: true })
	}
	if (await tryResolve(dir, `refs/remotes/origin/${name}`)) {
		if (!(await tryResolve(dir, `refs/heads/${name}`))) {
			await git.branch({ fs, dir, ref: name, object: await branchOid(dir, name) })
		}
		try {
			await git.push({ fs, http, dir, remote: ORIGIN, ref: name, delete: true, onAuth })
		} catch (e) {
			throw new Error(t().errors.git.remoteDeleteFailed(explain(e)))
		}
		await git.deleteRef({ fs, dir, ref: `refs/remotes/origin/${name}` }).catch(() => {})
	}
	if (await tryResolve(dir, `refs/heads/${name}`)) await git.deleteBranch({ fs, dir, ref: name })
}
