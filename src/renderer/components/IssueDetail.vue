<script setup lang="ts">
import type { CommitInfo, IssueDetail } from '@shared/api'
import { useApp } from '~/stores/app'
import { firstLine, fmtDate, shortOid } from '~/utils/format'
import { MOD_KEY } from '~/utils/platform'
import { useT } from '~/composables/useT'
import { NO_VERSION } from '~/composables/useIssues'
import { noteMarkdown } from '~/utils/markdown'

const props = defineProps<{ detail: IssueDetail; dir: string; refresh: (n: number, withList?: boolean) => Promise<void> }>()
const app = useApp()
const t = useT()
const md = noteMarkdown({ links: true })
const detailHtml = computed(() => {
	const d = props.detail
	return { body: md.render(d.body), comments: new Map(d.comments.map((c) => [c.id, md.render(c.body)])) }
})

const editing = ref(false)
const editTitle = ref('')
const editBody = ref('')
const saving = ref(false)
const draft = ref('')
const posting = ref(false)
const reloading = ref(false)
watch(
	() => props.detail,
	(d, old) => {
		editing.value = false
		if (d.n !== old?.n) draft.value = ''
	},
)

async function postComment() {
	const n = props.detail.n
	if (!draft.value.trim() || posting.value) return
	const ok = await app.runOk(() => window.api.commentIssue(props.dir, n, draft.value), t.value.issues.commented, { flag: posting })
	if (!ok) return
	draft.value = ''
	await props.refresh(n, false)
}
async function reloadDetail() {
	reloading.value = true
	await props.refresh(props.detail.n)
	reloading.value = false
}
function onDraftKey(e: KeyboardEvent) {
	if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
		e.preventDefault()
		void postComment()
	}
}

function startEdit() {
	editTitle.value = props.detail.title
	editBody.value = props.detail.body
	editing.value = true
}
async function saveEdit() {
	const n = props.detail.n
	const ok = await app.run(() => window.api.updateIssue(props.dir, n, { title: editTitle.value, body: editBody.value }), undefined, { flag: saving })
	if (!ok) return
	editing.value = false
	await props.refresh(n)
}

const versions = ref<CommitInfo[]>([])
const picker = ref<'link' | 'close' | null>(null)
const pickOid = ref<string>('')
async function openPicker(kind: 'link' | 'close') {
	versions.value = ((await app.run(() => window.api.log(props.dir, undefined, true))) ?? []).slice(0, 80)
	pickOid.value = kind === 'link' ? (versions.value[0]?.oid ?? '') : NO_VERSION
	picker.value = kind
}
async function confirmPicker() {
	const n = props.detail.n
	const kind = picker.value
	picker.value = null
	if (kind === 'link' && pickOid.value) await app.run(() => window.api.linkIssue(props.dir, n, pickOid.value), t.value.issues.linked)
	if (kind === 'close')
		await app.run(
			() => window.api.closeIssue(props.dir, n, pickOid.value === NO_VERSION ? undefined : pickOid.value || undefined),
			t.value.issues.closed(n),
		)
	await props.refresh(n)
}
async function reopen() {
	const n = props.detail.n
	await app.run(() => window.api.updateIssue(props.dir, n, { state: 'open' }), t.value.issues.reopened(n))
	await props.refresh(n)
}

const dateOf = (s?: string) => (s ? fmtDate(s, 'ymd') : '')
const openOnSite = (url: string) => app.run(() => window.api.openExternal(url))
function openVersion(oid: string) {
	if (!app.currentDoc) return
	app.historySelect = oid
	app.view = 'history'
}
</script>

<template>
	<div class="d-head">
		<UBadge
			:label="detail.state === 'open' ? t.issues.open : t.issues.closedState"
			:color="detail.state === 'open' ? 'success' : 'neutral'"
			variant="subtle"
			:icon="detail.state === 'open' ? 'i-lucide-circle-dot' : 'i-lucide-circle-check'"
		/>
		<h3 v-if="!editing">#{{ detail.n }} {{ detail.title }}</h3>
		<UInput v-else v-model="editTitle" class="cd-grow" />
		<span class="cd-grow" />
		<UTooltip :text="t.issues.reloadTip">
			<UButton
				icon="i-lucide-refresh-cw"
				size="sm"
				color="neutral"
				variant="ghost"
				:aria-label="t.issues.reload"
				:loading="reloading"
				@click="reloadDetail"
			/>
		</UTooltip>
		<UButton
			v-if="detail.url"
			:label="t.issues.openOn(app.forgeLabel)"
			icon="i-lucide-external-link"
			size="sm"
			color="neutral"
			variant="ghost"
			@click="openOnSite(detail.url)"
		/>
	</div>
	<p class="cd-muted sub">
		{{ t.issues.createdBy(detail.author ?? '', dateOf(detail.createdAt)) }}
		<template v-if="detail.state === 'closed' && detail.closedAt">{{ t.issues.closedOn(dateOf(detail.closedAt)) }}</template>
	</p>

	<div class="actions">
		<template v-if="!editing">
			<UButton :label="t.issues.linkVersion" icon="i-lucide-link" size="sm" color="neutral" variant="outline" @click="openPicker('link')" />
			<UButton v-if="detail.state === 'open'" :label="t.issues.close" icon="i-lucide-circle-check" size="sm" @click="openPicker('close')" />
			<UButton v-else :label="t.issues.reopen" icon="i-lucide-rotate-ccw" size="sm" color="neutral" variant="outline" @click="reopen" />
			<UButton :label="t.issues.edit" icon="i-lucide-pencil" size="sm" color="neutral" variant="ghost" @click="startEdit" />
		</template>
		<template v-else>
			<UButton :label="t.common.cancel" size="sm" color="neutral" variant="outline" @click="editing = false" />
			<UButton :label="t.common.save" size="sm" :loading="saving" :disabled="!editTitle.trim()" @click="saveEdit" />
		</template>
	</div>

	<UTextarea v-if="editing" v-model="editBody" :rows="10" class="w-full" />
	<div v-else-if="detail.body.trim()" class="md" v-html="detailHtml.body" />
	<p v-else class="cd-muted">{{ t.issues.noBody }}</p>

	<h4>{{ t.issues.linkedVersions }}</h4>
	<p v-if="!detail.versions.length" class="cd-muted">
		{{ t.issues.noLinked(detail.n) }}
	</p>
	<ul v-else class="vers">
		<li v-for="v in detail.versions" :key="v.oid">
			<UBadge :label="t.issues.how[v.how]" size="sm" :color="v.how === 'close' ? 'success' : 'neutral'" variant="subtle" />
			<UTooltip :text="app.currentDoc ? t.issues.openInHistory : t.issues.needDoc">
				<button class="oid" :disabled="!app.currentDoc" @click="openVersion(v.oid)">{{ shortOid(v.oid) }}</button>
			</UTooltip>
			<span class="vmsg">{{ firstLine(v.message) }}</span>
			<span class="cd-muted">{{ v.at ? fmtDate(v.at, 'ymd') : '' }}</span>
		</li>
	</ul>
	<template v-if="detail.drafts.length">
		<h4>{{ t.issues.linkedDrafts }}</h4>
		<ul class="vers">
			<li v-for="b in detail.drafts" :key="b"><UIcon name="i-lucide-git-branch" />{{ b.replace(/^案\//, '') }}</li>
		</ul>
	</template>

	<h4>
		{{ t.issues.comments
		}}<span v-if="detail.comments.some((c) => c.kind === 'user')" class="cd-muted count">{{
			detail.comments.filter((c) => c.kind === 'user').length
		}}</span>
	</h4>
	<ol class="thread">
		<template v-for="c in detail.comments" :key="c.id">
			<li v-if="c.kind === 'user'" class="comment">
				<div class="c-head">
					<UIcon name="i-lucide-message-square" />
					<strong>{{ c.by ?? t.issues.unknown }}</strong>
					<span class="cd-muted">{{ fmtDate(c.at, 'ymdhm') }}</span>
				</div>
				<div class="md c-body" v-html="detailHtml.comments.get(c.id)" />
			</li>
			<li v-else class="event cd-muted">
				<UIcon :name="c.kind === 'close' ? 'i-lucide-circle-check' : 'i-lucide-link'" />
				<span>{{ t.issues.eventPre(c.by ?? '', c.kind) }}</span>
				<UTooltip :text="app.currentDoc ? t.issues.openInHistory : t.issues.needDoc">
					<button class="oid" :disabled="!app.currentDoc" @click="openVersion(c.oid!)">{{ shortOid(c.oid!) }}</button>
				</UTooltip>
				<span v-if="t.issues.eventPost(c.kind)">{{ t.issues.eventPost(c.kind) }}</span>
				<span class="at">{{ fmtDate(c.at, 'ymdhm') }}</span>
			</li>
		</template>
	</ol>
	<div class="composer">
		<UTextarea v-model="draft" :rows="3" autoresize :maxrows="12" class="w-full" :placeholder="t.issues.commentPlaceholder" @keydown="onDraftKey" />
		<div class="c-foot">
			<span class="cd-muted hint">{{ t.issues.sendHint(MOD_KEY) }}</span>
			<UButton :label="t.issues.comment" icon="i-lucide-send" size="sm" :loading="posting" :disabled="!draft.trim()" @click="postComment" />
		</div>
	</div>
	<IssueVersionPicker v-model:oid="pickOid" :kind="picker" :n="detail.n" :versions="versions" @close="picker = null" @confirm="confirmPicker" />
</template>

<style scoped>
.d-head {
	display: flex;
	align-items: center;
	gap: 10px;

	h3 {
		margin: 0;
		font-size: 18px;
	}
}

.sub {
	margin: 4px 0 12px;
	font-size: 12px;
}

.actions {
	display: flex;
	gap: 8px;
	margin-bottom: 16px;
}

.md {
	& :deep(p),
	& :deep(ul),
	& :deep(ol),
	& :deep(pre),
	& :deep(blockquote) {
		margin: 0 0 0.6em;
	}

	& :deep(> :last-child) {
		margin-bottom: 0;
	}

	& :deep(ul) {
		list-style: disc;
		padding-left: 1.5em;
	}

	& :deep(ol) {
		list-style: decimal;
		padding-left: 1.5em;
	}

	& :deep(a) {
		color: var(--ui-primary);
		text-decoration: underline;
	}

	& :deep(code) {
		font-family: ui-monospace, monospace;
		font-size: 0.9em;
		padding: 0 0.3em;
		border-radius: 4px;
		background: var(--ui-bg-elevated);
	}

	& :deep(pre) {
		padding: 8px 12px;
		border-radius: 6px;
		background: var(--ui-bg-elevated);
		overflow-x: auto;
	}

	& :deep(pre code) {
		padding: 0;
		background: none;
	}

	& :deep(blockquote) {
		margin: 0 0 0.6em;
	}
}

h4 {
	margin: 24px 0 8px;
	font-size: 13px;
}

.count {
	margin-left: 6px;
	font-weight: normal;
}

.thread {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.comment {
	border: 1px solid var(--ui-border);
	border-radius: 8px;
	overflow: hidden;
}

.c-head {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 6px 12px;
	font-size: 12px;
	background: var(--ui-bg-elevated);
	border-bottom: 1px solid var(--ui-border);
}

.c-body {
	padding: 8px 12px;
}

.event {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 0 12px;
	font-size: 12px;

	.at {
		margin-left: auto;
	}
}

.composer {
	margin-top: 12px;
}

.c-foot {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 12px;
	margin-top: 6px;
}

.hint {
	font-size: 12px;
}

.vers {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 6px;

	li {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
}

.oid {
	font-family: ui-monospace, monospace;
	color: var(--ui-primary);
	cursor: pointer;

	&:disabled {
		color: var(--ui-text-muted);
		cursor: default;
	}
}

.vmsg {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
