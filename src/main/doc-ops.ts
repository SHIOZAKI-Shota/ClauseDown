import fs, { promises as fsp } from 'node:fs'
import { t } from '../shared/i18n'
import { dirname, join, posix } from 'node:path'
import git from './igit'
import { tryResolve } from './git-base'
import { assertDocPath, changedPaths, commitPaths, safeJoin } from './git'
import { writeAtomic } from './atomic'
import { docStem, docTitleOf, normsPath } from '../shared/doc-path'

function cleanFolder(folder: unknown): string {
	if (typeof folder !== 'string') throw new Error(t().errors.docOps.folderRequired)
	const f = folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
	if (f.split('/').some((p) => p === '..' || p.startsWith('.'))) throw new Error(t().errors.docOps.badFolder(folder))
	return f
}

async function titleOf(dir: string, path: string): Promise<string> {
	const text = await fsp.readFile(safeJoin(dir, path), 'utf8').catch(() => '')
	return docTitleOf(path, text)
}

async function inHead(dir: string, path: string): Promise<boolean> {
	const head = await tryResolve(dir, 'HEAD')
	if (!head) return false
	return git.readBlob({ fs, dir, oid: head, filepath: path }).then(
		() => true,
		() => false,
	)
}

function copyName(dir: string, folder: string, stem: string): string {
	for (let i = 1; i < 1000; i++) {
		const p = posix.join(folder, `${stem}${t().notify.docs.copySuffix(i)}.md`)
		if (!fs.existsSync(safeJoin(dir, p))) return p
	}
	throw new Error(t().errors.docOps.copyNamesUsed)
}

const folderOf = (path: string) => (posix.dirname(path) === '.' ? '' : posix.dirname(path))

export interface MoveResult {
	path: string
	recorded: boolean
}

export async function moveDoc(dir: string, from: string, toFolder: string): Promise<MoveResult> {
	assertDocPath(from)
	const folder = cleanFolder(toFolder)
	const to = posix.join(folder, posix.basename(from))
	if (to === from) return { path: from, recorded: false }
	const src = safeJoin(dir, from)
	const dest = safeJoin(dir, to)
	if (!fs.existsSync(src)) throw new Error(t().errors.docOps.docNotFound)
	if (fs.existsSync(dest)) throw new Error(t().errors.docOps.destExists(to))

	const tracked = await inHead(dir, from)
	const changed = tracked ? await changedPaths(dir) : null
	if (changed?.has(from) || changed?.has(normsPath(from))) {
		throw new Error(t().errors.docOps.unsavedMove)
	}
	await fsp.mkdir(dirname(dest), { recursive: true })
	await fsp.rename(src, dest)
	const norms = fs.existsSync(safeJoin(dir, normsPath(from))) ? [normsPath(from), normsPath(to)] : []
	if (norms.length) await fsp.rename(safeJoin(dir, norms[0]), safeJoin(dir, norms[1]))
	if (!tracked) return { path: to, recorded: false }
	const title = await titleOf(dir, to)
	await commitPaths(dir, [from, to, ...norms], t().notify.commits.moveDoc(title, from, to))
	return { path: to, recorded: true }
}

export async function copyDoc(dir: string, path: string): Promise<string> {
	assertDocPath(path)
	const text = await fsp.readFile(safeJoin(dir, path), 'utf8')
	const to = copyName(dir, folderOf(path), docStem(path))
	const out = text.replace(/^# (.+)$/m, (_m, title: string) => `# ${t().notify.docs.copyTitle(title.trim())}`)
	await writeAtomic(safeJoin(dir, to), out)
	await copyNorms(dir, path, dir, to)
	return to
}

export async function copyDocToRepo(dir: string, path: string, destDir: string): Promise<string> {
	assertDocPath(path)
	if (!fs.existsSync(join(destDir, '.git'))) throw new Error(t().errors.docOps.destNotRepo)
	const text = await fsp.readFile(safeJoin(dir, path), 'utf8')
	const to = fs.existsSync(safeJoin(destDir, path)) ? copyName(destDir, folderOf(path), docStem(path)) : path
	const full = safeJoin(destDir, to)
	await fsp.mkdir(dirname(full), { recursive: true })
	await writeAtomic(full, text)
	await copyNorms(dir, path, destDir, to)
	return to
}

async function copyNorms(dir: string, from: string, destDir: string, to: string) {
	const text = await fsp.readFile(safeJoin(dir, normsPath(from)), 'utf8').catch(() => null)
	if (text !== null) await writeAtomic(safeJoin(destDir, normsPath(to)), text)
}

export async function deleteDoc(dir: string, path: string): Promise<{ recorded: boolean }> {
	assertDocPath(path)
	const full = safeJoin(dir, path)
	if (!fs.existsSync(full)) throw new Error(t().errors.docOps.docNotFound)
	const tracked = await inHead(dir, path)
	const title = await titleOf(dir, path)
	await fsp.rm(full)
	const norms = fs.existsSync(safeJoin(dir, normsPath(path))) ? [normsPath(path)] : []
	if (norms.length) await fsp.rm(safeJoin(dir, norms[0]))
	if (!tracked) return { recorded: false }
	await commitPaths(dir, [path, ...norms], t().notify.commits.deleteDoc(title))
	return { recorded: true }
}
