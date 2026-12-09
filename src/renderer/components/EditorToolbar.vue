<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { useElementSize } from '@vueuse/core'
import { useT } from '~/composables/useT'
import type { Pane } from '~/composables/usePane'
import type { EditorMode } from '~/composables/useEditorLayout'

defineProps<{
	outline: Pane
	history: { undo: number; redo: number }
	insertMenu: DropdownMenuItem[][]
	exportMenu: DropdownMenuItem[]
	locked: boolean
	warnings: number
	linkIssues: number
	changed: boolean
}>()
const emit = defineEmits<{
	undo: []
	redo: []
	add: [kind: 'article' | 'paragraph' | 'item' | 'subitem']
	focusEditor: []
	discard: []
	save: []
}>()
const mode = defineModel<EditorMode>('mode', { required: true })
const ai = defineModel<boolean>('ai', { required: true })
const config = defineModel<boolean>('config', { required: true })
const links = defineModel<boolean>('links', { required: true })
const halfwidth = defineModel<boolean>('halfwidth', { required: true })

const t = useT()
const demo = isDemo()
const toolbar = ref<HTMLDivElement>()
const { width } = useElementSize(toolbar)
const compact = computed(() => width.value > 0 && width.value < 1150)
const ADD = computed(
	() =>
		[
			{ kind: 'article', label: t.value.editor.toolbar.article, tip: t.value.editor.toolbar.addArticle(keys('Ctrl+Alt+A')) },
			{ kind: 'paragraph', label: t.value.editor.toolbar.paragraph, tip: t.value.editor.toolbar.addParagraph(keys('Ctrl+Alt+P')) },
			{ kind: 'item', label: t.value.editor.toolbar.item, tip: t.value.editor.toolbar.addItem(keys('Ctrl+Alt+I')) },
			{ kind: 'subitem', label: t.value.editor.toolbar.subitem, tip: t.value.editor.toolbar.addSubitem },
		] as const,
)
const viewModes = computed(() => [
	{ value: 'edit' as const, icon: 'i-lucide-square-pen', tooltip: t.value.editor.toolbar.editOnly },
	{ value: 'split' as const, icon: 'i-lucide-columns-2', tooltip: t.value.editor.toolbar.split },
	{ value: 'preview' as const, icon: 'i-lucide-book-open', tooltip: t.value.editor.toolbar.previewOnly },
])
function backToEditor(e: Event) {
	e.preventDefault()
	emit('focusEditor')
}
</script>

<template>
	<div ref="toolbar" class="cd-toolbar toolbar">
		<RenderScope>
			<UTooltip :text="t.editor.toolbar.outline">
				<UButton
					icon="i-lucide-list-tree"
					:aria-label="t.editor.toolbar.outline"
					size="sm"
					square
					data-guide="outline"
					:color="outline.collapsed.value ? 'neutral' : 'primary'"
					:variant="outline.collapsed.value ? 'ghost' : 'soft'"
					@click="outline.toggle()"
				/>
			</UTooltip>
			<span class="sep" />
			<UFieldGroup size="sm" data-guide="undo">
				<UTooltip :text="t.editor.toolbar.undoTip(keys('Ctrl+Z'))">
					<UButton
						icon="i-lucide-undo-2"
						square
						color="neutral"
						variant="outline"
						:disabled="!history.undo"
						:aria-label="t.editor.toolbar.undo"
						@click="emit('undo')"
					/>
				</UTooltip>
				<UTooltip :text="t.editor.toolbar.redoTip(REDO_KEYS)">
					<UButton
						icon="i-lucide-redo-2"
						square
						color="neutral"
						variant="outline"
						:disabled="!history.redo"
						:aria-label="t.editor.toolbar.redo"
						@click="emit('redo')"
					/>
				</UTooltip>
			</UFieldGroup>
			<UFieldGroup size="sm" data-guide="add">
				<UTooltip v-for="a in ADD" :key="a.kind" :text="a.tip">
					<UButton :label="a.label" icon="i-lucide-plus" color="neutral" variant="outline" @click="emit('add', a.kind)" />
				</UTooltip>
			</UFieldGroup>
			<UTooltip :text="compact ? t.editor.toolbar.insertTip : ''">
				<UDropdownMenu :items="insertMenu" :disabled="locked" :content="{ onCloseAutoFocus: backToEditor }">
					<UButton
						:disabled="locked"
						:label="compact ? undefined : t.editor.toolbar.insert"
						:aria-label="t.editor.toolbar.insert"
						icon="i-lucide-square-plus"
						data-guide="insert"
						trailing-icon="i-lucide-chevron-down"
						size="sm"
						color="neutral"
						variant="outline"
					/>
				</UDropdownMenu>
			</UTooltip>
			<UTooltip :text="compact ? t.editor.toolbar.formatting : ''">
				<UButton
					:label="compact ? undefined : t.editor.toolbar.formatting"
					:aria-label="t.editor.toolbar.formatting"
					icon="i-lucide-sliders-horizontal"
					data-guide="config"
					size="sm"
					:color="config ? 'primary' : 'neutral'"
					:variant="config ? 'soft' : 'outline'"
					:disabled="locked"
					@click="config = !config"
				>
					<template v-if="warnings" #trailing>
						<UBadge :label="String(warnings)" color="error" size="sm" />
					</template>
				</UButton>
			</UTooltip>
			<UTooltip :text="compact ? t.editor.toolbar.links : ''">
				<UButton
					:label="compact ? undefined : t.editor.toolbar.links"
					:aria-label="t.editor.toolbar.links"
					:aria-pressed="links"
					icon="i-lucide-waypoints"
					size="sm"
					:color="links ? 'primary' : 'neutral'"
					:variant="links ? 'soft' : 'outline'"
					:disabled="locked"
					@click="links = !links"
				>
					<template v-if="linkIssues" #trailing>
						<UBadge :label="String(linkIssues)" color="warning" size="sm" />
					</template>
				</UButton>
			</UTooltip>
			<UTooltip :text="t.editor.toolbar.halfwidthTip">
				<UButton
					:label="compact ? undefined : t.editor.toolbar.halfwidth"
					:aria-label="t.editor.toolbar.halfwidthTip"
					:aria-pressed="halfwidth"
					icon="i-lucide-languages"
					size="sm"
					:color="halfwidth ? 'primary' : 'neutral'"
					:variant="halfwidth ? 'soft' : 'outline'"
					@click="halfwidth = !halfwidth"
				/>
			</UTooltip>
			<span class="cd-grow" />
			<SegmentSwitch v-model="mode" :aria-label="t.editor.toolbar.view" :items="viewModes" />
			<UTooltip :text="t.editor.toolbar.ai">
				<UButton
					v-if="!demo"
					label="AI"
					icon="i-lucide-sparkles"
					data-guide="ai"
					size="sm"
					:color="ai ? 'primary' : 'neutral'"
					:variant="ai ? 'soft' : 'outline'"
					@click="ai = !ai"
				/>
			</UTooltip>
			<span class="sep" />
			<UTooltip v-if="changed" :text="compact ? t.editor.toolbar.discard : ''">
				<UButton
					:label="compact ? undefined : t.editor.toolbar.discard"
					:aria-label="t.editor.toolbar.discard"
					:icon="compact ? 'i-lucide-undo-2' : undefined"
					size="sm"
					color="error"
					variant="ghost"
					@click="emit('discard')"
				/>
			</UTooltip>
			<UDropdownMenu :items="exportMenu">
				<UButton
					:label="compact ? undefined : t.editor.toolbar.export"
					:aria-label="t.editor.toolbar.export"
					:title="compact ? t.editor.toolbar.exportTip : undefined"
					icon="i-lucide-download"
					data-guide="export"
					trailing-icon="i-lucide-chevron-down"
					size="sm"
					color="neutral"
					variant="outline"
				/>
			</UDropdownMenu>
			<UButton :label="t.editor.toolbar.saveVersion" icon="i-lucide-save" size="sm" :disabled="!changed" data-guide="save" @click="emit('save')" />
		</RenderScope>
	</div>
</template>

<style scoped>
.toolbar {
	background: var(--ui-bg);
}

.sep {
	width: 1px;
	height: 20px;
	background: var(--ui-border);
	margin: 0 4px;
}
</style>
