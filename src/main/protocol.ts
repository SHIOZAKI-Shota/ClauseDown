import { net, protocol } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { safeJoin } from './git'
import { imageExt, imageMime } from '../shared/images'
import { cspFor } from './csp'
import { isUnder } from './paths'
import { assertAllowedDir } from './access'

export const registerAppScheme = () =>
	protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

const isFile = (file: string) =>
	stat(file).then(
		(st) => st.isFile(),
		() => false,
	)

async function serveRepoImage(pathname: string): Promise<Response> {
	const [encDir, ...rest] = pathname.slice('/__repo/'.length).split('/')
	try {
		const dir = decodeURIComponent(encDir)
		const path = rest.map((s) => decodeURIComponent(s)).join('/')
		const ext = imageExt(path)
		if (!ext) return new Response('Forbidden', { status: 403 })
		await assertAllowedDir(dir)
		const full = safeJoin(dir, path)
		if (!(await isFile(full))) return new Response('Not Found', { status: 404 })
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
	const pages: Record<string, Promise<{ html: string; csp: string }>> = {}
	protocol.handle('app', async (req) => {
		const { pathname } = new URL(req.url)
		if (pathname.startsWith('/__repo/')) return serveRepoImage(pathname)
		let file = resolve(root, '.' + decodeURIComponent(pathname))
		if (!isUnder(file, root)) return new Response('Forbidden', { status: 403 })
		if (!(await isFile(file))) file = (await isFile(join(root, '200.html'))) ? join(root, '200.html') : join(root, 'index.html')
		if (file.endsWith('.html')) {
			pages[file] ??= readFile(file, 'utf8').then((html) => ({ html, csp: cspFor(html) }))
			const page = await pages[file].catch((e: unknown) => {
				delete pages[file]
				throw e
			})
			return new Response(page.html, {
				headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': page.csp, 'X-Content-Type-Options': 'nosniff' },
			})
		}
		const res = await net.fetch(pathToFileURL(file).toString())
		const headers = new Headers(res.headers)
		headers.set('X-Content-Type-Options', 'nosniff')
		return new Response(res.body, { status: res.status, headers })
	})
}
