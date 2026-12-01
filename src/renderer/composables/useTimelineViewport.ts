import type { Ref } from 'vue'
import { dayNum, fromDayNum } from '@shared/schedule'
import { todayISO } from '@shared/date'
import { useStoredRef } from './useStoredRef'

const SCALES = [
	{ value: 'month', ppd: 32 },
	{ value: 'quarter', ppd: 10 },
	{ value: 'year', ppd: 2.6 },
	{ value: 'years', ppd: 0.6 },
] as const
export type TimelineScale = (typeof SCALES)[number]['value']
const MIN_PPD = 0.3
const MAX_PPD = 64

export function useTimelineViewport(o: { storageKey: string; labelW: Ref<number>; scroller: Ref<HTMLElement | null> }) {
	const ppd = useStoredRef(`clausedown.timeline.${o.storageKey}`, 10, { delay: 400 })
	const todayN = dayNum(todayISO())
	const trackW = ref(0)
	const start = ref<number | null>(null)
	let ro: ResizeObserver | null = null
	onMounted(() => {
		ro = new ResizeObserver(() => {
			const w = Math.max(0, (o.scroller.value?.clientWidth ?? 0) - o.labelW.value)
			trackW.value = w
			if (start.value === null && w) start.value = todayN - (w / ppd.value) * 0.25
		})
		if (o.scroller.value) ro.observe(o.scroller.value)
	})
	onBeforeUnmount(() => ro?.disconnect())

	const left = computed(() => start.value ?? todayN)
	const days = computed(() => trackW.value / ppd.value)
	const xOf = (n: number) => (n - left.value) * ppd.value
	const offX = computed(() => left.value * ppd.value)

	function zoomTo(next: number, anchorX = trackW.value / 2) {
		const p = Math.min(MAX_PPD, Math.max(MIN_PPD, next))
		const at = left.value + anchorX / ppd.value
		ppd.value = p
		start.value = at - anchorX / p
	}
	const panBy = (px: number) => (start.value = left.value + px / ppd.value)
	function goToday() {
		start.value = todayN - days.value * 0.25
	}
	function reveal(date: string) {
		const n = dayNum(date)
		if (n < left.value + days.value * 0.05 || n > left.value + days.value * 0.95) start.value = n - days.value / 2
	}
	const scale = computed<TimelineScale>({
		get: () => [...SCALES].sort((a, b) => Math.abs(Math.log(a.ppd / ppd.value)) - Math.abs(Math.log(b.ppd / ppd.value)))[0].value,
		set: (v) => {
			const tx = xOf(todayN)
			zoomTo(SCALES.find((s) => s.value === v)!.ppd, tx >= 0 && tx <= trackW.value ? tx : trackW.value / 2)
		},
	})

	let pan: { x: number; start: number } | null = null
	function onTrackDown(e: PointerEvent) {
		if (e.button !== 0 || (e.target as HTMLElement).closest('.item, .band')) return
		pan = { x: e.clientX, start: left.value }
		;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
	}
	let frame = 0
	let panX: number | null = null
	let wheelZoom = 0
	let wheelAnchor = 0
	let wheelPan = 0
	function applyFrame() {
		frame = 0
		if (pan && panX !== null) start.value = pan.start - (panX - pan.x) / ppd.value
		panX = null
		if (wheelZoom) zoomTo(ppd.value * Math.exp(-wheelZoom * 0.0015), wheelAnchor)
		if (wheelPan) panBy(wheelPan)
		wheelZoom = 0
		wheelPan = 0
	}
	const schedule = () => (frame ||= requestAnimationFrame(applyFrame))
	onBeforeUnmount(() => cancelAnimationFrame(frame))
	function onTrackMove(e: PointerEvent) {
		if (!pan) return
		panX = e.clientX
		schedule()
	}
	const onTrackUp = () => {
		if (frame) applyFrame()
		pan = null
	}
	function onWheel(e: WheelEvent) {
		const rect = o.scroller.value!.getBoundingClientRect()
		if (e.ctrlKey || e.metaKey) {
			e.preventDefault()
			wheelZoom += e.deltaY
			wheelAnchor = Math.max(0, e.clientX - rect.left - o.labelW.value)
			schedule()
		} else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
			e.preventDefault()
			wheelPan += e.shiftKey ? e.deltaY : e.deltaX
			schedule()
		}
	}
	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft') panBy(-trackW.value / 6)
		else if (e.key === 'ArrowRight') panBy(trackW.value / 6)
		else if (e.key === '+' || e.key === '=') zoomTo(ppd.value * 1.5)
		else if (e.key === '-') zoomTo(ppd.value / 1.5)
		else return
		e.preventDefault()
	}
	function dateAt(e: MouseEvent): string {
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
		return fromDayNum(Math.floor(left.value + (e.clientX - rect.left) / ppd.value))
	}

	return {
		SCALES,
		ppd,
		todayN,
		trackW,
		left,
		days,
		xOf,
		offX,
		scale,
		panBy,
		goToday,
		reveal,
		onTrackDown,
		onTrackMove,
		onTrackUp,
		onWheel,
		onKey,
		dateAt,
	}
}
