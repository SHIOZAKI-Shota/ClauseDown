import {
	canonicalSignerInput,
	checkDisplayName,
	checkSignerId,
	documentVerdict,
	isSelector,
	nicknameEnforce,
	ROLE_RE,
	serializeRequire,
	type OrderMode,
	type RequirementAttributes,
	type VerdictKind,
	type VerifyResult,
} from '@mdsig/core'
import type { Finding, Layout, Locks } from './mdsig-layout'

export type MdKeyKind = 'app' | 'passkey'
export type MdMethod = 'dns' | 'directory' | 'tofu'

export const MD_METHODS: MdMethod[] = ['dns', 'directory', 'tofu']
export const MAX_MD_KEYS = 10
export const MD_KEY_ID_RE = /^[a-z0-9]{12}$/
export const DEFAULT_SIGN_PAGE = 'https://sign.clausedown.app/'
export const CDSIGN_EXT = 'cdsign'
export const X_CLAUSEDOWN = 'x_clausedown'

export interface MdKeyEntry {
	id: string
	label: string
	kind: MdKeyKind
	method: MdMethod
	signer: string
	displayName?: string
	selector?: string
	publicKey?: string
	credential?: string
	rpId?: string
	page?: string
}

export interface MdRequireLine {
	method: string
	signer: string
	attributes: RequirementAttributes
}

export interface MdRequireStep {
	any: number | null
	lines: MdRequireLine[]
}

export interface MdRequire {
	order: OrderMode
	steps: MdRequireStep[]
}

export const ORDER_MODES: OrderMode[] = ['pending', 'guide', 'strict']
export const EMPTY_REQUIRE: MdRequire = { order: 'pending', steps: [] }

export interface MdSigningSettings {
	keys: MdKeyEntry[]
	defaultKey?: string
	repoKeys: Record<string, string>
	pages: string[]
	role: string
	reason: string
	tsa: boolean
	fetchLists: boolean
	tofu: Record<string, string>
	lastRequire: MdRequire
}

export const DEFAULT_MD_SIGNING: MdSigningSettings = {
	keys: [],
	repoKeys: {},
	pages: [DEFAULT_SIGN_PAGE],
	role: 'author',
	reason: '',
	tsa: false,
	fetchLists: true,
	tofu: {},
	lastRequire: EMPTY_REQUIRE,
}

export interface MdVerifyReport {
	result: VerifyResult
	findings: Finding[]
	layout: Layout
	locks: Locks
}

export const canonicalSigner = (method: string, signer: string): string => canonicalSignerInput(method, signer.trim())

export const validSigner = (method: string, signer: string): boolean =>
	MD_METHODS.includes(method as MdMethod) && !!signer && checkSignerId(method, signer) === null

export const validSelector = (s: string): boolean => isSelector(s)

export const validRole = (s: string): boolean => ROLE_RE.test(s)

export function cleanDisplayName(v: string): string | null {
	const n = nicknameEnforce(v)
	return n && !checkDisplayName(n) ? n : null
}

export function isHttpsUrl(u: string): boolean {
	try {
		const url = new URL(u)
		return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
	} catch {
		return false
	}
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')

function cleanKey(v: unknown): MdKeyEntry | null {
	if (!v || typeof v !== 'object') return null
	const k = v as Partial<MdKeyEntry>
	if (!MD_KEY_ID_RE.test(String(k.id))) return null
	if (k.kind !== 'app' && k.kind !== 'passkey') return null
	if (!MD_METHODS.includes(k.method as MdMethod)) return null
	const signer = canonicalSigner(k.method!, str(k.signer))
	if (!validSigner(k.method!, signer)) return null
	if (k.kind === 'passkey' && (!k.publicKey || !k.credential || !k.rpId || !k.page || !isHttpsUrl(k.page))) return null
	const displayName = cleanDisplayName(str(k.displayName, 200))
	return {
		id: k.id!,
		label: str(k.label, 80),
		kind: k.kind,
		method: k.method!,
		signer,
		...(displayName ? { displayName } : {}),
		...(k.method === 'dns' && k.selector && validSelector(k.selector) ? { selector: k.selector } : {}),
		...(k.publicKey ? { publicKey: str(k.publicKey, 400) } : {}),
		...(k.kind === 'passkey' ? { credential: str(k.credential, 400), rpId: str(k.rpId, 253), page: k.page } : {}),
	}
}

function cleanAttributes(v: unknown): RequirementAttributes {
	const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
	const out: RequirementAttributes = {}
	const role = str(a.role, 40)
	if (role && validRole(role)) out.role = role
	if (a.user_verified === true) out.user_verified = true
	const member = str(a.member_of, 400)
	if (member) out.member_of = member
	const pubkey = str(a.pubkey, 400)
	if (pubkey) out.pubkey = pubkey
	return out
}

function cleanLine(v: unknown): MdRequireLine | null {
	if (!v || typeof v !== 'object') return null
	const r = v as Record<string, unknown>
	const method = str(r.method, 20)
	const signer = str(r.signer)
	if (!method || !signer || /\s/.test(signer)) return null
	return { method, signer, attributes: cleanAttributes(r.attributes ?? { role: r.role }) }
}

const cleanLines = (v: unknown): MdRequireLine[] =>
	(Array.isArray(v) ? v : [])
		.map(cleanLine)
		.filter((l): l is MdRequireLine => !!l)
		.slice(0, 64)

export function cleanRequire(v: unknown): MdRequire {
	if (Array.isArray(v)) {
		const lines = cleanLines(v)
		return lines.length ? { order: 'pending', steps: [{ any: null, lines }] } : EMPTY_REQUIRE
	}
	if (!v || typeof v !== 'object') return EMPTY_REQUIRE
	const r = v as Partial<MdRequire>
	const steps = (Array.isArray(r.steps) ? r.steps : [])
		.slice(0, 16)
		.map((st): MdRequireStep => {
			const any = typeof st?.any === 'number' && Number.isInteger(st.any) && st.any >= 1 && st.any <= 9999 ? st.any : null
			return { any, lines: cleanLines(st?.lines) }
		})
		.filter((st) => st.lines.length)
	return { order: ORDER_MODES.includes(r.order as OrderMode) ? r.order! : 'pending', steps }
}

export const requireValue = (r: MdRequire): string => serializeRequire(r)

export const requireItems = (r: MdRequire): string[] => (r.steps.some((s) => s.lines.length) ? [serializeRequire(r)] : [])

export const requireLineCount = (r: MdRequire): number => r.steps.reduce((n, s) => n + s.lines.length, 0)

export function cleanMdSigning(v: unknown): MdSigningSettings {
	const s = (v && typeof v === 'object' ? v : {}) as Partial<MdSigningSettings>
	const keys: MdKeyEntry[] = []
	for (const k of Array.isArray(s.keys) ? s.keys : []) {
		const c = cleanKey(k)
		if (c && !keys.some((x) => x.id === c.id)) keys.push(c)
		if (keys.length >= MAX_MD_KEYS) break
	}
	const has = (id: unknown): id is string => typeof id === 'string' && keys.some((k) => k.id === id)
	const repoKeys: Record<string, string> = {}
	if (s.repoKeys && typeof s.repoKeys === 'object') for (const [dir, id] of Object.entries(s.repoKeys).slice(0, 500)) if (dir && has(id)) repoKeys[dir] = id
	const pages = (Array.isArray(s.pages) ? s.pages : DEFAULT_MD_SIGNING.pages).filter((p): p is string => typeof p === 'string' && isHttpsUrl(p)).slice(0, 10)
	const tofu: Record<string, string> = {}
	if (s.tofu && typeof s.tofu === 'object')
		for (const [signer, key] of Object.entries(s.tofu).slice(0, 2000)) if (typeof key === 'string' && key.length < 400) tofu[signer.slice(0, 200)] = key
	return {
		keys,
		defaultKey: has(s.defaultKey) ? s.defaultKey : undefined,
		repoKeys,
		pages: pages.length ? pages : [DEFAULT_SIGN_PAGE],
		role: typeof s.role === 'string' && (s.role === '' || validRole(s.role)) ? s.role : DEFAULT_MD_SIGNING.role,
		reason: str(s.reason).replace(/<!--|--!?>/g, ''),
		tsa: typeof s.tsa === 'boolean' ? s.tsa : false,
		fetchLists: typeof s.fetchLists === 'boolean' ? s.fetchLists : true,
		tofu,
		lastRequire: cleanRequire(s.lastRequire),
	}
}

export function resolveMdKey(md: MdSigningSettings, dir?: string): MdKeyEntry | undefined {
	const byId = (id?: string) => (id ? md.keys.find((k) => k.id === id) : undefined)
	return byId(dir ? md.repoKeys[dir] : undefined) ?? byId(md.defaultKey) ?? md.keys[0]
}

export interface AddMdKeyInput {
	kind: 'app' | 'passkey'
	label: string
	method: MdMethod
	signer: string
	displayName?: string
	selector?: string
	page?: string
}

export interface ExportCdsignInput {
	dir: string
	path: string
	title: string
	keyId?: string
	require: MdRequire
	oid?: string
}

export interface ReceivedCdsign {
	path: string
	name: string
	report: MdVerifyReport
	check: CdsignCheck
}

export interface CdsignCheck {
	oid?: string
	bodyMatches: boolean
	ownKey: boolean
	deliveryOid: boolean
}

export type MdSigningPatch = Partial<Pick<MdSigningSettings, 'defaultKey' | 'role' | 'reason' | 'tsa' | 'fetchLists' | 'pages'>> & {
	repo?: { dir: string; key?: string }
	key?: { id: string; displayName?: string }
}

export type MdOverall = VerdictKind | 'none'

export function overallStatus(r: MdVerifyReport | null | undefined): MdOverall {
	if (!r || (!r.layout.blocks.length && !r.result.error)) return 'none'
	return documentVerdict(r.result).kind
}

export const sameBody = (body: string, source: string): boolean => normalizeText(body) === normalizeText(source)

export const normalizeText = (s: string): string =>
	s
		.replace(/^﻿/, '')
		.replace(/\r\n?/g, '\n')
		.replace(/[\n \t]+$/, '') + '\n'
