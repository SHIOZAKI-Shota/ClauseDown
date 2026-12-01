import type { Ref } from 'vue'
import { useApp } from '~/stores/app'
import { useT } from './useT'

export function useAiSession(o: { text: Ref<string>; path: string; writeNow: () => Promise<unknown>; reloadFromDisk: () => Promise<unknown> }) {
	const app = useApp()
	const t = useT()
	const aiRunning = ref(false)
	const beforeAi = ref<string | null>(null)
	const aiChanged = ref(false)

	const offDocChanged = app.onDocChanged(async (e) => {
		if (e.dir !== app.repoDir || e.path !== o.path) return
		await o.reloadFromDisk()
		if (e.by === 'ai') aiChanged.value = true
		else app.notify(t.value.editor.externalAi)
	})
	onBeforeUnmount(offDocChanged)

	async function onAiStart() {
		await o.writeNow()
		beforeAi.value = o.text.value
		aiChanged.value = false
		aiRunning.value = true
	}
	async function onAiEnd() {
		aiRunning.value = false
		await o.reloadFromDisk()
	}
	function revertAi() {
		if (beforeAi.value === null) return
		o.text.value = beforeAi.value
		aiChanged.value = false
	}
	return { aiRunning, beforeAi, aiChanged, onAiStart, onAiEnd, revertAi }
}
