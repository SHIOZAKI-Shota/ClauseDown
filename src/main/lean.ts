import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import os from 'node:os'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { leanFailures, leanProject } from '../shared/lean'
import type { LeanIssue, LeanResult, LeanStatus } from '../shared/dto/lean'
import { errText } from './util'
import { linkedExt } from './link-resolver'
import { projectNorms } from './norms'
import { runTool, type ToolError } from './tool'

const ELAN_BIN = [join(os.homedir(), '.elan', 'bin')]
const BUILD_TIMEOUT = 180_000

let status: { at: number; value: Promise<LeanStatus & { toolchain?: string }> } | null = null

export function leanVersion(out: string): string | undefined {
	return /Lean \(version (\d+\.\d+\.\d+(?:-[\w.]+)?)/.exec(out)?.[1]
}

function detect(): Promise<LeanStatus & { toolchain?: string }> {
	if (status && Date.now() - status.at < 60_000) return status.value
	const value = runTool('lean', ['--version'], { extraPath: ELAN_BIN, timeout: 30_000 }).then(
		({ stdout }) => {
			const version = leanVersion(stdout)
			return version ? { installed: true, version, toolchain: `leanprover/lean4:v${version}` } : { installed: false }
		},
		() => ({ installed: false }),
	)
	status = { at: Date.now(), value }
	return value
}

export async function leanStatus(): Promise<LeanStatus> {
	const { installed, version } = await detect()
	return { installed, version }
}

const running = new Map<string, AbortController>()
const lastOk = new Map<string, { hash: string; result: LeanResult }>()

const keyOf = (dir: string, docPath: string) => createHash('sha256').update(`${dir}\0${docPath}`).digest('hex').slice(0, 24)

async function writeProject(root: string, files: Record<string, string>) {
	const lean = join(root, 'ClauseDown')
	const old = await fsp.readdir(lean).catch(() => [] as string[])
	for (const f of old) if (!files[`ClauseDown/${f}`]) await fsp.rm(join(lean, f), { force: true })
	for (const [path, text] of Object.entries(files)) {
		const full = join(root, path)
		if ((await fsp.readFile(full, 'utf8').catch(() => null)) === text) continue
		await fsp.mkdir(dirname(full), { recursive: true })
		await fsp.writeFile(full, text)
	}
}

export function leanCancel(dir: string, docPath: string): void {
	running.get(keyOf(dir, docPath))?.abort()
}

export async function leanCheck(dir: string, docPath: string, source: string): Promise<LeanResult> {
	const lean = await detect()
	const base = { dir, docPath }
	const project = leanProject({
		path: docPath,
		source,
		ext: (await linkedExt(base, source)).ext,
		norms: await projectNorms(dir, docPath, source),
		toolchain: lean.toolchain,
	})
	const empty = { expect: project.expect, issues: [] }
	if (!lean.installed) return { ok: false, ...empty, error: 'notInstalled' }

	const key = keyOf(dir, docPath)
	const hash = createHash('sha256').update(JSON.stringify(project.files)).digest('hex')
	const hit = lastOk.get(key)
	if (hit?.hash === hash) return hit.result

	running.get(key)?.abort()
	const ctrl = new AbortController()
	running.set(key, ctrl)
	const root = join(app.getPath('userData'), 'lean', key)
	try {
		await writeProject(root, project.files)
		await runTool('lake', ['build'], { cwd: root, extraPath: ELAN_BIN, timeout: BUILD_TIMEOUT, signal: ctrl.signal })
		const result: LeanResult = { ok: true, ...empty }
		lastOk.set(key, { hash, result })
		return result
	} catch (e) {
		if (ctrl.signal.aborted) return { ok: false, ...empty, cancelled: true }
		const log = `${(e as ToolError).stdout ?? ''}\n${(e as ToolError).stderr ?? ''}`
		const issues: LeanIssue[] = leanFailures(log, project.lineMap).map((f) => ({
			doc: f.origin?.doc ?? '',
			line: f.origin?.docLine ?? -1,
			kind: f.origin?.kind ?? 'build',
			message: f.message,
		}))
		return { ok: false, ...empty, issues, error: issues.length ? undefined : errText(e) }
	} finally {
		if (running.get(key) === ctrl) running.delete(key)
	}
}
