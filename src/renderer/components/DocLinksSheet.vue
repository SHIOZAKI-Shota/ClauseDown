<script setup lang="ts">
import { computed } from 'vue'
import { refGraph } from '@shared/ref-graph'
import { useT } from '~/composables/useT'
import type { LegalDoc } from '@shared/legal-doc'
import type { ResolvedLinks } from '@shared/api'

const props = defineProps<{
	source: string
	docPath: string
	doc: LegalDoc
	resolved: ResolvedLinks | null
	request?: { alias: string; n: number } | null
	canInsert?: boolean
}>()
const emit = defineEmits<{
	close: []
	source: [(md: string) => string]
	refresh: []
	goto: [number]
	insert: [string]
}>()
const view = defineModel<'list' | 'graph'>('view', { default: 'list' })
const t = useT()
const l = computed(() => t.value.editor.links)
const views = computed(() => [
	{ value: 'list' as const, label: l.value.graph.list },
	{ value: 'graph' as const, label: l.value.graph.view },
])
const graph = computed(() => (view.value === 'graph' ? refGraph(props.source, props.doc) : null))
</script>

<template>
	<BottomSheet :title="l.tab" :close-label="l.close" @close="emit('close')">
		<template #head>
			<SegmentSwitch v-model="view" :items="views" size="xs" :aria-label="l.tab" />
		</template>
		<div v-if="graph" class="graph">
			<RefGraph v-if="graph.nodes.length > 1" :graph="graph" @goto="(n) => emit('goto', n)" />
			<p v-else class="cd-note empty">{{ l.graph.empty }}</p>
		</div>
		<div v-else class="list">
			<LinksPanel
				:source="source"
				:doc-path="docPath"
				:doc="doc"
				:resolved="resolved"
				:request="request"
				:can-insert="canInsert"
				@update="(s) => emit('source', s)"
				@refresh="emit('refresh')"
				@goto="(n) => emit('goto', n)"
				@insert="(a) => emit('insert', a)"
			/>
		</div>
	</BottomSheet>
</template>

<style scoped>
.list {
	flex: 1;
	min-height: 0;
	overflow: auto;
}

.graph {
	height: min(52vh, 480px);
	min-height: 0;
}

.empty {
	padding: 24px 16px;
}
</style>
