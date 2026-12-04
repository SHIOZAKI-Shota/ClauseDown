import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { AlignmentType, Document, LevelFormat, Packer, Paragraph, Table, TableCell, TableRow, TextRun, VerticalMergeType } from 'docx'
import { articleTitle, parseLegal } from '../src/shared/legal-parser'
import { docToDocx } from '../src/shared/docx/document'
import { readDocx, type WordBlock, type WordContent } from '../src/shared/word-import/docx'
import { fromWord } from '../src/shared/word-import/convert'
import { parseXml } from '../src/shared/word-import/xml'

const xmlOf = (buf: Uint8Array) => {
	const out: Record<string, string> = {}
	for (const [k, v] of Object.entries(unzipSync(buf))) if (k.endsWith('.xml')) out[k] = strFromU8(v)
	return out
}

const p = (text: string, more: Partial<Extract<WordBlock, { kind: 'p' }>> = {}): WordBlock => ({
	kind: 'p',
	label: '',
	text,
	style: 'normal',
	outline: null,
	align: 'left',
	indent: 0,
	...more,
})
const content = (blocks: WordBlock[]): WordContent => ({ blocks, title: '', images: 0 })
const body = (text: string) => text.slice(text.indexOf('-->') + 4).trim()

describe('XML の読み取り', () => {
	it('要素・属性・文字・実体参照を読む', () => {
		const root = parseXml('<?xml version="1.0"?><a x="1&amp;2"><b>甲&lt;乙</b><c/><![CDATA[<raw>]]></a>')
		const a = root.children[0]
		expect(typeof a !== 'string' && a.attrs.x).toBe('1&2')
		expect(JSON.stringify(a)).toContain('甲<乙')
		expect(JSON.stringify(a)).toContain('<raw>')
	})
})

describe('Word から条文への変換', () => {
	it('ClauseDown が書き出した Word を読み戻すと、章・条・項・号の組み立てが元に戻る', async () => {
		const files = [
			'契約書/著作権譲渡契約書.md',
			'社内規程/就業規則.md',
			'条例・要綱/見本市空き家改修費補助金交付要綱.md',
			'条例・要綱/見本市空き家等の適正管理に関する条例.md',
			'契約書/業務委託契約書.md',
		]
		for (const f of files) {
			const md = readFileSync(`example_repository/${f}`, 'utf8')
			const src = parseLegal(md)
			const r = fromWord(readDocx(xmlOf(new Uint8Array(await docToDocx(src)))), 'x')
			const got = parseLegal(r.text)
			expect(got.title).toBe(src.title)
			expect(got.config.article.title).toBe(src.config.article.title)
			expect(got.chapters.map((c) => `${c.kind}:${c.title.replace(/[\s　]/g, '')}`)).toEqual(
				src.chapters.map((c) => `${c.kind}:${c.title.replace(/[\s　]/g, '')}`),
			)
			const arts = (d: typeof src) => d.chapters.flatMap((c) => c.articles)
			expect(arts(got).map((a) => `${a.label}${articleTitle(a, got)}`)).toEqual(arts(src).map((a) => `${a.label}${articleTitle(a, src)}`))
			const shape = (d: typeof src) =>
				arts(d).map((a) => (a.title === '遅延損害金' ? '' : a.paragraphs.map((x) => x.items.map((i) => i.children.length).join('.')).join(',')))
			expect(shape(got)).toEqual(shape(src))
		}
	})

	it('見出しが前の行の条、漢数字の号、イロハの細分を読み分ける', () => {
		const r = fromWord(
			content([
				p('就業規則', { align: 'center' }),
				p('第一章　総則'),
				p('（目的）'),
				p('第一条　この規則は、就業に関する事項を定める。'),
				p('２　この規則に定めのない事項は、法令による。'),
				p('第二条　次の各号に掲げる者に適用する。'),
				p('一　正社員'),
				p('二　有期社員'),
				p('イ　契約社員'),
				p('ロ　嘱託'),
				p('三　その他'),
				p('第三条　削除'),
				p('第五条　前条までの規定は準用する。'),
				p('附　則'),
				p('この規則は、令和八年四月一日から施行する。'),
			]),
			'x',
		)
		expect(r.title).toBe('就業規則')
		expect(r.text).toContain('chapter: { numeral: kanji }')
		expect(r.text).toContain('article: { numeral: kanji, title: above }')
		expect(r.text).toContain('item: { style: kanji }')
		expect(body(r.text)).toBe(
			[
				'## 総則',
				'',
				'### 目的',
				'- この規則は、就業に関する事項を定める。',
				'- この規則に定めのない事項は、法令による。',
				'',
				'###',
				'- 次の各号に掲げる者に適用する。',
				'  - 正社員',
				'  - 有期社員',
				'    - 契約社員',
				'    - 嘱託',
				'  - その他',
				'',
				'### {.deleted}',
				'',
				'### {n=5}',
				'- 前条までの規定は準用する。',
				'',
				'## 附　則 {supplement}',
				'- この規則は、令和八年四月一日から施行する。',
			].join('\n'),
		)
		const doc = parseLegal(r.text)
		expect(doc.chapters[0].articles.map((a) => a.label)).toEqual(['第一条', '第二条', '第三条', '第五条'])
	})

	it('見出しが条番号の右にある契約書を、前文・後文と分けて読む', () => {
		const r = fromWord(
			content([
				p('業務委託契約書', { outline: -1 }),
				p('甲と乙は、次のとおり契約を締結する。'),
				p('第1条（目的）'),
				p('甲は、乙に業務を委託する。'),
				p('第2条（委託料）'),
				p('1. 委託料は月額10万円とする。'),
				p('2. 甲は、次の方法で支払う。'),
				p('(1) 銀行振込'),
				p('(2) 現金'),
				p('本契約の成立を証するため、本書2通を作成する。'),
				p('2026年4月1日'),
				p('甲　見本株式会社', { text: '甲　見本株式会社\n　　代表取締役　見本太郎' }),
			]),
			'x',
		)
		expect(r.text).toContain('article: { numeral: arabic, title: inline }')
		expect(r.text).toContain('paragraph: { firstNumbered: true, numeral: arabic, hang: text }')
		expect(r.text).toContain('item: { style: paren }')
		expect(body(r.text)).toBe(
			[
				'甲と乙は、次のとおり契約を締結する。',
				'',
				'### 目的',
				'- 甲は、乙に業務を委託する。',
				'',
				'### 委託料',
				'- 委託料は月額10万円とする。',
				'- 甲は、次の方法で支払う。',
				'  - 銀行振込',
				'  - 現金',
				'',
				'## {closing}',
				'本契約の成立を証するため、本書2通を作成する。',
				'',
				'2026年4月1日',
				'',
				'甲　見本株式会社\\',
				'代表取締役　見本太郎',
			].join('\n'),
		)
	})

	it('丸数字は、項の番号の続きでなければ号として読む', () => {
		const r = fromWord(content([p('第１条（義務）　乙は、次の義務を負う。'), p('①　秘密の保持'), p('②　報告'), p('２　甲は、乙に協力する。')]), 'x')
		expect(body(r.text)).toBe(['### 義務', '- 乙は、次の義務を負う。', '  - 秘密の保持', '  - 報告', '- 甲は、乙に協力する。'].join('\n'))
		expect(r.text).toContain('item: { style: circled }')
		expect(r.text).toContain('numeral: fullwidth, hang: text')
	})

	it('本文の行頭の記号は Markdown として働かないようにする', () => {
		const r = fromWord(content([p('# 注意'), p('- 見出しではない'), p('第1条（目的）'), p('本契約は…')]), '既定の題名')
		expect(r.title).toBe('既定の題名')
		expect(body(r.text).split('\n').slice(0, 3)).toEqual(['\\# 注意', '', '\\- 見出しではない'])
	})

	it('条が見つからないときと、画像を読めなかったときに知らせる', () => {
		const r = fromWord({ blocks: [p('メモ')], title: '', images: 2 }, 'x')
		expect(r.warnings).toEqual([{ code: 'noArticles' }, { code: 'images', count: 2 }])
	})
})

describe('Word 文書の読み取り', () => {
	it('自動番号・見出しの書式・表の結合を読む', async () => {
		const doc = new Document({
			creator: 'test',
			title: '覚書',
			numbering: {
				config: [
					{
						reference: 'art',
						levels: [
							{ level: 0, format: LevelFormat.DECIMAL_FULL_WIDTH, text: '第%1条', alignment: AlignmentType.LEFT },
							{ level: 1, format: LevelFormat.JAPANESE_COUNTING, text: '%2', alignment: AlignmentType.LEFT },
						],
					},
				],
			},
			sections: [
				{
					children: [
						new Paragraph({ children: [new TextRun('（目的）')] }),
						new Paragraph({ numbering: { reference: 'art', level: 0 }, children: [new TextRun('本覚書は、次の事項を定める。')] }),
						new Paragraph({ numbering: { reference: 'art', level: 1 }, children: [new TextRun('納期')] }),
						new Paragraph({ numbering: { reference: 'art', level: 1 }, children: [new TextRun('検収')] }),
						new Paragraph({ children: [new TextRun('（期間）')] }),
						new Paragraph({ numbering: { reference: 'art', level: 0 }, children: [new TextRun({ text: '一年とする。' })] }),
						new Table({
							rows: [
								new TableRow({
									children: [
										new TableCell({ columnSpan: 2, children: [new Paragraph('区分')] }),
										new TableCell({ children: [new Paragraph('額')] }),
									],
								}),
								new TableRow({
									children: [
										new TableCell({ verticalMerge: VerticalMergeType.RESTART, children: [new Paragraph('基本')] }),
										new TableCell({ children: [new Paragraph('A|B')] }),
										new TableCell({ children: [new Paragraph('1')] }),
									],
								}),
								new TableRow({
									children: [
										new TableCell({ verticalMerge: VerticalMergeType.CONTINUE, children: [new Paragraph('')] }),
										new TableCell({ children: [new Paragraph('C')] }),
										new TableCell({ children: [new Paragraph('2')] }),
									],
								}),
							],
						}),
					],
				},
			],
		})
		const w = readDocx(xmlOf(new Uint8Array(await Packer.toBuffer(doc))))
		expect(w.title).toBe('覚書')
		const labels = w.blocks.flatMap((b) => (b.kind === 'p' ? [b.label] : []))
		expect(labels).toEqual(['', '第１条　', '一　', '二　', '', '第２条　'])
		expect(w.blocks.at(-1)).toEqual({
			kind: 'table',
			rows: [
				['>', '区分', '額'],
				['基本', 'A|B', '1'],
				['^', 'C', '2'],
			],
		})
		const r = fromWord(w, 'x')
		expect(r.title).toBe('覚書')
		expect(body(r.text)).toBe(
			[
				'### 目的',
				'- 本覚書は、次の事項を定める。',
				'  - 納期',
				'  - 検収',
				'',
				'### 期間',
				'- 一年とする。',
				'  | > | 区分 | 額 |',
				'  | --- | --- | --- |',
				'  | 基本 | A｜B | 1 |',
				'  | ^ | C | 2 |',
			].join('\n'),
		)
	})
})

const pickedPath = { value: '' }
vi.mock('../src/main/dialogs', () => ({ pickFile: async () => pickedPath.value }))
vi.mock('../src/main/settings', () => ({
	getToken: async () => null,
	loadSettings: async () => ({ repos: [], author: { name: 'テスト', email: 't@example.com' }, username: '' }),
}))

describe('Word 文書からリポジトリを作る', () => {
	const sample = async () => {
		const md = readFileSync('example_repository/契約書/著作権譲渡契約書.md', 'utf8')
		const file = join(mkdtempSync(join(tmpdir(), 'clausedown-word-')), '譲渡契約.docx')
		writeFileSync(file, await docToDocx(parseLegal(md)))
		return { md, file }
	}

	it('変換した文書を最初の版として記録する', async () => {
		const w = await import('../src/main/word-import')
		const git = await import('../src/main/git')
		const { md, file } = await sample()
		pickedPath.value = file
		expect(await w.pickWordFile(null)).toEqual({ path: file, name: '譲渡契約' })
		const dir = join(mkdtempSync(join(tmpdir(), 'clausedown-word-repo-')), '新しいリポジトリ')
		const r = await w.importWord(dir, file)
		expect(r.path).toBe(`${parseLegal(md).title}.md`)
		const [last] = await git.log(dir)
		expect(last.message).toContain('Word 文書「譲渡契約.docx」から取り込む')
		expect((await git.listDocs(dir)).map((d) => [d.path, d.changed])).toEqual([[r.path, false]])
		expect(readFileSync(join(dir, r.path), 'utf8')).toContain('<!-- clausedown')
		await expect(w.importWord(join(dir, '..', '別'), file)).rejects.toThrow('選び直して')
	})

	it('選んでいないファイルと、Word でないファイルは取り込まない', async () => {
		const w = await import('../src/main/word-import')
		const dir = join(mkdtempSync(join(tmpdir(), 'clausedown-word-repo-')), 'x')
		await expect(w.importWord(dir, '/etc/hosts')).rejects.toThrow('選び直して')
		const bad = join(mkdtempSync(join(tmpdir(), 'clausedown-word-')), 'bad.docx')
		writeFileSync(bad, 'not a zip')
		pickedPath.value = bad
		await w.pickWordFile(null)
		await expect(w.importWord(dir, bad)).rejects.toThrow('.docx')
		expect(existsSync(dir)).toBe(false)
	})

	it('展開後の大きさを偽った圧縮ファイルは、展開する前に断る', async () => {
		const w = await import('../src/main/word-import')
		const zip = Buffer.from(zipSync({ 'word/document.xml': strToU8('<w:document/>') }))
		for (let i = 0; i + 4 <= zip.length; i++) {
			const sig = zip.readUInt32LE(i)
			if (sig === 0x04034b50) zip.writeUInt32LE(0xfffffff0, i + 22)
			if (sig === 0x02014b50) zip.writeUInt32LE(0xfffffff0, i + 24)
		}
		const file = join(mkdtempSync(join(tmpdir(), 'clausedown-word-')), 'bomb.docx')
		writeFileSync(file, zip)
		await expect(w.convertDocx(file, 'x')).rejects.toThrow('大きすぎます')
	})

	it('記録に失敗したら、作ったフォルダを消す', async () => {
		const w = await import('../src/main/word-import')
		const igit = (await import('../src/main/igit')).default
		const { file } = await sample()
		pickedPath.value = file
		await w.pickWordFile(null)
		const dir = join(mkdtempSync(join(tmpdir(), 'clausedown-word-repo-')), 'y')
		const spy = vi.spyOn(igit, 'commit').mockRejectedValueOnce(new Error('書き込めません'))
		await expect(w.importWord(dir, file)).rejects.toThrow('書き込めません')
		spy.mockRestore()
		expect(existsSync(dir)).toBe(false)
	})

	it('文書のファイル名に使えない文字を除く', async () => {
		const w = await import('../src/main/word-import')
		expect(w.docName('A/B:契約書?')).toBe('AB契約書.md')
		expect(w.docName('...')).toBe('document.md')
	})
})
