import { describe, expect, it } from 'vitest'
import { generateEd25519, MemoryTofuStore, signDocument, toBase64, verifyDocument } from '@mdsig/core'
import { privateAddress, SYSTEM_DNS, systemTxt, verifierFetch } from '../src/main/mdsig-fetch'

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
