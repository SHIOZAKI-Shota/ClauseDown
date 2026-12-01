export interface DocFile {
	path: string
	title: string
	changed: boolean
}

export interface RepoActivity {
	recent: { oid: string; message: string; author: string; timestamp: number; paths: string[] }[]
	docs: Record<string, { articles: number; author?: string; timestamp?: number }>
	effective: { docPath: string; date: string; oid: string; message: string }[]
}

export interface CommitInfo {
	oid: string
	parents: string[]
	message: string
	author: string
	timestamp: number
	tags: string[]
	branches: string[]
	head?: boolean
	onCurrent?: boolean
	onMain?: boolean
	lines?: string[]
}

export interface BranchInfo {
	name: string
	label: string
	isMain: boolean
	current: boolean
	local: boolean
	remote: boolean
	oid: string
	timestamp: number
	author: string
	changes: number
	mainMoved: boolean
}

export interface MergePreview {
	upToDate: boolean
	files: string[]
	conflicts: Conflict[]
	autoMerged: string[]
	from: string
}

export interface MergeInput {
	from: string
	into: string
	choices: Record<string, ConflictChoice>
	message: string
	effectiveDate?: string
	deleteAfter?: boolean
}

export type SyncState =
	| { state: 'local' }
	| { state: 'upToDate' }
	| { state: 'ahead'; count: number }
	| { state: 'behind' }
	| { state: 'diverged'; conflicts: Conflict[]; autoMerged?: string[]; theirs: string }
	| { state: 'dirty' }
	| { state: 'error'; message: string }

export interface Conflict {
	path: string
	base: string
	ours: string
	theirs: string
	oursDeleted?: boolean
	theirsDeleted?: boolean
}

export type ConflictChoice = 'ours' | 'theirs' | { content: string | null }

export interface SaveVersionInput {
	message: string
	effectiveDate?: string
	docPath?: string
}

export interface EffectiveVersion {
	tag: string
	date: string
	oid: string
	message: string
	author: string
	timestamp: number
}

export interface SavedImage {
	path: string
	src: string
}
