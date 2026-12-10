import { remember } from './memo'
import fs, { promises as fsp } from 'node:fs'
import { join, dirname } from 'node:path'
import { t } from '../shared/i18n'
import git from './igit'
import type { DocFile } from '../shared/api'
import { tryResolve } from './git-base'
import { newDocText, type DocPreset } from '../shared/doc-preset'
import { withRepoLock } from './repo-lock'
import { writeAtomic } from './atomic'
import { docTitleOf, normsPath } from '../shared/doc-path'
import { safeJoin, walkMd } from './git-paths'
import { changedPaths } from './git-status'

export async function readHead(full: string, bytes = 4096): Promise<string> {
	const fh = await fsp.open(full, 'r')
	try {
		const buf = Buffer.alloc(bytes)
		const { bytesRead } = await fh.read(buf, 0, bytes, 0)
		return buf.subarray(0, bytesRead).toString('utf8')
	} finally {
		await fh.close()
	}
}

const titleMemo = new Map<string, { mtime: number; title: string }>()

async function docTitle(dir: string, path: string): Promise<string | null> {
	const full = join(dir, path)
	const st = await fsp.stat(full).catch(() => null)
	if (!st) return null
	const hit = titleMemo.get(full)
	if (hit?.mtime === st.mtimeMs) return hit.title
	const title = docTitleOf(path, await readHead(full))
	remember(titleMemo, full, { mtime: st.mtimeMs, title }, 5000)
	return title
}

export async function listDocTitles(dir: string): Promise<{ path: string; title: string }[]> {
	const docs = await Promise.all((await walkMd(dir)).map(async (path) => ({ path, title: await docTitle(dir, path) })))
	return docs.filter((d): d is { path: string; title: string } => d.title !== null).sort((a, b) => a.path.localeCompare(b.path, 'ja'))
}

export async function listDocs(dir: string): Promise<DocFile[]> {
	const [docs, changed] = await Promise.all([listDocTitles(dir), changedPaths(dir)])
	return docs.map((d) => ({ ...d, changed: changed.has(d.path) || changed.has(normsPath(d.path)) }))
}

export async function readDoc(dir: string, path: string): Promise<string> {
	return fsp.readFile(safeJoin(dir, path), 'utf8')
}

export function writeDoc(dir: string, path: string, content: string): Promise<void> {
	return withRepoLock(dir, async () => {
		const full = safeJoin(dir, path)
		await fsp.mkdir(dirname(full), { recursive: true })
		await writeAtomic(full, content)
	})
}

export async function createDoc(dir: string, path: string, title: string, preset: DocPreset = 'law'): Promise<void> {
	const full = safeJoin(dir, path)
	if (fs.existsSync(full)) throw new Error(t().errors.git.docExists)
	await writeDoc(dir, path, newDocText(title, preset))
}

export async function discardChanges(dir: string, path: string): Promise<void> {
	const head = await tryResolve(dir, 'HEAD')
	const inHead = head
		? await git.readBlob({ fs, dir, oid: head, filepath: path }).then(
				() => true,
				() => false,
			)
		: false
	if (inHead) await git.checkout({ fs, dir, filepaths: [path], force: true })
	else await fsp.rm(safeJoin(dir, path), { force: true })
}
