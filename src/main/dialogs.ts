import { dialog, type BrowserWindow, type OpenDialogOptions, type SaveDialogOptions } from 'electron'

export async function saveAs(parent: BrowserWindow | null, opts: SaveDialogOptions): Promise<string | null> {
	const r = parent ? await dialog.showSaveDialog(parent, opts) : await dialog.showSaveDialog(opts)
	return r.canceled || !r.filePath ? null : r.filePath
}

export async function openPaths(parent: BrowserWindow | null, opts: OpenDialogOptions): Promise<string[]> {
	const r = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
	return r.canceled ? [] : r.filePaths
}

export const pickFile = async (parent: BrowserWindow | null, filter: { name: string; extensions: string[] }): Promise<string | null> =>
	(await openPaths(parent, { properties: ['openFile'], filters: [filter] }))[0] ?? null
