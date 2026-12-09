<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import type { RefEdge, RefGraph, RefNode } from '@shared/ref-graph'
import { ALPHA_MIN, bounds, cool, forceTick, refGraphLinks, seedPositions, settle, type ForceLink, type ForceNode } from '~/utils/force-layout'
import { useT } from '~/composables/useT'

const props = defineProps<{ graph: RefGraph }>()
const emit = defineEmits<{ goto: [number] }>()
const t = useT()
const g = computed(() => t.value.editor.links.graph)

const HUB = 8
const DOT = 5
const MIN_W = 520
const MIN_H = 280
const PAD = 70

let aspect = 3
const sim = shallowRef<ForceNode[]>([])
let links: ForceLink[] = []
const index = computed(() => new Map(props.graph.nodes.map((n, i) => [n.id, i])))
const isHub = (n: RefNode) => n.kind === 'self' || n.kind === 'doc'

function build(prev: Map<string, { x: number; y: number }>) {
	const nodes = props.graph.nodes
	const groups = [...new Set(nodes.map((n) => n.group))]
	const seeds = seedPositions(nodes.map((n) => groups.indexOf(n.group)))
	let kept = 0
	const next = nodes.map((n, i) => {
		const was = prev.get(n.id)
		if (was) kept++
		const p = was ?? seeds[i]
		return { x: p.x, y: p.y, vx: 0, vy: 0, charge: isHub(n) ? 2200 : 700, radius: isHub(n) ? 60 : 16 + items.value[i].text.length * 5 }
	})
	links = refGraphLinks(props.graph)
	settle(next, links, kept === nodes.length && kept ? 0.05 : kept ? 0.4 : 1, aspect)
	sim.value = next
}

const view = ref({ x: -MIN_W / 2, y: -MIN_H / 2, w: MIN_W, h: MIN_H })
function target() {
	const b = bounds(sim.value, PAD)
	const w = Math.max(b.w, MIN_W)
	const h = Math.max(b.h, MIN_H)
	return { x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2, w, h }
}

let alpha = 0
let raf = 0
function run() {
	forceTick(sim.value, links, alpha, aspect)
	alpha = cool(alpha)
	triggerRef(sim)
	if (!drag) {
		const to = target()
		const v = view.value
		view.value = { x: v.x + (to.x - v.x) * 0.15, y: v.y + (to.y - v.y) * 0.15, w: v.w + (to.w - v.w) * 0.15, h: v.h + (to.h - v.h) * 0.15 }
	}
	raf = alpha >= ALPHA_MIN || drag ? requestAnimationFrame(run) : 0
}
function heat(a: number) {
	alpha = Math.max(alpha, a)
	if (!raf) raf = requestAnimationFrame(run)
}
const svg = ref<SVGSVGElement>()
let sizer: ResizeObserver | undefined
let sized = false
onMounted(() => {
	sizer = new ResizeObserver(([e]) => {
		const { width, height } = e.contentRect
		if (!width || !height) return
		if (sized && Math.abs(width / height - aspect) < 0.25) return
		aspect = width / height
		if (sized) return heat(0.5)
		sized = true
		settle(sim.value, links, 0.5, aspect)
		triggerRef(sim)
		view.value = target()
	})
	if (svg.value) sizer.observe(svg.value)
})
onBeforeUnmount(() => {
	cancelAnimationFrame(raf)
	sizer?.disconnect()
})

let drag: { i: number; x: number; y: number; moved: boolean } | null = null
function point(e: PointerEvent) {
	const m = svg.value?.getScreenCTM()?.inverse()
	if (!m) return { x: 0, y: 0 }
	const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
	return { x: p.x, y: p.y }
}
function down(e: PointerEvent, i: number) {
	if (e.button !== 0) return
	;(e.currentTarget as Element).setPointerCapture(e.pointerId)
	drag = { i, x: e.clientX, y: e.clientY, moved: false }
}
function move(e: PointerEvent) {
	if (!drag) return
	if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return
	drag.moved = true
	const n = sim.value[drag.i]
	const p = point(e)
	n.pinned = true
	n.x = p.x
	n.y = p.y
	heat(0.3)
}
function up(n: RefNode, i: number) {
	if (!drag) return
	const moved = drag.moved
	drag = null
	sim.value[i].pinned = false
	if (moved) heat(0.1)
	else open(n)
}
function cancel(i: number) {
	if (!drag) return
	drag = null
	sim.value[i].pinned = false
	heat(0.1)
}
const canOpen = (n: RefNode) => n.kind === 'article' && n.line !== undefined
function open(n: RefNode) {
	if (canOpen(n)) emit('goto', n.line!)
}

const hover = ref<string | null>(null)
const near = computed(() => {
	const id = hover.value
	if (!id) return null
	const s = new Set([id])
	for (const e of props.graph.edges) {
		if (e.from === id) s.add(e.to)
		if (e.to === id) s.add(e.from)
	}
	return s
})
const dim = (id: string) => !!near.value && !near.value.has(id)
const dimEdge = (e: RefEdge) => !!near.value && e.from !== hover.value && e.to !== hover.value

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const items = computed(() => {
	const into = new Map<string, number[]>()
	for (const e of props.graph.edges) if (e.kind === 'ref') into.set(e.to, [...(into.get(e.to) ?? []), ...e.lines])
	const stateText = { ok: '', missing: g.value.missing, deleted: g.value.deleted, unavailable: g.value.unavailable }
	return props.graph.nodes.map((n) => {
		const hub = isHub(n)
		const head = n.title && n.title !== n.label ? `${n.label} ${n.title}` : n.label
		const lines = into.get(n.id) ?? []
		const tip = [
			head,
			stateText[n.state],
			lines.length ? g.value.from(lines.map((l) => l + 1)) : '',
			!n.used && n.kind === 'doc' ? t.value.editor.links.uses(0) : '',
		]
		return { n, hub, go: canOpen(n), text: hub ? short(n.label || g.value.self, 18) : short(head, 16), tip: tip.filter(Boolean).join('\n') }
	})
})
const segs = computed(() => {
	const at = index.value
	const pos = sim.value
	return props.graph.edges.flatMap((e) => {
		const s = pos[at.get(e.from)!]
		const d = pos[at.get(e.to)!]
		if (!s || !d) return []
		const mid = `${(s.x + d.x) / 2} ${(s.y + d.y) / 2}`
		return [{ e, key: `${e.kind}:${e.from}>${e.to}`, d: e.kind === 'ref' ? `M${s.x} ${s.y} L${mid} L${d.x} ${d.y}` : `M${s.x} ${s.y} L${d.x} ${d.y}` }]
	})
})
const shapeOf = (gr: RefGraph) => `${gr.nodes.map((n) => n.id).join('\n')}\n\n${gr.edges.map((e) => `${e.from}>${e.to}`).join('\n')}`
let shape = ''
let ids: string[] = []
watch(
	() => props.graph,
	(gr) => {
		const next = shapeOf(gr)
		if (next === shape) return
		shape = next
		const prev = new Map(ids.flatMap((id, i) => (sim.value[i] ? [[id, sim.value[i]] as const] : [])))
		build(prev)
		ids = gr.nodes.map((n) => n.id)
		view.value = target()
	},
	{ immediate: true },
)
const viewBox = computed(() => `${view.value.x} ${view.value.y} ${view.value.w} ${view.value.h}`)
</script>

<template>
	<div class="rg">
		<svg ref="svg" :viewBox="viewBox" role="img" :aria-label="g.aria" @pointermove="move">
			<defs>
				<marker id="rg-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
					<path d="M0 1 L9 5 L0 9 z" class="arrow" />
				</marker>
				<marker id="rg-arrow-bad" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
					<path d="M0 1 L9 5 L0 9 z" class="arrow bad" />
				</marker>
			</defs>
			<template v-for="sg in segs" :key="sg.key">
				<path v-if="sg.e.kind === 'part'" :d="sg.d" class="part" :class="{ dim: dimEdge(sg.e) }" />
				<path
					v-else
					:d="sg.d"
					class="ref"
					:class="{ bad: sg.e.broken, dim: dimEdge(sg.e) }"
					:stroke-width="1 + Math.min(sg.e.lines.length - 1, 3) * 0.5"
					:marker-mid="sg.e.broken ? 'url(#rg-arrow-bad)' : 'url(#rg-arrow)'"
				/>
			</template>
			<g
				v-for="(it, i) in items"
				:key="it.n.id"
				class="node"
				:class="[it.n.kind, it.n.state, { dim: dim(it.n.id), idle: !it.n.used, own: it.n.group === '', go: it.go }]"
				:transform="`translate(${sim[i]?.x ?? 0} ${sim[i]?.y ?? 0})`"
				:tabindex="it.go ? 0 : undefined"
				:role="it.go ? 'button' : undefined"
				:aria-label="it.tip"
				@pointerdown="down($event, i)"
				@pointerup="up(it.n, i)"
				@pointercancel="cancel(i)"
				@pointerenter="hover = it.n.id"
				@pointerleave="hover = null"
				@focus="hover = it.n.id"
				@blur="hover = null"
				@keydown.enter.prevent="open(it.n)"
			>
				<title>{{ it.tip }}</title>
				<circle :r="it.hub ? HUB : DOT" />
				<text v-if="it.hub" class="hub-label" y="22" text-anchor="middle">{{ it.text }}</text>
				<text v-else x="9" y="4">{{ it.text }}</text>
			</g>
		</svg>
		<div class="cd-legend">
			<span><i class="dot own" />{{ g.own }}</span>
			<span><i class="dot ext" />{{ g.ext }}</span>
			<span><i class="bar" />{{ g.ref }}</span>
			<span><i class="bar bad" />{{ g.broken }}</span>
			<span class="hint">{{ g.hint }}</span>
		</div>
	</div>
</template>

<style scoped>
.rg {
	position: relative;
	height: 100%;
	min-height: 260px;
	display: flex;
	flex-direction: column;
}

svg {
	flex: 1;
	min-height: 0;
	width: 100%;
	user-select: none;
	touch-action: none;
}

.part {
	fill: none;
	stroke: var(--ui-border-accented);
	stroke-width: 1;
	stroke-dasharray: 2 3;
}

.ref {
	fill: none;
	stroke: var(--ui-text-muted);

	&.bad {
		stroke: var(--ui-error);
		stroke-dasharray: 5 3;
	}
}

.arrow {
	fill: var(--ui-text-muted);

	&.bad {
		fill: var(--ui-error);
	}
}

path.dim,
.node.dim {
	opacity: 0.18;
}

.node {
	cursor: grab;
	outline: none;

	& circle {
		fill: var(--ui-bg);
		stroke: var(--ui-text-muted);
		stroke-width: 1.5;
	}

	&.own circle {
		stroke: var(--ui-primary);
	}

	&.ok.own circle {
		fill: var(--ui-primary);
	}

	&.ok:not(.own) circle {
		fill: var(--ui-text-muted);
	}

	&.deleted circle {
		fill: var(--ui-bg);
		stroke-dasharray: 2 2;
	}

	&.missing circle {
		fill: var(--ui-bg);
		stroke: var(--ui-error);
	}

	&.unavailable circle {
		fill: var(--ui-bg);
		stroke: var(--ui-warning);
	}

	&.idle {
		opacity: 0.45;
	}

	&.go {
		cursor: pointer;
	}

	&:focus-visible circle {
		stroke-width: 3;
	}

	& text {
		font-size: 11px;
		fill: var(--ui-text);
		paint-order: stroke;
		stroke: var(--ui-bg);
		stroke-width: 3px;
		stroke-linejoin: round;
	}

	& .hub-label {
		font-size: 12px;
		font-weight: 600;
	}

	&.missing text {
		fill: var(--ui-error);
	}
}

.hint {
	margin-left: auto;
}

.dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;

	&.own {
		background: var(--ui-primary);
	}

	&.ext {
		background: var(--ui-text-muted);
	}
}

.bar {
	width: 18px;
	border-top: 1.5px solid var(--ui-text-muted);

	&.bad {
		border-top: 1.5px dashed var(--ui-error);
	}
}
</style>
