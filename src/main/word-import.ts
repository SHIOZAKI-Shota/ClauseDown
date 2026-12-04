import fs, { promises as fsp } from 'node:fs'
import { basename, extname, join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { strFromU8, unzipSync } from 'fflate/browser'
import git from './igit'
import { author } from './git-base'
import { initRepo } from './git-repo'
import { forgetRepo } from './git-objects'
import { pickFile } from './dialogs'
import { signOpts } from './signing'
import { t } from '../shared/i18n'
import { readDocx } from '../shared/word-import/docx'
import { fromWord } from '../shared/word-import/convert'
import type { PickedWord, WordImportResult } from '../shared/dto/word-import'

const MAX_DOCX = 50 * 1024 * 1024
const MAX_UNZIPPED = 200 * 1024 * 1024
const PARTS = new Set(['word/document.xml', 'word/styles.xml', 'word/numbering.xml', 'docProps/core.xml'])
const picked = new Set<string>()

export async function pickWordFile(parent: BrowserWindow | null): Promise<PickedWord | null> {
	const path = await pickFile(parent, { name: 'Word', extensions: ['docx'] })
	if (!path) return null
	picked.add(path)
	return { path, name: basename(path, extname(path)) }
}

export function docName(title: string): string {
	const name = title
		.replace(/[\\/:*?"<>|]/g, '')
		.replace(/\s+/g, ' ')
		.replace(/^[.\s]+|[.\s]+$/g, '')
		.slice(0, 80)
	return `${name || 'document'}.md`
}

export async function convertDocx(path: string, fallbackTitle: string) {
	const st = await fsp.stat(path)
	if (st.size > MAX_DOCX) throw new Error(t().errors.wordImport.tooLarge)
	const bytes = new Uint8Array(await fsp.readFile(path))
	let entries: Record<string, Uint8Array>
	let total = 0
	const seen = new Set<string>()
	try {
		entries = unzipSync(bytes, {
			filter: (f) => {
				if (!PARTS.has(f.name) || seen.has(f.name)) return false
				seen.add(f.name)
				total += f.originalSize
				return total <= MAX_UNZIPPED
			},
		})
	} catch {
		throw new Error(t().errors.wordImport.notDocx)
	}
	if (total > MAX_UNZIPPED) throw new Error(t().errors.wordImport.tooLarge)
	if (!entries['word/document.xml']) throw new Error(t().errors.wordImport.notDocx)
	const xml: Record<string, string> = {}
	for (const [k, v] of Object.entries(entries)) xml[k] = strFromU8(v)
	return fromWord(readDocx(xml), fallbackTitle)
}

export async function importWord(dir: string, file: string): Promise<WordImportResult> {
	if (typeof file !== 'string' || !picked.has(file)) throw new Error(t().errors.wordImport.notPicked)
	const result = await convertDocx(file, basename(file, extname(file)))
	const created = !fs.existsSync(dir)
	await initRepo(dir)
	const path = docName(result.title)
	try {
		await fsp.writeFile(join(dir, path), result.text, 'utf8')
		await git.add({ fs, dir, filepath: path })
		await git.commit({ fs, dir, message: t().notify.commits.wordImported(basename(file)), author: await author(dir), ...(await signOpts(dir, 'commit')) })
	} catch (e) {
		forgetRepo(dir)
		if (created) await fsp.rm(dir, { recursive: true, force: true })
		else for (const name of await fsp.readdir(dir).catch(() => [])) await fsp.rm(join(dir, name), { recursive: true, force: true })
		throw e
	}
	picked.delete(file)
	return { path, warnings: result.warnings }
}
