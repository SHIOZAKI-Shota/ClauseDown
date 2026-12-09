import type { LinkTargets, ResolvedLink } from './dto/links'

export const linkFailed = (r: ResolvedLink) => !!r.error && !r.source
export const linkNeedsAction = (r: ResolvedLink) => !!r.approve || linkFailed(r)

export const LINK_ALIAS_BAD_RE = /[:#[\]\n\r]/
export const isLinkRepoUrl = (url: string) => /^https:\/\/[^\s/]+\/\S+$/i.test(url)
export const isCommitHash = (ref: string) => /^[0-9a-f]{4,40}$/i.test(ref)

export const trimRepoUrl = (url: string) =>
	url
		.trim()
		.replace(/\/+$/, '')
		.replace(/\.git$/i, '')
export const repoLabel = (url: string) => trimRepoUrl(url).replace(/^https:\/\//i, '')
export const repoName = (url: string) => trimRepoUrl(url).split('/').pop() ?? ''

export const noLinkTargets = (o: Partial<LinkTargets> = {}): LinkTargets => ({ where: 'remote', docs: [], tags: [], branches: [], commits: [], ...o })

const dirOf = (path: string) => path.split('/').slice(0, -1)

export function rootPathOf(docPath: string, rel: string): string | null {
	const parts = dirOf(docPath)
	for (const p of rel.split('/')) {
		if (p === '' || p === '.') continue
		if (p === '..') {
			if (!parts.length) return null
			parts.pop()
		} else parts.push(p)
	}
	return parts.join('/')
}

export function relPathOf(docPath: string, root: string): string {
	const from = dirOf(docPath)
	const to = root.split('/')
	let i = 0
	while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++
	return [...from.slice(i).map(() => '..'), ...to.slice(i)].join('/')
}
