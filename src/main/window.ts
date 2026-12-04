import { app, BrowserWindow, nativeTheme, shell } from 'electron'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { AppSettings, DocChangedEvent } from '../shared/api'
import { API_EVENTS, type ApiEvent, type ApiEventPayload } from '../shared/api-methods'
import { loadSettings } from './settings'

let win: BrowserWindow | null = null

export const devRendererUrl = (): string | undefined => (app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL)
export const mainWindow = () => win

const DEV_ICON = resolve(import.meta.dirname, '../../build/icon.png')
const TITLEBAR = {
	light: { color: '#eef0f4', symbolColor: '#3b3f4a', background: '#ffffff' },
	dark: { color: '#121318', symbolColor: '#c9ccd6', background: '#0e0f13' },
}
const TITLEBAR_HEIGHT = 40

function paletteOf(theme: AppSettings['theme']) {
	nativeTheme.themeSource = theme ?? 'system'
	const dark = theme === 'dark' || (theme !== 'light' && nativeTheme.shouldUseDarkColors)
	const p = dark ? TITLEBAR.dark : TITLEBAR.light
	return { background: p.background, overlay: { color: p.color, symbolColor: p.symbolColor, height: TITLEBAR_HEIGHT } }
}

export async function applyTheme(theme: AppSettings['theme']) {
	const p = paletteOf(theme)
	if (win && process.platform !== 'darwin') win.setTitleBarOverlay(p.overlay)
	win?.setBackgroundColor(p.background)
}

export async function createWindow() {
	const p = paletteOf((await loadSettings()).theme)
	win = new BrowserWindow({
		width: 1440,
		height: 920,
		minWidth: 1024,
		minHeight: 600,
		title: 'ClauseDown',
		backgroundColor: p.background,
		titleBarStyle: 'hidden',
		titleBarOverlay: process.platform === 'darwin' ? true : p.overlay,
		trafficLightPosition: { x: 14, y: 13 },
		autoHideMenuBar: true,
		...(existsSync(DEV_ICON) ? { icon: DEV_ICON } : {}),
		webPreferences: {
			preload: join(import.meta.dirname, '../preload/index.cjs'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
		},
	})
	win.webContents.setWindowOpenHandler(({ url }) => {
		if (url.startsWith('https://')) void shell.openExternal(url)
		return { action: 'deny' }
	})
	win.webContents.on('will-navigate', (e, url) => {
		if (url !== win?.webContents.getURL()) e.preventDefault()
	})
	win.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'))
	void win.loadURL(devRendererUrl() ?? 'app://bundle/')
}

export const emit = <E extends ApiEvent>(event: E, payload: ApiEventPayload<E>) => win?.webContents.send(API_EVENTS[event], payload)
export const notifyChanged = (by: DocChangedEvent['by']) => (dir: string, path: string) => emit('onDocChanged', { dir, path, by })
