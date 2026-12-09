import { describe, expect, it, vi, beforeAll } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'

const root = fs.mkdtempSync(join(os.tmpdir(), 'cd-links-'))
const userData = join(root, 'userData')
const repoA = join(root, 'A')
const repoB = join(root, 'B')
const remote = { fail: false, calls: 0 }

vi.mock('electron', () => ({ app: { getPath: () => userData } }))
vi.mock('../src/main/settings', () => ({
	getToken: async () => null,
	loadCredential: async () => null,
	loadSettings: async () => ({
		repos: [
			{ name: 'A', dir: repoA },
			{ name: 'B', dir: repoB },
		],
		author: { name: 'A', email: 'a@example.com' },
		username: 'u',
	}),
}))
vi.mock('../src/main/github', () => ({
	listLinkTargets: async () => {
		remote.calls++
		return { docs: ['規則.md'], tags: [{ name: 'v2', oid: 'a'.repeat(40) }], branches: ['main'], commits: [] }
	},
	fetchFile: async (_r: unknown, path: string, ref?: string) => {
		remote.calls++
		if (remote.fail) throw new Error('offline')
		return { text: `# 遠くの規則\n### 目的 {#目的}\n- ${path} ${ref ?? ''}\n`, oid: 'a'.repeat(40) }
	},
}))
vi.mock('../src/main/gitlab', () => ({
	listLinkTargets: async () => ({ docs: [], tags: [], branches: [], commits: [] }),
	fetchFile: async () => ({ text: '# x', oid: 'b'.repeat(40) }),
}))

const git = await import('../src/main/git')
const igit = (await import('../src/main/igit')).default
const { resolveLinks, resolveLinksWithUse, approveLinkRepo, linkedPath, forgetFetched } = await import('../src/main/link-resolver')
const { linkRepos, linkTargets } = await import('../src/main/link-targets')

const JOREI_V1 = '# 空き家条例\n### 目的 {#目的}\n- 初版\n'
const JOREI_V2 = '# 空き家条例\n### 前置き\n- 足した条\n### 目的 {#目的}\n- 第二版\n'
const cfg = (body: string) => `# 要綱\n<!-- clausedown\nover_links:\n${body}\n-->\n### 趣旨\n- [[条例#目的]]による。\n`

let v1 = ''
let bOid = ''
beforeAll(async () => {
	await git.initRepo(repoA)
	await git.writeDoc(repoA, '条例/空き家条例.md', JOREI_V1)
	await git.writeDoc(repoA, '要綱/要綱.md', '# 要綱\n')
	v1 = await git.saveVersion(repoA, { message: '初版' })
	await igit.annotatedTag({ fs, dir: repoA, ref: '施行/2026-04-01', object: v1, message: '施行', tagger: { name: 'A', email: 'a@example.com' } })
	await git.writeDoc(repoA, '条例/空き家条例.md', JOREI_V2)
	await igit.addRemote({ fs, dir: repoA, remote: 'origin', url: 'https://github.com/city/self.git' })

	await git.initRepo(repoB)
	await git.writeDoc(repoB, '就業規則.md', '# 就業規則\n### 目的 {#目的}\n- B\n')
	bOid = await git.saveVersion(repoB, { message: '初版' })
	await igit.tag({ fs, dir: repoB, ref: 'v1', object: bOid })
	await git.writeDoc(repoB, '就業規則.md', '# 就業規則（作業中）\n')
	await igit.addRemote({ fs, dir: repoB, remote: 'origin', url: 'https://github.com/City/Other.git' })
})

const DOC = '要綱/要綱.md'

describe('同じリポジトリの参照先', () => {
	it('ref がなければ作業中の内容、at があればその時点を読む', async () => {
		const src = cfg('  条例: ../条例/空き家条例.md')
		expect((await resolveLinks(repoA, DOC, src)).条例).toMatchObject({ source: JOREI_V2, title: '空き家条例', from: 'repo' })
		expect((await resolveLinks(repoA, DOC, src, v1)).条例).toMatchObject({ source: JOREI_V1, oid: v1 })
	})

	it('ref に施行版のタグを書くと、その版に固定する（at より優先）。注記付きタグはコミットまでたどる', async () => {
		const src = cfg('  条例: { path: ../条例/空き家条例.md, ref: 施行/2026-04-01 }')
		const r = await resolveLinks(repoA, DOC, src)
		expect(r.条例).toMatchObject({ source: JOREI_V1, oid: v1 })
		expect((await resolveLinks(repoA, DOC, cfg('  条例: { path: ../条例/空き家条例.md, ref: ない }'))).条例.error).toContain('ない')
	})

	it('ref にはコミットハッシュも書ける（4桁以上の短縮も）', async () => {
		for (const ref of [v1, v1.slice(0, 7)]) {
			const r = await resolveLinks(repoA, DOC, cfg(`  条例: { path: ../条例/空き家条例.md, ref: "${ref}" }`))
			expect(r.条例).toMatchObject({ source: JOREI_V1, oid: v1 })
		}
		expect((await resolveLinks(repoA, DOC, cfg('  条例: { path: ../条例/空き家条例.md, ref: "0000000" }'))).条例.error).toContain('0000000')
	})

	it('repo が自分の origin と同じなら同じリポジトリとして扱う', async () => {
		const src = cfg('  条例: { repo: "https://github.com/CITY/self", path: 条例/空き家条例.md }')
		expect((await resolveLinks(repoA, DOC, src)).条例).toMatchObject({ from: 'repo', source: JOREI_V2 })
	})

	it('リポジトリの外・自分自身・ない文書は読まない', async () => {
		expect(() => linkedPath(DOC, '../../外.md')).toThrow()
		expect(() => linkedPath(DOC, '../.git/x.md')).toThrow()
		expect((await resolveLinks(repoA, DOC, cfg('  条例: ../../外.md'))).条例.error).toBeTruthy()
		expect((await resolveLinks(repoA, DOC, cfg('  条例: 要綱.md'))).条例.error).toContain('自分自身')
		expect((await resolveLinks(repoA, DOC, cfg('  条例: ない.md'))).条例.error).toContain('見つかりません')
	})

	it('画面から渡された別名ではなく、本文の設定ブロックを読み直す', async () => {
		expect(await resolveLinks(repoA, DOC, '# 設定なし\n')).toEqual({})
	})
})

describe('登録済みの別のリポジトリ', () => {
	it('origin が一致するリポジトリを、既定ブランチの最新またはタグの版で読む', async () => {
		const head = await resolveLinksWithUse(repoA, DOC, { 規則: { repo: 'https://github.com/city/other', path: '就業規則.md' } })
		expect(head.links.規則).toMatchObject({ from: 'local', title: '就業規則', oid: bOid })
		expect(head.used).toEqual([{ alias: '規則', repo: 'https://github.com/city/other', path: '就業規則.md', oid: bOid, from: 'local' }])
		const tagged = await resolveLinks(repoA, DOC, cfg('  規則: { repo: "https://github.com/city/other.git", path: 就業規則.md, ref: v1 }'))
		expect(tagged.規則).toMatchObject({ from: 'local', oid: bOid })
		expect(remote.calls).toBe(0)
	})
})

describe('リモートの参照先', () => {
	const SPEC = { 遠く: { repo: 'https://github.com/far/rules', path: '規則.md', ref: 'v2' } }

	it('許可するまで通信せず、許可を求める', async () => {
		const r = await resolveLinksWithUse(repoA, DOC, SPEC)
		expect(r.links.遠く).toMatchObject({ approve: 'https://github.com/far/rules' })
		expect(r.links.遠く.source).toBeUndefined()
		expect(remote.calls).toBe(0)
	})

	it('許可すると取得して保存し、取れないときは保存した内容を使う', async () => {
		await approveLinkRepo('https://github.com/far/rules.git')
		const r = await resolveLinksWithUse(repoA, DOC, SPEC)
		expect(r.links.遠く).toMatchObject({ from: 'remote', title: '遠くの規則', oid: 'a'.repeat(40) })
		expect(remote.calls).toBe(1)
		await resolveLinksWithUse(repoA, DOC, SPEC)
		expect(remote.calls).toBe(1)
		forgetFetched()
		remote.fail = true
		const off = await resolveLinksWithUse(repoA, DOC, SPEC)
		expect(off.links.遠く).toMatchObject({ from: 'cache', title: '遠くの規則' })
		expect(off.used[0]).toMatchObject({ from: 'cache', oid: 'a'.repeat(40) })
		const none = await resolveLinksWithUse(repoA, DOC, { 遠く: { ...SPEC.遠く, ref: 'v3' } })
		expect(none.links.遠く.error).toBe('offline')
		remote.fail = false
	})

	it('GitHub・GitLab として読めないホストには通信しない', async () => {
		const r = await resolveLinksWithUse(repoA, DOC, { x: { repo: 'https://evil.example.com/a/b', path: 'a.md' } })
		expect(r.links.x.error).toContain('evil.example.com')
		await expect(approveLinkRepo('https://github.com/only-owner')).rejects.toThrow()
	})
})

describe('別名の編集画面の候補', () => {
	it('このリポジトリ：文書・タグ（コミットまでたどる）・コミット', async () => {
		const r = await linkTargets(repoA)
		expect(r.where).toBe('repo')
		expect(r.docs.map((d) => d.path)).toContain('条例/空き家条例.md')
		expect(r.tags).toContainEqual({ name: '施行/2026-04-01', oid: v1 })
		expect(r.commits[0]).toMatchObject({ oid: v1, message: '初版' })
		expect((await linkTargets(repoA, 'https://github.com/city/self')).where).toBe('repo')
	})

	it('登録済みのリポジトリは origin で見つけ、手元から一覧を作る', async () => {
		const r = await linkTargets(repoA, 'https://github.com/city/other')
		expect(r).toMatchObject({ where: 'local', tags: [{ name: 'v1', oid: bOid }] })
		expect(r.docs.map((d) => d.path)).toEqual(['就業規則.md'])
		expect(await linkRepos(repoA)).toEqual([{ name: 'B', url: 'https://github.com/City/Other' }])
	})

	it('リモートは許可するまで通信しない', async () => {
		const url = 'https://github.com/far/list'
		const before = remote.calls
		expect(await linkTargets(repoA, url)).toMatchObject({ where: 'remote', approve: url, docs: [] })
		expect(remote.calls).toBe(before)
		await approveLinkRepo(url)
		expect(await linkTargets(repoA, url)).toMatchObject({ where: 'remote', docs: [{ path: '規則.md' }], tags: [{ name: 'v2' }] })
		expect((await linkTargets(repoA, 'https://evil.example.com/a/b')).error).toContain('evil.example.com')
	})
})
