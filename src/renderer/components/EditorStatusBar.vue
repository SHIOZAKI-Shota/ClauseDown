<script setup lang="ts">
import type { Ref } from 'vue'
import type { LegalDoc } from '@shared/legal-parser'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useArticleTrail } from '~/composables/useArticleTrail'
import type { SaveState } from '~/composables/useAutosave'
import type { IssueKind } from '~/composables/useIssueNav'

const props = defineProps<{
	doc: LegalDoc
	cursor: { line: Ref<number> }
	path: string
	source: string
	note: { kind: IssueKind; text: string } | null
	saving: SaveState
	changed: boolean
}>()
const app = useApp()
const t = useT()
const trail = useArticleTrail(
	props.path,
	computed(() => props.doc),
	props.cursor.line,
)
const trailOpen = ref(false)
watch(trailOpen, (v) => v && void trail.loadCommits())
function openTrailVersion(date: string) {
	trailOpen.value = false
	app.releasesSelect = date
	app.openDoc(props.path, 'releases')
}
function openTrailCommit(oid: string) {
	trailOpen.value = false
	app.historySelect = oid
	app.view = 'history'
}
const chars = computed(() => props.source.replace(/<!--[\s\S]*?-->/g, '').replace(/\s/g, '').length)
const articleCount = computed(() => props.doc.chapters.reduce((n, c) => n + c.articles.length, 0))
const saveState = computed(() => {
	const s = t.value.editor.saveState
	return props.saving === 'pending' ? s.pending : props.changed ? s.dirty : s.clean
})
</script>

<template>
	<footer class="cd-statusbar">
		<RenderScope>
			<slot />
			<CursorPosition :doc="doc" :cursor="cursor" />
			<UPopover v-if="trail.trail.value && trail.article.value" v-model:open="trailOpen" :content="{ side: 'top', align: 'start' }">
				<button class="trail-btn" :class="{ pending: trail.trail.value.pending }"><UIcon name="i-lucide-history" />{{ trail.summary.value }}</button>
				<template #content>
					<ArticleTrail
						:label="trail.article.value.label"
						:versions="trail.versions.value"
						:trail="trail.trail.value"
						:commits="trail.commits.value"
						:commit-trail="trail.commitTrail.value"
						:loading="trail.commitsLoading.value"
						@version="(v) => openTrailVersion(v.date)"
						@commit="(c) => openTrailCommit(c.oid)"
					/>
				</template>
			</UPopover>
			<span>{{ t.editor.status.articles(articleCount) }}</span>
			<span>{{ t.editor.status.chars(chars.toLocaleString()) }}</span>
			<span class="cd-grow" />
			<span v-if="note" class="issue-note" :class="note.kind">{{ note.text }}</span>
			<span v-else class="hint">{{ t.editor.status.hint(keys('Ctrl+F')) }}</span>
			<span :class="['save', saving === 'pending' ? 'pending' : changed ? 'dirty' : 'clean']">
				<RenderScope>
					<UIcon
						:name="saving === 'pending' ? 'i-lucide-loader-circle' : changed ? 'i-lucide-circle-dot' : 'i-lucide-circle-check'"
						:class="{ 'cd-spin': saving === 'pending' }"
					/>
					{{ saveState }}
				</RenderScope>
			</span>
		</RenderScope>
	</footer>
</template>

<style scoped>
.trail-btn {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	height: 20px;
	padding: 0 6px;
	border-radius: 4px;
	cursor: pointer;
	white-space: nowrap;
	flex-shrink: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

.trail-btn:hover {
	background: var(--ui-bg-accented);
	color: var(--ui-text);
}

.trail-btn.pending {
	color: var(--cd-draft);
}

.issue-note {
	flex-shrink: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.issue-note.error {
	color: var(--cd-syn-ref-bad);
}

.issue-note.warning {
	color: var(--ui-text);
}

.hint {
	color: var(--ui-text-dimmed);
	flex-shrink: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
}

@container editor (max-width: 1180px) {
	.hint {
		display: none;
	}
}

.save.dirty {
	color: var(--cd-draft);
}

.save.clean {
	color: var(--ui-color-success-500);
}
</style>
