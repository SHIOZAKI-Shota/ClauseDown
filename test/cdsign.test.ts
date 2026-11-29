import { describe, expect, it } from 'vitest'
import {
	createSoftwareAuthenticator,
	explainRequire,
	generateEd25519,
	MemoryTofuStore,
	parseDocument,
	signatureTable,
	signDocument,
	toBase64,
	verifyDocument,
} from '@mdsig/core'
import {
	cleanMdSigning,
	cleanRequire,
	overallStatus,
	requireItems,
	requireValue,
	sameBody,
	X_CLAUSEDOWN,
	type MdRequire,
	type MdRequireLine,
	type MdVerifyReport,
} from '../src/shared/mdsig'
import { layout, locks, scanBody } from '../src/shared/mdsig-layout'
import { parseLegal } from '../src/shared/legal-parser'
import { renderDoc } from '../src/shared/legal-renderer'

const SOURCE =
	'# 業務委託契約書\n<!-- clausedown\nparagraph: { numeral: arabic, hang: text }\n-->\n\n### 目的\n- 甲は乙に業務を委託する。\n\n## 署名欄 {.closing}\n\n甲　見本株式会社\n'
const OID = 'a'.repeat(40)

async function report(text: string): Promise<MdVerifyReport> {
	const result = await verifyDocument(text, { offline: true, tofuStore: new MemoryTofuStore(), checkRevocation: false })
	const l = layout(text)
	return { result, findings: scanBody(text), layout: l, locks: locks(l) }
}

const line = (signer: string, attributes: MdRequireLine['attributes'] = {}): MdRequireLine => ({ method: 'tofu', signer, attributes })
const all = (...lines: MdRequireLine[]): MdRequire => ({ order: 'pending', steps: lines.length ? [{ any: null, lines }] : [] })
const each = (order: MdRequire['order'], ...lines: MdRequireLine[]): MdRequire => ({ order, steps: lines.map((l) => ({ any: null, lines: [l] })) })

async function request(require: MdRequire, o: { displayName?: string } = {}) {
	const us = await generateEd25519()
	const signed = await signDocument(SOURCE, {
		signer: us.signer,
		method: 'tofu',
		signerId: '見本株式会社',
		role: 'author',
		...(o.displayName ? { displayName: o.displayName } : {}),
		require: requireItems(require),
		extra: { [X_CLAUSEDOWN]: OID },
	})
	return { us, text: signed.text }
}

async function cosign(text: string, signerId: string, flags = 0x05) {
	const passkey = await createSoftwareAuthenticator('sign.clausedown.app', undefined, flags)
	return (await signDocument(text, { signer: passkey, method: 'tofu', signerId, role: 'approver' })).text
}

describe('ClauseDown 署名依頼（.cdsign）', () => {
	it('形式 0.1 で署名し、こちらの署名だけでは pending、相手の連署で complete になる', async () => {
		const { text } = await request(all(line('bob@partner.example', { role: 'approver' })))
		const block = parseDocument(text).chain[0].fields
		expect(block.v).toBe('0.1')
		expect(block.alg).toBe('ed25519')
		expect(block.require).toBe('tofu:bob@partner.example role=approver')
		const first = await report(text)
		expect(first.result.ok).toBe(true)
		expect(first.result.agreement.status).toBe('pending')
		expect(overallStatus(first)).toBe('pending')
		expect(first.result.agreement.next[0].candidates[0].signer).toBe('bob@partner.example')
		expect(first.result.signatures[0].fields[X_CLAUSEDOWN]).toBe(OID)

		const done = await report(await cosign(text, 'bob@partner.example'))
		expect(done.result.ok).toBe(true)
		expect(done.result.agreement.status).toBe('complete')
		expect(overallStatus(done)).toBe('valid')
		expect(done.result.signatures[1].fields.rp_id).toBe('sign.clausedown.app')
		expect(done.locks.kind).toBe('full')
	})

	it('本文は版のソースと一致し、表示には署名ブロックが出ない', async () => {
		const { text } = await request(all(line('bob@partner.example')))
		const signed = await cosign(text, 'bob@partner.example')
		expect(sameBody(parseDocument(signed).body, SOURCE)).toBe(true)
		expect(sameBody(parseDocument(signed).body, SOURCE.replace(/\n/g, '\r\n'))).toBe(true)
		const doc = parseLegal(signed)
		expect(doc.signatures?.count).toBe(2)
		expect(renderDoc(doc)).not.toContain('md-signature')
	})

	it('本文を変えると無効になり、版のソースとも一致しない', async () => {
		const { text } = await request(all(line('bob@partner.example')))
		const tampered = (await cosign(text, 'bob@partner.example')).replace('委託する', '委託しない')
		const r = await report(tampered)
		expect(r.result.ok).toBe(false)
		expect(r.result.signatures[0].code).toBe('hash-mismatch')
		expect(overallStatus(r)).toBe('failed')
		expect(sameBody(parseDocument(tampered).body, SOURCE)).toBe(false)
	})

	it('別の人の連署では complete にならない', async () => {
		const { text } = await request(all(line('bob@partner.example')))
		const r = await report(await cosign(text, 'mallory@example.com'))
		expect(r.result.agreement.status).toBe('pending')
	})

	it('step を分けると順番に連署してもらい、順番より前の署名は early として数えない', async () => {
		const { text } = await request(each('pending', line('bob@partner.example'), line('carol@partner.example')))
		expect(parseDocument(text).chain[0].fields.require).toBe('step\n  tofu:bob@partner.example\nstep\n  tofu:carol@partner.example')
		const early = await report(await cosign(text, 'carol@partner.example'))
		expect(early.result.agreement.status).toBe('pending')
		const carol = early.result.agreement.missing.find((m) => m.signer === 'carol@partner.example')
		expect(carol?.rejected).toEqual([{ index: 2, reason: 'early' }])
		const both = await report(await cosign(await cosign(text, 'bob@partner.example'), 'carol@partner.example'))
		expect(both.result.agreement.status).toBe('complete')
		expect(both.result.agreement.declarations[0].steps.map((s) => s.complete)).toEqual([true, true])
	})

	it('order mode=strict では順番より前の署名で violated になる', async () => {
		const { text } = await request(each('strict', line('bob@partner.example'), line('carol@partner.example')))
		expect(parseDocument(text).chain[0].fields.require).toBe('order mode=strict\nstep\n  tofu:bob@partner.example\nstep\n  tofu:carol@partner.example')
		const r = await report(await cosign(text, 'carol@partner.example'))
		expect(r.result.agreement.status).toBe('violated')
		expect(r.result.ok).toBe(false)
		expect(overallStatus(r)).toBe('violated')
	})

	it('step any=2 は 3 人のうち 2 人の連署で成立する', async () => {
		const spec: MdRequire = {
			order: 'pending',
			steps: [{ any: 2, lines: [line('bob@partner.example'), line('carol@partner.example'), line('dave@partner.example')] }],
		}
		const { text } = await request(spec)
		expect(parseDocument(text).chain[0].fields.require).toBe(
			'step any=2\n  tofu:bob@partner.example\n  tofu:carol@partner.example\n  tofu:dave@partner.example',
		)
		const one = await report(await cosign(text, 'carol@partner.example'))
		expect(one.result.agreement.status).toBe('pending')
		const two = await report(await cosign(await cosign(text, 'carol@partner.example'), 'dave@partner.example'))
		expect(two.result.agreement.status).toBe('complete')
	})

	it('user_verified の行は、利用者確認のないパスキーの連署を数えない', async () => {
		const bob = await createSoftwareAuthenticator('sign.clausedown.app', undefined, 0x01)
		const pubkey = `es256:${toBase64(bob.publicKey)}`
		const { text } = await request(all(line('bob@partner.example', { user_verified: true, pubkey })))
		expect(parseDocument(text).chain[0].fields.require).toBe(`tofu:bob@partner.example user_verified pubkey=${pubkey}`)
		await expect(signDocument(text, { signer: bob, method: 'tofu', signerId: 'bob@partner.example' })).rejects.toThrow()
	})

	it('pubkey= の鍵と異なる鍵の連署は key-mismatch として数えない', async () => {
		const other = await createSoftwareAuthenticator('sign.clausedown.app')
		const { text } = await request(all(line('bob@partner.example', { pubkey: `es256:${toBase64(other.publicKey)}` })))
		const r = await report(await cosign(text, 'bob@partner.example'))
		expect(r.result.agreement.status).toBe('pending')
		expect(r.result.agreement.missing[0].rejected).toEqual([{ index: 2, reason: 'key-mismatch' }])
	})

	it('display_name を書き、署名欄の行にも出す', async () => {
		const { text } = await request(all(), { displayName: '見本株式会社 法務部' })
		expect(parseDocument(text).chain[0].fields.display_name).toBe('見本株式会社 法務部')
		const rows = signatureTable((await report(text)).result)
		expect(rows[0].displayName).toBe('見本株式会社 法務部')
	})

	it('最後の署名ブロックの後ろに内容がある文書には連署しない', async () => {
		const { text } = await request(all(line('bob@partner.example')))
		const appended = text + '\n追記した条項\n'
		expect(parseDocument(appended).strayMarker).toBe(true)
		await expect(cosign(appended, 'bob@partner.example')).rejects.toThrow()
		const r = await report(appended)
		expect(r.result.ok).toBe(false)
	})

	it('書式設定のコメントも「表示されない内容」として一覧に出す', async () => {
		const { text } = await request(all())
		expect((await report(text)).findings.map((f) => f.kind)).toEqual(['config'])
	})

	it('埋め込んだ鍵がこちらの鍵と一致する', async () => {
		const { us, text } = await request(all())
		expect(parseDocument(text).chain[0].fields.pubkey).toBe(`ed25519:${toBase64(us.signer.publicKey)}`)
	})

	it('形式 0.0.x のブロックは未対応の版として失敗し、0.1 の書き方を案内する', async () => {
		const old = `${SOURCE}\n<!-- md-signature\nv: 0.0.4\nmethod: tofu\nsigner: a\nts: 2026-11-16T09:00:00Z\nhash: sha256:00\nsig: base64:AA\n-->\n`
		const r = await report(old)
		expect(r.result.signatures[0].code).toBe('unsupported-version')
		expect(overallStatus(r)).toBe('failed')
		expect(r.result.signatures[0].warnings.join('\n')).toMatch(/0\.0\.5|0\.1/)
	})
})

describe('require の組み立て', () => {
	it('段階が 1 つで any もなければ step の行を書かない', () => {
		expect(requireValue(all(line('bob@partner.example', { role: 'approver' })))).toBe('tofu:bob@partner.example role=approver')
		expect(requireItems(all(line('bob')))).toEqual(['tofu:bob'])
		expect(requireItems(all())).toEqual([])
	})

	it('strict とパターンの行は併用できない', () => {
		const spec: MdRequire = { order: 'strict', steps: [{ any: null, lines: [{ method: 'directory', signer: '*@partner.example', attributes: {} }] }] }
		expect(explainRequire(requireValue(spec)).ok).toBe(false)
	})

	it('保存済みの旧形式（行の配列と role）を読み替える', () => {
		expect(cleanRequire([{ method: 'directory', signer: 'bob@partner.example', role: 'approver' }])).toEqual(
			all({ method: 'directory', signer: 'bob@partner.example', attributes: { role: 'approver' } }),
		)
		expect(cleanMdSigning({ lastRequire: [] }).lastRequire).toEqual({ order: 'pending', steps: [] })
	})

	it('鍵の signer を正規の形にし、正規でない鍵は読み込まない', () => {
		const key = { id: 'abcdefabcdef', kind: 'app', method: 'dns', signer: 'Example.COM', publicKey: 'ed25519:AA' }
		expect(cleanMdSigning({ keys: [key] }).keys[0].signer).toBe('example.com')
		expect(cleanMdSigning({ keys: [{ ...key, method: 'tofu', signer: '見本 太郎' }] }).keys).toEqual([])
	})
})

describe('表示されない文字', () => {
	it('ゼロ幅の空白は警告し、絵文字の結合（ZWJ）は警告しない', () => {
		const kinds = (s: string) => scanBody(s).filter((f) => f.kind === 'chars')
		expect(kinds('# 文書\n\n甲は​乙に委託する。\n')).toHaveLength(1)
		expect(kinds('# 文書\n\n担当：\u{1F468}‍\u{1F4BB}\n')).toHaveLength(0)
	})
})

const v01 = (scope?: string) =>
	`<!-- md-signature\nv: 0.1\nmethod: tofu\nsigner: a\nts: 2026-11-16T09:00:00Z\n${scope ? `scope: ${scope}\n` : ''}alg: ed25519\nhash: sha256:00\nsig: base64:AA\n-->\n`
const SCOPED = '# 文書\n\n<!-- mdsig:section terms -->\n### 条件\n- 一年とする。\n<!-- /mdsig:section -->\n\nメモ欄\n\n' + v01('terms')

describe('編集の制限', () => {
	it('全文署名は full、セクション署名は署名済みのセクションだけ', () => {
		expect(locks(layout(SOURCE)).kind).toBe('free')
		expect(locks(layout(SOURCE + '\n' + v01())).kind).toBe('full')
		const lk = locks(layout(SCOPED))
		expect(lk.kind).toBe('scoped')
		expect(lk.lines).toEqual([{ from: 3, to: 6 }])
		expect(lk.toEnd).toBe(10)
	})
})

describe('編集の制限（エディター）', () => {
	it('署名済みの範囲への変更を拒み、それ以外は通す', async () => {
		const { EditorState } = await import('@codemirror/state')
		const { signatureLock } = await import('../src/renderer/utils/signature-lock')
		let blocked = 0
		const state = EditorState.create({
			doc: SCOPED,
			extensions: signatureLock(
				() => blocked++,
				(n) => String(n),
			),
		})
		const at = (s: string) => SCOPED.indexOf(s)
		const inside = state.update({ changes: { from: at('一年'), insert: '二' } })
		expect(inside.state.doc.toString()).toBe(SCOPED)
		const outside = state.update({ changes: { from: at('メモ欄') + 3, insert: '：済' } })
		expect(outside.state.doc.toString()).toContain('メモ欄：済')
		const tail = state.update({ changes: { from: SCOPED.length, insert: '追記' } })
		expect(tail.state.doc.toString()).toBe(SCOPED)
		const forced = state.update({ changes: { from: 0, to: SCOPED.length, insert: 'x' }, filter: false })
		expect(forced.state.doc.toString()).toBe('x')
		await Promise.resolve()
		expect(blocked).toBe(2)
	})
})
