import fs, { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { t } from '../shared/i18n'
import git from './igit'
import http from 'isomorphic-git/http/node'
import { explain, safeRemoteUrl, hasHead, onAuth } from './git-base'
import { forgetRepo } from './git-objects'
import { ensureEmptyDir } from './git-paths'

export async function cloneRepo(url: string, dir: string): Promise<void> {
	if (!safeRemoteUrl(url)) throw new Error(t().errors.git.httpsOnly)
	await ensureEmptyDir(dir)
	const created = !fs.existsSync(dir)
	await fsp.mkdir(dir, { recursive: true })
	try {
		await git.clone({ fs, http, dir, url, onAuth, singleBranch: false })
	} catch (e) {
		forgetRepo(dir)
		if (created) await fsp.rm(dir, { recursive: true, force: true })
		else for (const name of await fsp.readdir(dir).catch(() => [])) await fsp.rm(join(dir, name), { recursive: true, force: true })
		throw new Error(explain(e))
	}
	if (!(await hasHead(dir))) await fsp.writeFile(join(dir, '.git', 'HEAD'), 'ref: refs/heads/main\n')
}

export async function initRepo(dir: string): Promise<void> {
	await ensureEmptyDir(dir)
	await fsp.mkdir(dir, { recursive: true })
	await git.init({ fs, dir, defaultBranch: 'main' })
}

export async function repoStatus(dirs: string[]): Promise<Record<string, 'ok' | 'missing' | 'notGit'>> {
	const out: Record<string, 'ok' | 'missing' | 'notGit'> = {}
	for (const dir of Array.isArray(dirs) ? dirs : []) {
		if (typeof dir !== 'string') continue
		const st = await fsp.stat(dir).catch(() => null)
		out[dir] = !st?.isDirectory() ? 'missing' : fs.existsSync(join(dir, '.git')) ? 'ok' : 'notGit'
	}
	return out
}

export async function openRepo(dir: string): Promise<{ ok: boolean; message?: string }> {
	if (!fs.existsSync(join(dir, '.git'))) return { ok: false, message: t().errors.git.notRepo }
	return { ok: true }
}
