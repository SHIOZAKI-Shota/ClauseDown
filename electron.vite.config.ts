import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'
import { recordLicenses } from './scripts/license-plugin.mjs'

const kuromojinDict = (): Plugin => ({
	name: 'kuromojin-dict',
	generateBundle() {
		const source = readFileSync(fileURLToPath(new URL('./node_modules/kuromojin/dict/kuromojin.dict', import.meta.url)))
		this.emitFile({ type: 'asset', fileName: 'kuromojin.dict', source })
	},
})

export default defineConfig({
	main: {
		plugins: [recordLicenses('main'), kuromojinDict()],
		build: {
			minify: true,
			rollupOptions: {
				input: { index: 'src/main/boot.ts', app: 'src/main/index.ts', 'proofread-worker': 'src/main/proofread-worker.ts' },
				output: { chunkFileNames: '[name]-[hash].js' },
			},
		},
	},
	preload: {
		plugins: [recordLicenses('preload')],
		build: {
			rollupOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } },
		},
	},
})
