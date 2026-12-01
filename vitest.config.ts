import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	define: { __CD_DEMO__: 'false' },
	resolve: {
		alias: { '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)) },
	},
	test: {
		include: ['test/**/*.test.ts'],
		setupFiles: ['src/main/engines.ts'],
		testTimeout: 30000,
	},
})
