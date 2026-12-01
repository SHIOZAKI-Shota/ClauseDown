import { spawn } from 'node:child_process'
import { errText } from './util'
import { t } from '../shared/i18n'
import fs from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import type { AppUpdater, UpdateInfo } from 'electron-updater'
import type { UpdateState } from '../shared/api'
import { appBundleOf, BREW_UPGRADE, brewFailure, brewUpgradeScript, isBrewInstall } from './brew'
import { unescHtml } from '../shared/escape'

const VIA: UpdateState['via'] = process.windowsStore
	? 'store'
	: process.platform === 'darwin' && app.isPackaged && isBrewInstall(process.execPath)
		? 'brew'
		: undefined

let state: UpdateState = { state: 'idle', current: app.getVersion(), via: VIA }
let notify: (s: UpdateState) => void = () => {}
let updater: Promise<AppUpdater> | null = null
let autoUpdater: AppUpdater | null = null

const MANUAL = process.platform === 'darwin' && !VIA
const brewLog = () => path.join(app.getPath('userData'), 'update.log')
const RELEASES_URL = 'https://github.com/SHIOZAKI-Shota/ClauseDown/releases/latest'

function set(next: Omit<UpdateState, 'current' | 'via'>) {
	state = { ...next, current: app.getVersion(), via: VIA }
	notify(state)
}

function notesOf(info: UpdateInfo): string {
	const raw = info.releaseNotes
	const text = Array.isArray(raw) ? raw.map((n) => `${n.version}\n${n.note ?? ''}`).join('\n\n') : (raw ?? '')
	return text
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|li|h\d)>/gi, '\n')
		.replace(/<li>/gi, '・')
		.replace(/<[^>]+>/g, '')
		.replace(/&(amp|lt|gt|quot|#39);/g, (e) => unescHtml(e))
		.replace(/\n{3,}/g, '\n\n')
		.trim()
}

const date = (info: UpdateInfo) => (info.releaseDate ? info.releaseDate.slice(0, 10) : undefined)

function setup(): Promise<AppUpdater> {
	updater ??= import('electron-updater').then(({ default: { autoUpdater: u } }) => {
		u.autoDownload = false
		u.autoInstallOnAppQuit = false
		u.logger = null
		u.on('checking-for-update', () => set({ state: 'checking' }))
		u.on('update-available', (info) => set({ state: 'available', version: info.version, notes: notesOf(info), date: date(info) }))
		u.on('update-not-available', () => set({ state: 'latest' }))
		u.on('download-progress', (p) =>
			set({ state: 'downloading', version: state.version, notes: state.notes, date: state.date, percent: Math.round(p.percent) }),
		)
		u.on('update-downloaded', (info) => set({ state: 'ready', version: info.version, notes: state.notes || notesOf(info), date: date(info) }))
		u.on('error', (e) => set({ state: 'error', version: state.version, message: friendly(e) }))
		autoUpdater = u
		return u
	})
	return updater
}

function friendly(e: unknown): string {
	const m = errText(e)
	if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|ENETUNREACH|net::ERR_/i.test(m)) return t().errors.updater.offline
	if (/404|latest(-mac)?\.yml/i.test(m)) return t().errors.updater.noFeed
	return t().errors.updater.failed(m.split('\n')[0])
}

export function initUpdater(send: (s: UpdateState) => void) {
	notify = send
	if (VIA !== 'brew') return
	let log: string
	try {
		log = fs.readFileSync(brewLog(), 'utf8')
		fs.rmSync(brewLog(), { force: true })
	} catch {
		return
	}
	const failure = brewFailure(log)
	if (failure) set({ state: 'error', message: t().errors.updater.brewFailed(failure, BREW_UPGRADE) })
}

export const updateState = (): UpdateState => state

export async function checkUpdate(): Promise<UpdateState> {
	if (!app.isPackaged) {
		set({ state: 'dev' })
		return state
	}
	if (VIA === 'store') return state
	if (state.state === 'downloading' || state.state === 'ready' || state.state === 'checking') return state
	set({ state: 'checking' })
	try {
		await (await setup()).checkForUpdates()
	} catch (e) {
		set({ state: 'error', message: friendly(e) })
	}
	return state
}

export async function downloadUpdate(): Promise<UpdateState> {
	if (state.state !== 'available' && state.state !== 'error') return state
	if (!state.version) return state
	if (MANUAL) {
		await shell.openExternal(RELEASES_URL)
		return state
	}
	if (VIA === 'brew') {
		set({ state: 'ready', version: state.version, notes: state.notes, date: state.date })
		return state
	}
	set({ state: 'downloading', version: state.version, notes: state.notes, date: state.date, percent: 0 })
	try {
		await (await setup()).downloadUpdate()
	} catch (e) {
		set({ state: 'error', version: state.version, message: friendly(e) })
	}
	return state
}

export function installUpdate() {
	if (state.state !== 'ready') return
	if (VIA === 'brew') {
		const bundle = appBundleOf(process.execPath)
		if (!bundle) return
		spawn('/bin/sh', ['-c', brewUpgradeScript(process.pid, bundle, brewLog())], {
			detached: true,
			stdio: 'ignore',
			env: { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH ?? '/usr/bin:/bin:/usr/sbin:/sbin'}` },
		}).unref()
		setImmediate(() => app.quit())
		return
	}
	const u = autoUpdater
	if (u) setImmediate(() => u.quitAndInstall(false, true))
}
