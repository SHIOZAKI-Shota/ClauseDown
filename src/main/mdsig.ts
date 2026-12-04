import { BrowserWindow, net, session, shell } from 'electron'
import { createServer, type Server } from 'node:http'
import { promises as fsp } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import {
	connectPasskeyViaPage,
	DEFAULT_KEY_DIRECTORIES,
	endsInOpenFence,
	explainRequire,
	fromBase64,
	localizeMessage,
	parseDocument,
	registerWithDirectory,
	removeWithKey,
	sameKeyValue,
	signDocument,
	signViaPage,
	toBase64,
	verifyDocument,
	type HandoffRequest,
	type Signer,
	type SignResult,
	type TofuStore,
} from '@mdsig/core'
import { locale, t } from '../shared/i18n'
import type { DeliveryRecord } from '../shared/api'
import { layout, locks, scanBody, type Finding } from '../shared/mdsig-layout'
import {
	canonicalSigner,
	cleanDisplayName,
	CDSIGN_EXT,
	DEFAULT_MD_SIGNING,
	isHttpsUrl,
	MAX_MD_KEYS,
	resolveMdKey,
	validRole,
	validSelector,
	validSigner,
	X_CLAUSEDOWN,
	type MdKeyEntry,
	type MdMethod,
	type MdRequire,
	type MdSigningSettings,
	type MdVerifyReport,
	type AddMdKeyInput,
	type ExportCdsignInput,
	type ReceivedCdsign,
	type CdsignCheck,
	type MdSigningPatch,
	sameBody,
	requireItems,
	requireLineCount,
	requireValue,
} from '../shared/mdsig'
import { loadSettings, updateSigning } from './settings'
import { appKey } from './signing'
import { changedPaths, lastChange, readAt, safeJoin } from './git'
import { findDelivery, saveReceived } from './receive'
import { pickFile, saveAs } from './dialogs'
import { errText, safeFileName, shortId } from './util'
import { blockingFetch, directFetch, rosterBlocker, SYSTEM_DNS, verifierFetch } from './mdsig-fetch'

const direct = directFetch()
const rawFetch: typeof fetch = async (input, init) => {
	const url = String(input instanceof Request ? input.url : input)
	const proxy = await session.defaultSession.resolveProxy(url).catch(() => 'DIRECT')
	return proxy === 'DIRECT' ? direct(url, init) : net.fetch(url, init)
}
const fetchFn = verifierFetch(rawFetch)
const MAX_CDSIGN = 20 * 1024 * 1024
const HANDOFF_TIMEOUT = 5 * 60 * 1000

async function mdSettings(): Promise<MdSigningSettings> {
	return (await loadSettings()).signing?.md ?? DEFAULT_MD_SIGNING
}

async function updateMd(fn: (md: MdSigningSettings) => MdSigningSettings): Promise<void> {
	await updateSigning((s) => ({ ...s, md: fn(s.md ?? DEFAULT_MD_SIGNING) }))
}

const tofuStore: TofuStore = {
	get: async (signer) => (await mdSettings()).tofu[signer],
	set: (signer, pubkey) => updateMd((md) => ({ ...md, tofu: { ...md.tofu, [signer]: pubkey } })),
}

function resourceLoader(docDir?: string) {
	if (!docDir) return undefined
	const root = resolve(docDir)
	return async (ref: string): Promise<Uint8Array | null> => {
		try {
			return new Uint8Array(await fsp.readFile(safeJoin(root, ref)))
		} catch {
			return null
		}
	}
}

export async function verifyMd(text: string, docDir?: string, o: { fresh?: boolean } = {}): Promise<MdVerifyReport> {
	if (o.fresh) fetchFn.clear()
	const { fetchLists } = await mdSettings()
	const result = await verifyDocument(text, {
		fetch: fetchLists ? fetchFn : blockingFetch(fetchFn, rosterBlocker(text)),
		dohEndpoints: [SYSTEM_DNS],
		tofuStore,
		confirmNewTofuKeys: true,
		checkRevocation: fetchLists,
		fetchResources: false,
		loadResource: resourceLoader(docDir),
	})
	const l = layout(text)
	return { result, findings: scanBody(text), layout: l, locks: locks(l) }
}

export async function verifyDocText(dir: string, path: string, text: string, fresh = false): Promise<MdVerifyReport> {
	return verifyMd(text, dirname(safeJoin(dir, path)), { fresh })
}

export async function trustMdKey(signer: string, pubkey: string): Promise<void> {
	if (!signer || !/^[a-z0-9]+:[A-Za-z0-9+/=]+$/.test(pubkey)) throw new Error(t().mdsig.errors.badKey)
	await tofuStore.set(signer, pubkey)
}

function loopbackTransport(): { returnUrl: Promise<string>; transport: (req: HandoffRequest) => Promise<string>; close: () => void } {
	let server: Server | null = null
	let resolveAnswer: ((url: string) => void) | null = null
	const returnUrl = new Promise<string>((ok, ng) => {
		server = createServer((req, res) => {
			const url = `http://127.0.0.1${req.url ?? '/'}`
			res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
			res.end(`<!doctype html><meta charset="utf-8"><title>ClauseDown</title><p style="font:16px system-ui;margin:3em">${t().mdsig.handoff.back}</p>`)
			resolveAnswer?.(url)
		})
		server.on('error', ng)
		server.listen(0, '127.0.0.1', () => {
			const addr = server!.address()
			if (!addr || typeof addr === 'string') return ng(new Error('loopback'))
			ok(`http://127.0.0.1:${addr.port}/`)
		})
	})
	const transport = (req: HandoffRequest) =>
		new Promise<string>((ok, ng) => {
			const timer = setTimeout(() => ng(new Error(t().mdsig.errors.handoffTimeout)), HANDOFF_TIMEOUT)
			resolveAnswer = (url) => {
				const state = new URL(url).searchParams.get('state')
				if (state !== req.state) return
				clearTimeout(timer)
				resolveAnswer = null
				ok(url)
			}
			void shell.openExternal(req.url)
		})
	return { returnUrl, transport, close: () => server?.close() }
}

function checkIdentity(method: MdMethod, signer: string, selector?: string) {
	if (!validSigner(method, signer)) throw new Error(t().mdsig.errors.badSigner)
	if (selector && (method !== 'dns' || !validSelector(selector))) throw new Error(t().mdsig.errors.badSelector)
}

const localized = (e: unknown): Error => new Error(localizeMessage(errText(e), locale()))

async function appSigner(expected?: string): Promise<Signer> {
	const signer = await appKey()
	if (!signer || signer.storage === 'chip') throw new Error(t().mdsig.errors.noAppKey)
	const publicKey = new Uint8Array(signer.blob.subarray(signer.blob.length - 32))
	if (expected !== undefined && !sameKeyValue(expected, `ed25519:${toBase64(publicKey)}`)) throw new Error(t().mdsig.errors.keyChanged)
	return { alg: 'ed25519', publicKey, sign: async (d) => new Uint8Array(await signer.sign(d)) }
}

async function appPublicKey(): Promise<Uint8Array> {
	const settings = await loadSettings()
	const info = settings.signing?.commit.key
	if (!info || info.storage === 'chip') throw new Error(t().mdsig.errors.noAppKey)
	const key = await appKey()
	if (!key) throw new Error(t().mdsig.errors.noAppKey)
	return new Uint8Array(key.blob.subarray(key.blob.length - 32))
}

export async function addMdKey(input: AddMdKeyInput): Promise<MdKeyEntry> {
	const signer = canonicalSigner(input.method, input.signer)
	checkIdentity(input.method, signer, input.selector)
	const displayName = input.displayName?.trim() ? cleanDisplayName(input.displayName) : undefined
	if (displayName === null) throw new Error(t().mdsig.errors.badDisplayName)
	const md = await mdSettings()
	if (md.keys.length >= MAX_MD_KEYS) throw new Error(t().mdsig.errors.tooManyKeys)
	const base = {
		id: shortId(),
		label: input.label.slice(0, 80),
		method: input.method,
		signer,
		...(displayName ? { displayName } : {}),
		...(input.selector ? { selector: input.selector } : {}),
	}
	let entry: MdKeyEntry
	if (input.kind === 'app') entry = { ...base, kind: 'app', publicKey: `ed25519:${toBase64(await appPublicKey())}` }
	else {
		const page = input.page ?? md.pages[0]
		if (!page || !isHttpsUrl(page) || !md.pages.includes(page)) throw new Error(t().mdsig.errors.badPage)
		const lb = loopbackTransport()
		try {
			const pk = await connectPasskeyViaPage(page, { returnUrl: await lb.returnUrl, transport: lb.transport })
			entry = { ...base, kind: 'passkey', publicKey: `es256:${toBase64(pk.key)}`, credential: pk.credential, rpId: pk.rpId, page }
		} finally {
			lb.close()
		}
	}
	await updateMd((m) => ({ ...m, keys: [...m.keys, entry], defaultKey: m.defaultKey ?? entry.id }))
	return entry
}

export async function setMdSettings(patch: MdSigningPatch): Promise<void> {
	await updateMd((m) => {
		const next = { ...m }
		if (patch.defaultKey !== undefined) next.defaultKey = patch.defaultKey
		if (patch.role !== undefined) {
			if (patch.role && !validRole(patch.role)) throw new Error(t().mdsig.settings.roleDesc)
			next.role = patch.role
		}
		if (patch.reason !== undefined) next.reason = patch.reason
		if (patch.tsa !== undefined) next.tsa = patch.tsa
		if (patch.fetchLists !== undefined) next.fetchLists = patch.fetchLists
		if (patch.pages !== undefined) next.pages = patch.pages
		if (patch.key) {
			const { id, displayName } = patch.key
			const name = displayName?.trim() ? cleanDisplayName(displayName) : undefined
			if (name === null) throw new Error(t().mdsig.errors.badDisplayName)
			next.keys = m.keys.map((k) => {
				if (k.id !== id) return k
				const { displayName: _, ...rest } = k
				return name ? { ...rest, displayName: name } : rest
			})
		}
		if (patch.repo) {
			const repoKeys = { ...m.repoKeys }
			if (patch.repo.key) repoKeys[patch.repo.dir] = patch.repo.key
			else delete repoKeys[patch.repo.dir]
			next.repoKeys = repoKeys
		}
		return next
	})
}

async function directoryAppKey(id: string): Promise<{ key: MdKeyEntry; signer: Signer }> {
	const key = (await mdSettings()).keys.find((k) => k.id === id)
	if (!key || key.method !== 'directory' || key.kind !== 'app') throw new Error(t().mdsig.errors.noKey)
	return { key, signer: await appSigner(key.publicKey) }
}

export async function registerMdDirectoryKey(id: string): Promise<void> {
	const { key, signer } = await directoryAppKey(id)
	try {
		await registerWithDirectory(DEFAULT_KEY_DIRECTORIES[0], key.signer, signer, { fetch: fetchFn })
	} catch (e) {
		throw localized(e)
	}
}

export async function removeMdDirectoryKey(id: string): Promise<void> {
	const { key, signer } = await directoryAppKey(id)
	try {
		await removeWithKey(DEFAULT_KEY_DIRECTORIES[0], key.signer, signer, { fetch: fetchFn })
	} catch (e) {
		throw localized(e)
	}
}

export async function removeMdKey(id: string): Promise<void> {
	await updateMd((m) => {
		const keys = m.keys.filter((k) => k.id !== id)
		return { ...m, keys, defaultKey: m.defaultKey === id ? keys[0]?.id : m.defaultKey }
	})
}

async function tsaUrl(md: MdSigningSettings): Promise<string | undefined> {
	if (!md.tsa) return undefined
	const pdf = (await loadSettings()).signing?.pdf
	if (!pdf || pdf.tsa.user) return undefined
	return pdf.tsa.url || undefined
}

export function checkRequire(r: MdRequire): void {
	if (!requireLineCount(r)) return
	const x = explainRequire(requireValue(r), locale())
	const errors = [...x.errors, ...x.unsupported, ...x.hints]
	if (errors.length) throw new Error(errors.join('\n'))
}

export interface SignMdInput {
	keyId: string
	require?: MdRequire
	extra?: Record<string, string>
}

export async function signMd(text: string, input: SignMdInput): Promise<SignResult> {
	const md = await mdSettings()
	const key = md.keys.find((k) => k.id === input.keyId)
	if (!key) throw new Error(t().mdsig.errors.noKey)
	const doc = parseDocument(text)
	if (!doc.chain.length && doc.strayMarker) throw new Error(t().mdsig.errors.contentAfter)
	if (endsInOpenFence(doc.body)) throw new Error(t().mdsig.errors.openFence)
	if (input.require) checkRequire(input.require)
	const common = {
		method: key.method,
		signerId: key.signer,
		...(key.displayName ? { displayName: key.displayName } : {}),
		...(key.selector ? { selector: key.selector } : {}),
		...(md.role ? { role: md.role } : {}),
		...(md.reason ? { reason: md.reason } : {}),
		...(input.require && requireLineCount(input.require) ? { require: requireItems(input.require) } : {}),
		...(input.extra ? { extra: input.extra } : {}),
		tsaUrl: await tsaUrl(md),
		embedKey: key.method !== 'tofu',
		fetch: rawFetch,
	}
	if (key.kind === 'app') {
		const signer = await appSigner(key.publicKey)
		try {
			return await signDocument(text, { ...common, signer })
		} catch (e) {
			throw localized(e)
		}
	}
	const lb = loopbackTransport()
	try {
		return await signViaPage(text, {
			...common,
			passkey: { page: key.page!, rpId: key.rpId!, key: fromBase64(key.publicKey!.slice('es256:'.length)), credential: key.credential! },
			returnUrl: await lb.returnUrl,
			transport: lb.transport,
		})
	} catch (e) {
		throw localized(e)
	} finally {
		lb.close()
	}
}

async function versionSource(dir: string, path: string, given?: string): Promise<{ oid: string; source: string }> {
	let oid = given
	if (!oid) {
		if ((await changedPaths(dir)).has(path)) throw new Error(t().mdsig.errors.unsaved)
		oid = (await lastChange(dir, path))?.oid
	}
	if (!oid) throw new Error(t().mdsig.errors.unsaved)
	const source = await readAt(dir, oid, path)
	if (source === null) throw new Error(t().mdsig.errors.noVersion)
	return { oid, source }
}

export async function cdsignFindings(dir: string, path: string, oid?: string): Promise<Finding[] | null> {
	try {
		return scanBody((await versionSource(dir, path, oid)).source)
	} catch {
		return null
	}
}

export async function exportCdsign(parent: BrowserWindow | null, input: ExportCdsignInput): Promise<string | null> {
	const md = await mdSettings()
	const key = input.keyId ? md.keys.find((k) => k.id === input.keyId) : resolveMdKey(md, input.dir)
	if (!key) throw new Error(t().mdsig.errors.noKey)
	const { oid, source } = await versionSource(input.dir, input.path, input.oid)
	const signed = await signMd(source, {
		keyId: key.id,
		require: input.require,
		extra: { [X_CLAUSEDOWN]: oid },
	})
	const opts = {
		defaultPath: `${safeFileName(input.title, 'document')}${t().mdsig.export.suffix}.${CDSIGN_EXT}`,
		filters: [{ name: t().mdsig.export.filter, extensions: [CDSIGN_EXT] }],
	}
	const path = await saveAs(parent, opts)
	if (!path) return null
	await fsp.writeFile(path, signed.text, 'utf8')
	await updateMd((m) => ({ ...m, lastRequire: input.require }))
	return path
}

async function checkCdsign(dir: string, delivery: DeliveryRecord, text: string, report: MdVerifyReport): Promise<CdsignCheck> {
	const first = report.result.signatures[0]
	const oid = first?.fields[X_CLAUSEDOWN]
	const doc = parseDocument(text)
	const source = oid && /^[0-9a-f]{40}$/.test(oid) ? await readAt(dir, oid, delivery.docPath).catch(() => null) : null
	const md = await mdSettings()
	return {
		oid,
		bodyMatches: source !== null && sameBody(doc.body, source),
		ownKey:
			!!first &&
			first.status === 'valid' &&
			!!first.fields.pubkey &&
			md.keys.some(
				(k) => !!k.publicKey && sameKeyValue(k.publicKey, first.fields.pubkey) && k.signer === first.fields.signer && k.method === first.fields.method,
			),
		deliveryOid: !!oid && oid === delivery.oid,
	}
}

const picked = new Map<string, string>()

export async function pickCdsign(parent: BrowserWindow | null, dir: string, deliveryId: string): Promise<ReceivedCdsign | null> {
	const delivery = await findDelivery(dir, deliveryId)
	if (!delivery) return null
	const path = await pickFile(parent, { name: t().mdsig.export.filter, extensions: [CDSIGN_EXT, 'md'] })
	if (!path) return null
	if ((await fsp.stat(path)).size > MAX_CDSIGN) throw new Error(t().mdsig.errors.tooLarge)
	const text = await fsp.readFile(path, 'utf8')
	picked.set(path, text)
	const report = await verifyMd(text)
	return { path, name: basename(path), report, check: await checkCdsign(dir, delivery, text, report) }
}

export async function saveCdsign(parent: BrowserWindow | null, input: { path: string; dir: string; deliveryId: string }): Promise<string | null> {
	const text = picked.get(input.path)
	if (text === undefined) throw new Error(t().signing.received.notPicked)
	const delivery = await findDelivery(input.dir, input.deliveryId)
	if (!delivery) return null
	const report = await verifyMd(text)
	const check = await checkCdsign(input.dir, delivery, text, report)
	if (!check.bodyMatches) throw new Error(t().mdsig.errors.bodyMismatch)
	const out = await saveReceived(parent, {
		dir: input.dir,
		delivery,
		source: input.path,
		ext: CDSIGN_EXT,
		filter: t().mdsig.export.filter,
		data: text,
		entry: {
			signers: report.result.signatures.filter((s) => s.fields.method !== 'tsa').map((s) => `${s.fields.method}:${s.fields.signer}`),
			kind: 'cdsign',
			agreement: !report.result.error && report.result.signatures.every((s) => s.status === 'valid') ? report.result.agreement.status : 'invalid',
		},
	})
	if (out) picked.delete(input.path)
	return out
}
