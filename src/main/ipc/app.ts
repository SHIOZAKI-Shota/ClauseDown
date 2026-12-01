import { app, shell } from 'electron'
import type { AppSettings, LicenseList } from '../../shared/api'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import * as git from '../git'
import { checkUpdate, downloadUpdate, installUpdate, updateState } from '../updater'
import { forgetCachedSettings, loadSettings, MAIN_OWNED_KEYS, resetAllData, updateSettings } from '../settings'
import { listFonts } from '../fonts'
import { SPELL_LANGS } from '../../shared/legal-styles'
import { applyLocale, systemLanguages } from '../i18n'
import { repoKey } from '../paths'
import { applyTheme, mainWindow } from '../window'
import { addPicked, assertAllowedDir, exportedPath, openFolder } from '../access'
import { openPaths } from '../dialogs'
import type { Handlers } from './types'

export const appHandlers = {
	getSettings: loadSettings,
	setTheme: async (theme: AppSettings['theme']) => {
		await updateSettings((s) => ({ ...s, theme }))
		await applyTheme(theme)
	},
	platform: async () => process.platform,
	systemLanguages: async () => systemLanguages(),
	listFonts,
	saveSettings: async (next: AppSettings) => {
		for (const r of next.repos ?? []) await assertAllowedDir(r.dir, true)
		const kept = new Set((next.repos ?? []).map((r) => repoKey(r.dir)))
		await updateSettings((cur) => {
			for (const r of cur.repos ?? []) if (!kept.has(repoKey(r.dir))) git.forgetRepo(r.dir)
			return { ...next, ...Object.fromEntries(MAIN_OWNED_KEYS.map((k) => [k, cur[k]])) }
		})
		applyLocale(await loadSettings())
	},
	resetAll: async () => {
		await resetAllData()
		forgetCachedSettings()
		await mainWindow()?.webContents.session.clearStorageData({ storages: ['localstorage'] })
		app.relaunch()
		app.exit(0)
	},
	pickFolder: async () => {
		const [dir] = await openPaths(mainWindow(), { properties: ['openDirectory', 'createDirectory'] })
		if (!dir) return null
		addPicked(dir)
		return dir
	},
	pickFolders: async () => {
		const dirs = await openPaths(mainWindow(), { properties: ['openDirectory', 'multiSelections'] })
		for (const p of dirs) addPicked(p)
		return dirs
	},
	setSpellLanguages: (langs: unknown) => {
		const win = mainWindow()
		if (process.platform === 'darwin' || !win || !Array.isArray(langs)) return
		const session = win.webContents.session
		const wanted = langs.filter((l): l is string => typeof l === 'string' && (SPELL_LANGS as readonly string[]).includes(l))
		const usable = wanted.filter((l) => session.availableSpellCheckerLanguages.includes(l))
		if (usable.length && usable.join() !== session.getSpellCheckerLanguages().join()) session.setSpellCheckerLanguages(usable)
	},
	updateState,
	checkUpdate,
	downloadUpdate,
	installUpdate,
	editCommand: (cmd: unknown) => {
		const wc = mainWindow()?.webContents
		if (!wc) return
		if (cmd === 'cut') wc.cut()
		else if (cmd === 'copy') wc.copy()
		else if (cmd === 'paste') wc.paste()
		else if (cmd === 'selectAll') wc.selectAll()
	},
	setZoom: async (percent: number) => mainWindow()?.webContents.setZoomFactor(Math.min(1.5, Math.max(0.75, percent / 100))),
	openPath: openFolder,
	openExported: async (p: unknown) => {
		const err = await shell.openPath(exportedPath(p))
		if (err) throw new Error(err)
	},
	showExported: async (p: unknown) => shell.showItemInFolder(exportedPath(p)),
	openExternal: async (url: string) => {
		if (url.startsWith('https://') || url.startsWith('mailto:')) await shell.openExternal(url)
	},
	getLicenses: async () => {
		try {
			const { texts, packages, ...rest } = JSON.parse(await readFile(resolve(import.meta.dirname, '../licenses.json'), 'utf8')) as Omit<
				LicenseList,
				'packages'
			> & {
				texts: string[]
				packages: (Omit<LicenseList['packages'][number], 'text'> & { text?: number })[]
			}
			return { ...rest, packages: packages.map((p) => ({ ...p, text: p.text === undefined ? undefined : texts[p.text] })) }
		} catch {
			return null
		}
	},
} satisfies Partial<Handlers>
