import type { Issue, IssueDetail } from '@shared/api'
import type { IssueState } from '@shared/forge'
import { useApp } from '~/stores/app'
import { ipcError } from '~/utils/ipc'
import { useT } from './useT'

export const NO_VERSION = 'none'

export function useIssues(dir: string) {
	const app = useApp()
	const t = useT()
	const list = ref<Issue[]>([])
	const loading = ref(true)
	const error = ref('')
	const filter = ref<IssueState>('open')
	const q = ref('')
	const pending = ref(0)
	const selected = ref<number | null>(null)
	const detail = ref<IssueDetail | null>(null)

	const counts = computed(() => ({
		open: list.value.filter((i) => i.state === 'open').length,
		closed: list.value.filter((i) => i.state === 'closed').length,
	}))
	const shown = computed(() => {
		const w = q.value.trim().toLowerCase()
		return list.value.filter((i) => i.state === filter.value && (!w || `#${i.n} ${i.title} ${i.body}`.toLowerCase().includes(w)))
	})

	async function load() {
		loading.value = true
		error.value = ''
		try {
			list.value = await window.api.listIssues(dir)
			app.openIssueCount = list.value.filter((i) => i.state === 'open').length
			pending.value = await window.api.pendingLocalIssues(dir).catch(() => 0)
		} catch (e) {
			error.value = ipcError(e)
		} finally {
			loading.value = false
		}
	}

	async function open(n: number) {
		selected.value = n
		detail.value = (await app.run(() => window.api.issueDetail(dir, n))) ?? null
	}

	async function refresh(n: number, withList = true) {
		await Promise.all([withList ? load() : undefined, open(n)])
	}

	async function moveToForge() {
		const r = await app.run(() => window.api.moveIssuesToForge(dir))
		if (!r) return
		const m = t.value.issues
		const shifted = r.renumbered.length ? m.renumbered(r.renumbered.map((x) => `#${x.from}→#${x.to}`).join(m.listSep)) : ''
		app.notify(m.moved(r.moved, app.forgeLabel, shifted))
		await load()
	}

	return { list, loading, error, filter, q, pending, selected, detail, counts, shown, load, open, refresh, moveToForge }
}
