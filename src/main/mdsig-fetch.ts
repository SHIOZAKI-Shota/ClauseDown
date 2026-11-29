import { promises as dns } from 'node:dns'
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
		const body = await res.arrayBuffer()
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
