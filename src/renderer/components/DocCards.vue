<script setup lang="ts">
import type { DocFile } from '@shared/api'
import { fmtDate, relTime } from '~/utils/format'
import type { DocActions } from '~/composables/useDocActions'
import type { DocStats } from '~/composables/useRepoActivity'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'

const props = defineProps<{
	docs: DocFile[]
	preview: boolean
	shownPath: (d: DocFile) => string
	stats: DocStats
	actions: DocActions
}>()
const app = useApp()
const t = useT()
const { info, effectiveOf } = props.stats
const { dragging, onDragStart, onDragEnd } = props.actions
</script>

<template>
	<div class="grid">
		<UCard
			v-for="d in docs"
			:key="d.path"
			class="doc"
			:class="{ 'has-preview': preview, dragging: dragging?.path === d.path }"
			:ui="{ body: 'p-0 sm:p-0' }"
			:data-path="d.path"
			draggable="true"
			@click="app.openDoc(d.path)"
			@dragstart="onDragStart(d, $event)"
			@dragend="onDragEnd"
		>
			<div v-if="preview" class="preview">
				<DocThumb :path="d.path" />
				<UBadge v-if="d.changed" :label="t.docs.list.unsaved" color="warning" variant="solid" size="sm" class="flag" />
			</div>
			<div class="info">
				<div class="t">{{ d.title }}</div>
				<div class="cd-muted path">{{ shownPath(d) }}</div>
				<div class="stats">
					<span v-if="info(d)"> <UIcon name="i-lucide-list-ordered" />{{ t.docs.list.articles(info(d)!.articles) }} </span>
					<span v-if="effectiveOf(d).current" :title="t.docs.list.effectiveTitle(effectiveOf(d).current!)">
						<UIcon name="i-lucide-badge-check" />{{ t.docs.list.effectiveOn(fmtDate(effectiveOf(d).current!, 'ymd')) }}
					</span>
					<span v-if="effectiveOf(d).next" class="next" :title="t.docs.list.nextTitle(effectiveOf(d).next!)">
						<UIcon name="i-lucide-calendar-clock" />{{ t.docs.list.nextOn(fmtDate(effectiveOf(d).next!, 'ymd')) }}
					</span>
				</div>
				<div class="foot">
					<UBadge v-if="d.changed && !preview" :label="t.docs.list.unsaved" color="warning" variant="subtle" size="sm" />
					<span v-else-if="info(d)?.timestamp" class="cd-muted updated" :title="fmtDate(info(d)!.timestamp!, 'ymdhm')">{{
						t.docs.list.byline(info(d)!.author, relTime(info(d)!.timestamp!))
					}}</span>
					<span class="cd-grow" />
					<UButton
						:label="t.docs.list.history"
						size="xs"
						color="neutral"
						variant="ghost"
						data-guide="history"
						@click.stop="app.openDoc(d.path, 'history')"
					/>
					<UButton
						:label="t.docs.list.releases"
						size="xs"
						color="neutral"
						variant="ghost"
						data-guide="releases"
						@click.stop="app.openDoc(d.path, 'releases')"
					/>
				</div>
			</div>
		</UCard>
	</div>
</template>

<style scoped>
.dragging {
	opacity: 0.5;
}

.grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(280px, 380px));
	gap: 16px;
	padding: 2px;
}

.doc {
	cursor: pointer;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	transition: box-shadow 0.15s;
}

.doc:hover {
	outline: 1px solid var(--ui-primary);
	box-shadow: 0 6px 18px rgb(0 0 0 / 0.08);
}

.preview {
	position: relative;
	height: 240px;
	border-bottom: 1px solid var(--ui-border);
}

.preview :deep(.sheet) {
	transition: transform 0.2s;
	box-shadow: 0 1px 4px rgb(0 0 0 / 0.12);
}

.doc:hover .preview :deep(.sheet) {
	transform: translateY(-3px);
}

.flag {
	position: absolute;
	top: 10px;
	right: 10px;
}

.info {
	padding: 14px 16px 12px;
}

.t {
	font-size: 16px;
	font-weight: 700;
}

.path {
	font-size: 12px;
}

.stats {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 12px;
	margin-top: 6px;
	font-size: 12px;
	color: var(--ui-text-toned);
}

.stats span {
	display: inline-flex;
	align-items: center;
	gap: 3px;
}

.next {
	color: var(--ui-color-primary-500);
}

.foot {
	display: flex;
	align-items: center;
	gap: 4px;
	margin-top: 8px;
}

.updated {
	font-size: 12px;
}
</style>
