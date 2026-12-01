import type { DocFile, RepoActivity } from '@shared/api'
import { todayISO } from '@shared/date'
import { useApp } from '~/stores/app'

export type EffectiveDates = { current?: string; next?: string }

export function useRepoActivity() {
	const app = useApp()
	const activity = ref<RepoActivity | null>(null)
	let loadSeq = 0
	async function loadActivity() {
		if (!app.repoDir) return
		const seq = ++loadSeq
		const a = await window.api.repoActivity(app.repoDir).catch(() => null)
		if (seq === loadSeq) activity.value = a
	}
	watch(
		() => [app.repoDir, app.currentBranch?.oid, app.reloadKey, app.docs.map((d) => d.path).join('|')],
		() => void loadActivity(),
		{ immediate: true },
	)

	const today = todayISO()
	const info = (d: DocFile) => activity.value?.docs[d.path]
	const effective = computed(() => {
		const out = new Map<string, EffectiveDates>()
		for (const e of activity.value?.effective ?? []) {
			const o = out.get(e.docPath) ?? {}
			if (e.date <= today) {
				if (!o.current || e.date > o.current) o.current = e.date
			} else if (!o.next || e.date < o.next) o.next = e.date
			out.set(e.docPath, o)
		}
		return out
	})
	const effectiveOf = (d: DocFile): EffectiveDates => effective.value.get(d.path) ?? {}
	return { activity, info, effectiveOf }
}

export type DocStats = Pick<ReturnType<typeof useRepoActivity>, 'info' | 'effectiveOf'>
