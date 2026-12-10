import fs, { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { imageExt } from '../shared/images'
import { t } from '../shared/i18n'
import git from './igit'
import { hasHead, tryResolve } from './git-base'
import { isMdPath, NORMS_EXT } from '../shared/doc-path'
import { commitTree, type TreeChanges } from './git-objects'
import { safeJoin, walkMd } from './git-paths'
import { shared } from './memo'
import { repoGeneration } from './repo-lock'

async function sameIgnoringEol(dir: string, head: string, filepath: string): Promise<boolean> {
	const stored = await git.readBlob({ fs, dir, oid: head, filepath }).then(
		(r) => r.blob,
		() => null,
	)
	const work = await fsp.readFile(safeJoin(dir, filepath)).catch(() => null)
	if (!stored || !work) return false
	if (stored.includes(0) || work.includes(0)) return false
	const norm = (b: Uint8Array) => Buffer.from(b).toString('utf8').replace(/\r\n/g, '\n')
	return norm(stored) === norm(work)
}

const versioned = (path: string, head: number) => head === 1 || isMdPath(path) || path.endsWith(NORMS_EXT) || imageExt(path) !== null

export async function realStatus(dir: string) {
	const [matrix, head] = await Promise.all([git.statusMatrix({ fs, dir }), tryResolve(dir, 'HEAD')])
	const rows = matrix.filter(([p, h, work, stage]) => !(h === 1 && work === 1 && stage === 1) && versioned(p, h))
	const sameEol = await Promise.all(rows.map(async ([p, h, work]) => (head && h === 1 && work === 2 ? sameIgnoringEol(dir, head, p) : false)))
	return rows.filter((_, i) => !sameEol[i])
}

const changing = new Map<string, Promise<Set<string>>>()

export function changedPaths(dir: string): Promise<Set<string>> {
	return shared(changing, `${repoGeneration(dir)}\0${dir}`, async () => {
		if (!(await hasHead(dir))) return new Set(await walkMd(dir))
		return new Set((await realStatus(dir)).filter(([, head, work]) => !(head === 1 && work === 1)).map(([p]) => p))
	})
}

export async function requireClean(dir: string, action: string) {
	if ((await changedPaths(dir)).size > 0) {
		throw new Error(t().errors.git.unsaved(action))
	}
}

async function stagePaths(dir: string, paths: string[]) {
	for (const filepath of paths) {
		if (fs.existsSync(join(dir, filepath))) await git.add({ fs, dir, filepath })
		else await git.remove({ fs, dir, filepath }).catch(() => {})
	}
}

export async function commitPaths(dir: string, paths: string[], message: string): Promise<string | null> {
	const autocrlf = String(await git.getConfig({ fs, dir, path: 'core.autocrlf' }).catch(() => null)) === 'true'
	const changes: TreeChanges = new Map()
	for (const p of paths) {
		let data: Uint8Array | null = await fsp.readFile(safeJoin(dir, p)).catch((e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? null : Promise.reject(e)))
		if (data && autocrlf) {
			try {
				data = new TextEncoder().encode(new TextDecoder('utf8', { fatal: true }).decode(data).replace(/\r\n/g, '\n'))
			} catch {}
		}
		changes.set(p, data ? await git.writeBlob({ fs, dir, blob: data }) : null)
	}
	const head = await tryResolve(dir, 'HEAD')
	const oid = await commitTree(dir, head, changes, message, head ? [head] : [])
	if (oid) await stagePaths(dir, paths)
	return oid
}

export async function commitFile(dir: string, filepath: string, message: string): Promise<boolean> {
	return (await commitPaths(dir, [filepath], message)) !== null
}
