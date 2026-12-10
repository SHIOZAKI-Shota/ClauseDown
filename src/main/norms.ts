import { promises as fsp } from 'node:fs'
import { readConfig } from '../shared/config'
import { normsPath, readNorms, writeNorms, type Norm } from '../shared/norms'
import { readAt } from './git-log'
import { safeJoin } from './git-paths'
import { linkedPath } from './link-resolver'
import { writeDoc } from './git-docs'

export async function readNormsFile(dir: string, docPath: string, at?: string): Promise<{ norms: Norm[]; errors: string[] }> {
	const path = normsPath(docPath)
	const text = at ? await readAt(dir, at, path) : await fsp.readFile(safeJoin(dir, path), 'utf8').catch(() => null)
	return text === null ? { norms: [], errors: [] } : readNorms(text)
}

export async function writeNormsFile(dir: string, docPath: string, norms: Norm[]): Promise<void> {
	const path = normsPath(docPath)
	if (!norms.length) {
		await fsp.rm(safeJoin(dir, path), { force: true })
		return
	}
	await writeDoc(dir, path, writeNorms(norms))
}

export async function projectNorms(dir: string, docPath: string, source: string, at?: string): Promise<Record<string, Norm[]>> {
	const out: Record<string, Norm[]> = Object.create(null)
	out[''] = (await readNormsFile(dir, docPath, at)).norms
	for (const [alias, spec] of Object.entries(readConfig(source).links)) {
		if (spec.repo || spec.ref) continue
		const path = (() => {
			try {
				return linkedPath(docPath, spec.path)
			} catch {
				return null
			}
		})()
		if (path) out[alias] = (await readNormsFile(dir, path, at)).norms
	}
	return out
}
