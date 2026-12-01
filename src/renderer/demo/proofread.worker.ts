import type { ProofreadConfig } from '@shared/api'

interface Request {
	id: number
	text: string
	config: ProofreadConfig
}

;(self as unknown as { window?: unknown }).window = self
;(self as unknown as { process?: unknown }).process ??= {
	env: {},
	cwd: () => '/',
	platform: 'browser',
	version: '',
	versions: {},
	nextTick: (fn: () => void) => queueMicrotask(fn),
}

const core = import('../../main/proofread-core')

self.onmessage = async (e: MessageEvent<Request>) => {
	const { id, text, config } = e.data
	try {
		const result = await (await core).proofread(text, config)
		self.postMessage({ id, result })
	} catch (err) {
		self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
	}
}
