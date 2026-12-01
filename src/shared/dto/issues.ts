import type { ForgeKind, ForgeLoginMethod, IssueState } from '../forge'

export interface ForgeLogin {
	userCode: string
	verificationUri: string
	expiresIn: number
}

export interface ForgeAccount {
	base: string
	kind: ForgeKind
	label: string
	login: string | null
	name: string | null
	email: string | null
	method: ForgeLoginMethod | null
	deviceLogin: boolean
}

export interface Identity {
	name: string
	email: string
	login?: string
	source: ForgeKind | 'manual'
	base?: string
	label: string
}

export interface IssueLink {
	oid: string
	at: string
	by?: string
}

export interface Issue {
	n: number
	title: string
	body: string
	state: IssueState
	author?: string
	createdAt: string
	closedAt?: string
	closedBy?: string
	url?: string
	links: IssueLink[]
	source: 'local' | ForgeKind
}

export interface IssueVersion {
	oid: string
	message: string
	at: number
	how: 'link' | 'ref' | 'close'
}

export interface IssueComment {
	id: string
	body: string
	by?: string
	at: string
	kind: 'user' | 'link' | 'close'
	oid?: string
}

export interface IssueDetail extends Issue {
	versions: IssueVersion[]
	drafts: string[]
	comments: IssueComment[]
}

export interface IssuePatch {
	title?: string
	body?: string
	state?: IssueState
}
