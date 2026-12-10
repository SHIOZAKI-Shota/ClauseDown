import { spawn } from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import os from 'node:os'
import { delimiter, extname, isAbsolute, join } from 'node:path'

const EXTRA_PATH =
	process.platform === 'win32'
		? ['C:\\Windows\\System32\\OpenSSH', 'C:\\Program Files\\Git\\usr\\bin', 'C:\\Program Files (x86)\\GnuPG\\bin', 'C:\\Program Files\\GnuPG\\bin']
		: ['/opt/homebrew/bin', '/usr/local/bin', '/usr/local/MacGPG2/bin', '/usr/bin', '/bin']

export const TOOL_CWD = os.homedir()

export const toolEnv = (extra: string[] = []) => ({ ...process.env, PATH: [process.env.PATH ?? '', ...EXTRA_PATH, ...extra].filter(Boolean).join(delimiter) })

// Windows は cwd を PATH より先に探すため、絶対パスで起動する
const isRunnable = (file: string) => {
	try {
		if (!statSync(file).isFile()) return false
		if (process.platform !== 'win32') accessSync(file, constants.X_OK)
		return true
	} catch {
		return false
	}
}

export function resolveTool(cmd: string, extra: string[] = []): string {
	const notFound = () => Object.assign(new Error(`${cmd}: not found`), { code: 'ENOENT' })
	if (isAbsolute(cmd)) return cmd
	if (/[\\/]/.test(cmd)) throw notFound()
	const exts = process.platform === 'win32' && !extname(cmd) ? ['.exe', '.com'] : ['']
	const dirs = [...(process.env.PATH ?? '').split(delimiter), ...EXTRA_PATH, ...extra].filter((d) => d && isAbsolute(d))
	for (const d of dirs) for (const ext of exts) if (isRunnable(join(d, cmd + ext))) return join(d, cmd + ext)
	throw notFound()
}

export interface ToolRun {
	input?: string
	cwd?: string
	extraPath?: string[]
	timeout?: number
	signal?: AbortSignal
}

export type ToolError = Error & { stdout: string; stderr: string; exitCode: number | null }

export function runTool(cmd: string, args: string[], opts: ToolRun = {}): Promise<{ stdout: string; stderr: string }> {
	return new Promise((resolve, reject) => {
		const p = spawn(resolveTool(cmd, opts.extraPath), args, {
			cwd: opts.cwd ?? TOOL_CWD,
			env: toolEnv(opts.extraPath),
			windowsHide: true,
			signal: opts.signal,
		})
		let stdout = ''
		let stderr = ''
		const timer = setTimeout(() => p.kill(), opts.timeout ?? 60_000)
		p.stdout.on('data', (d) => (stdout += d))
		p.stderr.on('data', (d) => (stderr += d))
		p.on('error', (e) => {
			clearTimeout(timer)
			reject(e)
		})
		p.on('close', (code) => {
			clearTimeout(timer)
			if (code === 0) resolve({ stdout, stderr })
			else reject(Object.assign(new Error(stderr.trim().split('\n').at(-1) || `${cmd} exited with ${code}`), { stdout, stderr, exitCode: code }))
		})
		p.stdin.end(opts.input ?? '')
	})
}
