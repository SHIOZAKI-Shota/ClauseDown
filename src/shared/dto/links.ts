export type LinkFrom = 'repo' | 'local' | 'remote' | 'cache'

export interface ResolvedLink {
	source?: string
	title?: string
	oid?: string
	from?: LinkFrom
	error?: string
	approve?: string
}

export type ResolvedLinks = Record<string, ResolvedLink>

export interface UsedLink {
	alias: string
	repo?: string
	path: string
	ref?: string
	oid?: string
	from: LinkFrom
}

export interface LinkTargetCommit {
	oid: string
	message: string
	timestamp: number
}

export interface RemoteLinkTargets {
	docs: string[]
	tags: { name: string; oid: string }[]
	branches: string[]
	commits: LinkTargetCommit[]
}

export interface LinkTargets extends Omit<RemoteLinkTargets, 'docs'> {
	where: 'repo' | 'local' | 'remote'
	docs: { path: string; title?: string }[]
	approve?: string
	error?: string
}

export interface LinkRepoChoice {
	name: string
	url: string
}
