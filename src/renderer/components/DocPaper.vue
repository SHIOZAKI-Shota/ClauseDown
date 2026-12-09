<script setup lang="ts">
import { parseLegal } from '@shared/legal-parser'
import { renderDoc } from '@shared/legal-renderer'
import { withLinks } from '@shared/legal-doc'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useDocLinks } from '~/composables/useDocLinks'

const props = defineProps<{ text: string | null | undefined; empty?: string; docPath?: string; at?: string | null }>()
const app = useApp()
const t = useT()
const { ext } = useDocLinks({ source: toRef(props, 'text'), path: toRef(props, 'docPath'), at: toRef(props, 'at') })
const html = computed(() =>
	typeof props.text === 'string' ? withImages(renderDoc(withLinks(parseLegal(props.text), ext.value)), app.repoDir, props.docPath) : '',
)
</script>

<template>
	<div class="cd-preview cd-canvas">
		<p v-if="text === null" class="cd-muted">{{ empty ?? t.docs.paper.notInVersion }}</p>
		<div v-else-if="text !== undefined" class="paper cd-paper" v-html="html" />
	</div>
</template>

<style scoped>
.paper {
	max-width: 210mm;
	margin: 0 auto;
	padding: var(--cd-margin, 20mm);
}
</style>
