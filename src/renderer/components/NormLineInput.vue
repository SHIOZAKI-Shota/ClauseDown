<script setup lang="ts">
import { formatNormLine, normTokens, parseNormLine, type NormBody } from '@shared/norms'
import type { NormRow } from '~/composables/useNorms'
import { useT } from '~/composables/useT'
import { vLiveStyle } from '~/utils/live-style'
import type { LineBox } from '~/utils/norm-marks'

const props = defineProps<{
	label: string
	existing: NormRow[]
	vocab: { actors: string[]; actions: string[]; conds: string[] }
	suggestions: NormBody[] | null
	box: LineBox
}>()
const emit = defineEmits<{ put: [body: NormBody, id?: string]; remove: [id: string]; close: [refocus: boolean] }>()
const t = useT()
const m = computed(() => t.value.editor.norms)

const text = ref('')
const editId = ref<string | null>(null)
const sel = ref(0)
const tried = ref(false)
watch(text, () => (tried.value = false))
const taken = ref(new Set<string>())

interface Cand {
	kind: 'ai' | 'edit' | 'word'
	label: string
	apply: () => void
	accept?: () => void
}

const line = (b: NormBody) => formatNormLine(b, m.value.modality)

const cands = computed<Cand[]>(() => {
	if (!text.value.trim()) {
		const ai = (props.suggestions ?? [])
			.filter((s) => !taken.value.has(line(s)))
			.map<Cand>((s) => ({ kind: 'ai', label: line(s), apply: () => fill(line(s)), accept: () => save(s) }))
		const edit = props.existing.map<Cand>((r) => ({
			kind: 'edit',
			label: `${r.norm.id}  ${line(r.norm)}`,
			apply: () => fill(line(r.norm), r.norm.id),
		}))
		return [...ai, ...edit]
	}
	const tokens = normTokens(text.value)
	const fresh = /\s$/.test(text.value)
	const index = fresh ? tokens.length : tokens.length - 1
	const prefix = fresh ? '' : (tokens.at(-1) ?? '')
	const v = props.vocab
	const pool = index === 0 ? Object.values(m.value.modality) : index === 1 ? v.actors : index === 2 ? v.actions : [...v.conds, ...v.conds.map((c) => `!${c}`)]
	return pool
		.filter((w) => w !== prefix && w.startsWith(prefix))
		.slice(0, 6)
		.map<Cand>((w) => ({ kind: 'word', label: w, apply: () => fill([...tokens.slice(0, index), w].join(' ') + ' ', editId.value ?? undefined) }))
})
watch(cands, () => (sel.value = 0))

const parsed = computed(() => (text.value.trim() ? parseNormLine(text.value) : null))

function fill(s: string, id?: string) {
	text.value = s
	editId.value = id ?? null
}

function save(body: NormBody) {
	taken.value = new Set([...taken.value, line(body)])
	emit('put', body, editId.value ?? undefined)
	fill('')
}

function onKey(e: KeyboardEvent) {
	if (e.isComposing || e.keyCode === 229) return
	const c = cands.value[sel.value]
	if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
		e.preventDefault()
		if (cands.value.length) sel.value = (sel.value + (e.key === 'ArrowDown' ? 1 : cands.value.length - 1)) % cands.value.length
	} else if (e.key === 'Tab') {
		e.preventDefault()
		if (c) (c.accept ?? c.apply)()
	} else if (e.key === 'ArrowRight' && c?.kind === 'ai' && !text.value) {
		e.preventDefault()
		c.apply()
	} else if (e.key === 'Enter') {
		e.preventDefault()
		if (editId.value && !text.value.trim()) {
			emit('remove', editId.value)
			fill('')
		} else if (parsed.value) save(parsed.value)
		else tried.value = true
	} else if (e.key === 'Escape') {
		e.preventDefault()
		emit('close', true)
	}
}

const root = ref<HTMLElement>()
function onFocusOut(e: FocusEvent) {
	if (!root.value?.contains(e.relatedTarget as Node | null)) emit('close', false)
}
</script>

<template>
	<div
		ref="root"
		class="norm-input"
		v-live-style="() => ({ top: `${box.top}px`, left: `${box.left}px`, width: `${Math.min(box.width, 620)}px` })"
		@focusout="onFocusOut"
	>
		<div class="head">
			<UIcon name="i-lucide-scale" />
			<span>{{ m.inputFor(label) }}</span>
			<span v-if="editId" class="editing">{{ m.editing(editId) }}</span>
		</div>
		<UInput v-model="text" autofocus size="sm" class="field" :placeholder="m.inputPlaceholder" :aria-label="m.inputFor(label)" @keydown="onKey" />
		<ul v-if="cands.length || suggestions === null" class="cands" role="listbox">
			<li v-if="suggestions === null && !text.trim()" class="loading"><UIcon name="i-lucide-loader-circle" class="cd-spin" />{{ m.suggesting }}</li>
			<li
				v-for="(c, i) in cands"
				:key="`${c.kind}:${c.label}`"
				role="option"
				:aria-selected="i === sel"
				:class="{ on: i === sel }"
				@mousedown.prevent="(c.accept ?? c.apply)()"
			>
				<span v-if="c.kind !== 'word'" class="kind">{{ c.kind === 'ai' ? 'AI' : m.edit }}</span>
				<span class="label">{{ c.label }}</span>
			</li>
		</ul>
		<p class="hint" :class="{ bad: tried }">
			{{ text.trim() && !parsed ? m.inputFormat : editId && !text.trim() ? m.keysRemove : cands[sel]?.kind === 'ai' && !text ? m.keysAi : m.keys }}
		</p>
	</div>
</template>

<style scoped>
.norm-input {
	position: fixed;
	z-index: 30;
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px;
	border: 1px solid var(--ui-border-accented);
	border-radius: 8px;
	background: var(--ui-bg);
	box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
}

.head {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 11px;
	color: var(--ui-text-muted);
}

.editing {
	margin-left: auto;
	color: var(--ui-primary);
}

.field {
	width: 100%;
}

.cands {
	margin: 0;
	padding: 0;
	list-style: none;
	font-size: 12px;

	& li {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 3px 6px;
		border-radius: 4px;
		cursor: pointer;

		&.on {
			background: var(--ui-bg-accented);
		}
	}

	& .loading {
		gap: 6px;
		color: var(--ui-text-muted);
		cursor: default;
	}
}

.kind {
	flex: none;
	padding: 0 4px;
	border: 1px solid var(--ui-border);
	border-radius: 3px;
	font-size: 10px;
	color: var(--ui-text-muted);
}

.label {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.hint {
	margin: 0;
	font-size: 11px;
	color: var(--ui-text-muted);

	&.bad {
		color: var(--cd-syn-ref-bad);
	}
}
</style>
