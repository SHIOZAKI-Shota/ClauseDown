import { ref, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { AppSettings, RepoState, SyncState } from '@shared/api'
import type { Messages } from '@shared/i18n'

type RemoteDone = 'published' | 'remoteChanged' | 'remoteRemoved'

export function useRemote(o: {
	settings: ShallowRef<AppSettings | null>
	repoDir: ComputedRef<string | null>
	repoProblem: ComputedRef<RepoState | null>
	busyCount: Ref<number>
	t: ComputedRef<Messages>
	saveSettings: (next: AppSettings) => Promise<void>
	flushEditor: () => Promise<void>
	refreshDocs: () => Promise<void>
	afterBranchChange: () => Promise<void>
	run: <T>(fn: () => Promise<T>) => Promise<T | undefined>
	runOk: (fn: () => Promise<unknown>) => Promise<boolean>
	notify: (text: string, error?: boolean) => void
}) {
	const syncState = ref<SyncState | null>(null)

	async function setRepoUrl(dir: string, url: string | undefined) {
		if (!o.settings.value) return
		await o.saveSettings({ ...o.settings.value, repos: o.settings.value.repos.map((r) => (r.dir === dir ? { ...r, url } : r)) })
	}

	async function afterRemoteChange(dir: string, url: string | undefined, state: () => Promise<SyncState>, done: RemoteDone) {
		await setRepoUrl(dir, url)
		await o.refreshDocs()
		syncState.value = await state()
		o.notify(o.t.value.shell.notify[done])
		return true
	}

	async function replaceRemote(call: (dir: string) => Promise<string>, done: RemoteDone): Promise<boolean> {
		const dir = o.repoDir.value
		if (!dir || !o.settings.value) return false
		await o.flushEditor()
		const saved = await o.run(() => call(dir))
		if (!saved) return false
		return afterRemoteChange(dir, saved, () => window.api.sync(dir), done)
	}
	const publishRepo = (url: string) => replaceRemote((dir) => window.api.publishRepo(dir, url), 'published')
	const changeRemote = (url: string) => replaceRemote((dir) => window.api.changeRemote(dir, url), 'remoteChanged')

	async function disconnectRemote(): Promise<boolean> {
		const dir = o.repoDir.value
		if (!dir) return false
		if (!(await o.runOk(() => window.api.disconnectRemote(dir)))) return false
		return afterRemoteChange(dir, undefined, async () => ({ state: 'local' }), 'remoteRemoved')
	}

	let syncing: ReturnType<typeof runSync> | null = null
	function sync() {
		syncing ??= runSync().finally(() => (syncing = null))
		return syncing
	}
	async function runSync() {
		if (!o.repoDir.value || o.repoProblem.value) return
		await o.flushEditor()
		o.busyCount.value++
		try {
			let s = await window.api.sync(o.repoDir.value)
			if (s.state === 'ahead') s = await window.api.push(o.repoDir.value)
			syncState.value = s
			if (s.state === 'behind') {
				await o.afterBranchChange()
				syncState.value = { state: 'upToDate' }
				o.notify(o.t.value.shell.notify.pulled)
			} else {
				await o.refreshDocs()
			}
			if (s.state === 'error') o.notify(s.message, true)
			return s
		} finally {
			o.busyCount.value--
		}
	}

	return { syncState, setRepoUrl, publishRepo, changeRemote, disconnectRemote, sync }
}
