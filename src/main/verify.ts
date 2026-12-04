import fs from 'node:fs'
import { errText } from './util'
import { pad2 } from '../shared/date'
import { GITHUB_BASE } from '../shared/forge'
import type { KeyRegistration } from '../shared/api'
import type { ReviewEvent } from '../shared/review'
import type { SigInfo } from '../shared/signing'
import git from './igit'
import { remoteForge } from './git-base'
import * as gh from './github'
import * as gl from './gitlab'
import { RECORD, readRecords } from './records'
import { loadCredential, loadSettings, updateSettings, updateSigning } from './settings'
import { repoKey } from './paths'
import { signingSettings } from './signing'
import { blobOfPublicKey, commitPayload, fingerprintOf, sshVerify, NS_GIT } from './ssh-sig'
import { getRules } from './workflow'
import { loadPolicy } from './policy'

export interface SignerEntry {
	name?: string
	login?: string
	publicKey: string
	source: 'own' | 'forge' | 'repo' | 'policy'
}

const isGitHub = (base: string) => base === GITHUB_BASE

export async function registerSigningKey(base: string): Promise<KeyRegistration> {
	const s = await signingSettings()
	const key = s.commit.key
	if (!key) throw new Error('no key')
	const manualUrl = isGitHub(base) ? 'https://github.com/settings/ssh/new' : `${base.replace(/\/$/, '')}/-/user_settings/ssh_keys`
	const title = `ClauseDown (${new Date().toISOString().slice(0, 10)})`
	try {
		if (isGitHub(base)) await gh.addSigningKey(title, key.publicKey)
		else await gl.addSigningKey(base, title, key.publicKey)
	} catch (e) {
		const status = (e as { status?: number }).status
		if (status === 422 || (status === 400 && /taken|already/i.test(errText(e)))) return markRegistered(base)
		if (status === 401 || status === 403 || status === 404) return { ok: false, manualUrl }
		throw e
	}
	return markRegistered(base)
}

async function markRegistered(base: string, manual = false): Promise<KeyRegistration> {
	await updateSigning((s) => ({
		...s,
		commit: { ...s.commit, registered: { ...s.commit.registered, [base]: { at: new Date().toISOString(), manual: manual || undefined } } },
	}))
	return { ok: true }
}

const keyCache = new Map<string, { at: number; keys: string[] }>()
const TTL = 10 * 60 * 1000

async function forgeKeys(base: string, login: string): Promise<string[]> {
	const id = `${base}|${login.toLowerCase()}`
	const hit = keyCache.get(id)
	if (hit && Date.now() - hit.at < TTL) return hit.keys
	let keys: string[] = []
	try {
		keys = isGitHub(base) ? await gh.signingKeysOf(login) : await gl.signingKeysOf(base, login)
	} catch {
		keys = hit?.keys ?? []
	}
	keyCache.set(id, { at: Date.now(), keys })
	return keys
}

function loginFromEmail(email: string): string | null {
	const m = /^\d+[+-]([A-Za-z0-9][A-Za-z0-9-]*)@users\.noreply\./.exec(email)
	return m ? m[1] : null
}

const rosterId = (s: { name?: unknown; login?: unknown }) =>
	typeof s.login === 'string' && s.login ? `@${s.login.toLowerCase()}` : typeof s.name === 'string' && s.name ? `name:${s.name}` : ''

async function rosterKeys(dir: string): Promise<SignerEntry[]> {
	const records = await readRecords<{ name?: string; login?: string; publicKey?: unknown; at?: unknown }>(dir, RECORD.signers).catch(() => [])
	const byId = new Map<string, { entry: SignerEntry; fp: string; at: string }[]>()
	for (const r of records) {
		const blob = typeof r?.publicKey === 'string' ? blobOfPublicKey(r.publicKey) : null
		const id = blob ? rosterId(r) : ''
		if (!blob || !id) continue
		const list = byId.get(id) ?? []
		list.push({
			entry: { publicKey: r.publicKey as string, name: r.name, login: r.login, source: 'repo' },
			fp: fingerprintOf(blob),
			at: typeof r.at === 'string' ? r.at : '',
		})
		byId.set(id, list)
	}
	const key = repoKey(dir)
	const pins: Record<string, string> = { ...(await loadSettings()).signerPins?.[key] }
	const out: SignerEntry[] = []
	let changed = false
	for (const [id, list] of byId) {
		const hit = pins[id] ? list.find((x) => x.fp === pins[id]) : list.sort((a, b) => a.at.localeCompare(b.at) || a.fp.localeCompare(b.fp))[0]
		if (!hit) continue
		if (!pins[id]) {
			pins[id] = hit.fp
			changed = true
		}
		out.push(hit.entry)
	}
	if (changed)
		await Promise.resolve()
			.then(() => updateSettings((s) => ({ ...s, signerPins: { ...s.signerPins, [key]: { ...s.signerPins?.[key], ...pins } } })))
			.catch(() => {})
	return out
}

export async function keyring(dir: string, emails: string[] = []): Promise<Map<string, SignerEntry>> {
	const ring = new Map<string, SignerEntry>()
	const add = (entry: SignerEntry) => {
		const blob = blobOfPublicKey(entry.publicKey)
		if (!blob) return
		const fp = fingerprintOf(blob)
		const rank = { policy: 3, forge: 2, own: 1, repo: 0 }
		const cur = ring.get(fp)
		if (!cur || rank[entry.source] > rank[cur.source]) ring.set(fp, entry)
	}
	const settings = await loadSettings()
	const own = settings.signing?.commit.key
	if (own) add({ publicKey: own.publicKey, name: settings.author.name || undefined, source: 'own' })
	const policy = (await loadPolicy(dir).catch(() => null))?.doc
	for (const p of [...(policy?.approvers ?? []), ...(policy?.admins ?? [])])
		for (const k of p.keys) add({ publicKey: k.publicKey, name: p.name, login: p.login, source: 'policy' })
	const m = await remoteForge(dir, settings)
	if (!m) for (const s of await rosterKeys(dir)) add(s)
	if (m) {
		const logins = new Set<string>()
		const me = (await loadCredential(m.base))?.login
		if (me) logins.add(me)
		for (const e of emails) {
			const l = loginFromEmail(e)
			if (l) logins.add(l)
		}
		for (const a of (await getRules(dir).catch(() => ({ approvers: [] as string[] }))).approvers) if (a.startsWith('@')) logins.add(a.slice(1))
		for (const r of await readRecords<ReviewEvent>(dir, RECORD.reviews).catch(() => [])) {
			const l = r?.byLogin ?? r?.forgeUser
			if (typeof l === 'string' && l) logins.add(l)
		}
		const list = [...logins].slice(0, 30)
		const keys = await Promise.all(list.map((login) => forgeKeys(m.base, login)))
		list.forEach((login, i) => {
			for (const k of keys[i]) add({ publicKey: k, login, source: 'forge' })
		})
	}
	return ring
}

function infoOf(signature: string | null, payload: string, ring: Map<string, SignerEntry>): SigInfo {
	if (!signature) return { state: 'none' }
	if (signature.includes('BEGIN PGP SIGNATURE')) return { state: 'pgp' }
	const r = sshVerify(signature, payload, NS_GIT)
	if (!r.ok) return { state: 'bad', fingerprint: r.fingerprint }
	const who = r.fingerprint ? ring.get(r.fingerprint) : undefined
	if (!who) return { state: 'unknown-key', fingerprint: r.fingerprint }
	return { state: 'verified', fingerprint: r.fingerprint, signer: { login: who.login, name: who.name, source: who.source } }
}

export async function verifyCommits(dir: string, oids: string[]): Promise<Record<string, SigInfo>> {
	const out: Record<string, SigInfo> = {}
	const raws: { oid: string; raw: string; email: string }[] = []
	for (const oid of oids.filter((o) => /^[0-9a-f]{40}$/.test(o)).slice(0, 300)) {
		try {
			const { object } = await git.readObject({ fs, dir, oid, format: 'content' })
			const raw = new TextDecoder().decode(object as Uint8Array)
			const email = /^author .* <([^>]*)>/m.exec(raw)?.[1] ?? ''
			raws.push({ oid, raw, email })
		} catch {
			out[oid] = { state: 'none' }
		}
	}
	const ring = await keyring(
		dir,
		raws.map((r) => r.email),
	)
	for (const { oid, raw } of raws) {
		const { payload, signature } = commitPayload(raw)
		out[oid] = infoOf(signature, payload, ring)
	}
	return out
}

export async function forgePublicKeys(dir: string, login: string): Promise<string[]> {
	const m = await remoteForge(dir)
	if (!m || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(login)) return []
	return forgeKeys(m.base, login)
}

const sshTime = (iso: string) => {
	const d = new Date(iso)
	return `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
}
const principal = (v: string) => v.trim().replace(/[\s,"*?!]+/g, '_') || 'unknown'

export async function allowedSigners(dir: string): Promise<string> {
	const settings = await loadSettings()
	const m = await remoteForge(dir, settings)
	const host = m ? new URL(m.base).host : ''
	const lines = new Map<string, string>()
	const add = (who: string, publicKey: string, validFrom?: string, validUntil?: string) => {
		const key = publicKey.trim().split(/\s+/).slice(0, 2).join(' ')
		if (!blobOfPublicKey(key)) return
		const opts = ['namespaces="git"']
		if (validFrom) opts.push(`valid-after="${sshTime(validFrom)}"`)
		if (validUntil) opts.push(`valid-before="${sshTime(validUntil)}"`)
		const line = `${principal(who)} ${opts.join(',')} ${key}`
		lines.set(`${principal(who)} ${key} ${validFrom ?? ''}`, line)
	}
	const policy = (await loadPolicy(dir).catch(() => null))?.doc
	for (const p of [...(policy?.approvers ?? []), ...(policy?.admins ?? [])])
		for (const k of p.keys) add(p.login ?? p.name, k.publicKey, k.validFrom, k.validUntil)
	for (const [, e] of await keyring(dir)) {
		if (e.source === 'policy') continue
		const who =
			e.source === 'own' ? settings.author.email || e.name || 'me' : e.source === 'forge' && e.login ? `${e.login}@${host}` : (e.login ?? e.name ?? '')
		add(who, e.publicKey)
	}
	return [...lines.values()].join('\n') + '\n'
}

export async function exportAllowedSigners(parent: Electron.BrowserWindow | null, dir: string): Promise<string | null> {
	const { saveAs } = await import('./dialogs')
	const path = await saveAs(parent, { defaultPath: 'allowed_signers' })
	if (!path) return null
	await fs.promises.writeFile(path, await allowedSigners(dir), 'utf8')
	return path
}
