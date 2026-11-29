import { promises as dns } from 'node:dns'
import { isIP } from 'node:net'
import { publicHostFetch } from '@mdsig/core'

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
		return json({ Status: 2 })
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

export function verifierFetch(base: typeof fetch, resolve?: (n: string) => Promise<string[][]>, lookup?: Lookup): typeof fetch {
	const outside = publicHostFetch(publicAddressFetch(base, lookup))
	return async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input))
		return url.origin + url.pathname === SYSTEM_DNS ? systemTxt(url.searchParams.get('name') ?? '', resolve) : outside(input, init)
	}
}
