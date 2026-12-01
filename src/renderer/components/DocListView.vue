<script setup lang="ts">
import type { ContextMenuItem } from '@nuxt/ui'
import type { DocFile } from '@shared/api'
import { useApp } from '~/stores/app'
import { findFolder, folderOf, folderTree, isUnder, type FolderNode } from '~/utils/folders'
import { useStoredRef } from '~/composables/useStoredRef'
import { usePane } from '~/composables/usePane'
import { useDocActions } from '~/composables/useDocActions'
import { useDocSort } from '~/composables/useDocSort'
import { useRepoActivity } from '~/composables/useRepoActivity'
import { useT } from '~/composables/useT'
import { matchesAll, queryWords } from '~/utils/search'

const app = useApp()
const t = useT()
const q = ref('')
const showPreview = useStoredRef('clausedown.docListPreview', true)
const sidePane = usePane('home-side', { size: 320, min: 260, max: 560 })
const treePane = usePane('home-tree', { size: 240, min: 180, max: 420 })
const viewMode = useStoredRef<'cards' | 'list' | 'table'>('clausedown.docListView', 'cards')
const recursive = useStoredRef('clausedown.docListRecursive', false)
const cwds = useStoredRef<Record<string, string>>('clausedown.docListCwd', {})

const actions = useDocActions()
const { dragging, dropFolder, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop } = actions

const { activity, info, effectiveOf } = useRepoActivity()
const stats = { info, effectiveOf }
const { sortItems, sortSelect, sortBy, sortIcon, sortDocs } = useDocSort(stats)
onMounted(() => app.refreshDocs())

const tree = computed(() => folderTree(app.docs))
const cwd = computed({
	get: () => cwds.value[app.repoDir ?? ''] ?? '',
	set: (v: string) => {
		q.value = ''
		cwds.value = { ...cwds.value, [app.repoDir ?? '']: v }
	},
})
watch(tree, (t) => {
	if (cwd.value && !findFolder(t, cwd.value)) cwd.value = ''
})
const current = computed(() => findFolder(tree.value, cwd.value) ?? tree.value)
const crumbs = computed(() => {
	const parts = cwd.value ? cwd.value.split('/') : []
	return [{ path: '', name: app.repo?.name ?? t.value.docs.repository }, ...parts.map((name, i) => ({ path: parts.slice(0, i + 1).join('/'), name }))]
})
const goUp = () => (cwd.value = cwd.value.includes('/') ? cwd.value.slice(0, cwd.value.lastIndexOf('/')) : '')

const words = computed(() => queryWords(q.value))
const searching = computed(() => words.value.length > 0)
const matches = (hay: string) => matchesAll(words.value, hay)

const allNodes = computed(() => {
	const out: FolderNode[] = []
	const walk = (n: FolderNode) => n.children.forEach((c) => (out.push(c), walk(c)))
	walk(tree.value)
	return out
})
const folders = computed<FolderNode[]>(() => (searching.value ? allNodes.value.filter((n) => matches(n.path)) : current.value.children))
const docs = computed(() => {
	const list = searching.value
		? app.docs.filter((d) => matches(`${d.title} ${d.path}`))
		: app.docs.filter((d) => (recursive.value ? isUnder(d.path, cwd.value) : folderOf(d.path) === cwd.value))
	return sortDocs(list)
})
const shownPath = (d: DocFile) => {
	if (!searching.value && !recursive.value) return d.path.split('/').pop()!
	return cwd.value && !searching.value ? d.path.slice(cwd.value.length + 1) : d.path
}

const { contextTarget: target, onContextMenu, newDocIn } = actions
const menu = computed<ContextMenuItem[][]>(() => {
	const m = t.value.docs
	const tg = target.value
	if (tg?.doc) {
		const d = tg.doc
		return actions.docMenu(d, [
			{ label: m.list.history, icon: 'i-lucide-git-commit-horizontal', onSelect: () => app.openDoc(d.path, 'history') },
			{ label: m.list.releases, icon: 'i-lucide-package', onSelect: () => app.openDoc(d.path, 'releases') },
		])
	}
	if (tg?.folder !== undefined) {
		const f = tg.folder
		return [
			[
				{ label: m.list.open, icon: 'i-lucide-folder-open', onSelect: () => (cwd.value = f) },
				{ label: m.newDocHere, icon: 'i-lucide-file-plus', onSelect: () => newDocIn(f) },
			],
		]
	}
	return [[{ label: cwd.value ? m.newDocIn(cwd.value) : m.newDoc, icon: 'i-lucide-file-plus', onSelect: () => newDocIn(cwd.value) }]]
})

const VIEWS = computed(() => [
	{ value: 'cards' as const, icon: 'i-lucide-layout-grid', tooltip: t.value.docs.list.views.cards },
	{ value: 'list' as const, icon: 'i-lucide-list', tooltip: t.value.docs.list.views.list },
	{ value: 'table' as const, icon: 'i-lucide-table-2', tooltip: t.value.docs.list.views.table },
])
</script>

<template>
	<div class="home">
		<header class="head">
			<div class="title">
				<h2>{{ app.repo?.name }}</h2>
				<HomeSummary />
			</div>
			<span class="cd-grow" />
			<UButton
				:label="t.docs.list.schedule"
				icon="i-lucide-calendar-range"
				data-guide="schedule"
				color="neutral"
				variant="outline"
				:title="app.dueCount?.due ? t.docs.list.dueTitle(app.dueCount.overdue, app.dueCount.due - app.dueCount.overdue) : undefined"
				@click="app.openSchedule()"
			>
				<template v-if="app.dueCount?.due" #trailing>
					<UBadge :label="String(app.dueCount.due)" color="neutral" variant="subtle" size="sm" />
					<UBadge v-if="app.dueCount.overdue" :label="t.schedule.overdueCount(app.dueCount.overdue)" color="error" variant="subtle" size="sm" />
				</template>
			</UButton>
			<UButton :label="t.docs.list.issues" icon="i-lucide-list-todo" color="neutral" variant="outline" data-guide="issues" @click="app.openIssues()">
				<template v-if="app.openIssueCount" #trailing>
					<UBadge :label="String(app.openIssueCount)" color="neutral" variant="subtle" size="sm" />
				</template>
			</UButton>
			<UButton :label="cwd ? t.docs.newDocIn(current.name) : t.docs.newDoc" icon="i-lucide-plus" @click="newDocIn(cwd)" />
		</header>

		<div class="body">
			<SidePane :pane="treePane" side="left" :label="t.docs.directory" icon="i-lucide-folder-tree">
				<div class="tree-body">
					<FolderTree v-model="cwd" :root="tree" :label="app.repo?.name ?? t.docs.repository" :actions="actions" />
				</div>
			</SidePane>

			<div class="docs-pane">
				<div class="docs-head">
					<UButton
						icon="i-lucide-arrow-up"
						size="sm"
						color="neutral"
						variant="ghost"
						square
						:aria-label="t.docs.list.goUp"
						:disabled="!cwd || searching"
						@click="goUp"
					/>
					<nav class="crumbs" :aria-label="t.docs.list.breadcrumb">
						<template v-for="(c, i) in crumbs" :key="c.path">
							<UIcon v-if="i > 0" name="i-lucide-chevron-right" class="sep" />
							<button
								class="crumb"
								:class="{ on: c.path === cwd && !searching, drop: dropFolder === c.path }"
								:data-folder="c.path"
								@click="cwd = c.path"
								@dragover="onDragOver(c.path, $event)"
								@dragleave="onDragLeave(c.path)"
								@drop="onDrop(c.path, $event)"
							>
								<UIcon v-if="i === 0" name="i-lucide-archive" />{{ c.name }}
							</button>
						</template>
					</nav>
					<span class="cd-grow" />
					<UInput v-model="q" icon="i-lucide-search" :placeholder="t.docs.list.search" size="sm" class="search" />
				</div>
				<div class="docs-tools">
					<span class="muted">
						<template v-if="searching">{{ t.docs.list.results(q.trim()) }}</template>
						<template v-if="folders.length">{{ t.docs.list.folderCount(folders.length) }}</template>{{ t.docs.list.docCount(docs.length) }}
					</span>
					<USwitch v-if="!searching" v-model="recursive" size="sm" :label="t.docs.list.recursive" class="rec" />
					<span class="cd-grow" />
					<USelect v-if="viewMode !== 'table'" v-model="sortSelect" size="sm" class="sort" :items="sortItems" />
					<SegmentSwitch v-model="viewMode" :aria-label="t.docs.list.viewMode" :items="VIEWS" />
					<UTooltip v-if="viewMode === 'cards'" :text="showPreview ? t.docs.list.hidePreview : t.docs.list.showPreview">
						<UButton
							icon="i-lucide-image"
							square
							size="sm"
							:color="showPreview ? 'primary' : 'neutral'"
							:variant="showPreview ? 'soft' : 'outline'"
							:aria-label="t.docs.list.previewAria"
							@click="showPreview = !showPreview"
						/>
					</UTooltip>
				</div>

				<UContextMenu :items="menu" size="sm">
					<div class="docs-scroll" @contextmenu="onContextMenu">
						<p v-if="app.docs.length === 0" class="muted empty">{{ t.docs.list.empty }}</p>
						<p v-else-if="!folders.length && !docs.length" class="muted empty">
							{{ searching ? t.docs.list.noResults : t.docs.list.emptyFolder }}
						</p>

						<DocTable
							v-if="viewMode === 'table' && (folders.length || docs.length)"
							:folders="folders"
							:docs="docs"
							:searching="searching"
							:shown-path="shownPath"
							:stats="stats"
							:actions="actions"
							:sort-icon="sortIcon"
							@folder="(p) => (cwd = p)"
							@sort="sortBy"
						/>

						<template v-else>
							<div v-if="folders.length" class="ftiles">
								<button
									v-for="f in folders"
									:key="f.path"
									class="ftile"
									:class="{ drop: dropFolder === f.path }"
									:data-folder="f.path"
									@click="cwd = f.path"
									@dragover="onDragOver(f.path, $event)"
									@dragleave="onDragLeave(f.path)"
									@drop="onDrop(f.path, $event)"
								>
									<UIcon name="i-lucide-folder" class="ficon folder" />
									<span class="min">
										<span class="t">{{ searching ? f.path : f.name }}</span>
										<span class="muted"
											>{{ t.docs.list.docsInFolder(f.count)
											}}<template v-if="f.children.length">{{ t.docs.list.subfolders(f.children.length) }}</template></span
										>
									</span>
								</button>
							</div>

							<div v-if="viewMode === 'list' && docs.length" class="list">
								<button
									v-for="d in docs"
									:key="d.path"
									class="item"
									:class="{ dragging: dragging?.path === d.path }"
									:data-path="d.path"
									draggable="true"
									@click="app.openDoc(d.path)"
									@dragstart="onDragStart(d, $event)"
									@dragend="onDragEnd"
								>
									<UIcon name="i-lucide-file-text" class="ficon" />
									<span class="min">
										<span class="t">{{ d.title }}</span>
										<span class="cd-muted path">{{ shownPath(d) }}</span>
									</span>
									<UIcon v-if="d.changed" name="i-lucide-circle-dot" class="dot" :title="t.docs.unsavedChanges" />
								</button>
							</div>

							<DocCards v-else-if="docs.length" :docs="docs" :preview="showPreview" :shown-path="shownPath" :stats="stats" :actions="actions" />
						</template>
					</div>
				</UContextMenu>
			</div>

			<SidePane :pane="sidePane" side="right" :label="t.docs.list.sidePane" icon="i-lucide-notebook-text">
				<div class="side-body">
					<HomeNote />
					<HomeDrafts />
					<HomeSchedule />
					<HomeRecent :activity="activity" />
				</div>
			</SidePane>
		</div>
	</div>
</template>

<style scoped>
.home {
	height: 100%;
	display: flex;
	flex-direction: column;
	overflow: hidden;
}

.head {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
	padding: 10px 16px;
	border-bottom: 1px solid var(--ui-border);
}

.title {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

h2 {
	font-size: 17px;
	font-weight: 700;
	margin: 0;
	line-height: 1.2;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}

.body {
	flex: 1;
	min-height: 0;
	display: flex;
}

.tree-body {
	padding: 4px 8px 16px;
}

.docs-pane {
	flex: 1 1 0;
	display: flex;
	flex-direction: column;
	min-height: 0;
	min-width: 0;
}

.docs-head {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-shrink: 0;
	padding: 8px 16px 4px 10px;
}

.crumbs {
	display: flex;
	align-items: center;
	gap: 2px;
	min-width: 0;
	overflow: hidden;
}

.crumb {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	padding: 3px 7px;
	border-radius: 6px;
	font-size: 14px;
	color: var(--ui-text-toned);
	white-space: nowrap;
	cursor: pointer;
}

.crumb:hover {
	background: var(--ui-bg-accented);
	color: var(--ui-text-highlighted);
}

.crumb.on {
	color: var(--ui-text-highlighted);
	font-weight: 700;
}

.crumb.drop,
.ftile.drop {
	background: color-mix(in oklab, var(--ui-color-primary-500) 12%, transparent);
	outline: 1px dashed var(--ui-color-primary-500);
}

.sep {
	flex-shrink: 0;
	width: 14px;
	height: 14px;
	color: var(--ui-text-dimmed);
}

.search {
	width: 240px;
	flex-shrink: 0;
}

.docs-tools {
	display: flex;
	align-items: center;
	gap: 12px;
	flex-wrap: wrap;
	flex-shrink: 0;
	padding: 4px 16px 10px;
	border-bottom: 1px solid var(--ui-border);
}

.rec {
	font-size: 12px;
}

.sort {
	width: 190px;
}

.docs-scroll {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 14px 16px 24px;
}

.side-body {
	padding: 0 16px 20px;
}

.muted {
	color: var(--ui-text-muted);
	font-size: 12px;
}

.empty {
	font-size: 13px;
}

.ficon {
	flex-shrink: 0;
	width: 18px;
	height: 18px;
	color: var(--ui-text-muted);
}

.ficon.folder {
	color: var(--ui-color-warning-500);
}

.min {
	display: flex;
	flex-direction: column;
	min-width: 0;
}

.min .t,
.min .path {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ftiles {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	gap: 10px;
	margin-bottom: 20px;
}

.ftile,
.item {
	display: flex;
	align-items: center;
	gap: 10px;
	min-width: 0;
	padding: 10px 12px;
	border: 1px solid var(--ui-border);
	border-radius: 8px;
	background: var(--ui-bg);
	text-align: left;
	cursor: pointer;
}

.ftile:hover,
.item:hover {
	border-color: var(--ui-primary);
	background: var(--ui-bg-elevated);
}

.ftile .t,
.item .t {
	font-size: 14px;
	font-weight: 600;
}

.list {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
	gap: 8px;
}

.item .min {
	flex: 1;
}

.item .path {
	font-size: 11px;
}

.dot {
	flex-shrink: 0;
	color: var(--ui-color-warning-500);
	width: 12px;
	height: 12px;
}

.dragging {
	opacity: 0.5;
}

.t {
	font-size: 16px;
	font-weight: 700;
}

.path {
	font-size: 12px;
}
</style>
