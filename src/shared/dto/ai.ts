import type { AiConfig } from '../ai-providers'
import type { Locale } from '../i18n'

export interface AiStatus {
	config: AiConfig
	label: string
	ready: boolean
	reason?: string
	hasKey: boolean
	local: boolean
	mcp: { running: boolean; url: string; error?: string; socket?: string; socketError?: string }
}

export interface AiModel {
	id: string
	label?: string
}

export interface DocChangedEvent {
	dir: string
	path: string
	by: 'ai' | 'mcp'
}

export interface AiRunInput {
	session: string
	path: string
	instruction: string
	selection?: string
}

export type AiEvent =
	| { session: string; type: 'text'; text: string }
	| { session: string; type: 'thinking'; text: string }
	| { session: string; type: 'tool'; label: string }
	| { session: string; type: 'done' }
	| { session: string; type: 'error'; message: string }

export interface ProofreadConfig {
	rules?: Partial<Record<string, boolean>>
	joshiAllow?: string[]
	dictionaries?: string[]
	locale?: Locale
}

export interface ProofreadContext {
	dir?: string
	docPath?: string
}

export interface ProofreadIssue {
	from: number
	to: number
	rule: string
	message: string
}
