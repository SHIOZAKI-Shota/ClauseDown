import { remember } from './memo'
import fs, { promises as fsp } from 'node:fs'
import { dirname } from 'node:path'
import { t } from '../shared/i18n'
import git, { TREE } from './igit'
import type { ConflictChoice, Conflict, MergeInput, MergePreview, SyncState } from '../shared/api'
import { explain } from './git-base'
import { autoMerge } from '../shared/merge3'
import { writeAtomic } from './atomic'
import { isMdPath } from '../shared/doc-path'
import { branchName, branchOid, deleteBranch, mergeBase, switchBranch } from './git-branches'
import { tagEffective } from './git-effective'
import { commitTree, memoOf, type TreeChanges } from './git-objects'
import { safeJoin } from './git-paths'
import { push } from './git-remote'
import { requireClean } from './git-status'

interface Merge3 {
	path: string
	base?: string
	ours?: string
	theirs?: string
}

async function threeWay(dir: string, base: string | undefined, ours: string, theirs: string): Promise<Merge3[]> {
	const out: Merge3[] = []
	await git.walk({
		fs,
		dir,
		trees: [TREE({ ref: base ?? ours }), TREE({ ref: ours }), TREE({ ref: theirs })],
		map: async (filepath, entries) => {
			if (filepath === '.') return true
			const [b, o, t] = entries
			const types = await Promise.all([o, t, base ? b : null].map(async (e) => e?.type()))
			const [oo, to, bo] = await Promise.all([o?.oid(), t?.oid(), base ? b?.oid() : undefined])
			if (oo !== undefined && oo === to && types[0] === types[1]) return null
			if (base && bo !== undefined && bo === to && types[1] === types[2]) return null
			if (types.includes('tree')) return true
			const blob = (type: string | undefined, oid: string | undefined) => (type === 'blob' ? oid : undefined)
			out.push({ path: filepath, base: base ? blob(types[2], bo) : undefined, ours: blob(types[0], oo), theirs: blob(types[1], to) })
			return true
		},
	})
	return out
}

async function blobText(dir: string, oid?: string) {
	if (!oid) return ''
	return new TextDecoder().decode((await git.readBlob({ fs, dir, oid })).blob)
}

const bothChanged = (f: Merge3) => !(f.ours === f.theirs || f.ours === f.base || f.theirs === f.base)

export interface Analysis {
	base: string | undefined
	files: Merge3[]
	conflicts: Conflict[]
	autoMerged: Map<string, string>
}

export async function analyze(dir: string, ours: string, theirs: string): Promise<Analysis> {
	const memo = memoOf(dir).analyzed
	const key = `${ours}|${theirs}`
	const hit = memo.get(key)
	if (hit) return hit
	const base = await mergeBase(dir, ours, theirs)
	const files = await threeWay(dir, base, ours, theirs)
	const read = await Promise.all(
		files.filter(bothChanged).map(async (f) => {
			const [b, o, t] = await Promise.all([blobText(dir, f.base), blobText(dir, f.ours), blobText(dir, f.theirs)])
			const c: Conflict = { path: f.path, base: b, ours: o, theirs: t, oursDeleted: !f.ours, theirsDeleted: !f.theirs }
			return { c, merged: f.ours && f.theirs ? autoMerge(b, o, t) : null }
		}),
	)
	const conflicts: Conflict[] = []
	const autoMerged = new Map<string, string>()
	for (const { c, merged } of read) {
		if (merged !== null) autoMerged.set(c.path, merged)
		else conflicts.push(c)
	}
	return remember(memo, key, { base, files, conflicts, autoMerged }, 8)
}

const writeText = (dir: string, text: string) => git.writeBlob({ fs, dir, blob: new TextEncoder().encode(text) })

async function planMerge(dir: string, ours: string, theirs: string, choices: Record<string, ConflictChoice>): Promise<TreeChanges> {
	const { files, autoMerged } = await analyze(dir, ours, theirs)
	const plan: TreeChanges = new Map()
	for (const f of files) {
		if (f.ours === f.theirs || f.theirs === f.base) continue
		safeJoin(dir, f.path)
		if (f.ours === f.base) {
			plan.set(f.path, f.theirs ?? null)
			continue
		}
		const choice = choices?.[f.path]
		if (choice && typeof choice === 'object') {
			if (choice.content !== null && typeof choice.content !== 'string') throw new Error(t().errors.git.badResolution(f.path))
			plan.set(f.path, choice.content === null ? null : await writeText(dir, choice.content))
		} else if (choice === 'theirs') plan.set(f.path, f.theirs ?? null)
		else if (choice === 'ours') continue
		else if (autoMerged.has(f.path)) plan.set(f.path, await writeText(dir, autoMerged.get(f.path)!))
		else throw new Error(t().errors.git.unresolved(f.path))
	}
	return plan
}

async function commitMerge(dir: string, ours: string, theirs: string, plan: TreeChanges, message: string) {
	const branch = await branchName(dir)
	if ((await git.resolveRef({ fs, dir, ref: branch })) !== ours) throw new Error(t().errors.git.movedDuringMerge)
	const oid = (await commitTree(dir, ours, plan, message, [ours, theirs]))!
	for (const [path, blob] of plan) {
		const full = safeJoin(dir, path)
		if (blob === null) {
			await fsp.rm(full, { force: true })
			await git.remove({ fs, dir, filepath: path }).catch(() => {})
		} else {
			await fsp.mkdir(dirname(full), { recursive: true })
			await writeAtomic(full, (await git.readBlob({ fs, dir, oid: blob })).blob)
			await git.add({ fs, dir, filepath: path })
		}
	}
	return { oid, changed: [...plan.keys()] }
}

export async function resolveConflicts(dir: string, theirs: string, choices: Record<string, ConflictChoice>): Promise<SyncState> {
	try {
		await requireClean(dir, t().errors.git.actions.pull)
		const ours = await git.resolveRef({ fs, dir, ref: await branchName(dir) })
		const plan = await planMerge(dir, ours, theirs, choices)
		await commitMerge(dir, ours, theirs, plan, t().notify.commits.pulledRemote)
		return push(dir)
	} catch (e) {
		return { state: 'error', message: explain(e) }
	}
}

export async function previewMerge(dir: string, from: string, into: string): Promise<MergePreview> {
	const fromOid = await branchOid(dir, from)
	const intoOid = await branchOid(dir, into)
	if ((await git.isDescendent({ fs, dir, oid: intoOid, ancestor: fromOid, depth: -1 }).catch(() => false)) || fromOid === intoOid) {
		return { upToDate: true, files: [], conflicts: [], autoMerged: [], from: fromOid }
	}
	const { files, conflicts, autoMerged } = await analyze(dir, intoOid, fromOid)
	return {
		upToDate: false,
		files: files.filter((f) => f.theirs !== f.ours && f.theirs !== f.base).map((f) => f.path),
		conflicts,
		autoMerged: [...autoMerged.keys()],
		from: fromOid,
	}
}

export async function mergeBranch(dir: string, input: MergeInput): Promise<SyncState> {
	await requireClean(dir, t().errors.git.actions.merge)
	const fromOid = await branchOid(dir, input.from)
	const intoOid = await branchOid(dir, input.into)
	const plan = await planMerge(dir, intoOid, fromOid, input.choices)
	await switchBranch(dir, input.into)
	const { oid, changed } = await commitMerge(dir, intoOid, fromOid, plan, input.message)
	if (input.effectiveDate) {
		const docs = changed.filter(isMdPath)
		await tagEffective(dir, docs.length ? docs : ['all'], input.effectiveDate, oid)
	}
	const state = await push(dir)
	if (input.deleteAfter && state.state !== 'error') await deleteBranch(dir, input.from)
	return state
}
