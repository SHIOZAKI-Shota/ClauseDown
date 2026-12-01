import './engines'
import { app, ipcMain, nativeTheme } from 'electron'
import { getCACertificates, setDefaultCACertificates } from 'node:tls'
import { t } from '../shared/i18n'
import { API_METHODS } from '../shared/api-methods'
import { assertDocPath } from './git'
import { withRepoLock } from './repo-lock'
import { loadSettings } from './settings'
import { listFonts } from './fonts'
import { stopProofread, warmProofread } from './proofread'
import { initUpdater } from './updater'
import { startReminders } from './reminder'
import { setAppMenu } from './menu'
import { applyLocale } from './i18n'
import { applyMcp } from './mcp-server'
import { ACCESS } from './ipc-access'
import { assertAllowedDir } from './access'
import { registerAppScheme, serveRenderer } from './protocol'
import { applyTheme, createWindow, emit, mainWindow, notifyChanged } from './window'
import type { Handlers } from './ipc/types'
import { appHandlers } from './ipc/app'
import { repoHandlers } from './ipc/repo'
import { outputHandlers } from './ipc/output'
import { signingHandlers } from './ipc/signing'
import { accountsHandlers } from './ipc/accounts'
import { aiHandlers } from './ipc/ai'

registerAppScheme()

function useSystemCertificates() {
	try {
		setDefaultCACertificates([...getCACertificates('default'), ...getCACertificates('system')])
	} catch (e) {
		console.error('[tls] OS の証明書を読み込めませんでした', e)
	}
}

const handlers: Handlers = { ...appHandlers, ...repoHandlers, ...outputHandlers, ...signingHandlers, ...accountsHandlers, ...aiHandlers }

for (const name of API_METHODS) {
	const fn = handlers[name] as (...args: unknown[]) => unknown
	ipcMain.handle(name, async (e, ...args) => {
		const from = e.senderFrame?.url ?? ''
		const dev = process.env.ELECTRON_RENDERER_URL
		if (!from.startsWith('app://bundle/') && !(dev && from.startsWith(dev))) throw new Error(t().errors.app.badCaller)
		const access = ACCESS[name]
		if (access.dir) await assertAllowedDir(args[0], access.dir === 'picked')
		if (access.doc) assertDocPath(args[1])
		return access.lock ? withRepoLock(args[0], async () => fn(...args)) : fn(...args)
	})
}

void app.whenReady().then(async () => {
	if (!applyLocale(await loadSettings())) setAppMenu()
	serveRenderer()
	void createWindow()
	setImmediate(useSystemCertificates)
	setTimeout(() => void listFonts(), 5000)
	setTimeout(() => void warmProofread(), 8000)
	void loadSettings().then((s) => applyMcp(s.mcp, notifyChanged('mcp')))
	initUpdater((u) => emit('onUpdateState', u))
	startReminders((e) => {
		const win = mainWindow()
		if (!win) return
		if (win.isMinimized()) win.restore()
		win.show()
		win.focus()
		emit('onOpenSchedule', e)
	})
	nativeTheme.on('updated', async () => applyTheme((await loadSettings()).theme))
})
app.on('window-all-closed', () => app.quit())
app.on('will-quit', stopProofread)
