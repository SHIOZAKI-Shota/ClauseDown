import { shell } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { t } from '../shared/i18n'
import { loadSettings } from './settings'
import { isUnder, repoKey } from './paths'

const pickedRoots = new Set<string>()
export const addPicked = (path: string) => void pickedRoots.add(repoKey(path))

export async function assertAllowedDir(dir: unknown, allowPicked = false): Promise<void> {
	if (typeof dir !== 'string' || !dir) throw new Error(t().errors.app.noRepo)
	const d = repoKey(dir)
	const { repos } = await loadSettings()
	if (repos.some((r) => repoKey(r.dir) === d)) return
	if (allowPicked && [...pickedRoots].some((root) => isUnder(d, root))) return
	throw new Error(t().errors.app.notRegistered)
}

export function assertPicked(dir: unknown) {
	if (typeof dir !== 'string' || ![...pickedRoots].some((root) => isUnder(repoKey(dir), root))) throw new Error(t().errors.app.repickFolder)
}

const exported = new Set<string>()
export function keepExported<T extends string | null>(p: T): T {
	if (p) exported.add(resolve(p))
	return p
}
export function exportedPath(p: unknown): string {
	const full = typeof p === 'string' ? resolve(p) : ''
	if (!exported.has(full) || !statSync(full, { throwIfNoEntry: false })?.isFile()) throw new Error(t().errors.app.fileNotFound)
	return full
}

const BUNDLE_RE =
	/\.(app|bundle|framework|plugin|kext|prefpane|workflow|action|saver|scptd|pkg|mpkg|qlgenerator|mdimporter|component|wdgt|xpc|appex|service|command|tool|terminal|scpt)$/i
const madeFolders = new Set<string>()
export const addMadeFolder = (path: string) => void madeFolders.add(repoKey(path))

function isBundle(full: string): boolean {
	if (full.split(sep).some((part) => BUNDLE_RE.test(part))) return true
	return existsSync(join(full, 'Contents', 'Info.plist')) || existsSync(join(full, 'Info.plist'))
}

export async function openFolder(p: unknown): Promise<void> {
	if (typeof p !== 'string' || !(process.platform === 'win32' ? /^[A-Za-z]:[\\/]/.test(p) : isAbsolute(p))) throw new Error(t().errors.app.cannotOpen)
	const full = resolve(p)
	if (!statSync(full, { throwIfNoEntry: false })?.isDirectory()) throw new Error(t().errors.app.folderNotFound)
	if (isBundle(full)) throw new Error(t().errors.app.cannotOpen)
	const { repos } = await loadSettings()
	if (madeFolders.has(repoKey(full)) || repos.some((r) => repoKey(r.dir) === repoKey(full))) await shell.openPath(full)
	else shell.showItemInFolder(full)
}
