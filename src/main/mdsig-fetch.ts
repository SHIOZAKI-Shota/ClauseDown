import { lookup as dnsLookup, promises as dns, type LookupAddress } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { isIP } from 'node:net'
import { parseDocument, parseRequire, publicHostFetch } from '@mdsig/core'

export const SYSTEM_DNS = 'https://system-dns.invalid/dns-query'

const quote = (s: string) => `"${s.replace(/["\\]/g, '\\$&')}"`
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/dns-json' } })

export async function systemTxt(name: string, resolve: (n: string) => Promise<string[][]> = (n) => dns.resolveTxt(n)): Promise<Response> {
	try {
		const records = await resolve(name)
		return json({ Status: 0, Answer: records.map((r) => ({ type: 16, data: quote(r.join('')) })) })
	} catch (e) {
		const code = (e as NodeJS.ErrnoException).code
		if (code === 'ENOTFOUND') return json({ Status: 3 })
		if (code === 'ENODATA') return json({ Status: 0, Answer: [] })
		return new Response(JSON.stringify({ Status: 2 }), { headers: { 'Content-Type': 'application/dns-json', 'Cache-Control': 'no-store' } })
	}
}

export function privateAddress(ip: string): boolean {
	const v4 = ip.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip
	if (isIP(v4) === 4) {
		const [a, b] = v4.split('.').map(Number)
		return (
			a === 0 ||
			a === 10 ||
			a === 127 ||
			a >= 224 ||
			(a === 100 && b >= 64 && b <= 127) ||
			(a === 169 && b === 254) ||
			(a === 172 && b >= 16 && b <= 31) ||
			(a === 192 && b === 168)
		)
	}
	const h = ip.toLowerCase()
	return h === '::' || h === '::1' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('ff')
}

type Lookup = (host: string) => Promise<string[]>
const lookupAll: Lookup = async (host) => (await dns.lookup(host, { all: true, verbatim: true })).map((a) => a.address)

export function publicAddressFetch(base: typeof fetch, lookup: Lookup = lookupAll): typeof fetch {
	return async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		const addrs = await lookup(url.hostname.replace(/^\[|\]$/g, ''))
		if (!addrs.length || addrs.some(privateAddress)) throw new TypeError(`refused request to ${url.hostname}`)
		return base(input, init)
	}
}

// DNS rebinding を防ぐため、接続時の名前解決で確かめる
const guardedLookup = ((host: string, opts: { all?: boolean }, cb: (err: Error | null, addr?: string | LookupAddress[], family?: number) => void) => {
	dnsLookup(host, { ...opts, all: true, verbatim: true }, (err, list) => {
		if (err) return cb(err)
		if (!list.length || list.some((a) => privateAddress(a.address))) return cb(new Error(`refused request to ${host}`))
		if (opts.all) cb(null, list)
		else cb(null, list[0].address, list[0].family)
	})
}) as unknown as typeof dnsLookup

const NO_BODY = new Set([101, 204, 205, 304])

export function directFetch(maxBody = MAX_BODY): typeof fetch {
	return (input, init) =>
		new Promise<Response>((resolve, reject) => {
			const url = new URL(input instanceof Request ? input.url : String(input))
			if (isIP(url.hostname.replace(/^\[|\]$/g, '')) && privateAddress(url.hostname.replace(/^\[|\]$/g, '')))
				return reject(new TypeError(`refused request to ${url.hostname}`))
			const headers = Object.fromEntries(new Headers(init?.headers).entries())
			const req = (url.protocol === 'https:' ? https : http).request(
				url,
				{ method: init?.method ?? 'GET', headers, lookup: guardedLookup, signal: init?.signal ?? undefined, timeout: 20_000 },
				(res) => {
					const chunks: Buffer[] = []
					let total = 0
					res.on('data', (c: Buffer) => {
						total += c.length
						if (total > maxBody) res.destroy(new TypeError('response too large'))
						else chunks.push(c)
					})
					res.on('error', reject)
					res.on('end', () => {
						const h = new Headers()
						for (const [k, v] of Object.entries(res.headers)) for (const x of [v ?? []].flat()) h.append(k, x)
						const status = res.statusCode ?? 502
						resolve(new Response(NO_BODY.has(status) ? null : Buffer.concat(chunks), { status, statusText: res.statusMessage, headers: h }))
					})
				},
			)
			req.on('timeout', () => req.destroy(new TypeError('timeout')))
			req.on('error', reject)
			if (typeof init?.body === 'string' || init?.body instanceof Uint8Array) req.write(init.body)
			req.end()
		})
}

async function readLimited(res: Response, max: number): Promise<ArrayBuffer> {
	if (Number(res.headers.get('content-length') ?? 0) > max) throw new TypeError('response too large')
	if (!res.body) return res.arrayBuffer()
	const reader = res.body.getReader()
	const chunks: Uint8Array[] = []
	let total = 0
	for (;;) {
		const { done, value } = await reader.read()
		if (done) break
		total += value.length
		if (total > max) {
			await reader.cancel()
			throw new TypeError('response too large')
		}
		chunks.push(value)
	}
	const out = new Uint8Array(total)
	let at = 0
	for (const c of chunks) {
		out.set(c, at)
		at += c.length
	}
	return out.buffer
}

export function verifierFetch(base: typeof fetch, resolve?: (n: string) => Promise<string[][]>, lookup?: Lookup): CachedFetch {
	const outside = publicHostFetch(publicAddressFetch(base, lookup))
	return cachedFetch(async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		return url.origin + url.pathname === SYSTEM_DNS ? systemTxt(url.searchParams.get('name') ?? '', resolve) : outside(input, init)
	})
}

interface Cached {
	at: number
	status: number
	headers: [string, string][]
	body: ArrayBuffer
}

const CACHE_MS = 5 * 60 * 1000
const CACHE_MAX = 200
const CACHE_BODY_MAX = 2 * 1024 * 1024
const MAX_BODY = 8 * 1024 * 1024

export type CachedFetch = typeof fetch & { clear: () => void }

export function cachedFetch(base: typeof fetch, now: () => number = Date.now): CachedFetch {
	const memo = new Map<string, Cached>()
	const f = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = input instanceof Request ? input.url : String(input)
		const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
		if (method !== 'GET' || init?.body) return base(input, init)
		const hit = memo.get(url)
		if (hit && now() - hit.at < CACHE_MS) return new Response(hit.body.slice(0), { status: hit.status, headers: hit.headers })
		const res = await base(input, init)
		if (res.status >= 500 || /no-store/i.test(res.headers.get('cache-control') ?? '')) return res
		const body = await readLimited(res, MAX_BODY)
		if (body.byteLength <= CACHE_BODY_MAX) {
			memo.delete(url)
			memo.set(url, { at: now(), status: res.status, headers: [...res.headers], body })
			if (memo.size > CACHE_MAX) memo.delete(memo.keys().next().value!)
		}
		return new Response(body.slice(0), { status: res.status, headers: res.headers })
	}
	return Object.assign(f, { clear: () => memo.clear() })
}

export function blockingFetch(base: typeof fetch, blocked: (url: URL) => boolean): typeof fetch {
	return async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		if (blocked(url)) throw new TypeError(`not fetched: ${url.hostname}`)
		return base(input, init)
	}
}

export function rosterBlocker(text: string): (url: URL) => boolean {
	const rosters = new Set<string>()
	for (const b of parseDocument(text).chain)
		if (b.fields.require)
			for (const r of parseRequire(b.fields.require).requirements) if (r.attributes.member_of?.startsWith('https://')) rosters.add(r.attributes.member_of)
	return (url) => rosters.has(url.href) || (url.origin + url.pathname === SYSTEM_DNS && (url.searchParams.get('name') ?? '').includes('._member._mdsig.'))
}
