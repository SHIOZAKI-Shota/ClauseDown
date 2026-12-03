import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron, type ElectronApplication, type Page } from 'playwright-core'
import electronPath from 'electron'
import { addDays } from '../../src/shared/schedule'
import { listSignatures } from '../../src/main/pdf-sign'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const repos: { name: string; dir: string }[] = []
vi.mock('../../src/main/settings', () => ({
	getToken: async () => null,
	loadSettings: async () => ({ repos, author: { name: 'テスト', email: 't@example.com' }, username: '' }),
}))
const git = await import('../../src/main/git')
const sch = await import('../../src/main/schedule')

const DOC = '就業規則.md'
const p = (n: number) => String(n).padStart(2, '0')
const d = new Date()
const today = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`

let tmp = ''
let dir = ''
let overdueId = ''
let app: ElectronApplication
let win: Page
const errors: string[] = []

const store = (code: string) =>
	win.evaluate(`(() => { const s = document.querySelector('#__nuxt').__vue_app__.config.globalProperties.$pinia._s.get('app'); ${code} })()`)
const seen = (text: string) => win.getByText(text).filter({ visible: true }).first().waitFor()

beforeAll(async () => {
	if (!fs.existsSync(join(ROOT, 'out/main/index.js'))) throw new Error('先に npm run build でアプリをビルドしてください')
	tmp = fs.mkdtempSync(join(os.tmpdir(), 'clausedown-e2e-'))
	dir = join(tmp, 'テスト社_規程')
	fs.mkdirSync(dir)
	repos.push({ name: 'テスト社_規程', dir })

	await git.initRepo(dir)
	await git.createDoc(dir, DOC, '就業規則')
	await git.saveVersion(dir, { message: '初版', effectiveDate: addDays(today, 30), docPath: DOC })
	overdueId = (await sch.saveEvent(dir, { kind: 'submit', title: '規程の提出', docPath: DOC, date: addDays(today, -10) })).id
	await sch.saveEvent(dir, { kind: 'notify', title: '労基署への届出', docPath: DOC, date: addDays(today, 14) })

	const userData = join(tmp, 'user-data')
	fs.mkdirSync(userData)
	const settings = {
		repos,
		author: { name: 'テスト', email: 't@example.com' },
		username: 'x-access-token',
		current: dir,
		prefs: { syncOnStart: false, notifyDue: false, reopenLastDoc: false, opening: false },
	}
	fs.writeFileSync(join(userData, 'settings.json'), JSON.stringify(settings), 'utf8')

	// VS Code のターミナルなどで ELECTRON_RUN_AS_NODE が付いていると、Electron が Node として動いてアプリが起動しない
	const env = Object.fromEntries(Object.entries(process.env).filter(([k, v]) => k !== 'ELECTRON_RUN_AS_NODE' && v !== undefined)) as Record<string, string>
	// アプリの場所は「.」で渡す。ROOT は末尾が「\」で、Windows ではそれが引用符の終わりと読まれ、次の引数とつながるため
	app = await _electron.launch({ executablePath: electronPath as unknown as string, args: ['.', `--user-data-dir=${userData}`], cwd: ROOT, env })
	win = await app.firstWindow()
	win.on('pageerror', (e) => errors.push(e.message))
	await win.setViewportSize({ width: 1280, height: 800 })
	await win.getByText('これからの期日').first().waitFor({ timeout: 60000 })
})

afterAll(async () => {
	await app?.close().catch(() => {})
	if (tmp) fs.rmSync(tmp, { recursive: true, force: true })
})

describe('画面', () => {
	it('トップページに、すべてのリポジトリの期日・有効期間（期限切れとこれから）が出る', async () => {
		await win.getByText('規程の提出').first().waitFor({ state: 'visible', timeout: 10000 })
		await win.getByText('労基署への届出').first().waitFor({ state: 'visible', timeout: 10000 })
	})

	it('左のペインをすべてのリポジトリの期日・有効期間に切り替え、一覧から済みにすると記録に残る', async () => {
		await win.getByRole('radio', { name: 'すべてのリポジトリの期日・有効期間' }).click()
		await win.getByRole('button', { name: 'その他の操作' }).first().waitFor()
		await win.getByRole('radio', { name: '一覧' }).click()
		await win.getByRole('checkbox', { name: '済みにする' }).first().click()
		await expect.poll(async () => (await sch.listEvents(dir)).find((e) => e.id === overdueId)?.done, { timeout: 10000 }).toEqual([addDays(today, -10)])
		await win.getByRole('radio', { name: 'タイムライン' }).click()
		await win.getByRole('radio', { name: '最近開いた文書' }).click()
	})

	it('リポジトリ・編集・改定履歴・新旧対照表・施行・納品・期日・有効期間の画面を開ける', async () => {
		await store(`s.view = 'docs'`)
		await seen('就業規則')
		await store(`s.openDoc(${JSON.stringify(DOC)})`)
		await win.locator('.cm-editor').first().waitFor()
		await expect(win.locator('.cm-content').first().textContent()).resolves.toContain('就業規則')
		for (const v of ['history', 'compare', 'releases']) {
			await store(`s.view = '${v}'`)
			await win.waitForTimeout(500)
		}
		await store(`s.openSchedule()`)
		await win.getByRole('button', { name: '期日の追加' }).first().waitFor()
		await expect(win.getByText('労基署への届出').first().isVisible()).resolves.toBe(true)
	})

	it('アプリの設定とリポジトリの設定（期日の種類）を開ける', async () => {
		await store(`s.openSettings('setup', 'due')`)
		await seen('期日をデスクトップに通知する')
		await store(`s.openSettings('repo', 'kinds')`)
		await win.getByRole('button', { name: '種類を足す' }).waitFor()
	})

	it('設定で英語に切り替えると、画面とメニューが英語になり、日本語に戻せる', async () => {
		await store(`s.setPrefs({ language: 'en' })`)
		await store(`s.view = 'home'`)
		await seen('Upcoming due dates')
		await expect.poll(() => win.evaluate(() => document.documentElement.lang)).toBe('en')
		if (process.platform === 'darwin') {
			const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((i) => i.label) ?? [])
			expect(labels).toContain('Edit')
		}
		await store(`s.view = 'docs'`)
		await store(`s.openDoc(${JSON.stringify(DOC)})`)
		await win.locator('.cm-editor').first().waitFor()
		await win.getByRole('button', { name: 'Save version' }).first().waitFor()
		await store(`s.openSettings('setup', 'due')`)
		await seen('Show desktop notifications for due dates')
		await store(`s.setPrefs({ language: 'ja' })`)
		await seen('期日をデスクトップに通知する')
	})

	it('電子署名：設定で鍵と自己署名の証明書を作ると、版と書き出した PDF に署名が入る', async () => {
		await store(`s.openSettings('setup', 'signature')`)
		await seen('版に署名する')
		const chipBuilt = fs
			.readdirSync(join(ROOT, 'native/keychip'))
			.some((f) => f.startsWith(`clausedown-keychip.${process.platform}-${process.arch}`) && f.endsWith('.node'))
		if (chipBuilt) {
			await seen('鍵の保管場所')
			await win.getByRole('radio', { name: 'safeStorage に保管', exact: true }).click()
		}
		await win.getByRole('button', { name: '鍵を作成' }).click()
		await win
			.getByText(/^SHA256:/)
			.first()
			.waitFor({ timeout: 15000 })
		await win.getByRole('tab', { name: 'PDF', exact: true }).click()
		await win.getByRole('button', { name: '証明書を追加' }).click()
		await win.getByRole('menuitem', { name: '自己署名の証明書を作成' }).click()
		await win.getByLabel('名前').filter({ visible: true }).first().fill('個人')
		await win.getByRole('button', { name: '自己署名の証明書を作成' }).click()
		await win.getByRole('button', { name: '証明書を書き出し' }).waitFor({ timeout: 30000 })
		await seen('既定')
		if (process.env.CLAUSEDOWN_SHOTS) await win.screenshot({ path: join(process.env.CLAUSEDOWN_SHOTS, 'signing-settings.png'), fullPage: true })
		const mynaBuilt = fs
			.readdirSync(join(ROOT, 'native/myna'))
			.some((f) => f.startsWith(`clausedown-myna.${process.platform}-${process.arch}`) && f.endsWith('.node'))
		if (mynaBuilt) {
			await win.getByRole('button', { name: '証明書を追加' }).click()
			await win.getByRole('menuitem', { name: 'マイナンバーカードを追加' }).click()
			await win
				.getByText(/カードリーダーが見つかりません|カードが未設置です|リーダー：/)
				.first()
				.waitFor()
			if (process.env.CLAUSEDOWN_SHOTS) await win.screenshot({ path: join(process.env.CLAUSEDOWN_SHOTS, 'signing-myna.png') })
		}

		await win.evaluate(`window.api.writeDoc(${JSON.stringify(dir)}, ${JSON.stringify(DOC)}, '# 就業規則\\n\\n### 目的\\n- 署名のテスト\\n')`)
		await win.evaluate(`window.api.saveVersion(${JSON.stringify(dir)}, { message: '署名つきの版' })`)
		const { execFileSync } = await import('node:child_process')
		expect(execFileSync('git', ['cat-file', 'commit', 'HEAD'], { cwd: dir }).toString()).toContain('gpgsig -----BEGIN SSH SIGNATURE-----')

		const out = join(tmp, 'signed.pdf')
		await app.evaluate(({ dialog }, path) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
		}, out)
		const req = { kind: 'doc', format: 'pdf', source: '# 就業規則\n\n### 目的\n- 本文\n', name: 'x', dir, docPath: DOC, sign: true }
		await win.evaluate(`window.api.exportFile(${JSON.stringify(req)})`)
		const pdf = fs.readFileSync(out).toString('latin1')
		expect(pdf).toContain('/ETSI.CAdES.detached')
		expect(pdf).toMatch(/\/ByteRange\s*\[/)
		expect(listSignatures(new Uint8Array(fs.readFileSync(out))).map((x) => x.signer)).toEqual(['テスト'])

		const corp = await win.evaluate<{ id: string }>(`window.api.createSelfSignedCert({ name: '見本株式会社 代表取締役', label: '法人' })`)
		await win.evaluate(`window.api.exportFile(${JSON.stringify({ ...req, certId: corp.id })})`)
		expect(listSignatures(new Uint8Array(fs.readFileSync(out))).map((x) => x.signer)).toEqual(['見本株式会社 代表取締役'])
		await win.evaluate(`window.api.setRepoPdfCert(${JSON.stringify(dir)}, ${JSON.stringify(corp.id)})`)
		await win.evaluate(`window.api.exportFile(${JSON.stringify(req)})`)
		expect(listSignatures(new Uint8Array(fs.readFileSync(out))).map((x) => x.signer)).toEqual(['見本株式会社 代表取締役'])
		await win.evaluate(`window.api.setRepoPdfCert(${JSON.stringify(dir)}, null)`)
	})

	it('表紙と目次：PDF の 1 ページ目が表紙で、目次の番号がその条のあるページと合う', async () => {
		const out = join(tmp, 'cover-toc.pdf')
		await app.evaluate(({ dialog }, path) => {
			dialog.showSaveDialog = async () => ({ canceled: false, filePath: path })
		}, out)
		const source = [
			'# 就業規則',
			'',
			'::: cover',
			'{center size=26pt}',
			'表紙の題名',
			':::',
			'',
			'[[_TOC_]]',
			'',
			'## 総則',
			'',
			'### 目的',
			'- 本文',
			'',
			'{break}',
			'## 服務',
			'',
			'### 規律',
			'- 本文',
			'',
		].join('\n')
		const req = { kind: 'doc', format: 'pdf', source, name: 'x', dir, docPath: DOC, sign: true, style: { pageNumbers: true } }
		await win.evaluate(`window.api.exportFile(${JSON.stringify(req)})`)
		const bytes = new Uint8Array(fs.readFileSync(out))
		expect(listSignatures(bytes).length).toBe(1)
		const { PDF } = await import('@libpdf/core')
		const pages = (await PDF.load(bytes)).extractText().map((p) => p.text.normalize('NFKC').replace(/\s+/g, ''))
		expect(pages.length).toBe(4)
		expect(pages[0]).toContain('表紙の題名')
		expect(pages[0]).not.toContain('/')
		expect(pages[1]).toContain('目次')
		expect(pages[1]).toMatch(/第1条\(目的\)2/)
		expect(pages[1]).toMatch(/第2条\(規律\)3/)
		expect(pages[1]).toContain('1/3')
		expect(pages[2]).toContain('目的')
		expect(pages[3]).toContain('規律')
		expect(pages[3]).toContain('3/3')
		const doc = await PDF.load(bytes)
		const refs = doc.getPages().map((p) => p.ref.toString())
		const targets = doc
			.getPage(1)!
			.getLinkAnnotations()
			.map((l) => {
				const a = l.getAction()
				return a?.type === 'goto' ? refs.indexOf(String(a.destination.page)) : -1
			})
		expect(targets).toEqual([2, 2, 3, 3])
	})

	it('電子署名：挿入メニューから丸印を作って署名欄に入れると、プレビューに印影が出る', async () => {
		await store(`s.view = 'docs'`)
		await store(`s.openDoc(${JSON.stringify(DOC)})`)
		await win.locator('.cm-editor').first().waitFor()
		await win.getByRole('button', { name: '挿入' }).first().click()
		await win.getByRole('menuitem', { name: '印影・署名' }).click()
		await win.getByRole('textbox').filter({ visible: true }).first().fill('山田')
		await win.getByRole('button', { name: '挿入' }).click()
		await win.getByRole('button', { name: '署名欄に挿入' }).click()
		await expect.poll(() => win.locator('.cm-content').first().textContent(), { timeout: 10000 }).toMatch(/!\[山田\]\(images\/.+\.png\)\{seal\}/)
		await expect.poll(() => win.locator('.cm-content').first().textContent(), { timeout: 10000 }).toContain('{closing}')
		const body = (await win.locator('.cm-content').first().textContent()) ?? ''
		expect(body.indexOf('{closing}')).toBeGreaterThan(body.indexOf('目的'))
		await win.locator('img.cd-seal').first().waitFor({ state: 'attached', timeout: 10000 })
		await win.screenshot({ path: join(tmp, '..', 'clausedown-seal-e2e.png') })
	})

	it('編集：入力すると自動で保存され、ファイルに書き込まれる', async () => {
		await store(`s.view = 'docs'`)
		await store(`s.openDoc(${JSON.stringify(DOC)})`)
		await win.locator('.cm-content').first().click()
		await win.keyboard.press('ControlOrMeta+End')
		await win.keyboard.type('自動保存の確認')
		await expect.poll(() => fs.readFileSync(join(dir, DOC), 'utf8'), { timeout: 10000 }).toContain('自動保存の確認')
		await seen('版を保存していない変更があります')
	})

	it('編集：Markdown記号の入力を半角で解釈する（入力した文字だけ。ツールバーで切り替え、元に戻すと全角に戻る）', async () => {
		const line = () => win.locator('.cm-activeLine').first().textContent()
		const toggle = win.getByRole('button', { name: 'Markdown記号の入力を半角で解釈する' })
		await win.locator('.cm-content').first().click()
		await win.keyboard.press('ControlOrMeta+End')
		await win.keyboard.press('Enter')
		await win.keyboard.insertText('＃＃＃　見出し')
		await expect.poll(line, { timeout: 5000 }).toBe('### 見出し')

		await toggle.click()
		await expect.poll(() => toggle.getAttribute('aria-pressed'), { timeout: 5000 }).toBe('false')
		await expect.poll(() => store('return s.prefs.halfwidthMarkdown'), { timeout: 5000 }).toBe(false)
		await win.locator('.cm-content').first().click()
		await win.keyboard.press('ControlOrMeta+End')
		await win.keyboard.press('Enter')
		await win.keyboard.insertText('＃')
		await expect.poll(line, { timeout: 5000 }).toBe('＃')

		await toggle.click()
		await expect.poll(() => toggle.getAttribute('aria-pressed'), { timeout: 5000 }).toBe('true')
		await win.locator('.cm-content').first().click()
		await win.keyboard.press('ControlOrMeta+End')
		await win.keyboard.insertText('＃　')
		await expect.poll(line, { timeout: 5000 }).toBe('＃＃　')

		await win.keyboard.press('Enter')
		await win.keyboard.insertText('ー')
		await expect.poll(line, { timeout: 5000 }).toBe('-')
		await win.keyboard.press('ControlOrMeta+z')
		await expect.poll(line, { timeout: 5000 }).toBe('ー')
	})

	it('編集：IME の変換中に打った記号は、その場で半角になり変換待ちが解除される', async () => {
		const line = () => win.locator('.cm-activeLine').first().textContent()
		const cdp = await win.context().newCDPSession(win)
		const compose = (text: string) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
		const composing = () =>
			win.evaluate(() => document.querySelector('.cm-content')?.matches(':focus') && (window as unknown as { __composing?: boolean }).__composing)
		await win.evaluate(() => {
			const w = window as unknown as { __composing?: boolean }
			document.addEventListener('compositionstart', () => (w.__composing = true), true)
			document.addEventListener('compositionend', () => (w.__composing = false), true)
		})
		await win.locator('.cm-content').first().click()
		await win.keyboard.press('ControlOrMeta+End')
		await win.keyboard.press('Enter')
		await compose('＃')
		await expect.poll(line, { timeout: 5000 }).toBe('#')
		expect(await composing()).toBe(false)
		await compose('＃')
		await expect.poll(line, { timeout: 5000 }).toBe('##')
		await cdp.send('Input.insertText', { text: '　' })
		await expect.poll(line, { timeout: 5000 }).toBe('## ')
		await compose('みだし')
		await win.waitForTimeout(300)
		expect(await composing()).toBe(true)
		await cdp.send('Input.insertText', { text: '見出し' })
		await expect.poll(line, { timeout: 5000 }).toBe('## 見出し')

		await win.keyboard.press('Enter')
		await cdp.send('Input.insertText', { text: '第1条は' })
		await compose('「')
		await win.waitForTimeout(300)
		expect(await composing()).toBe(true)
		await compose('「「')
		await expect.poll(line, { timeout: 5000 }).toBe('第1条は[[')
		expect(await composing()).toBe(false)

		await win.keyboard.press('Enter')
		await win.keyboard.press('Enter')
		await compose('！「')
		await expect.poll(line, { timeout: 5000 }).toBe('![')
		expect(await composing()).toBe(false)

		await win.keyboard.press('Enter')
		await win.keyboard.press('Enter')
		await win.keyboard.insertText('｜　項目　｜　内容　｜')
		await win.keyboard.press('Enter')
		await compose('｜')
		await expect.poll(line, { timeout: 5000 }).toBe('|')
		await compose('ー')
		await expect.poll(line, { timeout: 5000 }).toBe('|-')
		await win.keyboard.insertText('ーー｜')
		await expect.poll(line, { timeout: 5000 }).toBe('|---|')
		await cdp.detach()
	})

	it('規則の署名：署名なしの規則に署名し、承認者を足す変更を提案すると第 2 版になる', async () => {
		await store(`s.openSettings('repo', 'rules')`)
		await seen('署名なしの規則')
		await win.getByRole('button', { name: '規則に署名' }).click()
		await seen('署名済みの規則（第 1 版）')
		const names = win.getByPlaceholder('名前', { exact: true }).filter({ visible: true })
		const rows = await names.count()
		await win.getByRole('button', { name: '追加', exact: true }).filter({ visible: true }).first().click()
		await expect.poll(() => names.count()).toBe(rows + 1)
		await names.first().fill('山田')
		await win.getByRole('button', { name: '変更を提案' }).click()
		await seen('署名済みの規則（第 2 版）')
		if (process.env.CLAUSEDOWN_SHOTS) await win.screenshot({ path: join(process.env.CLAUSEDOWN_SHOTS, 'policy.png') })
	})

	it('受領：返送された署名済み PDF を、変更せずに納品フォルダへ保存し、納品の記録に残す', async () => {
		const certCount = await win.evaluate('window.api.signingStatus().then((s) => s.signing.pdf.certs.length)')
		expect(certCount).toBeGreaterThan(0)
		const outDir = join(tmp, 'delivered')
		fs.mkdirSync(outDir)
		await app.evaluate(({ dialog }, path) => {
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
		}, outDir)
		const oid = await win.evaluate(`window.api.log(${JSON.stringify(dir)}, ${JSON.stringify(DOC)}).then((l) => l[0].oid)`)
		const input = { docPath: DOC, oid, to: '相手方', memo: '', items: ['docPdf'], publishRelease: false, sign: true }
		const rec = await win.evaluate<{
			id: string
			folder: string
			files: string[]
		}>(`window.api.deliver(${JSON.stringify(dir)}, ${JSON.stringify(input)})`)
		const returned = join(rec.folder, rec.files[0])
		await app.evaluate(({ dialog }, path) => {
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
		}, returned)
		const picked = await win.evaluate<{ path: string; signatures: { signer: string }[] }>('window.api.pickReceivedPdf()')
		expect(picked.signatures).toHaveLength(1)
		const out = await win.evaluate<string>(`window.api.saveReceivedPdf(${JSON.stringify({ path: picked.path, dir, deliveryId: rec.id })})`)
		expect(out).toBe(join(rec.folder, rec.files[0].replace(/\.pdf$/, '_受領.pdf')))
		expect(fs.readFileSync(out).equals(fs.readFileSync(returned))).toBe(true)
		const list = await win.evaluate<
			{
				id: string
				received?: { file: string; signers: string[] }[]
			}[]
		>(`window.api.listDeliveries(${JSON.stringify(dir)}, ${JSON.stringify(DOC)})`)
		const got = list.find((d) => d.id === rec.id)?.received
		expect(got?.map((x) => x.file)).toEqual([out.split(/[\\/]/).pop()])
		expect(got?.[0].signers).toHaveLength(1)
	})

	it('文書の一覧：右クリックから削除すると、本文と注記のある確認を経て、版として記録する', async () => {
		await git.createDoc(dir, '削除する文書.md', '削除する文書')
		await git.saveVersion(dir, { message: '削除する文書を追加' })
		await store(`s.view = 'docs'`)
		await store(`return s.refreshDocs()`)
		const row = win.locator('[data-path="削除する文書.md"]').filter({ visible: true }).first()
		await row.waitFor()
		await row.click({ button: 'right' })
		await win.getByRole('menuitem', { name: '削除' }).click()
		await seen('「削除する文書」を削除し、削除したことを版として記録します。')
		await seen('これまでの版は履歴に残ります。版を保存していない変更は失われます。')
		await win.getByRole('button', { name: '削除する', exact: true }).click()
		await expect.poll(() => fs.existsSync(join(dir, '削除する文書.md'))).toBe(false)
		await expect.poll(async () => (await git.log(dir))[0].message).toContain('削除する文書')
	})

	it('Word 文書からリポジトリを作ると、条文に変換した文書が最初の版として記録され、編集画面で開く', async () => {
		const { docToDocx } = await import('../../src/shared/docx/document')
		const { parseLegal } = await import('../../src/shared/legal-parser')
		const docx = join(tmp, '見本契約.docx')
		fs.writeFileSync(docx, await docToDocx(parseLegal(fs.readFileSync(join(ROOT, 'example_repository/契約書/著作権譲渡契約書.md'), 'utf8'))))
		const parent = join(tmp, 'word-repos')
		fs.mkdirSync(parent)
		await store(`s.openSettings('setup', 'repos')`)
		await win
			.getByRole('radio', { name: 'Word 文書から作る' })
			.or(win.getByRole('button', { name: 'Word 文書から作る' }))
			.first()
			.click()
		await app.evaluate(({ dialog }, path) => {
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
		}, docx)
		const choose = win.getByRole('button', { name: '選ぶ', exact: true }).filter({ visible: true })
		await choose.first().click()
		await seen('見本契約.docx')
		await app.evaluate(({ dialog }, path) => {
			dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
		}, parent)
		await choose.last().click()
		await win.getByRole('button', { name: '変換して追加' }).click()
		const repo = join(parent, '見本契約')
		await seen('Word 文書からリポジトリ「見本契約」を作成しました')
		await expect.poll(() => store('return s.view')).toBe('editor')
		const [last] = await git.log(repo)
		expect(last.message).toContain('Word 文書「見本契約.docx」から取り込む')
		const docs = await git.listDocs(repo)
		expect(docs).toHaveLength(1)
		expect(fs.readFileSync(join(repo, docs[0].path), 'utf8')).toContain('<!-- clausedown')
	})

	it('ここまでの画面でエラーが出ていない', () => {
		expect(errors).toEqual([])
	})
})
