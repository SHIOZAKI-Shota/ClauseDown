<script setup lang="ts">
import { useApp } from '~/stores/app'
import { fmtDate } from '~/utils/format'
import { useT } from '~/composables/useT'
import { useIssues } from '~/composables/useIssues'

const app = useApp()
const t = useT()
const dir = app.repoDir!
const { list, loading, error, filter, q, pending, selected, detail, counts, shown, load, open, refresh, moveToForge } = useIssues(dir)

const creating = ref(false)
const newTitle = ref('')
const newBody = ref('')
const saving = ref(false)

async function select(n: number) {
	creating.value = false
	await open(n)
}

function startNew(draft?: { title: string; body: string }) {
	creating.value = true
	selected.value = null
	detail.value = null
	newTitle.value = draft?.title ?? ''
	newBody.value = draft?.body ?? ''
}

async function create() {
	const made = await app.run(() => window.api.createIssue(dir, { title: newTitle.value, body: newBody.value }), t.value.issues.created, { flag: saving })
	if (!made) return
	await load()
	filter.value = 'open'
	await select(made.n)
}

const dateOf = (s?: string) => (s ? fmtDate(s, 'ymd') : '')

onMounted(async () => {
	await load()
	const target = app.issueTarget
	app.issueTarget = null
	if (target?.draft) startNew(target.draft)
	else if (target?.n) {
		const hit = list.value.find((i) => i.n === target.n)
		if (hit) filter.value = hit.state
		await select(target.n)
	}
})
</script>

<template>
	<div class="issues">
		<BackButton :label="app.pageReturnLabel('issues')" class="back" @click="app.leavePage('issues')" />
		<header class="head">
			<div class="title">
				<h2>{{ t.issues.title }}</h2>
				<p class="cd-muted">
					{{ app.repo?.name }}<template v-if="app.forgeLabel">{{ t.issues.sourceForge(app.forgeLabel) }}</template>
					<template v-else>{{ t.issues.sourceLocal }}</template>
				</p>
			</div>
			<span class="cd-grow" />
			<UButton :label="t.issues.new" icon="i-lucide-plus" @click="startNew()" />
		</header>

		<UAlert
			v-if="pending"
			class="banner"
			color="warning"
			variant="subtle"
			icon="i-lucide-arrow-right-left"
			:title="t.issues.pendingTitle(app.forgeLabel, pending)"
			:description="t.issues.pendingBody(app.forgeLabel)"
			:actions="[{ label: t.issues.moveTo(app.forgeLabel), onClick: moveToForge }]"
		/>

		<div class="body">
			<aside class="list">
				<div class="tools">
					<SegmentSwitch
						v-model="filter"
						size="xs"
						:items="[
							{ value: 'open', label: t.issues.openCount(counts.open) },
							{ value: 'closed', label: t.issues.closedCount(counts.closed) },
						]"
					/>
					<UInput v-model="q" icon="i-lucide-search" :placeholder="t.issues.searchFull" size="sm" class="w-full" />
				</div>
				<p v-if="loading" class="cd-muted pad">{{ t.issues.loading }}</p>
				<p v-else-if="error" class="err pad">{{ error }}</p>
				<p v-else-if="!shown.length" class="cd-muted pad">{{ filter === 'open' ? t.issues.noOpen : t.issues.noClosed }}</p>
				<button v-for="i in shown" :key="i.n" class="row" :class="{ on: selected === i.n }" @click="select(i.n)">
					<UIcon :name="i.state === 'open' ? 'i-lucide-circle-dot' : 'i-lucide-circle-check'" :class="['st', i.state]" />
					<span class="num">#{{ i.n }}</span>
					<span class="ttl">{{ i.title }}</span>
					<span class="meta">{{ i.author }} {{ dateOf(i.createdAt) }}</span>
				</button>
			</aside>

			<section class="detail">
				<RenderScope>
					<div v-if="creating" class="cd-form">
						<h3>{{ t.issues.new }}</h3>
						<UFormField :label="t.issues.fTitle">
							<UInput v-model="newTitle" class="w-full" autofocus :placeholder="t.issues.titlePlaceholder" />
						</UFormField>
						<UFormField :label="t.issues.fBody" :description="t.issues.bodyHelp">
							<UTextarea v-model="newBody" :rows="10" class="w-full" />
						</UFormField>
						<div class="cd-modal-foot">
							<UButton :label="t.common.cancel" color="neutral" variant="outline" @click="creating = false" />
							<UButton :label="t.issues.create" icon="i-lucide-plus" :loading="saving" :disabled="!newTitle.trim()" @click="create" />
						</div>
					</div>

					<IssueDetail v-else-if="detail" :detail="detail" :dir="dir" :refresh="refresh" />

					<div v-else class="empty cd-muted">
						<UIcon name="i-lucide-list-todo" class="big" />
						<p>{{ t.issues.pickHint }}</p>
					</div>
				</RenderScope>
			</section>
		</div>
	</div>
</template>

<style scoped>
.issues {
	display: flex;
	flex-direction: column;
	height: 100%;
	min-height: 0;
}

.back {
	align-self: flex-start;
	margin: 10px 0 -8px 14px;
}

.head {
	display: flex;
	align-items: center;
	gap: 12px;
	padding: 16px 24px 12px;
}

.head h2 {
	margin: 0;
	font-size: 20px;
}

.head p {
	margin: 2px 0 0;
	font-size: 12px;
}

.banner {
	margin: 0 24px 12px;
}

.body {
	display: grid;
	grid-template-columns: minmax(280px, 380px) 1fr;
	flex: 1;
	min-height: 0;
	border-top: 1px solid var(--ui-border);
}

.list {
	overflow-y: auto;
	border-right: 1px solid var(--ui-border);
}

.tools {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 12px;
	position: sticky;
	top: 0;
	background: var(--ui-bg);
	z-index: 1;
}

.pad {
	padding: 12px 16px;
}

.err {
	color: var(--ui-error);
}

.row {
	display: grid;
	grid-template-columns: auto auto 1fr;
	grid-template-rows: auto auto;
	column-gap: 8px;
	width: 100%;
	padding: 8px 14px;
	text-align: left;
	border-bottom: 1px solid var(--ui-border);
	cursor: pointer;
}

.row:hover {
	background: var(--ui-bg-elevated);
}

.row.on {
	background: var(--cd-selected);
}

.st {
	grid-row: span 2;
	margin-top: 3px;
}

.st.open {
	color: var(--ui-success);
}

.st.closed {
	color: var(--ui-text-muted);
}

.num {
	color: var(--ui-text-muted);
	font-variant-numeric: tabular-nums;
}

.ttl {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.meta {
	grid-column: 2 / 4;
	font-size: 11px;
	color: var(--ui-text-muted);
}

.detail {
	overflow-y: auto;
	padding: 20px 28px;
}

.empty {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	height: 100%;
	gap: 8px;
}

.big {
	font-size: 40px;
}
</style>
