<script setup lang="ts">
import { dayNum, fromDayNum, KIND_COLORS, type EventKind } from '@shared/schedule'
import { fmtDate, fmtRange, fmtSpan } from '~/utils/format'
import { BAND_H, LANE_H, buildAxis, groupBands, placeItems, type Placed, type TimelineBand, type TimelineItem, type TimelineRow } from '~/utils/timeline-layout'
import { useTimelineViewport } from '~/composables/useTimelineViewport'
import { useTimelineDrag } from '~/composables/useTimelineDrag'
import { useT } from '~/composables/useT'

const props = withDefaults(
	defineProps<{
		rows: TimelineRow[]
		items: TimelineItem[]
		bands?: TimelineBand[]
		asOf?: string | null
		kindOf: (id: string, dir?: string) => EventKind
		selected?: string | null
		bare?: boolean
		storageKey?: string
	}>(),
	{ selected: null, bare: false, storageKey: 'timeline', bands: () => [], asOf: null },
)
const emit = defineEmits<{
	select: [TimelineItem]
	add: [{ date: string; row: string }]
	move: [TimelineItem, string]
	rowClick: [TimelineRow]
	band: [TimelineBand]
	asOf: [string]
}>()

const t = useT()
const LABEL_W = 180
const AXIS_H = 44
const labelW = computed(() => (props.bare ? 0 : LABEL_W))
const scroller = ref<HTMLElement | null>(null)
const { SCALES, ppd, todayN, trackW, left, days, xOf, offX, scale, panBy, goToday, reveal, onTrackDown, onTrackMove, onTrackUp, onWheel, onKey, dateAt } =
	useTimelineViewport({ storageKey: props.storageKey, labelW, scroller })
const scaleItems = computed(() => SCALES.map((s) => ({ value: s.value, label: t.value.schedule.scale[s.value] })))
defineExpose({ reveal, goToday })

const axis = computed(() => buildAxis(left.value, days.value, ppd.value, t.value.schedule))

const bandRows = computed(() => groupBands(props.bands))
const layout = computed(() =>
	placeItems(
		props.rows,
		props.items,
		ppd.value,
		(it) => KIND_COLORS[props.kindOf(it.kind, it.dir).color],
		(row) => bandRows.value.has(row),
	),
)
const bandsOf = (row: string) => {
	const p = ppd.value
	const edge = left.value + days.value + 2
	return (bandRows.value.get(row) ?? [])
		.map((b, i) => {
			const a = dayNum(b.date)
			const z = b.until ? dayNum(b.until) + 1 : Math.max(edge, a + 1)
			const x = xOf(a)
			return { b, x, w: (z - a) * p, odd: i % 2 === 1, on: !!props.asOf && b.date <= props.asOf && (!b.until || b.until >= props.asOf) }
		})
		.filter((v) => v.x + v.w >= -40 && v.x <= trackW.value + 40)
}
const bandTip = (b: TimelineBand) => [fmtSpan(b.date, b.until), b.title].filter(Boolean).join('\n')
const xIn = (pl: Placed) => pl.x - offX.value
const visible = (pl: Placed) => xIn(pl) + pl.w >= -40 && xIn(pl) <= trackW.value + 40
const rowHeight = (id: string) => layout.value.heights.get(id) ?? LANE_H + 10

function onTrackDbl(e: MouseEvent, row: string) {
	if ((e.target as HTMLElement).closest('.item, .band')) return
	emit('add', { date: dateAt(e), row })
}

const { drag, onItemDown, onItemMove, onItemUp, shiftOf, dragLabel } = useTimelineDrag({
	ppd,
	items: () => props.items,
	onSelect: (it) => emit('select', it),
	onMove: (it, date) => emit('move', it, date),
})

// 予定にフォーカスが移ると隠している横スクロールが動くので
function noScroll(e: Event) {
	const el = e.target as HTMLElement
	if (el.scrollLeft) el.scrollLeft = 0
}

const todayX = computed(() => xOf(todayN) + ppd.value / 2)
const asOfX = computed(() => (props.asOf ? xOf(dayNum(props.asOf)) + ppd.value / 2 : null))
const asOfLabel = computed(() => (props.asOf ? fmtDate(props.asOf, 'ymd') : ''))
const rangeLabel = computed(() => {
	const a = fromDayNum(Math.floor(left.value))
	const b = fromDayNum(Math.floor(left.value + days.value))
	const f = (s: string) => `${s.slice(0, 4)}/${Number(s.slice(5, 7))}`
	return t.value.schedule.span(f(a), f(b))
})
const tipOf = (it: TimelineItem) =>
	[
		t.value.schedule.tip(props.kindOf(it.kind, it.dir).label, it.title),
		fmtRange(it.date, it.end),
		it.done ? t.value.schedule.done : it.overdue ? t.value.schedule.overdue : '',
		it.note ?? '',
	]
		.filter(Boolean)
		.join('\n')
</script>

<template>
	<div class="tl">
		<div class="tools">
			<slot name="tools" />
			<span class="cd-grow" />
			<span class="cd-muted range">{{ rangeLabel }}</span>
			<UFieldGroup size="xs">
				<UButton icon="i-lucide-chevron-left" square color="neutral" variant="outline" :aria-label="t.schedule.prev" @click="panBy(-trackW / 2)" />
				<UButton :label="t.schedule.today" color="neutral" variant="outline" @click="goToday" />
				<UButton icon="i-lucide-chevron-right" square color="neutral" variant="outline" :aria-label="t.schedule.next" @click="panBy(trackW / 2)" />
			</UFieldGroup>
			<SegmentSwitch v-model="scale" size="xs" :items="scaleItems" />
			<UTooltip :text="t.schedule.help(MOD_KEY)">
				<UIcon name="i-lucide-circle-help" class="help" />
			</UTooltip>
		</div>

		<div ref="scroller" class="scroller" tabindex="0" :aria-label="t.schedule.timeline" @wheel="onWheel" @keydown="onKey">
			<div class="content" :style="{ '--label-w': `${labelW}px` }">
				<div class="axis" :style="{ height: `${AXIS_H}px` }">
					<div v-if="!bare" class="corner" />
					<div class="axis-track" @click="(e) => emit('asOf', dateAt(e))">
						<div class="major">
							<span v-for="t in axis.major" :key="t.key" class="tick" :style="{ left: `${t.x}px`, width: `${t.w}px` }" />
							<span v-for="l in axis.majorLabels" :key="'l' + l.key" class="mlabel" :style="{ left: `${l.x}px` }">{{ l.label }}</span>
						</div>
						<div class="minor">
							<span
								v-for="t in axis.minor"
								:key="t.key"
								class="tick"
								:class="{ weekend: t.weekend, strong: t.strong }"
								:style="{ left: `${t.x}px`, width: `${t.w}px` }"
								>{{ t.label }}</span
							>
						</div>
						<span class="today-tag" :style="{ left: `${todayX}px` }">{{ t.schedule.today }}</span>
						<span v-if="asOfX !== null" class="asof-tag" :style="{ left: `${asOfX}px` }">{{ asOfLabel }}</span>
					</div>
				</div>

				<div class="rows">
					<div class="bg" aria-hidden="true">
						<span
							v-for="t in axis.lines"
							:key="t.key"
							class="line"
							:class="{ weekend: t.weekend, strong: t.strong }"
							:style="{ left: `${t.x}px`, width: `${t.w}px` }"
						/>
						<span class="today" :style="{ left: `${todayX}px` }" />
						<span v-if="asOfX !== null" class="asof" :style="{ left: `${asOfX}px` }" />
					</div>

					<div v-for="r in rows" :key="r.id" class="row" :style="{ height: `${rowHeight(r.id)}px` }">
						<button v-if="!bare" class="rlabel" :title="r.title ?? r.label" @click="emit('rowClick', r)">
							<span class="rname">{{ r.label }}</span>
							<span v-if="r.sub" class="rsub">{{ r.sub }}</span>
						</button>
						<div
							class="track"
							@scroll="noScroll"
							@pointerdown="onTrackDown"
							@pointermove="onTrackMove"
							@pointerup="onTrackUp"
							@pointercancel="onTrackUp"
							@dblclick="(e) => onTrackDbl(e, r.id)"
						>
							<template v-for="pl in layout.byRow.get(r.id)" :key="pl.it.key">
								<button
									v-if="visible(pl)"
									class="item"
									:class="{
										range: pl.range,
										done: pl.it.done,
										overdue: pl.it.overdue,
										on: selected === pl.it.key,
										movable: pl.it.movable,
										dragging: drag?.key === pl.it.key && drag.days,
										delivery: pl.it.source === 'delivery',
									}"
									:style="{
										left: `${xIn(pl) + shiftOf(pl)}px`,
										top: `${pl.lane * LANE_H + 5 + (bandRows.has(r.id) ? BAND_H : 0)}px`,
										width: pl.range ? `${pl.w}px` : undefined,
										paddingLeft: pl.range && xIn(pl) < 0 ? `${6 - xIn(pl)}px` : undefined,
										'--k': pl.color,
									}"
									:title="tipOf(pl.it)"
									@pointerdown="(e) => onItemDown(e, pl)"
									@pointermove="(e) => onItemMove(e, pl)"
									@pointerup="onItemUp(pl)"
									@keydown.enter.prevent="emit('select', pl.it)"
								>
									<span v-if="!pl.range" class="mark" />
									<UIcon v-if="pl.it.done" name="i-lucide-check" class="check" />
									<span class="name">{{ pl.it.title }}</span>
									<span v-if="drag?.key === pl.it.key && dragLabel" class="drag-date">{{ dragLabel }}</span>
								</button>
							</template>
							<button
								v-for="v in bandsOf(r.id)"
								:key="v.b.key"
								class="band"
								:class="{ odd: v.odd, on: v.on, open: !v.b.until }"
								:style="{ left: `${v.x}px`, width: `${v.w}px` }"
								:title="bandTip(v.b)"
								:aria-label="bandTip(v.b)"
								@click="emit('band', v.b)"
							/>
						</div>
					</div>
					<div v-if="!rows.length" class="empty cd-muted">{{ t.schedule.nothing }}</div>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.tl {
	display: flex;
	flex-direction: column;
	min-height: 0;
	min-width: 0;
}

.tools {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	border-bottom: 1px solid var(--ui-border);
	flex-wrap: wrap;
}

.range {
	font-size: 12px;
	font-variant-numeric: tabular-nums;
}

.help {
	width: 16px;
	height: 16px;
	color: var(--ui-text-dimmed);
}

.scroller {
	flex: 1;
	min-height: 0;
	overflow-x: hidden;
	overflow-y: auto;
	outline: none;
}

.content {
	position: relative;
	min-height: 100%;
}

.axis {
	position: sticky;
	top: 0;
	z-index: 3;
	display: flex;
	background: var(--ui-bg);
	border-bottom: 1px solid var(--ui-border);
}

.corner {
	flex: 0 0 var(--label-w);
	border-right: 1px solid var(--ui-border);
	background: var(--ui-bg);
	position: relative;
	z-index: 1;
}

.axis-track {
	position: relative;
	flex: 1;
	overflow: hidden;
}

.major,
.minor {
	position: relative;
	height: 22px;
}

.major {
	border-bottom: 1px solid var(--ui-border);
}

.tick {
	position: absolute;
	top: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	font-size: 11px;
	color: var(--ui-text-muted);
	white-space: nowrap;
	overflow: hidden;
	border-left: 1px solid var(--ui-border);
}

.major .tick {
	font-weight: 600;
	color: var(--ui-text-toned);
}

.mlabel {
	position: absolute;
	top: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	font-size: 11px;
	font-weight: 600;
	color: var(--ui-text-toned);
	white-space: nowrap;
	pointer-events: none;
}

.minor .tick {
	justify-content: center;
	font-variant-numeric: tabular-nums;
	border-left-color: color-mix(in oklab, var(--ui-border) 60%, transparent);
}

.minor .tick.strong {
	border-left-color: var(--ui-border-accented);
}

.minor .tick.weekend {
	color: var(--ui-text-dimmed);
}

.today-tag {
	position: absolute;
	bottom: 1px;
	transform: translateX(-50%);
	padding: 0 4px;
	border-radius: 4px;
	font-size: 10px;
	font-weight: 700;
	color: white;
	background: var(--ui-color-error-500);
	pointer-events: none;
}

.asof-tag {
	position: absolute;
	top: 1px;
	transform: translateX(-50%);
	padding: 0 4px;
	border-radius: 4px;
	font-size: 10px;
	font-weight: 700;
	font-variant-numeric: tabular-nums;
	color: white;
	background: var(--ui-color-primary-500);
	pointer-events: none;
}

.axis-track {
	cursor: pointer;
}

.asof {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 0;
	border-left: 2px dashed var(--ui-color-primary-500);
}

.band {
	position: absolute;
	top: 4px;
	height: 8px;
	border-radius: 2px;
	background: color-mix(in oklab, var(--ui-color-primary-500) 35%, var(--ui-bg));
	border-left: 2px solid var(--ui-color-primary-500);
	cursor: pointer;
}

.band.odd {
	background: color-mix(in oklab, var(--ui-color-primary-500) 20%, var(--ui-bg));
}

.band.open {
	border-top-right-radius: 0;
	border-bottom-right-radius: 0;
}

.band:hover,
.band.on {
	background: color-mix(in oklab, var(--ui-color-primary-500) 60%, var(--ui-bg));
}

.rows {
	position: relative;
}

.bg {
	position: absolute;
	top: 0;
	bottom: 0;
	left: var(--label-w);
	right: 0;
	overflow: hidden;
	pointer-events: none;
}

.line {
	position: absolute;
	top: 0;
	bottom: 0;
	border-left: 1px solid color-mix(in oklab, var(--ui-border) 55%, transparent);
}

.line.strong {
	border-left-color: var(--ui-border);
}

.line.weekend {
	background: color-mix(in oklab, var(--ui-bg-elevated) 70%, transparent);
}

.today {
	position: absolute;
	top: 0;
	bottom: 0;
	width: 0;
	border-left: 2px solid var(--ui-color-error-500);
	opacity: 0.7;
}

.row {
	display: flex;
	border-bottom: 1px solid var(--ui-border);
}

.rlabel {
	position: relative;
	z-index: 2;
	flex: 0 0 var(--label-w);
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 1px;
	padding: 0 12px;
	text-align: left;
	background: var(--ui-bg);
	border-right: 1px solid var(--ui-border);
	cursor: pointer;
	min-width: 0;
}

.rlabel:hover .rname {
	color: var(--ui-color-primary-500);
}

.rname,
.rsub {
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.rname {
	font-size: 13px;
	font-weight: 600;
}

.rsub {
	font-size: 11px;
	color: var(--ui-text-muted);
}

.track {
	position: relative;
	flex: 1;
	overflow: hidden;
	cursor: grab;
	touch-action: none;
}

.track:active {
	cursor: grabbing;
}

.item {
	position: absolute;
	height: 20px;
	display: flex;
	align-items: center;
	gap: 5px;
	padding: 0 6px 0 0;
	border-radius: 4px;
	font-size: 12px;
	line-height: 1;
	white-space: nowrap;
	cursor: pointer;
	color: var(--ui-text);
}

.item:hover,
.item:focus-visible {
	background: color-mix(in oklab, var(--k) 12%, transparent);
	outline: none;
}

.item.movable {
	cursor: ew-resize;
}

.mark {
	flex-shrink: 0;
	width: 10px;
	height: 10px;
	margin-left: 1px;
	transform: rotate(45deg);
	border-radius: 2px;
	background: var(--k);
}

.delivery .mark {
	transform: none;
	border-radius: 50%;
}

.item.range {
	padding: 0 6px;
	overflow: hidden;
	background: color-mix(in oklab, var(--k) 20%, var(--ui-bg));
	border-left: 3px solid var(--k);
}

.item.range:hover {
	background: color-mix(in oklab, var(--k) 30%, var(--ui-bg));
}

.name {
	overflow: hidden;
	text-overflow: ellipsis;
}

.check {
	flex-shrink: 0;
	width: 12px;
	height: 12px;
	color: var(--ui-color-success-500);
}

.item.done {
	opacity: 0.55;
}

.item.done .name {
	text-decoration: line-through;
}

.item.overdue .name {
	color: var(--ui-color-error-500);
	font-weight: 700;
}

.item.overdue .mark {
	box-shadow:
		0 0 0 2px var(--ui-bg),
		0 0 0 3.5px var(--ui-color-error-500);
}

.item.on {
	outline: 2px solid var(--ui-color-primary-500);
	outline-offset: 1px;
	z-index: 1;
}

.item.dragging {
	z-index: 2;
	opacity: 0.85;
}

.drag-date {
	padding: 1px 4px;
	border-radius: 3px;
	font-size: 10px;
	color: white;
	background: var(--ui-color-primary-500);
}

.empty {
	padding: 24px;
	text-align: center;
}
</style>
