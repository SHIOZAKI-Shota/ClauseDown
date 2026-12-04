import fs from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { generateSshKey } from '../src/main/ssh-sig'
import type { AppSettings } from '../src/shared/api'

const state: { pins: AppSettings['signerPins'] } = { pins: {} }

vi.mock('../src/main/settings', () => ({
	getToken: async () => null,
	loadCredential: async () => null,
	loadSettings: async () => ({ repos: [], author: { name: '利用者', email: 'a@example.com' }, username: '', signerPins: state.pins }),
	loadSecret: async () => null,
	saveSecret: async () => {},
	updateSigning: async () => {},
	updateSettings: async (fn: (s: AppSettings) => AppSettings) => {
		state.pins = fn({ signerPins: state.pins } as AppSettings).signerPins
	},
}))

const git = await import('../src/main/git')
const { writeRecord } = await import('../src/main/records')
const { keyring } = await import('../src/main/verify')

async function repo() {
	const dir = fs.mkdtempSync(join(os.tmpdir(), 'clausedown-roster-'))
	await git.initRepo(dir)
	return dir
}

const sources = (ring: Map<string, { source: string }>) => [...ring.keys()].filter((fp) => ring.get(fp)!.source === 'repo')

describe('署名者名簿', () => {
	it('同じ人の名で後から足された鍵は信頼しない', async () => {
		const dir = await repo()
		const boss = generateSshKey()
		const fake = generateSshKey()
		await writeRecord(dir, 'signers/boss.json', { login: 'boss', publicKey: boss.publicKey, at: '2026-01-01T00:00:00Z' })
		expect(sources(await keyring(dir))).toEqual([boss.fingerprint])
		await writeRecord(dir, 'signers/fake.json', { login: 'Boss', publicKey: fake.publicKey, at: '2025-01-01T00:00:00Z' })
		expect(sources(await keyring(dir))).toEqual([boss.fingerprint])
	})

	it('最初に見た時点で複数あれば登録日時の早いほうを固定する', async () => {
		state.pins = {}
		const dir = await repo()
		const a = generateSshKey()
		const b = generateSshKey()
		await writeRecord(dir, 'signers/a.json', { name: '承認者', publicKey: a.publicKey, at: '2026-02-01T00:00:00Z' })
		await writeRecord(dir, 'signers/b.json', { name: '承認者', publicKey: b.publicKey, at: '2026-01-01T00:00:00Z' })
		expect(sources(await keyring(dir))).toEqual([b.fingerprint])
	})
})
