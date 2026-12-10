<script setup lang="ts">
import { MODALITIES, nextNormId, refAtLine, type Modality, type Norm } from '@shared/norms'
import type { LegalDoc } from '@shared/legal-doc'
import type { LeanResult, LeanStatus } from '@shared/dto/lean'
import type { NormRow } from '~/composables/useNorms'
import { useT } from '~/composables/useT'

const props = defineProps<{
	doc: LegalDoc
	rows: NormRow[]
	lean: LeanStatus | null
	running: boolean
	result: LeanResult | null
	cursorLine: number
}>()
const emit = defineEmits<{
	close: []
	save: [Norm[]]
	verify: []
	cancel: []
	goto: [number]
}>()
const t = useT()
const m = computed(() => t.value.editor.norms)

const articles = computed(() =>
	Object.entries(props.doc.refs)
		.filter(([, a]) => !a.deleted)
		.map(([id, a]) => ({ value: `[[${id}]]`, label: `${a.refLabel}${a.title ? `（${a.title}）` : ''}`, line: a.line }))
		.sort((a, b) => a.line - b.line),
)
const modalities = computed(() => MODALITIES.map((value) => ({ value, label: m.value.modality[value] })))

const summary = computed(() => {
	const r = props.result
	if (!r) return null
	if (r.cancelled) return { text: m.value.cancelled, tone: 'muted' }
	if (r.error) return { text: r.error === 'notInstalled' ? m.value.notInstalled : m.value.failed(r.error), tone: 'error' }
	if (!r.ok) return { text: m.value.mismatch(r.issues.length), tone: 'error' }
	return { text: m.value.proved(r.expect.refs, r.expect.unresolved, r.expect.conflicts, r.expect.never), tone: 'ok' }
})

const norms = () => props.rows.map((r) => r.norm)
function patch(i: number, next: Partial<Norm>) {
	emit(
		'save',
		norms().map((n, j) => (j === i ? { ...n, ...next } : n)),
	)
}
function remove(i: number) {
	emit(
		'save',
		norms().filter((_, j) => j !== i),
	)
}
function add() {
	const list = norms()
	const ref = refAtLine(props.doc, props.cursorLine)?.ref ?? articles.value[0]?.value ?? ''
	emit('save', [...list, { id: nextNormId(list), ref, modality: 'required', actor: '', action: '', when: [], status: 'accepted' }])
}
const splitWhen = (s: string) =>
	s
		.split(/[、,，]/)
		.map((x) => x.trim())
		.filter(Boolean)
</script>

<template>
	<DockPane storage-key="clausedown.pane.norms" :initial="220" :title="m.title" :close-label="m.close" :resize-label="m.resize" @close="emit('close')">
		<template #bar>
			<UTooltip :text="lean && !lean.installed ? m.notInstalled : ''">
				<UButton v-if="running" :label="m.cancel" icon="i-lucide-square" size="xs" color="neutral" variant="outline" @click="emit('cancel')" />
				<UButton
					v-else
					:label="m.verify"
					icon="i-lucide-sigma"
					size="xs"
					color="neutral"
					variant="outline"
					:disabled="!lean?.installed"
					@click="emit('verify')"
				/>
			</UTooltip>
			<UTooltip :text="m.addTip(keys('Ctrl+Alt+N'))">
				<UButton icon="i-lucide-plus" size="xs" square color="neutral" variant="ghost" :aria-label="m.add" :disabled="!articles.length" @click="add" />
			</UTooltip>
		</template>
		<p v-if="running" class="result"><UIcon name="i-lucide-loader-circle" class="cd-spin" />{{ m.running }}</p>
		<p v-else-if="summary" class="result" :data-tone="summary.tone">{{ summary.text }}</p>
		<div class="list">
			<p v-if="!rows.length" class="cd-empty">{{ m.empty }}</p>
			<div v-for="(r, i) in rows" :key="r.norm.id" class="row" :data-bad="!r.ok || r.never || r.conflicts.length ? '' : undefined">
				<div class="line">
					<button class="id" :disabled="r.line < 0" :title="r.label" @click="emit('goto', r.line)">{{ r.norm.id }}</button>
					<USelect
						:model-value="r.norm.ref"
						:items="articles"
						:placeholder="m.article"
						:aria-label="m.article"
						size="xs"
						class="article"
						@update:model-value="(v) => patch(i, { ref: String(v) })"
					/>
					<USelect
						:model-value="r.norm.modality"
						:items="modalities"
						:aria-label="m.modalityLabel"
						size="xs"
						class="modality"
						@update:model-value="(v) => patch(i, { modality: v as Modality })"
					/>
					<UBadge v-if="r.norm.status === 'draft'" :label="m.draft" color="neutral" variant="outline" size="sm" />
					<span class="end">
						<UButton
							v-if="r.norm.status === 'draft'"
							:label="m.accept"
							size="xs"
							color="primary"
							variant="soft"
							@click="patch(i, { status: 'accepted' })"
						/>
						<UButton icon="i-lucide-trash-2" size="xs" square color="neutral" variant="ghost" :aria-label="m.remove" @click="remove(i)" />
					</span>
				</div>
				<div class="line inputs">
					<UInput
						:model-value="r.norm.actor"
						:placeholder="m.actor"
						:aria-label="m.actor"
						size="xs"
						class="actor"
						@change="(e: Event) => patch(i, { actor: (e.target as HTMLInputElement).value.trim() })"
					/>
					<UInput
						:model-value="r.norm.action"
						:placeholder="m.action"
						:aria-label="m.action"
						size="xs"
						class="action"
						@change="(e: Event) => patch(i, { action: (e.target as HTMLInputElement).value.trim() })"
					/>
					<UInput
						:model-value="r.norm.when.join('、')"
						:placeholder="m.when"
						:aria-label="m.when"
						:title="m.whenHint"
						size="xs"
						class="when"
						@change="(e: Event) => patch(i, { when: splitWhen((e.target as HTMLInputElement).value) })"
					/>
				</div>
				<p v-if="!r.ok || r.never || r.conflicts.length" class="marks">
					<span v-if="!r.ok" class="bad">{{ m.badRef }}</span>
					<span v-if="r.never" class="warn">{{ m.never }}</span>
					<span v-for="o in r.conflicts" :key="o" class="bad">{{ m.conflict(o) }}</span>
				</p>
			</div>
		</div>
	</DockPane>
</template>

<style scoped>
.list {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 4px 0;
}

.row {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 6px 8px 6px 12px;
	border-bottom: 1px solid var(--ui-border);

	&[data-bad] {
		box-shadow: inset 2px 0 0 var(--cd-syn-ref-bad);
	}
}

.line {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
}

.inputs {
	padding-left: calc(3em + 6px);
}

.id {
	width: 3em;
	flex: none;
	text-align: left;
	font-family: var(--cd-font-mono, ui-monospace, monospace);
	font-size: 11px;
	color: var(--ui-text-muted);

	&:not(:disabled) {
		cursor: pointer;
		text-decoration: underline dotted;
	}
}

.article {
	min-width: 10em;
}

.end {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin-left: auto;
}

.modality {
	width: 6em;
	flex: none;
}

.actor {
	flex: 1 1 6em;
	min-width: 5em;
}

.action,
.when {
	flex: 2 1 8em;
	min-width: 6em;
}

.marks {
	display: flex;
	flex-wrap: wrap;
	gap: 2px 12px;
	margin: 0;
	padding-left: calc(3em + 6px);
	font-size: 11px;
}

.bad {
	color: var(--cd-syn-ref-bad);
}

.warn {
	color: var(--cd-draft);
}

.result {
	display: flex;
	align-items: center;
	gap: 6px;
	margin: 0;
	padding: 4px 12px;
	border-bottom: 1px solid var(--ui-border);
	font-size: 11px;
	color: var(--ui-text-muted);

	&[data-tone='error'] {
		color: var(--cd-syn-ref-bad);
	}

	&[data-tone='ok'] {
		color: var(--ui-success);
	}
}
</style>
