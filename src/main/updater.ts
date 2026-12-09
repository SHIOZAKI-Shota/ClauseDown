import { execFile, spawn } from 'node:child_process'
import { errText } from './util'
import { t } from '../shared/i18n'
import fs from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import type { AppUpdater, UpdateInfo } from 'electron-updater'
import type { UpdateState } from '../shared/api'
import { appBundleOf, BREW, BREW_UPGRADE, brewError, brewFailure, brewUpgradeScript, CASK, dmgSize, isBrewInstall } from './brew'
import { notesOf } from './release-notes'

const VIA: UpdateState['via'] = process.windowsStore
	? 'store'
	: process.platform === 'darwin' && app.isPackaged && isBrewInstall(process.execPath)
		? 'brew'
		: undefined

let state: UpdateState = { state: 'idle', current: app.getVersion(), via: VIA }
let notify: (s: UpdateState) => void = () => {}
let updater: Promise<AppUpdater> | null = null
let autoUpdater: AppUpdater | null = null
let dmgBytes: number | undefined

const MANUAL = process.platform === 'darwin' && !VIA
const brewLog = () => path.join(app.getPath('userData'), 'update.log')
const RELEASES_URL = 'https://github.com/SHIOZAKI-Shota/ClauseDown/releases/latest'

function set(next: Omit<UpdateState, 'current' | 'via'>) {
	state = { ...next, current: app.getVersion(), via: VIA }
	notify(state)
}

const date = (info: UpdateInfo) => (info.releaseDate ? info.releaseDate.slice(0, 10) : undefined)

function setup(): Promise<AppUpdater> {
	updater ??= import('electron-updater').then(({ default: { autoUpdater: u } }) => {
		u.autoDownload = false
		u.autoInstallOnAppQuit = false
		u.logger = null
		u.on('checking-for-update', () => set({ state: 'checking' }))
		u.on('update-available', (info) => {
			dmgBytes = dmgSize(info.files, process.arch)
			set({ state: 'available', version: info.version, notes: notesOf(info), date: date(info) })
		})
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
		void brewFetch()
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

const BREW_ENV = { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH ?? '/usr/bin:/bin:/usr/sbin:/sbin'}` }

function brew(args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(BREW, args, { env: BREW_ENV, maxBuffer: 8 * 1024 * 1024 }, (e, stdout, stderr) => {
			if (e) reject(new Error(brewError(`${stdout}\n${stderr}`, String(e.code ?? 1))))
			else resolve(stdout.trim())
		})
	})
}

async function brewFetch() {
	const base = { version: state.version, notes: state.notes, date: state.date }
	set({ state: 'downloading', ...base })
	let timer: ReturnType<typeof setInterval> | undefined
	try {
		await brew(['update', '--quiet'])
		const file = await brew(['--cache', '--cask', CASK])
		const total = dmgBytes
		if (total) {
			let last = -1
			timer = setInterval(() => {
				const size = [`${file}.incomplete`, file].map((f) => fs.statSync(f, { throwIfNoEntry: false })?.size).find((n) => n !== undefined) ?? 0
				const percent = Math.min(100, Math.round((size / total) * 100))
				if (percent === last) return
				last = percent
				set({ state: 'downloading', ...base, percent })
			}, 500)
		}
		await brew(['fetch', '--cask', CASK])
		set({ state: 'ready', ...base })
	} catch (e) {
		set({ state: 'error', ...base, message: t().errors.updater.brewFailed(errText(e), BREW_UPGRADE) })
	} finally {
		clearInterval(timer)
	}
}

export function installUpdate() {
	if (state.state !== 'ready') return
	if (VIA === 'brew') {
		const bundle = appBundleOf(process.execPath)
		if (!bundle) return
		spawn('/bin/sh', ['-c', brewUpgradeScript(process.pid, bundle, brewLog())], {
			detached: true,
			stdio: 'ignore',
			env: BREW_ENV,
		}).unref()
		setImmediate(() => app.quit())
		return
	}
	const u = autoUpdater
	if (u) setImmediate(() => u.quitAndInstall(false, true))
}
