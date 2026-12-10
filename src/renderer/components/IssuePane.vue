<script setup lang="ts">
import type { LegalDoc } from '@shared/legal-parser'
import { positionLabel, type EditorIssue } from '~/utils/legal-editor'
import { useT } from '~/composables/useT'

const props = defineProps<{ items: EditorIssue[]; doc: LegalDoc; active: number | null }>()
const filter = defineModel<'all' | 'error' | 'warning'>('filter', { default: 'all' })
const emit = defineEmits<{ pick: [EditorIssue]; close: [] }>()
const t = useT()

const errors = computed(() => props.items.filter((i) => i.severity === 'error').length)
const warnings = computed(() => props.items.length - errors.value)
const shown = computed(() => (filter.value === 'all' ? props.items : props.items.filter((i) => i.severity === filter.value)))
const FILTERS = computed(() => [
	{ value: 'all' as const, label: t.value.editor.issues.all(props.items.length) },
	{ value: 'error' as const, label: t.value.editor.issues.error(errors.value) },
	{ value: 'warning' as const, label: t.value.editor.issues.warning(warnings.value) },
])

const list = ref<HTMLElement>()
watch(
	() => props.active,
	async () => {
		await nextTick()
		list.value?.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
	},
)
</script>

<template>
	<DockPane
		storage-key="clausedown.pane.issues"
		:initial="180"
		:title="t.editor.issues.title"
		:close-label="t.editor.issues.close"
		:resize-label="t.editor.issues.resize"
		@close="emit('close')"
	>
		<template #bar>
			<SegmentSwitch v-model="filter" size="xs" :aria-label="t.editor.issues.kind" :items="FILTERS" data-guide="proofread" />
		</template>
		<div ref="list" class="list">
			<button
				v-for="(it, i) in shown"
				:key="`${it.from}:${it.to}:${i}`"
				class="row"
				:class="[it.severity, { on: active === it.from }]"
				@click="emit('pick', it)"
			>
				<UIcon :name="it.severity === 'error' ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" class="mark" />
				<span class="msg">{{ it.message }}</span>
				<span class="where">{{
					[positionLabel(doc, it.line) || t.editor.issues.line(it.line + 1), it.source].filter(Boolean).join(t.editor.issues.sep)
				}}</span>
			</button>
			<p v-if="!shown.length" class="empty">{{ t.editor.issues.empty }}</p>
		</div>
	</DockPane>
</template>

<style scoped>
.list {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 4px 0;
}

.row {
	display: flex;
	align-items: baseline;
	gap: 8px;
	width: 100%;
	padding: 3px 12px;
	text-align: left;
	font-size: 12px;
	cursor: pointer;

	&:hover {
		background: var(--ui-bg-elevated);
	}

	&.on {
		background: var(--ui-bg-accented);
	}

	&.error .mark {
		color: var(--cd-syn-ref-bad);
	}

	&.warning .mark {
		color: var(--cd-draft);
	}
}

.mark {
	flex-shrink: 0;
	width: 13px;
	height: 13px;
	align-self: center;
}

.msg {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.where {
	flex-shrink: 0;
	margin-left: auto;
	font-size: 11px;
	color: var(--ui-text-muted);
}

.empty {
	padding: 12px;
	font-size: 12px;
	color: var(--ui-text-muted);
}
</style>
