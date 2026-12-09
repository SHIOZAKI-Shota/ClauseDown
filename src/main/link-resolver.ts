import { app } from 'electron'
import fs, { promises as fsp } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, join, posix } from 'node:path'
import git from './igit'
import { t } from '../shared/i18n'
import { readConfig, type DocLinks, type LinkSpec } from '../shared/config'
import { knownBases, matchRemote, type RemoteMatch } from '../shared/forge'
import { parseLegal } from '../shared/legal-parser'
import type { AppSettings, ResolvedLink, ResolvedLinks, UsedLink } from '../shared/api'
import { assertDocPath, readAt, readDoc } from './git'
import { remoteUrl, tryResolve } from './git-base'
import { loadSettings } from './settings'
import { writeAtomic } from './atomic'
import { forgeFor } from './forge'
import { fresh } from './memo'
import { repoKey } from './paths'
import { isCommitHash, trimRepoUrl } from '../shared/link-spec'
import { extDocsOf } from '../shared/link-docs'
import type { ExtDocs } from '../shared/legal-doc'

const SOURCE_MAX = 1024 * 1024

export function repoId(url: string | null | undefined, bases: ReturnType<typeof knownBases>): string | null {
	if (!url) return null
	const m = matchRemote(url, bases)
	if (m) return `${m.base}/${m.path}`.toLowerCase()
	const plain = trimRepoUrl(url).toLowerCase()
	return plain.startsWith('https://') ? plain : null
}

export async function ownRepoId(dir: string, bases: ReturnType<typeof knownBases>): Promise<string | null> {
	return repoId(await remoteUrl(dir).catch(() => null), bases)
}

export async function otherRepos(dir: string, settings: Pick<AppSettings, 'repos'>, bases: ReturnType<typeof knownBases>) {
	const others = settings.repos.filter((r) => repoKey(r.dir) !== repoKey(dir))
	return Promise.all(
		others.map(async (r) => {
			const url = await remoteUrl(r.dir).catch(() => null)
			return { dir: r.dir, name: r.name || basename(r.dir), url, id: repoId(url, bases) }
		}),
	)
}

export function linkedPath(docPath: string, path: string): string {
	const joined = posix.normalize(posix.join(posix.dirname(docPath), path))
	if (joined.startsWith('../') || joined === '..' || posix.isAbsolute(joined)) throw new Error(t().errors.links.outside(path))
	assertDocPath(joined)
	return joined
}

async function refOid(dir: string, ref: string): Promise<string> {
	const oid =
		(await tryResolve(dir, `refs/tags/${ref}`)) ??
		(await tryResolve(dir, `refs/heads/${ref}`)) ??
		(await tryResolve(dir, `refs/remotes/origin/${ref}`)) ??
		(await commitOid(dir, ref))
	if (!oid) throw new Error(t().errors.links.refNotFound(ref))
	const peeled = await git.readCommit({ fs, dir, oid }).catch(() => null)
	if (!peeled) throw new Error(t().errors.links.refNotFound(ref))
	return peeled.oid
}

async function commitOid(dir: string, ref: string): Promise<string | null> {
	if (!isCommitHash(ref)) return null
	try {
		return await git.expandOid({ fs, dir, oid: ref.toLowerCase() })
	} catch (e) {
		if ((e as { code?: string }).code === 'AmbiguousError') throw new Error(t().errors.links.refAmbiguous(ref))
		return null
	}
}

async function defaultHead(dir: string): Promise<string> {
	return (await tryResolve(dir, 'refs/remotes/origin/HEAD')) ?? (await git.resolveRef({ fs, dir, ref: 'HEAD' }))
}

function titleOf(source: string): string {
	return parseLegal(source).title
}

function done(source: string, from: ResolvedLink['from'], oid?: string): ResolvedLink {
	if (source.length > SOURCE_MAX) return { error: t().errors.links.tooLarge('') }
	return { source, title: titleOf(source), from, ...(oid ? { oid } : {}) }
}

interface CacheEntry {
	repo: string
	ref: string
	path: string
	oid: string
	text: string
	at: string
}

const cacheDir = () => join(app.getPath('userData'), 'link-cache')
const cacheFile = (repo: string, ref: string, path: string) =>
	join(
		cacheDir(),
		`${createHash('sha256')
			.update(JSON.stringify([repo, ref, path]))
			.digest('hex')}.json`,
	)

async function readCache(repo: string, ref: string, path: string): Promise<CacheEntry | null> {
	try {
		const e = JSON.parse(await fsp.readFile(cacheFile(repo, ref, path), 'utf8')) as CacheEntry
		return e.repo === repo && e.ref === ref && e.path === path && typeof e.text === 'string' && typeof e.oid === 'string' ? e : null
	} catch {
		return null
	}
}

const CACHE_MAX = 300

async function writeCache(e: CacheEntry): Promise<void> {
	await fsp.mkdir(cacheDir(), { recursive: true })
	await writeAtomic(cacheFile(e.repo, e.ref, e.path), JSON.stringify(e))
	await pruneCache().catch(() => {})
}

async function pruneCache(): Promise<void> {
	const names = (await fsp.readdir(cacheDir())).filter((n) => /^[0-9a-f]{64}\.json$/.test(n))
	if (names.length <= CACHE_MAX) return
	const stats = await Promise.all(names.map(async (n) => ({ n, at: (await fsp.stat(join(cacheDir(), n))).mtimeMs })))
	stats.sort((a, b) => a.at - b.at)
	for (const s of stats.slice(0, names.length - CACHE_MAX)) await fsp.rm(join(cacheDir(), s.n), { force: true })
}

const approvalsFile = () => join(cacheDir(), 'approved.json')

export async function approvals(): Promise<string[]> {
	try {
		const list = JSON.parse(await fsp.readFile(approvalsFile(), 'utf8'))
		return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
	} catch {
		return []
	}
}

export async function approveLinkRepo(url: string): Promise<void> {
	const bases = knownBases(await loadSettings())
	const id = matchRemote(url, bases) ? repoId(url, bases) : null
	if (!id) throw new Error(t().errors.links.unknownHost(url))
	const list = await approvals()
	if (list.includes(id)) return
	await fsp.mkdir(cacheDir(), { recursive: true })
	await writeAtomic(approvalsFile(), JSON.stringify([...list, id]))
}

interface Ctx {
	dir: string
	docPath: string
	at?: string
	selfId: string | null
	bases: ReturnType<typeof knownBases>
	registered: Promise<{ dir: string; id: string | null }[]> | null
	approved: string[] | null
	used: UsedLink[]
}

function registeredRepos(ctx: Ctx) {
	ctx.registered ??= loadSettings().then((s) => otherRepos(ctx.dir, s, ctx.bases))
	return ctx.registered
}

async function sameRepo(ctx: Ctx, alias: string, spec: LinkSpec, rootRelative = false): Promise<ResolvedLink> {
	if (rootRelative) assertDocPath(spec.path)
	const path = rootRelative ? spec.path : linkedPath(ctx.docPath, spec.path)
	if (path === ctx.docPath) return { error: t().errors.links.self }
	let source: string | null
	let oid: string | undefined
	if (spec.ref) {
		oid = await refOid(ctx.dir, spec.ref)
		source = await readAt(ctx.dir, oid, path)
	} else if (ctx.at) {
		oid = ctx.at === 'HEAD' ? await git.resolveRef({ fs, dir: ctx.dir, ref: 'HEAD' }) : ctx.at
		source = await readAt(ctx.dir, oid, path)
	} else {
		source = await readDoc(ctx.dir, path).catch(() => null)
	}
	if (source === null) return { error: t().errors.links.notFound(path) }
	ctx.used.push({ alias, path, ...(spec.ref ? { ref: spec.ref } : {}), ...(oid ? { oid } : {}), from: 'repo' })
	return done(source, 'repo', oid)
}

async function localRepo(ctx: Ctx, alias: string, spec: LinkSpec, dir: string): Promise<ResolvedLink> {
	assertDocPath(spec.path)
	const oid = spec.ref ? await refOid(dir, spec.ref) : await defaultHead(dir)
	const source = await readAt(dir, oid, spec.path)
	if (source === null) return { error: t().errors.links.notFound(spec.path) }
	ctx.used.push({ alias, repo: spec.repo, path: spec.path, ...(spec.ref ? { ref: spec.ref } : {}), oid, from: 'local' })
	return done(source, 'local', oid)
}

export const FRESH_MS = 10 * 60 * 1000
const fetched = new Map<string, { at: number; value: { text: string; oid: string } }>()
const fetching = new Map<string, Promise<{ text: string; oid: string }>>()

export const forgetFetched = () => fetched.clear()

async function remote(ctx: Ctx, alias: string, spec: LinkSpec, id: string, m: RemoteMatch | null): Promise<ResolvedLink> {
	assertDocPath(spec.path)
	const ref = spec.ref ?? ''
	const cached = await readCache(id, ref, spec.path)
	const fromCache = (error?: string): ResolvedLink => {
		if (!cached) return { error: error ?? t().errors.links.notFound(spec.path) }
		ctx.used.push({ alias, repo: spec.repo, path: spec.path, ...(spec.ref ? { ref: spec.ref } : {}), oid: cached.oid, from: 'cache' })
		return done(cached.text, 'cache', cached.oid)
	}
	if (!m) return fromCache(t().errors.links.unknownHost(spec.repo!))
	ctx.approved ??= await approvals()
	if (!ctx.approved.includes(id)) {
		const r = fromCache(t().errors.links.notApproved)
		return { ...r, approve: spec.repo }
	}
	try {
		const got = await fresh(fetched, fetching, JSON.stringify([id, ref, spec.path]), FRESH_MS, 200, () => forgeFor(m).readFile(spec.path, spec.ref))
		if (!cached || cached.oid !== got.oid || cached.text !== got.text)
			await writeCache({ repo: id, ref, path: spec.path, oid: got.oid, text: got.text, at: new Date().toISOString() }).catch(() => {})
		ctx.used.push({ alias, repo: spec.repo, path: spec.path, ...(spec.ref ? { ref: spec.ref } : {}), oid: got.oid, from: 'remote' })
		return done(got.text, 'remote', got.oid)
	} catch (e) {
		return fromCache((e as Error).message)
	}
}

async function resolveOne(ctx: Ctx, alias: string, spec: LinkSpec): Promise<ResolvedLink> {
	if (!spec.repo) return sameRepo(ctx, alias, spec)
	const id = repoId(spec.repo, ctx.bases)
	if (!id) return { error: t().errors.links.unknownHost(spec.repo) }
	if (id === ctx.selfId) return sameRepo(ctx, alias, spec, true)
	const local = (await registeredRepos(ctx)).find((r) => r.id === id)
	if (local) return localRepo(ctx, alias, spec, local.dir)
	return remote(ctx, alias, spec, id, matchRemote(spec.repo, ctx.bases))
}

export async function resolveLinksWithUse(dir: string, docPath: string, links: DocLinks, at?: string): Promise<{ links: ResolvedLinks; used: UsedLink[] }> {
	assertDocPath(docPath)
	const bases = knownBases(await loadSettings())
	const ctx: Ctx = {
		dir,
		docPath,
		at,
		selfId: await ownRepoId(dir, bases),
		bases,
		registered: null,
		approved: null,
		used: [],
	}
	const out: ResolvedLinks = Object.create(null)
	for (const [alias, spec] of Object.entries(links)) {
		out[alias] = await resolveOne(ctx, alias, spec).catch((e: Error) => ({ error: e.message }))
	}
	return { links: out, used: ctx.used }
}

export async function resolveLinks(dir: string, docPath: string, source: string, at?: string): Promise<ResolvedLinks> {
	return (await resolveLinksWithUse(dir, docPath, readConfig(String(source)).links, at)).links
}

export async function linkedExt(base: { dir: string; docPath: string } | undefined, source: string, at?: string): Promise<{ ext?: ExtDocs; used: UsedLink[] }> {
	if (!base) return { used: [] }
	const links = readConfig(source).links
	if (!Object.keys(links).length) return { used: [] }
	const r = await resolveLinksWithUse(base.dir, base.docPath, links, at).catch(() => null)
	return { ext: extDocsOf(r?.links), used: r?.used ?? [] }
}
