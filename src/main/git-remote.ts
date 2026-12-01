import { EFFECTIVE_PREFIX } from '../shared/tag-path'
import fs, { promises as fsp } from 'node:fs'
import { t } from '../shared/i18n'
import git, { dropCache } from './igit'
import http from 'isomorphic-git/http/node'
import type { SyncState } from '../shared/api'
import { author, explain, normalizeRemoteUrl, hasHead, hasRemote, onAuth, ORIGIN, RECORDS_BRANCH, remoteUrl, repoPrivateFile, tryResolve } from './git-base'
import { pushRecords } from './records'
import { writeAtomic } from './atomic'
import { branchName, countOnlyIn, mainBranch } from './git-branches'
import { analyze } from './git-merge'
import { changedPaths } from './git-status'

export const pendingFile = (dir: string) => repoPrivateFile(dir, 'pendingTags')

export async function addPendingTag(dir: string, ref: string) {
	await addLine(pendingFile(dir), ref)
}

async function readLines(file: string): Promise<string[]> {
	try {
		return [...new Set((await fsp.readFile(file, 'utf8')).split('\n').filter(Boolean))]
	} catch {
		return []
	}
}

export const writeLines = (file: string, lines: string[]) => writeAtomic(file, lines.map((l) => `${l}\n`).join(''))

export async function addLine(file: string, line: string) {
	const cur = await readLines(file)
	if (!cur.includes(line)) await writeLines(file, [...cur, line])
}
export const pendingTags = (dir: string) => readLines(pendingFile(dir))

export const untagFile = (dir: string) => repoPrivateFile(dir, 'pendingUntags')
export const pendingUntags = (dir: string) => readLines(untagFile(dir))

async function pushUntags(dir: string) {
	const list = await pendingUntags(dir)
	if (!list.length) return
	for (const tag of list) await git.push({ fs, http, dir, remote: ORIGIN, ref: `refs/tags/${tag}`, delete: true, onAuth }).catch(() => {})
	await fsp.rm(untagFile(dir), { force: true })
}

async function pruneEffectiveTags(dir: string) {
	const url = await remoteUrl(dir)
	if (!url) return
	const refs = await git.listServerRefs({ http, url, onAuth, prefix: 'refs/tags/' })
	const remote = new Set(refs.map((r) => r.ref.replace(/^refs\/tags\//, '').replace(/\^\{\}$/, '')))
	const keep = new Set(await pendingTags(dir))
	for (const tag of await git.listTags({ fs, dir })) {
		if (!tag.startsWith(EFFECTIVE_PREFIX) || remote.has(tag) || keep.has(tag)) continue
		await git.deleteRef({ fs, dir, ref: `refs/tags/${tag}` }).catch(() => {})
	}
}

async function fastForwardOthers(dir: string, current: string) {
	for (const b of await git.listBranches({ fs, dir })) {
		if (b === current) continue
		const local = await tryResolve(dir, `refs/heads/${b}`)
		const remote = await tryResolve(dir, `refs/remotes/origin/${b}`)
		if (!local || !remote || local === remote) continue
		if (await git.isDescendent({ fs, dir, oid: remote, ancestor: local, depth: -1 })) {
			await git.writeRef({ fs, dir, ref: `refs/heads/${b}`, value: remote, force: true })
		}
	}
}

async function fetchAndTidy(dir: string, branch: string) {
	await git.fetch({ fs, http, dir, remote: ORIGIN, singleBranch: false, onAuth, tags: true, prune: true })
	dropCache(dir)
	await pruneEffectiveTags(dir).catch(() => {})
	for (const tag of await pendingUntags(dir)) await git.deleteRef({ fs, dir, ref: `refs/tags/${tag}` }).catch(() => {})
	await fastForwardOthers(dir, branch)
}

async function checkoutAt(dir: string, branch: string, oid: string) {
	await git.branch({ fs, dir, ref: branch, object: oid, force: true, checkout: false })
	await git.checkout({ fs, dir, ref: branch, force: true })
}

async function reconcile(dir: string, branch: string, local: string | null, remote: string | null, dirty: boolean): Promise<SyncState> {
	if (!remote) {
		if (!local) return { state: 'upToDate' }
		const base = await tryResolve(dir, `refs/remotes/origin/${await mainBranch(dir)}`)
		return { state: 'ahead', count: await countOnlyIn(dir, local, base === local ? null : base) }
	}
	if (!local) {
		if (dirty) return { state: 'dirty' }
		await checkoutAt(dir, branch, remote)
		return { state: 'behind' }
	}
	if (local === remote) {
		const waiting = (await pendingTags(dir)).length + (await pendingUntags(dir)).length
		return waiting ? { state: 'ahead', count: 0 } : { state: 'upToDate' }
	}
	if (await git.isDescendent({ fs, dir, oid: local, ancestor: remote, depth: -1 })) {
		return { state: 'ahead', count: await countOnlyIn(dir, local, remote) }
	}
	if (dirty) return { state: 'dirty' }
	if (await git.isDescendent({ fs, dir, oid: remote, ancestor: local, depth: -1 })) {
		await git.merge({ fs, dir, ours: branch, theirs: remote, fastForwardOnly: true, author: await author(dir) })
		await git.checkout({ fs, dir, ref: branch, force: true })
		return { state: 'behind' }
	}
	const a = await analyze(dir, local, remote)
	return { state: 'diverged', conflicts: a.conflicts, autoMerged: [...a.autoMerged.keys()], theirs: remote }
}

export async function sync(dir: string): Promise<SyncState> {
	try {
		if (!(await hasRemote(dir))) return { state: 'local' }
		const branch = await branchName(dir)
		const local = await tryResolve(dir, branch)
		await fetchAndTidy(dir, branch)
		const dirty = (await changedPaths(dir)).size > 0
		const remote = await tryResolve(dir, `refs/remotes/origin/${branch}`)
		return await reconcile(dir, branch, local, remote, dirty)
	} catch (e) {
		return { state: 'error', message: explain(e) }
	}
}

export async function pushRef(dir: string, ref: string, force = false) {
	const res = await git.push({ fs, http, dir, remote: ORIGIN, ref, onAuth, force })
	if (!res.ok) throw Object.assign(new Error('rejected'), { code: 'PushRejectedError' })
}

export async function push(dir: string): Promise<SyncState> {
	try {
		if (!(await hasRemote(dir))) return { state: 'local' }
		await pushRef(dir, await branchName(dir))
		const failed: { tag: string; error: unknown }[] = []
		for (const tag of await pendingTags(dir)) {
			await pushRef(dir, `refs/tags/${tag}`, tag.startsWith(EFFECTIVE_PREFIX)).catch((error) => failed.push({ tag, error }))
		}
		if (failed.length)
			await writeLines(
				pendingFile(dir),
				failed.map((f) => f.tag),
			)
		else await fsp.rm(pendingFile(dir), { force: true })
		await pushUntags(dir)
		await pushRecords(dir)
		if (failed.length) {
			const { tag, error } = failed[0]
			const why = (error as { code?: string })?.code === 'PushRejectedError' ? t().errors.git.tagReplaceRejected : explain(error)
			return { state: 'error', message: t().errors.git.tagPushFailed(tag, why) }
		}
		return { state: 'upToDate' }
	} catch (e) {
		return { state: 'error', message: explain(e) }
	}
}

export async function pushEverything(dir: string): Promise<void> {
	const main = await mainBranch(dir)
	const rank = (b: string) => (b === main ? 0 : b === RECORDS_BRANCH ? 2 : 1)
	const branches = (await git.listBranches({ fs, dir })).sort((a, b) => rank(a) - rank(b))
	for (const b of branches) await pushRef(dir, b)
	for (const t of await git.listTags({ fs, dir })) await pushRef(dir, `refs/tags/${t}`)
}

export async function publishRepo(dir: string, rawUrl: string): Promise<string> {
	const url = await normalizeRemoteUrl(rawUrl)
	if (await hasRemote(dir)) throw new Error(t().errors.git.hasRemote)
	if (!(await hasHead(dir))) throw new Error(t().errors.git.noVersions)

	let refs: { ref: string; oid: string }[]
	try {
		refs = await git.listServerRefs({ http, url, onAuth, forPush: true })
	} catch (e) {
		throw new Error(explain(e))
	}
	for (const r of refs.filter((r) => r.ref.startsWith('refs/'))) {
		if ((await tryResolve(dir, r.ref)) !== r.oid) {
			throw new Error(t().errors.git.remoteNotEmpty)
		}
	}

	await git.addRemote({ fs, dir, remote: ORIGIN, url })
	try {
		await pushEverything(dir)
		await fsp.rm(pendingFile(dir), { force: true })
		await git.fetch({ fs, http, dir, remote: ORIGIN, singleBranch: false, onAuth, tags: true })
	} catch (e) {
		await git.deleteRemote({ fs, dir, remote: ORIGIN }).catch(() => {})
		throw new Error(explain(e))
	}
	return url
}

export async function changeRemote(dir: string, rawUrl: string): Promise<string> {
	const url = await normalizeRemoteUrl(rawUrl)
	const before = await remoteUrl(dir)
	if (!before) return publishRepo(dir, url)
	if (before === url) return url

	let refs: { ref: string; oid: string }[]
	try {
		refs = (await git.listServerRefs({ http, url, onAuth, forPush: true })).filter((r) => r.ref.startsWith('refs/heads/'))
	} catch (e) {
		throw new Error(explain(e))
	}
	if (refs.length) {
		const known = await Promise.all(
			refs.map((r) =>
				git.readCommit({ fs, dir, oid: r.oid }).then(
					() => true,
					() => false,
				),
			),
		)
		if (!known.some(Boolean)) throw new Error(t().errors.git.unrelatedHistory)
	}

	await git.setConfig({ fs, dir, path: 'remote.origin.url', value: url })
	try {
		if (!refs.length) await pushEverything(dir)
		await git.fetch({ fs, http, dir, remote: ORIGIN, singleBranch: false, onAuth, tags: true })
	} catch (e) {
		await git.setConfig({ fs, dir, path: 'remote.origin.url', value: before })
		throw new Error(explain(e))
	}
	return url
}

export async function disconnectRemote(dir: string): Promise<void> {
	if (!(await hasRemote(dir))) return
	for (const b of await git.listBranches({ fs, dir, remote: ORIGIN })) {
		await git.deleteRef({ fs, dir, ref: `refs/remotes/origin/${b}` }).catch(() => {})
	}
	await git.deleteRemote({ fs, dir, remote: ORIGIN })
	await fsp.rm(pendingFile(dir), { force: true })
}
