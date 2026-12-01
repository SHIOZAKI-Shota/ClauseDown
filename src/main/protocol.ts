import { net, protocol } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { safeJoin } from './git'
import { imageExt, imageMime } from '../shared/images'
import { cspFor } from './csp'
import { isUnder } from './paths'
import { assertAllowedDir } from './access'

export const registerAppScheme = () =>
	protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

async function serveRepoImage(pathname: string): Promise<Response> {
	const [encDir, ...rest] = pathname.slice('/__repo/'.length).split('/')
	try {
		const dir = decodeURIComponent(encDir)
		const path = rest.map((s) => decodeURIComponent(s)).join('/')
		const ext = imageExt(path)
		if (!ext) return new Response('Forbidden', { status: 403 })
		await assertAllowedDir(dir)
		const full = safeJoin(dir, path)
		if (!statSync(full, { throwIfNoEntry: false })?.isFile()) return new Response('Not Found', { status: 404 })
		const res = await net.fetch(pathToFileURL(full).toString())
		return new Response(res.body, {
			status: res.status,
			headers: { 'Content-Type': imageMime(ext), 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" },
		})
	} catch {
		return new Response('Forbidden', { status: 403 })
	}
}

export function serveRenderer() {
	const root = resolve(import.meta.dirname, '../renderer')
	protocol.handle('app', async (req) => {
		const { pathname } = new URL(req.url)
		if (pathname.startsWith('/__repo/')) return serveRepoImage(pathname)
		let file = resolve(root, '.' + decodeURIComponent(pathname))
		if (!isUnder(file, root)) return new Response('Forbidden', { status: 403 })
		if (!existsSync(file) || statSync(file).isDirectory()) {
			file = existsSync(join(root, '200.html')) ? join(root, '200.html') : join(root, 'index.html')
		}
		if (file.endsWith('.html')) {
			const html = await readFile(file, 'utf8')
			return new Response(html, {
				headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': cspFor(html), 'X-Content-Type-Options': 'nosniff' },
			})
		}
		const res = await net.fetch(pathToFileURL(file).toString())
		const headers = new Headers(res.headers)
		headers.set('X-Content-Type-Options', 'nosniff')
		return new Response(res.body, { status: res.status, headers })
	})
}
