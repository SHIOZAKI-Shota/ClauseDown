import type { Api } from '@shared/api'

declare global {
	const __CD_DEMO__: boolean
	interface Window {
		api: Api
	}
}

export {}
