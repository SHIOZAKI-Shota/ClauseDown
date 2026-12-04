import type { AiConfig } from '../ai-providers'
import type { ExperimentId } from '../experiments'
import type { GitLabHost } from '../forge'
import type { PolicyDoc } from '../policy'
import type { AppPrefs } from '../prefs'
import type { SigningSettings } from '../signing'

export type RepoState = 'ok' | 'missing' | 'notGit'

export interface RepoEntry {
	name: string
	dir: string
	url?: string
	section?: string
}

export interface AppSettings {
	repos: RepoEntry[]
	current?: string
	author: { name: string; email: string }
	identityDefault?: string
	username: string
	githubClientId?: string
	gitlabHosts?: GitLabHost[]
	gitlabClientId?: string
	theme?: 'light' | 'dark' | 'system'
	prefs: AppPrefs
	mcp?: McpConfig
	ai?: AiConfig
	experiments?: Partial<Record<ExperimentId, boolean>>
	clauseLibrary?: string
	signing?: SigningSettings
	policyPins?: Record<string, { genesis: string; version: number; head?: string; doc: PolicyDoc }>
	signerPins?: Record<string, Record<string, string>>
}

export interface McpConfig {
	enabled: boolean
	port: number
}

export const DEFAULT_MCP_PORT = 39217

export interface DesktopStatus {
	state: 'notInstalled' | 'unregistered' | 'registered' | 'outdated' | 'broken'
	path: string | null
	error?: string
}

export interface LicenseEntry {
	name: string
	version: string
	license: string
	author?: string
	url?: string
	text?: string
}

export interface LicenseList {
	app: LicenseEntry
	partial: boolean
	packages: LicenseEntry[]
}

export interface UpdateState {
	state: 'idle' | 'checking' | 'latest' | 'available' | 'downloading' | 'ready' | 'error' | 'dev'
	current: string
	version?: string
	notes?: string
	date?: string
	percent?: number
	message?: string
	via?: 'brew' | 'store'
}

export interface OpenScheduleEvent {
	dir: string
	docPath: string
}
