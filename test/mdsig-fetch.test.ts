import http from 'node:http'
import { describe, expect, it } from 'vitest'
import { generateEd25519, MemoryTofuStore, signDocument, toBase64, verifyDocument } from '@mdsig/core'
import { blockingFetch, cachedFetch, directFetch, privateAddress, rosterBlocker, SYSTEM_DNS, systemTxt, verifierFetch } from '../src/main/mdsig-fetch'
import { keySourceJa } from '../src/shared/mdsig-table'

const err = (code: string) => Object.assign(new Error(code), { code })

describe('検証の通信', () => {
	it('dns の鍵はシステムのリゾルバで引き、外部の DoH に問い合わせない', async () => {
		const us = await generateEd25519()
		const text = (await signDocument('# 契約書\n\n本文\n', { signer: us.signer, method: 'dns', signerId: 'mihon.example' })).text
		const asked: string[] = []
		const sent: string[] = []
		const fetchFn = verifierFetch(
			async (input) => {
				sent.push(input instanceof Request ? input.url : input.toString())
				return new Response('', { status: 404 })
			},
			async (name) => {
				asked.push(name)
				return [[`v=mdsig1; k=ed25519; p=${toBase64(us.signer.publicKey)}`]]
			},
		)
		const r = await verifyDocument(text, { fetch: fetchFn, dohEndpoints: [SYSTEM_DNS], tofuStore: new MemoryTofuStore(), checkRevocation: false })
		expect(r.signatures[0].status).toBe('valid')
		expect(asked).toEqual(['_mdsig.mihon.example'])
		expect(sent.some((u) => /cloudflare|dns\.google/.test(u))).toBe(false)
	})

	it('名前がない・レコードがない・失敗を DoH の応答の形にする', async () => {
		const status = async (e: Error) => ((await (await systemTxt('x', () => Promise.reject(e))).json()) as { Status: number }).Status
		expect(await status(err('ENOTFOUND'))).toBe(3)
		expect(await status(err('ENODATA'))).toBe(0)
		expect(await status(err('ESERVFAIL'))).toBe(2)
		const body = (await (await systemTxt('x', async () => [['a"b\\c', 'd']])).json()) as { Answer: { data: string }[] }
		expect(body.Answer[0].data).toBe('"a\\"b\\\\cd"')
	})

	it('文書に書かれた URL でも、IP アドレス・社内の名前には通信しない', async () => {
		const sent: string[] = []
		const fetchFn = verifierFetch(
			async (input) => {
				sent.push(input instanceof Request ? input.url : input.toString())
				return new Response('')
			},
			undefined,
			async (host) => (host === 'rebind.example.com' ? ['192.168.1.1'] : ['203.0.113.10']),
		)
		for (const u of [
			'https://192.168.1.10/revoked.md',
			'https://localhost/x',
			'https://intranet/x',
			'https://files.corp/x',
			'https://rebind.example.com/x',
		])
			await expect(fetchFn(u)).rejects.toThrow()
		expect(sent).toEqual([])
		await fetchFn('https://keys.mdsig.dev/v1/keys')
		expect(sent).toEqual(['https://keys.mdsig.dev/v1/keys'])
	})

	it('内部アドレスの判定', () => {
		for (const ip of [
			'10.0.0.1',
			'127.0.0.1',
			'172.20.1.1',
			'192.168.0.1',
			'169.254.1.1',
			'100.64.0.1',
			'0.0.0.0',
			'::1',
			'fd00::1',
			'fe80::1',
			'::ffff:192.168.1.1',
		])
			expect(privateAddress(ip)).toBe(true)
		for (const ip of ['8.8.8.8', '172.32.0.1', '2001:4860:4860::8888']) expect(privateAddress(ip)).toBe(false)
	})
})

describe('接続時の住所の確認と受信量の上限', () => {
	it('接続する時点で内部の住所に解決される名前には通信しない', async () => {
		const server = http.createServer((_, res) => res.end('secret'))
		await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
		const { port } = server.address() as { port: number }
		try {
			await expect(directFetch()(`http://127.0.0.1:${port}/`)).rejects.toThrow('refused')
			await expect(directFetch()(`http://localhost:${port}/`)).rejects.toThrow('refused')
		} finally {
			server.close()
		}
	})

	it('上限を超える応答は読み切らずに失敗にする', async () => {
		const f = cachedFetch(async () => new Response(new Uint8Array(9 * 1024 * 1024)))
		await expect(f('https://keys.mdsig.dev/big')).rejects.toThrow('too large')
	})
})

describe('取得結果の記憶と取得の停止', () => {
	it('同じ URL は 5 分間覚え、DNS の一時的な失敗は覚えない', async () => {
		let t = 0
		let calls = 0
		const f = cachedFetch(
			async () => {
				calls++
				return new Response('body')
			},
			() => t,
		)
		expect(await (await f('https://keys.mdsig.dev/a')).text()).toBe('body')
		expect(await (await f('https://keys.mdsig.dev/a')).text()).toBe('body')
		expect(calls).toBe(1)
		t += 5 * 60 * 1000
		await f('https://keys.mdsig.dev/a')
		expect(calls).toBe(2)
		f.clear()
		await f('https://keys.mdsig.dev/a')
		expect(calls).toBe(3)
		let dnsCalls = 0
		const dnsF = cachedFetch(async () => {
			dnsCalls++
			return systemTxt('x', () => Promise.reject(err('ESERVFAIL')))
		})
		await dnsF(`${SYSTEM_DNS}?name=x`)
		await dnsF(`${SYSTEM_DNS}?name=x`)
		expect(dnsCalls).toBe(2)
	})

	it('名簿の URL と DNS の名簿レコードだけを止める', async () => {
		const us = await generateEd25519()
		const text = (
			await signDocument('# 契約書\n\n本文\n', {
				signer: us.signer,
				method: 'tofu',
				signerId: 'a',
				require: ['directory:*@shoji.example member_of=https://roster.shoji.example/members.md'],
			})
		).text
		const blocked = rosterBlocker(text)
		expect(blocked(new URL('https://roster.shoji.example/members.md'))).toBe(true)
		expect(blocked(new URL(`${SYSTEM_DNS}?name=abc._member._mdsig.shoji.example`))).toBe(true)
		expect(blocked(new URL('https://keys.mdsig.dev/v1/keys'))).toBe(false)
		expect(blocked(new URL(`${SYSTEM_DNS}?name=_mdsig.shoji.example`))).toBe(false)
		await expect(blockingFetch(async () => new Response(''), blocked)('https://roster.shoji.example/members.md')).rejects.toThrow()
	})

	it('署名欄の「身元の確認」を日本語にする', () => {
		expect(keySourceJa('embedded pubkey')).toBe('署名ブロックの公開鍵')
		expect(keySourceJa('DNS TXT 2026._mdsig.mihon.example')).toBe('DNS の TXT レコード 2026._mdsig.mihon.example')
		expect(keySourceJa('key directory https://keys.mdsig.dev (trusted list)')).toBe('鍵ディレクトリ https://keys.mdsig.dev（既定の一覧）')
		expect(keySourceJa('key directory https://dir.example (named by _mdsig.example.com)')).toBe(
			'鍵ディレクトリ https://dir.example（_mdsig.example.com で指定）',
		)
	})
})
