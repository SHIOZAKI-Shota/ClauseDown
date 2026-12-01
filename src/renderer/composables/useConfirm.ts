export interface ConfirmRequest {
	title: string
	description?: string
	body?: string
	note?: string
	confirmLabel: string
	cancelLabel?: string
	color?: 'primary' | 'error'
	action?: () => unknown
}

const current = shallowRef<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null)
const busy = ref(false)

export function useConfirm() {
	return (req: ConfirmRequest) =>
		new Promise<boolean>((resolve) => {
			current.value?.resolve(false)
			current.value = { ...req, resolve }
		})
}

export function useConfirmHost() {
	const open = computed({
		get: () => !!current.value,
		set: (v) => {
			if (!v && !busy.value) settle(false)
		},
	})
	function settle(ok: boolean) {
		const c = current.value
		current.value = null
		c?.resolve(ok)
	}
	async function confirm() {
		const c = current.value
		if (!c?.action) return settle(true)
		busy.value = true
		try {
			await c.action()
			settle(true)
		} catch {
			settle(false)
		} finally {
			busy.value = false
		}
	}
	return { current, open, busy, confirm }
}
