import type { WordWarning } from '../word-import/convert'

export interface PickedWord {
	path: string
	name: string
}

export interface WordImportResult {
	path: string
	warnings: WordWarning[]
}
