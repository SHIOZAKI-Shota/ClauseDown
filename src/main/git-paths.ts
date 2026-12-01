import fs, { promises as fsp } from 'node:fs'
import { join, relative, resolve, sep, basename } from 'node:path'
import { t } from '../shared/i18n'
import { isMdPath } from '../shared/doc-path'

const isDotGit = (part: string) => {
	const n = part
		.replace(/[\u200C-\u200F\u202A-\u202E\u206A-\u206F\uFEFF]/g, '')
		.split(':')[0]
		.toLowerCase()
		.replace(/[. ]+$/, '')
	return n === '.git' || /^\.?git~[1-9]$/.test(n)
}

export function safeJoin(dir: string, path: string): string {
	const full = resolve(dir, path)
	const root = resolve(dir)
	if (full !== root && !full.startsWith(root + sep)) throw new Error(t().errors.git.badPath(path))
	let cur = root
	for (const part of full.slice(root.length).split(sep).filter(Boolean)) {
		if (isDotGit(part)) throw new Error(t().errors.git.dotGit(path))
		cur = join(cur, part)
		const st = fs.lstatSync(cur, { throwIfNoEntry: false })
		if (!st) break
		if (st.isSymbolicLink()) throw new Error(t().errors.git.symlink(path))
	}
	return full
}

export function assertDocPath(path: unknown): asserts path is string {
	if (typeof path !== 'string' || !/\.md$/i.test(path) || path.split(/[\\/]/).some((p) => !p || p === '..' || p.startsWith('.'))) {
		throw new Error(t().errors.git.mdOnly(String(path)))
	}
}

const toPosix = (p: string) => p.split(sep).join('/')

export async function ensureEmptyDir(dir: string) {
	if (fs.existsSync(join(dir, '.git'))) throw new Error(t().errors.git.alreadyRepo)
	const items = await fsp.readdir(dir).catch(() => null)
	if (items && items.length) throw new Error(t().errors.git.folderNotEmpty(basename(dir)))
}

export async function walkMd(root: string, dir = root): Promise<string[]> {
	const found = await Promise.all(
		(await fsp.readdir(dir, { withFileTypes: true })).map(async (ent): Promise<string[]> => {
			if (ent.name.startsWith('.') || ent.name === 'node_modules' || ent.isSymbolicLink()) return []
			const full = join(dir, ent.name)
			if (ent.isDirectory()) return walkMd(root, full)
			return isMdPath(ent.name) ? [toPosix(relative(root, full))] : []
		}),
	)
	return found.flat()
}
