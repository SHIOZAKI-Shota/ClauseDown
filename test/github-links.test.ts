import { describe, expect, it, vi, afterEach } from 'vitest'

vi.mock('../src/main/settings', () => ({ getToken: async () => null, loadSettings: async () => ({ repos: [] }) }))
const { fetchFile } = await import('../src/main/github')

const SHA = 'c'.repeat(40)
function stub(compareStatus: string) {
	const seen: string[] = []
	vi.stubGlobal('fetch', async (url: string) => {
		const u = new URL(url)
		seen.push(u.pathname)
		const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { 'Content-Type': 'application/json' } })
		if (u.pathname.includes('/commits/')) return json({ sha: SHA })
		if (u.pathname.includes('/compare/')) return json({ status: compareStatus })
		if (u.pathname.includes('/contents/')) return json({ type: 'file', size: 10, encoding: 'base64', content: Buffer.from('# 規程\n').toString('base64') })
		return json({ default_branch: 'main' })
	})
	return seen
}
afterEach(() => vi.unstubAllGlobals())

describe('GitHub からの参照先の取得', () => {
	it('ハッシュで指定されたコミットは、既定ブランチにあるときだけ読む', async () => {
		stub('behind')
		expect(await fetchFile({ owner: 'o', repo: 'r' }, 'a.md', 'ccccccc')).toEqual({ text: '# 規程\n', oid: SHA })
		stub('diverged')
		await expect(fetchFile({ owner: 'o', repo: 'r' }, 'a.md', 'ccccccc')).rejects.toThrow('ccccccc')
	})

	it('タグ・ブランチ名なら比べない', async () => {
		const seen = stub('diverged')
		await fetchFile({ owner: 'o', repo: 'r' }, 'a.md', '施行/2026-04-01')
		expect(seen.some((p) => p.includes('/compare/'))).toBe(false)
	})
})
