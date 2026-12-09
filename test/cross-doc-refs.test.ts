import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { parseLegal, resolveRefs } from '../src/shared/legal-parser'
import { withLinks, type ExtDocs } from '../src/shared/legal-doc'
import { aliasUses, collectRefs, renameAliasRefs } from '../src/shared/legal-refs'
import { renderDoc } from '../src/shared/legal-renderer'
import { compareSources } from '../src/shared/article-diff'
import { docToDocx } from '../src/shared/docx-export'
import { toHouritsu } from '../src/shared/houritsu'
import { backRefs, checkDoc } from '../src/shared/doc-view'
import { DEFAULT_CONFIG, readConfig, readRawLinks, setConfigValue, writeConfig, writeLinks } from '../src/shared/config'
import { relPathOf, rootPathOf } from '../src/shared/link-spec'
import { extDocsOf } from '../src/shared/link-docs'
import { refInDoc } from '../src/shared/legal-styles'
import { extractClauses } from '../src/shared/clauses'

const JOREI = `# 空き家等適正管理条例
### 目的 {#目的}
- この条例は、目的を定める。
- 第2項の本文。
  - 第1号
  - 第2号
### 定義 {#定義}
- 用語を定める。
### 旧規定 {#旧 .deleted}
`

const CONFIG = `<!-- clausedown
over_links:
  条例: 空き家条例.md
  規則:
    repo: https://github.com/city/kisoku
    path: 規則.md
    ref: 施行/2026-04-01
-->`

const YOKO = `# 補助金交付要綱
${CONFIG}
### 趣旨 {#趣旨}
- この要綱は、[[条例#目的:2]]の定めるところによる。
- 必要な事項は[[規則]]で定める。
### 対象
- [[条例#目的:2:1]]及び[[条例#定義]]に当たるもの。[[趣旨]]による。
`

const ext = (): ExtDocs => ({ 条例: parseLegal(JOREI), 規則: { missing: '取得できません' } })
const linked = (src = YOKO, e: ExtDocs | undefined = ext()) => withLinks(parseLegal(src), e)

describe('over_links の設定', () => {
	it('別名を読み、知らないキーとして警告しない', () => {
		const r = readConfig(YOKO)
		expect(r.warnings).toEqual([])
		expect(r.links.条例).toEqual({ path: '空き家条例.md' })
		expect(r.links.規則).toEqual({ repo: 'https://github.com/city/kisoku', path: '規則.md', ref: '施行/2026-04-01' })
	})

	it('不正な値は警告して使わない', () => {
		const r = readConfig(`<!-- clausedown
over_links:
  "a#b": x.md
  絶対: /etc/passwd.md
  外: { repo: "http://example.com/a/b", path: a.md }
  上: { repo: "https://github.com/a/b", path: ../a.md }
  拡張子: a.txt
  ref: { path: a.md, ref: "a..b" }
  数: { path: a.md, ref: 0123456 }
  constructor: ok.md
-->`)
		expect(Object.keys(r.links)).toEqual(['constructor'])
		expect(r.warnings).toHaveLength(7)
	})

	it('over_links が表でなければ警告する', () => {
		expect(readConfig('<!-- clausedown\nover_links: 1\n-->').warnings).toHaveLength(1)
	})

	it('書式を画面で変えても over_links は残る（誤りのある行も消さない）', () => {
		const src = YOKO.replace('    ref: 施行/2026-04-01\n', '    ref: 施行/2026-04-01\n  壊れ: a.txt\n')
		const out = writeConfig(src, setConfigValue(DEFAULT_CONFIG, 'item.style', 'circled'))
		const r = readConfig(out)
		expect(r.config.item.style).toBe('circled')
		expect(r.links.条例).toEqual({ path: '空き家条例.md' })
		expect(r.links.規則.ref).toBe('施行/2026-04-01')
		expect(out).toContain('壊れ: a.txt')
		expect(writeConfig(out, DEFAULT_CONFIG)).toContain('over_links:')
	})
})

describe('他の文書の条参照の置き換え', () => {
	it('参照先の題名と番号付けで、参照する側の言い回しにする', () => {
		const doc = linked()
		const a = doc.chapters[0].articles
		expect(resolveRefs(a[0].paragraphs[0].text, doc)).toBe('この要綱は、空き家等適正管理条例第1条第2項の定めるところによる。')
		expect(resolveRefs(a[1].paragraphs[0].text, doc)).toBe('空き家等適正管理条例第1条第2項第1号及び空き家等適正管理条例第2条に当たるもの。第1条による。')
	})

	it('参照先で条を足すと番号が追いかける', () => {
		const next = JOREI.replace('### 目的 {#目的}', '### 前文\n- 前に足した条。\n### 目的 {#目的}')
		const doc = linked(YOKO, { 条例: parseLegal(next) })
		expect(resolveRefs('[[条例#目的:2]]', doc)).toBe('空き家等適正管理条例第2条第2項')
	})

	it('[[別名]] と [[別名#]] は文書の題名にする。読めない文書は置き換えない', () => {
		const doc = linked()
		expect(resolveRefs('[[条例]]', doc)).toBe('空き家等適正管理条例')
		expect(resolveRefs('[[条例#]]', doc)).toBe('空き家等適正管理条例')
		expect(resolveRefs('[[規則]]', doc)).toBe('[[規則]]')
	})

	it('参照先を引く前（ext なし）は置き換えない。parseLegal のキャッシュは汚さない', () => {
		const plain = parseLegal(YOKO)
		expect(resolveRefs('[[条例#目的]]', plain)).toBe('[[条例#目的]]')
		linked()
		expect(parseLegal(YOKO).ext).toBeUndefined()
	})

	it('英米・独・仏の書式では文書名を後ろに付ける', () => {
		expect(refInDoc({ id: 'contract', lang: 'en' }, 'Section 5', 'Leave Policy')).toBe('Section 5 of the Leave Policy')
		expect(refInDoc({ id: 'contract', lang: 'en' }, 'Section 5', 'The Leave Policy')).toBe('Section 5 of The Leave Policy')
		expect(refInDoc({ id: 'de', lang: 'de' }, '§ 5', 'Urlaubsordnung')).toBe('§ 5 Urlaubsordnung')
		expect(refInDoc({ id: 'fr', lang: 'fr' }, "l'article 5", 'Le règlement')).toBe("l'article 5 du règlement")
		expect(refInDoc({ id: 'decimal', lang: 'ja' }, '1.2', '規程')).toBe('規程の1.2')
		const en = `# Agreement\n${CONFIG.replace('over_links:', 'doc: { style: contract }\nover_links:')}\n### Scope\n1. See [[条例#目的:2]].\n`
		const doc = withLinks(parseLegal(en), ext())
		expect(resolveRefs('[[条例#目的:2]]', doc)).toMatch(/of the 空き家等適正管理条例$/)
	})

	it('プレビュー・新旧対照表・Word・法令形式でも置き換える', async () => {
		const html = renderDoc(linked())
		expect(html).toContain('空き家等適正管理条例第1条第2項の定めるところ')
		expect(html).toContain('空き家等適正管理条例第2条')
		const rows = compareSources(YOKO, YOKO.replace('対象', '適用対象'), { old: ext(), new: ext() })
		expect(rows.flatMap((r) => r.newParts.map((p) => p.text)).join('')).toContain('空き家等適正管理条例第2条')
		const xml = strFromU8(unzipSync(new Uint8Array(await docToDocx(linked())))['word/document.xml'])
		expect(xml).toContain('空き家等適正管理条例第1条第2項')
		expect(toHouritsu(YOKO, ext())).toContain('空き家等適正管理条例第1条第2項')
	})
})

describe('collectRefs と確認', () => {
	it('参照ごとに状態を返す', () => {
		const src = `${YOKO}- [[ない#目的]] [[条例#ない]] [[条例#旧]] [[規則#目的]] [[nothing]]\n`
		const hits = collectRefs(src, linked(src))
		const by = Object.fromEntries(hits.map((h) => [h.name, h]))
		expect(by['条例#目的'].status).toBe('ok')
		expect(hits.find((h) => h.name === '条例#目的')?.from.article?.title).toBe('趣旨')
		expect(by['規則'].status).toBe('unavailable')
		expect(by['趣旨'].status).toBe('ok')
		expect(by['ない#目的'].status).toBe('missingDoc')
		expect(by['条例#ない'].status).toBe('missingArticle')
		expect(by['条例#旧'].status).toBe('deleted')
		expect(by['nothing'].status).toBe('missingArticle')
		expect(collectRefs(src, parseLegal(src)).find((h) => h.name === '条例#目的')?.status).toBe('pending')
	})

	it('checkDoc は見つからない参照・読めない文書・削除された条を出す', () => {
		const src = `${YOKO}- [[ない#目的]] [[条例#ない]] [[条例#旧]]\n`
		const msgs = checkDoc(src, ext()).map((i) => i.message)
		expect(msgs.some((m) => m.includes('「ない」が設定（over_links）にありません'))).toBe(true)
		expect(msgs.some((m) => m.includes('空き家等適正管理条例に「ない」という名前の条がありません'))).toBe(true)
		expect(msgs.some((m) => m.includes('削除された条（空き家等適正管理条例第3条）'))).toBe(true)
		expect(msgs.some((m) => m.includes('文書「規則」を読めません：取得できません'))).toBe(true)
	})

	it('別名を消すと確認に出る', () => {
		const src = YOKO.replace('  条例: 空き家条例.md\n', '')
		expect(checkDoc(src, ext()).some((i) => i.message.includes('「条例」が設定'))).toBe(true)
	})

	it('自分の文書の削除された条を指す参照も確認に出す', () => {
		const src = '# 規程\n### 旧 {#old .deleted}\n### 本則\n- [[old]]による。\n'
		expect(checkDoc(src).some((i) => i.severity === 'warning' && i.message.includes('削除された条'))).toBe(true)
	})

	it('参照元の一覧には他の文書の条への参照を混ぜない', () => {
		const doc = linked()
		const refs = backRefs(YOKO, doc)
		expect([...refs.keys()]).toEqual([doc.chapters[0].articles[0].line])
	})

	it('# を含む条の名前は警告する。別名と同じ条の名前も警告し、条を優先する', () => {
		expect(parseLegal('# t\n### a {#x#y}\n- 本文\n').warnings.some((w) => w.includes('# は使えません'))).toBe(true)
		const src = YOKO.replace('### 対象', '### 対象 {#条例}')
		const doc = linked(src)
		expect(doc.warnings.some((w) => w.includes('他の文書の別名と同じ'))).toBe(true)
		expect(resolveRefs('[[条例]]', doc)).toBe('第2条')
		expect(resolveRefs('[[条例#]]', doc)).toBe('空き家等適正管理条例')
	})

	it('[[constructor#x]] や存在しない別名で落ちない', () => {
		const doc = linked()
		expect(resolveRefs('[[constructor#x]]', doc)).toBe('[[constructor#x]]')
		expect(resolveRefs('[[__proto__#x]]', doc)).toBe('[[__proto__#x]]')
		expect(resolveRefs('[[toString]]', doc)).toBe('[[toString]]')
	})
})

describe('その他', () => {
	it('extDocsOf は読めなかったものを missing にし、参照先の別名はたどらない', () => {
		const e = extDocsOf({ a: { source: YOKO }, b: { error: 'x' } })!
		expect('missing' in e.b && e.b.missing).toBe('x')
		const a = e.a as ReturnType<typeof parseLegal>
		expect(Object.keys(a.links)).toEqual([])
	})

	it('条項ライブラリの付け替えの対象に他の文書の条を含めない', () => {
		const clauses = extractClauses(YOKO, 'a.md', '要綱')
		expect(clauses[1].refs.map((r) => r.id)).toEqual(['趣旨'])
		expect(clauses[0].refs).toEqual([])
	})
})

describe('別名の編集画面', () => {
	it('別名だけを書き換え、設定ブロックの他の行とコメントは残す', () => {
		const md = '# 要綱\n<!-- clausedown\narticle: { numeral: arabic } # 算用数字\nover_links:\n  旧: a.md\n-->\n本文\n'
		const out = writeLinks(md, { 条例: { path: '../条例/x.md' }, 規則: { path: 'r.md', repo: 'https://github.com/a/b', ref: 'v1' } })
		expect(out).toContain('article: { numeral: arabic } # 算用数字')
		expect(readConfig(out).config.article.numeral).toBe('arabic')
		expect(readConfig(out).links).toEqual({
			条例: { path: '../条例/x.md' },
			規則: { path: 'r.md', repo: 'https://github.com/a/b', ref: 'v1' },
		})
		expect(out).toMatch(/条例: \.\.\/条例\/x\.md/)
		expect(Object.keys(readRawLinks(out))).toEqual(['条例', '規則'])
		expect(out.endsWith('-->\n本文\n')).toBe(true)
	})

	it('設定ブロックがなければ題名の後に作り、別名がなくなれば消す', () => {
		const added = writeLinks('# 要綱\n本文\n', { 条例: { path: 'x.md' } })
		expect(added).toBe('# 要綱\n<!-- clausedown\nover_links:\n  条例: x.md\n-->\n本文\n')
		expect(writeLinks(added, {})).toBe('# 要綱\n本文\n')
		const keep = writeLinks('# a\n<!-- clausedown\narticle: { numeral: arabic }\nover_links:\n  x: a.md\n-->\n', {})
		expect(keep).toBe('# a\n<!-- clausedown\narticle: { numeral: arabic }\n-->\n')
	})

	it('数字だけの短縮ハッシュは引用符で囲んで書く', () => {
		const out = writeLinks('# a\n', { x: { path: 'a.md', ref: '0123456' } })
		expect(readConfig(out).links.x.ref).toBe('0123456')
	})

	it('別名を使っている参照を数え、改名に合わせて書き換える', () => {
		const src = '# a\n### 目的 {#目的}\n- [[条例#目的:2]]と[[条例]]と[[条例 # 趣旨]]、[[目的]]、[[規則#x]]\n'
		const doc = parseLegal(src)
		expect(aliasUses(src, '条例', doc)).toHaveLength(3)
		expect(renameAliasRefs(src, '条例', '本条例', doc)).toContain('[[本条例#目的:2]]と[[本条例]]と[[本条例#趣旨]]、[[目的]]、[[規則#x]]')
		expect(renameAliasRefs(src, '条例', '目的', doc)).toContain('[[目的#]]')
		expect(aliasUses(src, '目的', doc)).toHaveLength(0)
	})

	it('同じリポジトリのパスを相互に変換する', () => {
		expect(rootPathOf('要綱/要綱.md', '../条例/x.md')).toBe('条例/x.md')
		expect(rootPathOf('a.md', '../x.md')).toBeNull()
		expect(relPathOf('要綱/要綱.md', '条例/x.md')).toBe('../条例/x.md')
		expect(relPathOf('要綱/要綱.md', '要綱/別.md')).toBe('別.md')
		expect(relPathOf('a.md', 'b/c.md')).toBe('b/c.md')
		expect(relPathOf('a/b/c.md', 'a/d.md')).toBe('../d.md')
	})
})

describe('他人の文書から来る値の扱い', () => {
	it('参照先の題名の Markdown の書式は外して差し込む', () => {
		const target = parseLegal('# [ここを押す](https://phish.example) *規程*\n### 目的 {#目的}\n- a\n')
		const ext: ExtDocs = { 規程: target }
		const doc = withLinks(parseLegal('# a\n<!-- clausedown\nover_links:\n  規程: x.md\n-->\n- [[規程#目的]]\n'), ext)
		expect(resolveRefs('[[規程#目的]]', doc)).not.toMatch(/[[\]*(]/)
		expect(renderDoc(doc)).not.toContain('phish.example')
	})

	it('別名は50件まで。__proto__ も書き戻しで消えない', () => {
		const many = Array.from({ length: 51 }, (_, i) => `  a${i}: a${i}.md`).join('\n')
		const r = readConfig(`<!-- clausedown\nover_links:\n${many}\n-->`)
		expect(Object.keys(r.links)).toHaveLength(50)
		expect(r.warnings).toHaveLength(1)
		const out = writeLinks('# a\n', { __proto__x: { path: 'x.md' }, ['__proto__']: { path: 'p.md' } })
		expect(Object.keys(readRawLinks(out))).toContain('__proto__')
	})
})
