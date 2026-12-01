export const MD_SIG_COLOR = {
	none: 'neutral',
	unsigned: 'neutral',
	busy: 'neutral',
	valid: 'success',
	pending: 'warning',
	undetermined: 'warning',
	unresolved: 'warning',
	offline: 'warning',
	violated: 'error',
	unsupported: 'error',
	failed: 'error',
	broken: 'error',
} as const
export const MD_SIG_ICON = {
	none: 'i-lucide-pen-line',
	unsigned: 'i-lucide-pen-line',
	busy: 'i-lucide-loader-circle',
	valid: 'i-lucide-shield-check',
	pending: 'i-lucide-shield-ellipsis',
	undetermined: 'i-lucide-shield-question',
	unresolved: 'i-lucide-shield-question',
	offline: 'i-lucide-shield-off',
	violated: 'i-lucide-shield-x',
	unsupported: 'i-lucide-shield-alert',
	failed: 'i-lucide-shield-x',
	broken: 'i-lucide-shield-x',
} as const

export const COMMIT_SIG_ICON = {
	verified: 'i-lucide-shield-check',
	'unknown-key': 'i-lucide-shield-question',
	bad: 'i-lucide-shield-alert',
	pgp: 'i-lucide-shield',
} as const
