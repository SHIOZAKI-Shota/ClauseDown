import { promises as fsp } from 'node:fs'
import { sleep } from './util'
import { randomBytes } from 'node:crypto'

export async function writeAtomic(full: string, data: string | Uint8Array, mode?: number): Promise<void> {
	const tmp = `${full}.${randomBytes(4).toString('hex')}.tmp`
	await fsp.writeFile(tmp, data, { encoding: typeof data === 'string' ? 'utf8' : undefined, mode })
	for (let i = 0; ; i++) {
		try {
			await fsp.rename(tmp, full)
			return
		} catch (e) {
			const code = (e as NodeJS.ErrnoException).code
			if (i >= 5 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) {
				await fsp.rm(tmp, { force: true })
				throw e
			}
			await sleep(20 * 2 ** i)
		}
	}
}

export async function readJsonOr<T>(full: string, fallback: T, clean: (v: unknown) => T = (v) => v as T): Promise<T> {
	try {
		return clean(JSON.parse(await fsp.readFile(full, 'utf8')))
	} catch {
		return fallback
	}
}
