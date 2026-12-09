<script setup lang="ts">
import { readRawLinks, writeLinks, type LinkSpec } from '@shared/config'
import { aliasUses, lineIndexer, renameAliasRefs } from '@shared/legal-refs'
import { isExtDoc, type LegalDoc } from '@shared/legal-doc'
import { parseLegal } from '@shared/legal-parser'
import type { ResolvedLinks } from '@shared/api'
import { useApp } from '~/stores/app'
import { useConfirm } from '~/composables/useConfirm'
import { useT } from '~/composables/useT'
import { shortOid } from '~/utils/format'
import { linkFailed, repoLabel } from '@shared/link-spec'
import type { LinkEdit } from './LinkEditModal.vue'

const props = defineProps<{
	source: string
	docPath: string
	doc: LegalDoc
	resolved: ResolvedLinks | null
	request?: { alias: string; n: number } | null
	canInsert?: boolean
}>()
const emit = defineEmits<{ update: [(md: string) => string]; refresh: []; goto: [number]; insert: [string] }>()
const app = useApp()
const t = useT()
const ask = useConfirm()
const l = computed(() => t.value.editor.links)

const raw = computed(() => readRawLinks(props.source))
const extTitleOf = (alias: string) => {
	const e = props.doc.ext && Object.hasOwn(props.doc.ext, alias) ? props.doc.ext[alias] : undefined
	return e && isExtDoc(e) ? e.title : ''
}
const articleIds = computed(() => Object.keys(props.doc.refs))
const lines = computed(() => {
	const lineOf = lineIndexer(props.source)
	const texts = props.source.split('\n')
	return (index: number) => {
		const line = lineOf(index)
		return { line, text: (texts[line] ?? '').replace(/^\s*[-*+]\s*/, '').trim() }
	}
})
type RowState = 'invalid' | 'loading' | 'error' | 'cache' | 'ok'
const STATE_ICON: Record<RowState, string> = {
	invalid: 'i-lucide-circle-alert',
	loading: 'i-lucide-loader-circle',
	error: 'i-lucide-circle-alert',
	cache: 'i-lucide-cloud-off',
	ok: 'i-lucide-circle-check',
}

const rows = computed(() =>
	Object.entries(raw.value).map(([alias, value]) => {
		const spec: LinkSpec | undefined = Object.hasOwn(props.doc.links, alias) ? props.doc.links[alias] : undefined
		const r = props.resolved && Object.hasOwn(props.resolved, alias) ? props.resolved[alias] : undefined
		const path =
			spec?.path ??
			(typeof value === 'string'
				? value
				: typeof value === 'object' && value && typeof (value as LinkSpec).path === 'string'
					? (value as LinkSpec).path
					: '')
		return {
			alias,
			value,
			spec,
			r,
			path,
			place: spec?.repo ? repoLabel(spec.repo) : l.value.thisRepo,
			version: spec?.ref ?? (spec?.repo ? l.value.latest : l.value.sameTime),
			pinned: !!spec?.ref,
			title: r?.title || extTitleOf(alias),
			uses: aliasUses(props.source, alias, props.doc).map((u) => lines.value(u.index)),
			state: (!spec ? 'invalid' : !r ? 'loading' : linkFailed(r) ? 'error' : r.from === 'cache' ? 'cache' : 'ok') as RowState,
		}
	}),
)

const editing = ref<{ alias?: string; spec?: unknown; uses: number; initial?: string } | null>(null)
watch(
	() => props.request,
	(r) => {
		if (r) editing.value = { uses: 0, initial: r.alias }
	},
	{ immediate: true },
)
const insertable = (state: RowState) => !!props.canInsert && (state === 'ok' || state === 'cache')
const insertTip = (row: { alias: string; state: RowState }) =>
	row.state !== 'ok' && row.state !== 'cache' ? l.value.insertUnavailable : props.canInsert ? l.value.insert(row.alias) : l.value.insertNeedsCursor
const useItems = (row: { uses: { line: number; text: string }[] }) =>
	row.uses.map((u) => ({ label: l.value.line(u.line + 1), description: u.text, onSelect: () => emit('goto', u.line) }))

function apply(e: LinkEdit) {
	const before = editing.value?.alias
	editing.value = null
	emit('update', (md) => {
		const next: Record<string, unknown> = {}
		let placed = false
		for (const [k, v] of Object.entries(readRawLinks(md))) {
			if (k === before) {
				next[e.alias] = e.spec
				placed = true
			} else if (k !== e.alias) next[k] = v
		}
		if (!placed) next[e.alias] = e.spec
		const out = writeLinks(md, next)
		return before && e.renameRefs && before !== e.alias ? renameAliasRefs(out, before, e.alias, parseLegal(out)) : out
	})
}

async function remove(alias: string, uses: number) {
	if (uses) {
		const c = l.value.removeConfirm
		if (!(await ask({ title: c.title(alias), description: c.description(uses), confirmLabel: c.confirm, color: 'error' }))) return
	}
	emit('update', (md) => {
		const next: Record<string, unknown> = {}
		for (const [k, v] of Object.entries(readRawLinks(md))) if (k !== alias) next[k] = v
		return writeLinks(md, next)
	})
}

async function allow(url: string) {
	await app.run(() => window.api.approveLinkRepo(url))
	emit('refresh')
}
</script>

<template>
	<div class="links">
		<p v-if="!rows.length" class="cd-note empty">{{ l.empty }}</p>
		<table v-else class="table">
			<thead>
				<tr>
					<th>{{ l.cols.alias }}</th>
					<th>{{ l.cols.doc }}</th>
					<th>{{ l.cols.version }}</th>
					<th>{{ l.cols.state }}</th>
					<th><span class="sr-only">{{ l.cols.actions }}</span></th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in rows" :key="row.alias">
					<td>
						<code class="alias">{{ row.alias }}</code>
						<UDropdownMenu v-if="row.uses.length" :items="useItems(row)" :content="{ align: 'start' }" :ui="{ content: 'max-w-120' }">
							<button type="button" class="uses">
								{{ l.uses(row.uses.length) }}
								<UIcon name="i-lucide-chevron-down" class="ico" />
							</button>
						</UDropdownMenu>
						<div v-else class="sub">{{ l.uses(0) }}</div>
					</td>
					<td class="doc">
						<div class="title">{{ row.title || row.path || '—' }}</div>
						<div class="sub" :title="row.place + ' / ' + row.path">{{ row.place }}<template v-if="row.title"> / {{ row.path }}</template></div>
					</td>
					<td>
						<span class="ver" :class="{ pinned: row.pinned }">
							<UIcon :name="row.pinned ? 'i-lucide-tag' : 'i-lucide-git-commit-horizontal'" class="ico" />
							{{ row.version }}
						</span>
					</td>
					<td class="state" :class="row.state">
						<UIcon :name="STATE_ICON[row.state]" class="st-ico" :class="{ 'cd-spin': row.state === 'loading' }" />
						<span v-if="row.state === 'invalid'">{{ l.invalid }}</span>
						<span v-else-if="row.state === 'loading'">{{ l.loading }}</span>
						<span v-else-if="row.state === 'error'">{{ row.r!.error }}</span>
						<template v-else>
							<span :title="row.r!.error">{{ l.from[row.r!.from ?? 'repo'] }}</span>
							<code v-if="row.r!.oid" class="oid">{{ shortOid(row.r!.oid) }}</code>
						</template>
						<UButton v-if="row.r?.approve" :label="l.allow" size="xs" variant="outline" class="allow" @click="allow(row.r.approve)" />
					</td>
					<td class="acts">
						<UTooltip :text="insertTip(row)">
							<span class="tip-wrap">
								<UButton
									icon="i-lucide-text-cursor-input"
									size="xs"
									square
									color="neutral"
									variant="ghost"
									:disabled="!insertable(row.state)"
									:aria-label="insertTip(row)"
									@click="emit('insert', row.alias)"
								/>
							</span>
						</UTooltip>
						<UTooltip :text="l.edit(row.alias)">
							<UButton
								icon="i-lucide-pencil"
								size="xs"
								square
								color="neutral"
								variant="ghost"
								:aria-label="l.edit(row.alias)"
								@click="editing = { alias: row.alias, spec: row.value, uses: row.uses.length }"
							/>
						</UTooltip>
						<UTooltip :text="l.remove(row.alias)">
							<UButton
								icon="i-lucide-trash-2"
								size="xs"
								square
								color="neutral"
								variant="ghost"
								:aria-label="l.remove(row.alias)"
								@click="remove(row.alias, row.uses.length)"
							/>
						</UTooltip>
					</td>
				</tr>
			</tbody>
		</table>
		<div>
			<UButton icon="i-lucide-plus" :label="l.add" size="sm" variant="outline" color="neutral" @click="editing = { uses: 0 }" />
		</div>
		<LinkEditModal
			v-if="editing"
			:alias="editing.alias"
			:spec="editing.spec"
			:initial-alias="editing.initial"
			:doc-path="docPath"
			:aliases="Object.keys(raw)"
			:article-ids="articleIds"
			:uses="editing.uses"
			@save="apply"
			@approved="emit('refresh')"
			@close="editing = null"
		/>
	</div>
</template>

<style scoped>
.links {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 14px 20px;
}

.empty {
	max-width: 60em;
}

.table {
	width: 100%;
	border-collapse: collapse;
	font-size: var(--cd-fs-sm);

	& th {
		text-align: left;
		font-size: var(--cd-fs-xs);
		font-weight: 600;
		color: var(--ui-text-muted);
		padding: 0 8px 6px;
		border-bottom: 1px solid var(--ui-border);
	}

	& td {
		padding: 8px;
		vertical-align: top;
		border-bottom: 1px solid var(--ui-border);
	}
}

.alias {
	font-size: var(--cd-fs-sm);
}

.doc {
	max-width: 0;
	width: 40%;
}

.title {
	font-weight: 600;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.sub {
	margin-top: 2px;
	color: var(--ui-text-muted);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ver {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	white-space: nowrap;

	&.pinned {
		font-weight: 600;
	}
}

.ico {
	width: 13px;
	height: 13px;
	color: var(--ui-text-muted);
}

.state {
	min-width: 10em;
}

.oid {
	margin-left: 6px;
	color: var(--ui-text-muted);
}

.uses {
	display: flex;
	align-items: center;
	gap: 2px;
	margin-top: 2px;
	padding: 0;
	border: 0;
	background: none;
	color: var(--ui-color-primary-600);
	font-size: var(--cd-fs-sm);
	cursor: pointer;

	&:hover {
		text-decoration: underline;
	}
}

.st-ico {
	width: 14px;
	height: 14px;
	margin-right: 4px;
	vertical-align: -2px;
}

.state.ok .st-ico {
	color: var(--ui-color-success-600);
}

.state.invalid,
.state.error {
	color: var(--ui-color-error-600);
}

.state.cache {
	color: var(--ui-color-warning-700);
}

.state.loading {
	color: var(--ui-text-muted);
}

.allow {
	margin-left: 6px;
}

.tip-wrap {
	display: inline-flex;
}

.acts {
	white-space: nowrap;
	text-align: right;
	width: 1%;
}
</style>
