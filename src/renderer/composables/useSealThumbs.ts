import type { SealMeta } from '@shared/api'
import { pngUrl } from '~/utils/seal-image'

export function useSealThumbs(list: () => Promise<SealMeta[] | null | undefined>) {
	const seals = ref<SealMeta[]>([])
	const urls = ref<Record<string, string>>({})
	async function load() {
		seals.value = (await list()) ?? []
		for (const s of seals.value) {
			if (urls.value[s.id]) continue
			const png = await window.api.readSeal(s.id).catch(() => null)
			if (png) urls.value = { ...urls.value, [s.id]: pngUrl(png) }
		}
	}
	onBeforeUnmount(() => Object.values(urls.value).forEach((u) => URL.revokeObjectURL(u)))
	return { seals, urls, load }
}
