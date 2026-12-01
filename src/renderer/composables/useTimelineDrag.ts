import type { Ref } from 'vue'
import { addDays } from '@shared/schedule'
import type { Placed, TimelineItem } from '~/utils/timeline-layout'

export function useTimelineDrag(o: {
	ppd: Ref<number>
	items: () => TimelineItem[]
	onSelect: (it: TimelineItem) => void
	onMove: (it: TimelineItem, date: string) => void
}) {
	const drag = ref<{ key: string; x: number; days: number; moved: boolean } | null>(null)
	function onItemDown(e: PointerEvent, pl: Placed) {
		if (e.button !== 0) return
		e.stopPropagation()
		drag.value = { key: pl.it.key, x: e.clientX, days: 0, moved: false }
		;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
	}
	function onItemMove(e: PointerEvent, pl: Placed) {
		const d = drag.value
		if (!d || d.key !== pl.it.key) return
		const dx = e.clientX - d.x
		if (Math.abs(dx) > 4) d.moved = true
		if (pl.it.movable && d.moved) d.days = Math.round(dx / o.ppd.value)
	}
	function onItemUp(pl: Placed) {
		const d = drag.value
		drag.value = null
		if (!d || d.key !== pl.it.key) return
		if (!d.moved) o.onSelect(pl.it)
		else if (pl.it.movable && d.days) o.onMove(pl.it, addDays(pl.it.date, d.days))
	}
	const shiftOf = (pl: Placed) => (drag.value?.key === pl.it.key && drag.value.days ? drag.value.days * o.ppd.value : 0)
	const dragLabel = computed(() => {
		const d = drag.value
		if (!d?.days) return ''
		const it = o.items().find((i) => i.key === d.key)
		return it ? addDays(it.date, d.days) : ''
	})
	return { drag, onItemDown, onItemMove, onItemUp, shiftOf, dragLabel }
}
