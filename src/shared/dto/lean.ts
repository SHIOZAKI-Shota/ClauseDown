import type { LeanLine, LeanProject } from '../lean'

export interface LeanStatus {
	installed: boolean
	version?: string
}

export interface LeanIssue {
	doc: string
	line: number
	kind: LeanLine['kind'] | 'build'
	message: string
}

export interface LeanResult {
	ok: boolean
	expect: LeanProject['expect']
	issues: LeanIssue[]
	cancelled?: boolean
	error?: string
}
