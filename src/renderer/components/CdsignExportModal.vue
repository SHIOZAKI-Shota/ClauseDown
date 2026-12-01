<script setup lang="ts">
import { canonicalSignerInput, explainRequire, REQUIRE_METHODS, type OrderMode, type RequirementAttributes } from '@mdsig/core'
import { locale } from '@shared/i18n'
import {
	DEFAULT_SIGN_PAGE,
	ORDER_MODES,
	requireLineCount,
	requireValue,
	resolveMdKey,
	type MdKeyEntry,
	type MdRequire,
	type MdSigningSettings,
} from '@shared/mdsig'
import { FINDING_ORDER, type Finding } from '@shared/mdsig-layout'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'

interface Row {
	method: string
	signer: string
	role: string
	userVerified: boolean
	memberOf: string
	pubkey: string
	more: boolean
}
interface Step {
	any: number | null
	rows: Row[]
}

const props = defineProps<{ path: string; title: string; oid?: string; versionLabel?: string; hasImages?: boolean }>()
const emit = defineEmits<{ close: []; done: [string] }>()
const app = useApp()
const t = useT()
const e = computed(() => t.value.mdsig.export)
const lang = computed(() => (void t.value, locale()))

const md = ref<MdSigningSettings | null>(null)
const keyId = ref('')
const order = ref<OrderMode>('pending')
const steps = ref<Step[]>([])
const busy = ref(false)
const findings = ref<Finding[]>([])
const hidden = computed(() => FINDING_ORDER.flatMap((k) => findings.value.filter((f) => f.kind === k)))

const emptyRow = (): Row => ({ method: 'directory', signer: '', role: '', userVerified: false, memberOf: '', pubkey: '', more: false })

onMounted(async () => {
	if (app.repoDir) void window.api.cdsignFindings(app.repoDir, props.path, props.oid).then((f) => (findings.value = f ?? []))
	const st = await app.run(() => window.api.signingStatus(app.repoDir ?? undefined))
	md.value = st?.signing.md ?? null
	if (!md.value) return
	keyId.value = resolveMdKey(md.value, app.repoDir ?? undefined)?.id ?? ''
	const last = md.value.lastRequire
	order.value = last.order
	steps.value = last.steps.length
		? last.steps.map((s) => ({
				any: s.any,
				rows: s.lines.map((l) => ({
					method: l.method,
					signer: l.signer,
					role: l.attributes.role ?? '',
					userVerified: !!l.attributes.user_verified,
					memberOf: l.attributes.member_of ?? '',
					pubkey: l.attributes.pubkey ?? '',
					more: !!(l.attributes.user_verified || l.attributes.member_of || l.attributes.pubkey),
				})),
			}))
		: [{ any: null, rows: [emptyRow()] }]
})

const keys = computed<MdKeyEntry[]>(() => md.value?.keys ?? [])
const keyItems = computed(() =>
	keys.value.map((k) => ({ value: k.id, label: `${k.label || `${k.method}:${k.signer}`}（${t.value.mdsig.settings.kinds[k.kind]}）` })),
)
const methodItems = [...REQUIRE_METHODS].map((v) => ({ value: v, label: v }))
const hasPattern = computed(() => steps.value.some((s) => s.rows.some((r) => r.signer.includes('*'))))
const orderItems = computed(() => ORDER_MODES.map((v) => ({ value: v, label: e.value.orders[v], disabled: v === 'strict' && hasPattern.value })))

function attributes(r: Row): RequirementAttributes {
	const a: RequirementAttributes = {}
	if (r.role.trim()) a.role = r.role.trim()
	if (r.userVerified) a.user_verified = true
	if (r.memberOf.trim()) a.member_of = r.memberOf.trim()
	if (r.pubkey.trim()) a.pubkey = r.pubkey.trim()
	return a
}

const spec = computed<MdRequire>(() => ({
	order: order.value === 'strict' && hasPattern.value ? 'pending' : order.value,
	steps: steps.value
		.map((s) => ({
			any: s.any,
			lines: s.rows
				.filter((r) => r.signer.trim())
				.map((r) => ({ method: r.method, signer: canonicalSignerInput(r.method, r.signer.trim()), attributes: attributes(r) })),
		}))
		.filter((s) => s.lines.length),
}))
const explanation = computed(() => (requireLineCount(spec.value) ? explainRequire(requireValue(spec.value), lang.value) : null))
const problems = computed(() => (explanation.value ? [...explanation.value.errors, ...explanation.value.unsupported, ...explanation.value.hints] : []))
const valid = computed(() => !!keyId.value && !problems.value.length)

const addStep = () => steps.value.push({ any: null, rows: [emptyRow()] })
const removeStep = (i: number) => steps.value.splice(i, 1)
const addRow = (s: Step) => s.rows.push(emptyRow())
function removeRow(s: Step, i: number) {
	s.rows.splice(i, 1)
	if (!s.rows.length) steps.value.splice(steps.value.indexOf(s), 1)
}
const setAny = (s: Step, on: boolean) => (s.any = on ? Math.max(1, Math.min(s.rows.length, s.any ?? 1)) : null)

function openSettings() {
	emit('close')
	app.openSettings('setup', 'signature')
}

async function write() {
	if (!app.repoDir || !valid.value) return
	busy.value = true
	try {
		const out = await app.run(() =>
			window.api.exportCdsign({
				dir: app.repoDir!,
				path: props.path,
				title: props.title,
				keyId: keyId.value,
				require: toRaw(spec.value),
				oid: props.oid,
			}),
		)
		if (!out) return
		app.notifyExported(e.value.done(out), out)
		emit('done', out)
		emit('close')
	} finally {
		busy.value = false
	}
}

async function copyMessage() {
	await app.copy(e.value.messageText(props.title, DEFAULT_SIGN_PAGE), t.value.mdsig.settings.copied)
}
</script>

<template>
	<UModal :open="true" :title="e.title" :ui="{ content: 'max-w-2xl' }" @update:open="(v) => !v && emit('close')">
		<template #body>
			<div v-if="md" class="cd-form">
				<p v-if="versionLabel" class="cd-note">{{ e.version(versionLabel) }}</p>
				<template v-if="keys.length">
					<UFormField :label="e.key">
						<USelect v-model="keyId" :items="keyItems" class="cd-full" />
					</UFormField>
					<div class="field" role="group" :aria-label="e.require">
						<span class="field-label">{{ e.require }}</span>
						<div class="steps">
							<div v-for="(s, si) in steps" :key="si" class="step">
								<div class="step-head">
									<b>{{ e.step(si + 1) }}</b>
									<UCheckbox :model-value="s.any !== null" :label="e.stepAny" @update:model-value="(v) => setAny(s, !!v)" />
									<UInputNumber v-if="s.any !== null" v-model="s.any" :min="1" :max="9999" size="xs" :aria-label="e.anyCount" class="any" />
									<span v-else class="cd-muted">{{ e.stepAll }}</span>
									<span class="cd-grow" />
									<UButton
										v-if="steps.length > 1"
										icon="i-lucide-x"
										size="xs"
										color="neutral"
										variant="ghost"
										:aria-label="e.removeStep"
										@click="removeStep(si)"
									/>
								</div>
								<div v-for="(r, ri) in s.rows" :key="ri" class="line">
									<div class="row">
										<USelect v-model="r.method" :items="methodItems" size="sm" aria-label="method" class="method" />
										<UInput
											v-model="r.signer"
											size="sm"
											:placeholder="r.method === 'tofu' ? t.mdsig.settings.signerHint.tofu : e.signerPattern"
											aria-label="signer"
											class="signer"
										/>
										<UInput v-model="r.role" size="sm" :placeholder="e.role" :aria-label="e.role" class="role" />
										<UButton
											:icon="r.more ? 'i-lucide-chevron-up' : 'i-lucide-sliders-horizontal'"
											size="xs"
											color="neutral"
											variant="ghost"
											:aria-label="e.attributes"
											:aria-expanded="r.more"
											@click="r.more = !r.more"
										/>
										<UButton
											icon="i-lucide-x"
											size="xs"
											color="neutral"
											variant="ghost"
											:aria-label="e.removeRequire"
											@click="removeRow(s, ri)"
										/>
									</div>
									<div v-if="r.more" class="attrs">
										<UCheckbox v-model="r.userVerified" :label="e.userVerified" />
										<UInput
											v-if="r.method !== 'tofu'"
											v-model="r.memberOf"
											size="sm"
											:placeholder="e.memberOfHint"
											:aria-label="e.memberOf"
										/>
										<UInput v-if="r.method === 'tofu'" v-model="r.pubkey" size="sm" :placeholder="e.pubkeyHint" :aria-label="e.pubkey" />
									</div>
								</div>
								<UButton
									:label="e.addRequire"
									icon="i-lucide-plus"
									size="xs"
									color="neutral"
									variant="outline"
									class="self-start"
									@click="addRow(s)"
								/>
							</div>
							<UButton
								:label="e.addStep"
								icon="i-lucide-list-plus"
								size="xs"
								color="neutral"
								variant="outline"
								class="self-start"
								@click="addStep"
							/>
						</div>
						<p class="field-help">{{ e.requireDesc }}</p>
					</div>
					<UFormField v-if="steps.length > 1 || steps.some((s) => s.any !== null)" :label="e.order" :help="e.orderDesc[order]">
						<USelect v-model="order" :items="orderItems" class="cd-w-small" />
					</UFormField>
					<div v-if="explanation" class="explain">
						<template v-if="problems.length">
							<span class="label bad">{{ e.problems }}</span>
							<span v-for="(m, i) in problems" :key="i" class="bad">{{ m }}</span>
						</template>
						<template v-else>
							<span class="label">{{ e.explain }}</span>
							<pre>{{ explanation.text }}</pre>
						</template>
						<template v-if="explanation.warnings.length">
							<span class="label warn">{{ e.notes }}</span>
							<span v-for="(m, i) in explanation.warnings" :key="`w${i}`" class="warn">{{ m }}</span>
						</template>
					</div>
					<div v-if="hidden.length" class="hidden">
						<span class="label warn">{{ e.hidden(hidden.length) }}</span>
						<span class="cd-muted">{{ e.hiddenNote }}</span>
						<ul>
							<li v-for="(f, i) in hidden" :key="i">
								<span class="kind">{{ t.mdsig.pane.findings.kinds[f.kind] }}</span>
								<span class="text">{{ f.text }}</span>
								<span class="where">{{ t.mdsig.pane.line(f.line) }}</span>
							</li>
						</ul>
					</div>
					<p v-if="hasImages" class="cd-note">{{ e.images }}</p>
				</template>
				<div v-else class="none">
					<p class="cd-muted">{{ e.noKeys }}</p>
					<UButton :label="e.openSettings" size="sm" color="neutral" variant="outline" @click="openSettings" />
				</div>
			</div>
		</template>
		<template #footer>
			<div class="cd-modal-foot">
				<UButton :label="e.message" icon="i-lucide-copy" color="neutral" variant="ghost" @click="copyMessage" />
				<span class="cd-grow" />
				<UButton :label="t.common.cancel" color="neutral" variant="outline" @click="emit('close')" />
				<UButton :label="e.write" icon="i-lucide-signature" :loading="busy" :disabled="!valid" @click="write" />
			</div>
		</template>
	</UModal>
</template>

<style scoped>
.field {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.field-label {
	font-size: var(--text-sm, 14px);
	font-weight: 500;
	color: var(--ui-text);
}

.field-help {
	margin: 0;
	font-size: var(--text-sm, 14px);
	color: var(--ui-text-muted);
}

.steps {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.step {
	display: flex;
	flex-direction: column;
	gap: 6px;
	padding: 8px 10px;
	border: 1px solid var(--ui-border);
	border-radius: var(--cd-radius-md, 6px);
}

.step-head {
	display: flex;
	align-items: center;
	gap: 12px;
	font-size: var(--cd-fs-sm, 12px);
}

.any {
	width: 96px;
}

.line {
	display: flex;
	flex-direction: column;
	gap: 4px;
}

.row {
	display: grid;
	grid-template-columns: 110px minmax(0, 1fr) 110px auto auto;
	gap: 6px;
	align-items: center;
}

.attrs {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin-left: 116px;
}

.explain {
	display: flex;
	flex-direction: column;
	gap: 2px;
	font-size: var(--cd-fs-sm, 12px);

	pre {
		margin: 0;
		white-space: pre-wrap;
		font-family: inherit;
		color: var(--ui-text-muted);
	}
}

.label {
	font-weight: 600;
}

.bad {
	color: var(--ui-error);
}

.warn {
	color: var(--ui-warning);
}

.hidden {
	display: flex;
	flex-direction: column;
	gap: 4px;
	font-size: var(--cd-fs-sm, 12px);

	ul {
		max-height: 160px;
		overflow: auto;
		margin: 0;
		padding: 6px 8px;
		border: 1px solid var(--ui-border);
		border-radius: var(--cd-radius-md, 6px);
		list-style: none;
	}

	li {
		display: flex;
		gap: 8px;
		align-items: baseline;
	}

	.kind {
		flex: none;
		color: var(--ui-text-muted);
	}

	.text {
		flex: 1;
		min-width: 0;
		font-family: var(--cd-mono, ui-monospace, monospace);
		overflow-wrap: anywhere;
	}

	.where {
		flex: none;
		color: var(--ui-text-muted);
	}
}

.none {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 8px;
}
</style>
