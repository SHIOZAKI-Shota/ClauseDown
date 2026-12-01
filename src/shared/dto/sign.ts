import type { PolicyDraft } from '../policy'
import type { SigningSettings } from '../signing'

export interface ExternalSigningConfig {
	format: 'ssh' | 'openpgp' | 'x509'
	key: string
	program: string
}

export interface SigningStatus {
	signing: SigningSettings
	hasKey: boolean
	external: ExternalSigningConfig | null
	myna: boolean
	chip: boolean
	hasTsaPassword: boolean
}

export interface MynaStatus {
	available: boolean
	reader: string | null
	card: boolean
	signCert: boolean
	retries: number | null
	error?: string
}

export interface KeyRegistration {
	ok: boolean
	manualUrl?: string
}

export interface SealMeta {
	id: string
	kind: 'seal' | 'sign' | 'image'
	label: string
	createdAt: string
}

export interface PolicyWarning {
	kind: 'invalid' | 'unapproved' | 'forked' | 'genesisChanged' | 'rollback' | 'removed'
	version: number
}

export interface PolicyPending {
	file: string
	version: number
	createdAt: string
	createdBy: string
	have: number
	needed: number
	signedByMe: boolean
	draft: PolicyDraft
}

export interface PolicyStatus {
	signed: boolean
	version: number
	genesis: string
	draft: PolicyDraft
	warnings: PolicyWarning[]
	pending: PolicyPending[]
	me: { name: string; login?: string; publicKey?: string; previousKeys: string[]; isAdmin: boolean; isApprover: boolean }
}

export interface ReceivedPdf {
	path: string
	name: string
	signatures: { signer: string; signedAt?: string }[]
}

export interface ReceivedPdfInput {
	path: string
	dir: string
	deliveryId: string
}
