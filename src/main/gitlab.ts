import { ForgeHttpError, gitlabApi, paginate, prNumber } from './forge-http'
import type { IssueState } from '../shared/forge'
import { t } from '../shared/i18n'
import { getToken } from './settings'
import type { RemoteLinkTargets } from '../shared/dto/links'

export interface GitLabRepo {
	base: string
	path: string
}

async function call<T>(r: GitLabRepo, method: string, path: string, body?: unknown, form?: FormData, anonymous = false): Promise<T> {
	const token = await getToken(r.base)
	if (!token && !(anonymous && method === 'GET')) throw new Error(t().errors.gitlab.notLoggedIn)
	const res = await fetch(gitlabApi(r.base) + path, {
		method,
		headers: {
			Accept: 'application/json',
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
		},
		body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
	})
	if (!res.ok) {
		let msg = res.statusText
		try {
			const j = (await res.json()) as { message?: unknown; error?: unknown }
			const m = j.message ?? j.error
			if (m) msg = typeof m === 'string' ? m : JSON.stringify(m)
		} catch {}
		throw new ForgeHttpError(res.status, gitlabMessage(res.status, msg))
	}
	if (res.status === 204) return undefined as T
	const text = await res.text()
	return (text ? JSON.parse(text) : undefined) as T
}

function gitlabMessage(status: number, msg: string): string {
	if (status === 401) return t().errors.gitlab.unauthorized(msg)
	if (status === 403) return t().errors.gitlab.forbidden(msg)
	if (status === 404) return t().errors.gitlab.notFound(msg)
	return `GitLab：${msg}`
}

const enc = encodeURIComponent
const proj = (r: GitLabRepo) => `/projects/${enc(r.path)}`

export interface MergeRequest {
	iid: number
	web_url: string
	state: 'opened' | 'closed' | 'merged' | 'locked'
	sha: string
	author?: { username: string }
	detailed_merge_status?: string
	merge_commit_sha?: string | null
	squash_commit_sha?: string | null
}

export interface Note {
	id: number
	body: string
	system: boolean
	author: { username: string }
	created_at: string
}

export interface MrVersion {
	id: number
	head_commit_sha: string
	created_at: string
}

export async function findOpenMr(r: GitLabRepo, source: string, target: string): Promise<MergeRequest | null> {
	const list = await call<MergeRequest[]>(r, 'GET', `${proj(r)}/merge_requests?state=opened&source_branch=${enc(source)}&target_branch=${enc(target)}`)
	return list[0] ?? null
}

export function createMr(r: GitLabRepo, source: string, target: string, title: string, description: string) {
	return call<MergeRequest>(r, 'POST', `${proj(r)}/merge_requests`, {
		source_branch: source,
		target_branch: target,
		title,
		description,
		remove_source_branch: false,
	})
}

export function getMr(r: GitLabRepo, iid: number) {
	return call<MergeRequest>(r, 'GET', `${proj(r)}/merge_requests/${prNumber(iid)}`)
}

export function closeMr(r: GitLabRepo, iid: number) {
	return call<MergeRequest>(r, 'PUT', `${proj(r)}/merge_requests/${prNumber(iid)}`, { state_event: 'close' })
}

export async function listApprovals(r: GitLabRepo, iid: number): Promise<string[]> {
	const j = await call<{ approved_by?: { user?: { username?: string } }[] }>(r, 'GET', `${proj(r)}/merge_requests/${prNumber(iid)}/approvals`)
	return (j.approved_by ?? []).map((a) => a.user?.username).filter((u): u is string => !!u)
}

export function approve(r: GitLabRepo, iid: number, sha?: string) {
	return call<unknown>(r, 'POST', `${proj(r)}/merge_requests/${prNumber(iid)}/approve`, sha ? { sha } : {})
}

export function unapprove(r: GitLabRepo, iid: number) {
	return call<unknown>(r, 'POST', `${proj(r)}/merge_requests/${prNumber(iid)}/unapprove`, {})
}

export async function listNotes(r: GitLabRepo, iid: number): Promise<Note[]> {
	return paginate(
		(page) => call<Note[]>(r, 'GET', `${proj(r)}/merge_requests/${prNumber(iid)}/notes?sort=asc&order_by=created_at&per_page=100&page=${page}`),
		20,
	)
}

export function addNote(r: GitLabRepo, iid: number, body: string) {
	return call<Note>(r, 'POST', `${proj(r)}/merge_requests/${prNumber(iid)}/notes`, { body })
}

export function listVersions(r: GitLabRepo, iid: number) {
	return call<MrVersion[]>(r, 'GET', `${proj(r)}/merge_requests/${prNumber(iid)}/versions?per_page=100`)
}

export async function mergeMr(r: GitLabRepo, iid: number, message: string, sha: string): Promise<string> {
	let mr = await getMr(r, iid)
	for (let i = 0; i < 15 && ['checking', 'unchecked', 'preparing', 'approvals_syncing'].includes(mr.detailed_merge_status ?? ''); i++) {
		await new Promise((res) => setTimeout(res, Number(process.env.CLAUSEDOWN_GITLAB_WAIT_MS ?? 1000)))
		mr = await getMr(r, iid)
	}
	try {
		const done = await call<MergeRequest>(r, 'PUT', `${proj(r)}/merge_requests/${prNumber(iid)}/merge`, {
			merge_commit_message: message,
			sha,
			should_remove_source_branch: false,
		})
		return done.merge_commit_sha ?? done.squash_commit_sha ?? sha
	} catch (e) {
		if (!(e instanceof ForgeHttpError)) throw e
		if (e.status === 409) throw new Error(t().errors.forge.gitlabDivergedMerge)
		if (e.status === 405 || e.status === 406 || e.status === 422) {
			throw new Error(t().errors.gitlab.notMergeable(e.message))
		}
		throw e
	}
}

export interface ReleaseLink {
	url: string
}

export function createRelease(r: GitLabRepo, tag: string, name: string, description: string) {
	return call<{ _links?: { self?: string } }>(r, 'POST', `${proj(r)}/releases`, { tag_name: tag, name, description })
}

export async function uploadFile(r: GitLabRepo, name: string, data: Uint8Array, type: string): Promise<string> {
	const form = new FormData()
	form.append('file', new Blob([data as Uint8Array<ArrayBuffer>], { type }), name)
	const j = await call<{ url: string; full_path?: string }>(r, 'POST', `${proj(r)}/uploads`, undefined, form)
	return j.full_path?.startsWith('/') ? r.base + j.full_path : `${r.base}/${r.path}${j.url}`
}

export function addReleaseLink(r: GitLabRepo, tag: string, name: string, url: string) {
	return call<unknown>(r, 'POST', `${proj(r)}/releases/${enc(tag)}/assets/links`, { name, url, link_type: 'other' })
}

export const releaseWebUrl = (r: GitLabRepo, tag: string) => `${r.base}/${r.path}/-/releases/${enc(tag)}`

export interface Project {
	id: number
	http_url_to_repo: string
	web_url: string
	import_status?: string
}

export function forkProject(r: GitLabRepo) {
	return call<Project>(r, 'POST', `${proj(r)}/fork`, {})
}

export function getProject(r: GitLabRepo, id: number) {
	return call<Project>(r, 'GET', `/projects/${id}`)
}

export interface GitLabIssue {
	iid: number
	title: string
	description: string | null
	state: 'opened' | 'closed'
	author?: { username: string }
	created_at: string
	closed_at: string | null
	web_url: string
}

export async function listIssues(r: GitLabRepo): Promise<GitLabIssue[]> {
	return paginate((page) => call<GitLabIssue[]>(r, 'GET', `${proj(r)}/issues?scope=all&per_page=100&page=${page}`), 10)
}

export function createIssue(r: GitLabRepo, title: string, description: string) {
	return call<GitLabIssue>(r, 'POST', `${proj(r)}/issues`, { title, description })
}

export function updateIssue(r: GitLabRepo, iid: number, patch: { title?: string; body?: string; state?: IssueState }) {
	return call<GitLabIssue>(r, 'PUT', `${proj(r)}/issues/${prNumber(iid)}`, {
		...(patch.title !== undefined ? { title: patch.title } : {}),
		...(patch.body !== undefined ? { description: patch.body } : {}),
		...(patch.state ? { state_event: patch.state === 'closed' ? 'close' : 'reopen' } : {}),
	})
}

export function commentIssue(r: GitLabRepo, iid: number, body: string) {
	return call<unknown>(r, 'POST', `${proj(r)}/issues/${prNumber(iid)}/notes`, { body })
}

export async function issueComments(
	r: GitLabRepo,
	iid: number,
): Promise<{ id: number; body: string; system?: boolean; author?: { username: string }; created_at: string }[]> {
	return paginate(
		(page) =>
			call<{ id: number; body: string; system?: boolean; author?: { username: string }; created_at: string }[]>(
				r,
				'GET',
				`${proj(r)}/issues/${prNumber(iid)}/notes?per_page=100&sort=asc&order_by=created_at&page=${page}`,
			),
		20,
	)
}

export async function addSigningKey(base: string, title: string, key: string): Promise<void> {
	await call({ base, path: '' }, 'POST', '/user/keys', { title, key, usage_type: 'signing' })
}

export async function signingKeysOf(base: string, username: string): Promise<string[]> {
	const users = await call<{ id: number }[]>({ base, path: '' }, 'GET', `/users?username=${encodeURIComponent(username)}`)
	if (!users?.[0]) return []
	const keys = await call<{ key: string; usage_type?: string }[]>({ base, path: '' }, 'GET', `/users/${users[0].id}/keys`)
	return keys.filter((k) => k.usage_type !== 'auth').map((k) => k.key)
}

const FILE_MAX = 1024 * 1024

export async function fetchFile(r: GitLabRepo, path: string, ref?: string): Promise<{ text: string; oid: string }> {
	const at = ref ?? (await call<{ default_branch?: string }>(r, 'GET', proj(r), undefined, undefined, true))?.default_branch
	if (!at) throw new Error(t().errors.links.badResponse)
	const file = await call<{ size?: number; encoding?: string; content?: string; commit_id?: string }>(
		r,
		'GET',
		`${proj(r)}/repository/files/${enc(path)}?ref=${enc(at)}`,
		undefined,
		undefined,
		true,
	)
	if (file?.encoding !== 'base64' || typeof file.content !== 'string' || !/^[0-9a-f]{40}$/.test(file.commit_id ?? ''))
		throw new Error(t().errors.links.notFile(path))
	if ((file.size ?? 0) > FILE_MAX) throw new Error(t().errors.links.tooLarge(path))
	return { text: Buffer.from(file.content, 'base64').toString('utf8'), oid: file.commit_id! }
}

export async function listLinkTargets(r: GitLabRepo): Promise<RemoteLinkTargets> {
	const get = <T>(path: string) => call<T>(r, 'GET', `${proj(r)}${path}`, undefined, undefined, true)
	const info = await get<{ default_branch?: string }>('')
	const branch = info?.default_branch
	if (!branch) throw new Error(t().errors.links.badResponse)
	const [tree, tags, branches, commits] = await Promise.all([
		paginate((page) => get<{ path?: string; type?: string }[]>(`/repository/tree?recursive=true&per_page=100&page=${page}&ref=${enc(branch)}`), 10),
		get<{ name: string; commit?: { id?: string } }[]>('/repository/tags?per_page=100'),
		get<{ name: string }[]>('/repository/branches?per_page=100'),
		get<{ id: string; title?: string; authored_date?: string }[]>(`/repository/commits?per_page=30&ref_name=${enc(branch)}`),
	])
	return {
		docs: tree.filter((e) => e.type === 'blob' && typeof e.path === 'string' && /\.md$/i.test(e.path)).map((e) => e.path!),
		tags: (tags ?? []).map((x) => ({ name: x.name, oid: x.commit?.id ?? '' })),
		branches: (branches ?? []).map((b) => b.name),
		commits: (commits ?? []).map((c) => ({ oid: c.id, message: c.title ?? '', timestamp: Math.floor(Date.parse(c.authored_date ?? '') / 1000) || 0 })),
	}
}
