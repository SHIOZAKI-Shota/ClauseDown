<script setup lang="ts">
import { readConfig, writeLinks, type LinkSpec } from '@shared/config'
import { LINK_ALIAS_BAD_RE, isLinkRepoUrl, noLinkTargets, relPathOf, rootPathOf } from '@shared/link-spec'
import type { LinkRepoChoice, LinkTargets } from '@shared/api'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useDebounced } from '~/composables/useDebounced'
import { firstLine, fmtDate, shortOid } from '~/utils/format'

export interface LinkEdit {
	alias: string
	spec: LinkSpec
	renameRefs: boolean
}

const props = defineProps<{
	alias?: string
	spec?: unknown
	docPath: string
	aliases: string[]
	articleIds: string[]
	uses: number
	initialAlias?: string
}>()
const emit = defineEmits<{ save: [LinkEdit]; close: []; approved: [] }>()
const app = useApp()
const t = useT()
const m = computed(() => t.value.editor.links.modal)

const init = (typeof props.spec === 'string' ? { path: props.spec } : (props.spec ?? {})) as Partial<Record<keyof LinkSpec, unknown>>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const alias = ref(props.alias ?? props.initialAlias ?? '')
const where = ref<'repo' | 'other'>(str(init.repo) ? 'other' : 'repo')
const repo = ref(str(init.repo))
const path = ref(where.value === 'repo' ? (rootPathOf(props.docPath, str(init.path)) ?? str(init.path)) : str(init.path))
const pinned = ref(!!str(init.ref))
const version = ref(str(init.ref))
const renameRefs = ref(true)

const repos = ref<LinkRepoChoice[]>([])
const targets = ref<LinkTargets | null>(null)
const loading = ref(false)

onMounted(async () => {
	repos.value = (await window.api.linkRepos(app.repoDir!).catch(() => [])) ?? []
})

const repoOk = computed(() => isLinkRepoUrl(repo.value.trim()))
let seq = 0
async function load() {
	const n = ++seq
	if (where.value === 'other' && !repoOk.value) {
		targets.value = null
		return
	}
	loading.value = true
	const got = await window.api
		.linkTargets(app.repoDir!, where.value === 'other' ? repo.value.trim() : undefined)
		.catch((e: Error) => noLinkTargets({ error: e.message }))
	if (n !== seq) return
	targets.value = got
	loading.value = false
}
const loadSoon = useDebounced(() => void load(), 400)
watch([where, repo], ([w, r], [ow, or]) => {
	if (w === ow && r.trim() === or.trim()) return
	path.value = ''
	version.value = ''
})
watch([where, repo], () => (where.value === 'other' ? loadSoon() : void load()), { immediate: true })

async function allow() {
	if (!targets.value?.approve) return
	await app.run(() => window.api.approveLinkRepo(targets.value!.approve!))
	emit('approved')
	await load()
}

const repoItems = computed(() => {
	const items = repos.value.map((r) => ({ label: r.name, description: r.url, value: r.url }))
	const typed = repo.value.trim()
	if (typed && !items.some((i) => i.value === typed)) items.unshift({ label: typed, description: '', value: typed })
	return items
})
const normalizeRepo = (v: string) => {
	const s = v.trim()
	return /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`
}
const docDisabled = computed(() => where.value === 'other' && !repoOk.value)
const versionDisabled = computed(() => docDisabled.value || !path.value.trim())
const whereItems = computed(() => [
	{ value: 'repo' as const, label: m.value.whereRepo },
	{ value: 'other' as const, label: m.value.whereOther },
])

const docItems = computed(() => {
	const list = (targets.value?.docs ?? []).filter((d) => where.value === 'other' || d.path !== props.docPath)
	const items = list.map((d) => ({ label: d.title || d.path, description: d.title ? d.path : undefined, value: d.path }))
	if (path.value && !items.some((i) => i.value === path.value)) items.unshift({ label: path.value, description: undefined, value: path.value })
	return items
})

function uniqueOid(oid: string, all: string[]): string {
	for (let s = shortOid(oid); s.length < 40; s = oid.slice(0, s.length + 1)) if (all.every((o) => o === oid || !o.startsWith(s))) return s
	return oid
}
interface VersionItem {
	type?: 'label'
	label: string
	value?: string
	icon?: string
	description?: string
}
const versionItems = computed<VersionItem[][]>(() => {
	const tg = targets.value
	if (!tg) return []
	const oids = tg.commits.map((c) => c.oid)
	const groups: VersionItem[][] = [
		tg.tags.length ? [{ type: 'label' as const, label: m.value.tag }, ...tg.tags.map((x) => ({ label: x.name, value: x.name, icon: 'i-lucide-tag' }))] : [],
		tg.branches.length
			? [{ type: 'label' as const, label: m.value.branch }, ...tg.branches.map((b) => ({ label: b, value: b, icon: 'i-lucide-git-branch' }))]
			: [],
		tg.commits.length
			? [
					{ type: 'label' as const, label: m.value.commit },
					...tg.commits.map((c) => {
						const s = uniqueOid(c.oid, oids)
						return {
							label: `${s}　${firstLine(c.message)}`,
							description: c.timestamp ? fmtDate(c.timestamp, 'ymd') : undefined,
							value: s,
							icon: 'i-lucide-git-commit-horizontal',
						}
					}),
				]
			: [],
	].filter((g) => g.length)
	const known = groups.flat().some((i) => i.value === version.value)
	if (version.value && !known) groups.unshift([{ label: version.value, value: version.value, icon: 'i-lucide-pencil' }])
	return groups
})

const modeItems = computed(() => [
	{
		disabled: versionDisabled.value,
		value: 'follow' as const,
		label: where.value === 'repo' ? t.value.editor.links.sameTime : t.value.editor.links.latest,
		description: versionDisabled.value ? m.value.versionAfterDoc : where.value === 'repo' ? m.value.sameTimeDesc : m.value.latestDesc,
	},
	{
		disabled: versionDisabled.value,
		value: 'pinned' as const,
		label: m.value.pinned,
		description: versionDisabled.value ? m.value.versionAfterDoc : m.value.pinnedDesc,
	},
])
const mode = computed({
	get: () => (pinned.value ? 'pinned' : 'follow'),
	set: (v: 'follow' | 'pinned') => {
		pinned.value = v === 'pinned'
		if (pinned.value && !version.value && targets.value?.tags.length) version.value = targets.value.tags[0].name
	},
})

const spec = computed<LinkSpec>(() => {
	const p = path.value.trim()
	const s = (where.value === 'other' ? { repo: repo.value.trim() } : {}) as LinkSpec
	s.path = where.value === 'repo' ? relPathOf(props.docPath, p) : p
	if (pinned.value && version.value.trim()) s.ref = version.value.trim()
	return s
})

const name = computed(() => alias.value.trim())
const aliasError = computed(() => {
	if (!name.value) return m.value.aliasEmpty
	if (LINK_ALIAS_BAD_RE.test(name.value)) return m.value.aliasBad
	if (props.aliases.includes(name.value) && name.value !== props.alias) return m.value.aliasDup
	return ''
})
const aliasClash = computed(() => !aliasError.value && props.articleIds.includes(name.value))
const repoError = computed(() => (where.value === 'other' && repo.value.trim() && !repoOk.value ? m.value.repoBad : ''))
const specError = computed(() => {
	if (aliasError.value || !path.value.trim() || (where.value === 'other' && !repoOk.value)) return ''
	if (where.value === 'repo' && path.value.trim() === props.docPath) return m.value.docSelf
	const r = readConfig(writeLinks('', { [name.value]: spec.value }))
	if (Object.hasOwn(r.links, name.value)) return ''
	return r.warnings[0] ?? m.value.docBad
})
const canSave = computed(
	() => !aliasError.value && !!path.value.trim() && (where.value === 'repo' || repoOk.value) && (!pinned.value || !!version.value.trim()) && !specError.value,
)
const missing = computed(() => {
	if (aliasError.value) return name.value ? '' : m.value.needAlias
	if (where.value === 'other' && !repoOk.value) return m.value.needRepo
	if (targets.value?.approve) return m.value.needApprove
	if (!path.value.trim()) return m.value.needDoc
	if (pinned.value && !version.value.trim()) return m.value.needVersion
	return ''
})
const renaming = computed(() => !!props.alias && props.alias !== name.value && props.uses > 0)

function save() {
	if (!canSave.value) return
	emit('save', { alias: name.value, spec: spec.value, renameRefs: renaming.value && renameRefs.value })
}
</script>

<template>
	<UModal :open="true" :title="props.alias ? m.editTitle : m.addTitle" :description="m.description" @update:open="(v) => !v && emit('close')">
		<template #body>
			<div class="cd-form">
				<UFormField :label="m.alias" :description="m.aliasHint" :error="alias && aliasError ? aliasError : undefined">
					<UInput v-model="alias" class="cd-full" autofocus @keydown.enter="save" />
				</UFormField>
				<UAlert v-if="aliasClash" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="m.aliasClash" />
				<UCheckbox v-if="renaming" v-model="renameRefs" :label="m.renameRefs(uses)" />

				<UFormField :label="m.where">
					<SegmentSwitch v-model="where" :items="whereItems" size="sm" :aria-label="m.where" />
				</UFormField>

				<UFormField v-if="where === 'other'" :label="m.repo" :description="m.repoHint" :error="repoError || undefined">
					<USelectMenu
						v-model="repo"
						:items="repoItems"
						value-key="value"
						:placeholder="m.repoPlaceholder"
						:search-input="{ placeholder: m.repoSearch }"
						:create-item="{ position: 'bottom', when: 'always' }"
						:filter-fields="['label', 'description']"
						icon="i-lucide-folder-git-2"
						class="cd-full"
						@create="(v: string) => (repo = normalizeRepo(v))"
					>
						<template #empty>{{ m.repoEmpty }}</template>
						<template #create-item-label="{ item }">{{ m.useUrl(normalizeRepo(String(item))) }}</template>
					</USelectMenu>
				</UFormField>

				<UAlert v-if="targets?.approve" color="info" variant="subtle" icon="i-lucide-cloud-download" :title="m.approve">
					<template #actions>
						<UButton :label="t.editor.links.allow" size="xs" @click="allow" />
					</template>
				</UAlert>
				<template v-else>
					<UAlert v-if="targets?.error" color="warning" variant="subtle" :title="m.loadFailed(targets.error)" />

					<UFormField
						:label="m.doc"
						:description="where === 'other' && !docDisabled && !targets?.docs.length ? m.docHint : undefined"
						:error="specError || undefined"
					>
						<USelectMenu
							v-model="path"
							:items="docItems"
							value-key="value"
							:loading="loading"
							:disabled="docDisabled"
							:placeholder="docDisabled ? m.docAfterRepo : m.docPick"
							:search-input="{ placeholder: m.docSearch }"
							:create-item="{ position: 'bottom', when: 'always' }"
							icon="i-lucide-file-text"
							class="cd-full"
							@create="(v: string) => (path = v.trim())"
						>
							<template #create-item-label="{ item }">{{ m.usePath(String(item)) }}</template>
							<template #empty>{{ where === 'repo' ? m.noOtherDocs : m.noDocs }}</template>
						</USelectMenu>
					</UFormField>

					<UFormField :label="m.version">
						<div class="stack" :class="{ off: versionDisabled }" :aria-disabled="versionDisabled || undefined">
							<SegmentSwitch v-model="mode" :items="modeItems" size="sm" :aria-label="m.version" />
							<USelectMenu
								v-if="pinned && !versionDisabled"
								v-model="version"
								:items="versionItems"
								value-key="value"
								:loading="loading"
								:placeholder="m.versionPick"
								:search-input="{ placeholder: m.versionSearch }"
								:create-item="{ position: 'bottom', when: 'always' }"
								icon="i-lucide-tag"
								class="cd-full"
								@create="(v: string) => (version = v.trim())"
							>
								<template #create-item-label="{ item }">{{ m.useVersion(String(item)) }}</template>
							</USelectMenu>
						</div>
					</UFormField>
				</template>
			</div>
		</template>
		<template #footer>
			<div class="cd-modal-foot">
				<span v-if="!canSave && missing" class="cd-note why">{{ missing }}</span>
				<UButton :label="t.common.cancel" color="neutral" variant="outline" @click="emit('close')" />
				<UButton :label="props.alias ? m.submitEdit : m.submitAdd" :disabled="!canSave" @click="save" />
			</div>
		</template>
	</UModal>
</template>

<style scoped>
.off {
	opacity: 0.5;
	pointer-events: none;
}

.why {
	margin-right: auto;
}

.stack {
	display: flex;
	flex-direction: column;
	gap: 8px;
}
</style>
