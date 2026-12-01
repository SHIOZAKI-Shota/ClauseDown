import { computed, ref, type ComputedRef, type Ref } from 'vue'
import type { Messages } from '@shared/i18n'
import { ipcError } from '~/utils/ipc'
import { revealLabel } from '~/utils/platform'

export function useNotify(t: ComputedRef<Messages>) {
	const toast = useToast()
	const busyCount = ref(0)
	const busy = computed(() => busyCount.value > 0)

	function notify(text: string, error = false) {
		toast.add({
			title: text,
			color: error ? 'error' : 'success',
			icon: error ? 'i-lucide-circle-alert' : 'i-lucide-circle-check',
			duration: error ? 8000 : 3000,
		})
	}

	function notifyExported(text: string, path: string) {
		toast.add({
			title: text,
			description: path.split(/[\\/]/).pop(),
			color: 'success',
			icon: 'i-lucide-circle-check',
			duration: 8000,
			actions: [
				{ label: t.value.common.open, icon: 'i-lucide-external-link', size: 'sm', onClick: () => void run(() => window.api.openExported(path)) },
				{
					label: revealLabel(),
					size: 'sm',
					color: 'neutral',
					variant: 'outline',
					onClick: () => void run(() => window.api.showExported(path)),
				},
			],
		})
	}

	async function run<T>(fn: () => Promise<T>, done?: string, opts: { busy?: boolean; flag?: Ref<boolean> } = {}): Promise<T | undefined> {
		const counted = opts.busy ?? true
		if (counted) busyCount.value++
		if (opts.flag) opts.flag.value = true
		try {
			const r = await fn()
			if (done) notify(done)
			return r
		} catch (e) {
			notify(ipcError(e), true)
			return undefined
		} finally {
			if (counted) busyCount.value--
			if (opts.flag) opts.flag.value = false
		}
	}

	async function runOk(fn: () => Promise<unknown>, done?: string, opts: { flag?: Ref<boolean> } = {}): Promise<boolean> {
		const ok = await run(
			async () => {
				await fn()
				return true
			},
			done,
			opts,
		)
		return !!ok
	}

	async function copy(text: string, done: string) {
		try {
			await navigator.clipboard.writeText(text)
			notify(done)
		} catch {
			notify(t.value.common.copyFailed, true)
		}
	}

	return { busyCount, busy, notify, notifyExported, run, runOk, copy }
}
