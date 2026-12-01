<script setup lang="ts">
import { useConfirm } from '~/composables/useConfirm'
import type { SegmentItem } from '~/components/SegmentSwitch.vue'
import type { DeepPartial, SigningStatus } from '@shared/api'
import type { CommitSignMode, KeyStorage, SigningSettings } from '@shared/signing'
import { FORGE_LABEL } from '@shared/forge'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'

const props = defineProps<{ patch: (p: DeepPartial<SigningSettings>) => Promise<void>; refresh: () => Promise<void> }>()
const status = defineModel<SigningStatus>('status', { required: true })
const app = useApp()
const t = useT()
const ask = useConfirm()
const s = computed(() => t.value.signing)
const cfg = computed(() => status.value.signing)
const patch = props.patch
const refresh = props.refresh
const manual = ref<Record<string, string>>({})
const busy = ref(false)

const modeItems = computed<SegmentItem<CommitSignMode>[]>(() =>
	(['off', 'app', 'external'] as const).map((value) => ({ value, label: s.value.commit.modes[value] })),
)

const keyStorage = computed<KeyStorage>(() => cfg.value?.commit.key?.storage ?? 'app')
const storage = ref<KeyStorage>('app')
watch(
	() => [status.value?.chip, cfg.value?.commit.key?.storage] as const,
	([chip, current]) => (storage.value = current ?? (chip ? 'chip' : 'app')),
	{ immediate: true },
)
const storageItems = computed<SegmentItem<KeyStorage>[]>(() => [
	{ value: 'chip', ...s.value.commit.storageOptions.chip },
	{ value: 'app', ...s.value.commit.storageOptions.app },
])

async function createKey() {
	if (
		cfg.value?.commit.key &&
		!(await ask({ title: s.value.commit.recreate, description: s.value.commit.confirmRecreate, confirmLabel: s.value.commit.recreate, color: 'error' }))
	)
		return
	const next = await app.run(() => window.api.generateSigningKey(status.value?.chip ? storage.value : 'app'), undefined, { flag: busy })
	if (next) status.value = next
}
async function removeKey() {
	if (!(await ask({ title: s.value.commit.confirmRemove, confirmLabel: t.value.common.delete, color: 'error' }))) return
	const next = await app.run(() => window.api.deleteSigningKey())
	if (next) status.value = next
}
async function copyPublic() {
	if (!cfg.value?.commit.key) return
	await app.copy(cfg.value.commit.key.publicKey, s.value.commit.copied)
}
async function register(base: string) {
	const r = await app.run(() => window.api.registerSigningKey(base))
	if (!r) return
	if (r.ok) {
		delete manual.value[base]
		await refresh()
	} else if (r.manualUrl) manual.value = { ...manual.value, [base]: r.manualUrl }
}
const openManual = (url: string) => window.api.openExternal(url)
async function testExternal() {
	await app.run(() => window.api.testExternalSigning(app.repoDir ?? undefined), s.value.commit.testOk)
}
async function publishKey() {
	if (!app.repoDir) return
	await app.run(() => window.api.publishSigningKey(app.repoDir!), s.value.approvals.published)
}
const registeredAt = (base: string) => cfg.value?.commit.registered[base]?.at?.slice(0, 10)
</script>

<template>
	<h3 class="cd-subhead">{{ s.commit.heading }}</h3>
	<SettingRow :label="s.commit.mode" :description="s.commit.modeDesc">
		<SegmentSwitch :model-value="cfg.commit.mode" :items="modeItems" @update:model-value="(v) => v && patch({ commit: { mode: v } })" />
	</SettingRow>
	<template v-if="cfg.commit.mode === 'app'">
		<SettingRow
			v-if="status?.chip"
			:label="s.commit.storage"
			:description="cfg.commit.key && storage !== keyStorage ? s.commit.storageChange : s.commit.storageDesc"
		>
			<SegmentSwitch v-model="storage" :items="storageItems" />
		</SettingRow>
		<SettingRow :label="s.commit.key" :description="keyStorage === 'chip' ? s.commit.keyDescChip : s.commit.keyDesc">
			<UBadge v-if="cfg.commit.key" :label="s.commit.storages[keyStorage]" color="neutral" variant="subtle" />
			<code v-if="cfg.commit.key" class="fp">{{ cfg.commit.key.fingerprint }}</code>
			<span v-else class="cd-muted">{{ s.commit.noKey }}</span>
			<UButton v-if="cfg.commit.key" :label="s.commit.copyPublic" size="sm" color="neutral" variant="outline" icon="i-lucide-copy" @click="copyPublic" />
			<UButton
				:label="cfg.commit.key ? s.commit.recreate : s.commit.create"
				size="sm"
				:loading="busy"
				:variant="cfg.commit.key ? 'ghost' : 'solid'"
				:color="cfg.commit.key ? 'neutral' : 'primary'"
				@click="createKey"
			/>
			<UButton v-if="cfg.commit.key" :label="s.commit.remove" size="sm" color="error" variant="ghost" @click="removeKey" />
		</SettingRow>
		<template v-if="cfg.commit.key">
			<SettingRow
				v-for="acc in app.accounts.filter((a) => a.login)"
				:key="acc.base"
				:label="s.commit.register(FORGE_LABEL[acc.kind], acc.login ?? '')"
				:description="manual[acc.base] ? s.commit.manual : s.commit.registerDesc"
			>
				<span v-if="registeredAt(acc.base)" class="cd-muted">{{ s.commit.registered(registeredAt(acc.base)!) }}</span>
				<template v-if="manual[acc.base]">
					<UButton :label="s.commit.copyPublic" size="sm" color="neutral" variant="outline" icon="i-lucide-copy" @click="copyPublic" />
					<UButton
						:label="s.commit.openPage"
						size="sm"
						color="neutral"
						variant="outline"
						icon="i-lucide-external-link"
						@click="openManual(manual[acc.base])"
					/>
				</template>
				<UButton
					v-else-if="!registeredAt(acc.base)"
					:label="s.commit.registerButton"
					size="sm"
					color="neutral"
					variant="outline"
					@click="register(acc.base)"
				/>
			</SettingRow>
		</template>
	</template>
	<SettingRow v-if="cfg.commit.mode === 'external'" :label="s.commit.external" :description="s.commit.externalDesc">
		<code v-if="status?.external" class="fp">{{ status.external.format }} · {{ status.external.key }}</code>
		<span v-else class="cd-muted">{{ s.commit.externalNone }}</span>
		<UButton :label="s.commit.test" size="sm" color="neutral" variant="outline" @click="testExternal" />
	</SettingRow>
	<SettingRow v-if="cfg.commit.mode !== 'off'" :label="s.commit.localMerge" :description="s.commit.localMergeDesc">
		<USwitch :model-value="cfg.commit.localMerge" @update:model-value="(v: boolean) => patch({ commit: { localMerge: v } })" />
	</SettingRow>

	<h3 class="cd-subhead">{{ s.approvals.heading }}</h3>
	<SettingRow :label="s.approvals.sign" :description="cfg.commit.key ? s.approvals.signDesc : s.approvals.needKey">
		<USwitch :model-value="cfg.approvals.sign" :disabled="!cfg.commit.key" @update:model-value="(v: boolean) => patch({ approvals: { sign: v } })" />
	</SettingRow>
	<SettingRow v-if="cfg.commit.key && app.repoDir" :label="s.approvals.publish" :description="s.approvals.publishDesc">
		<UButton :label="s.approvals.publishButton" size="sm" color="neutral" variant="outline" @click="publishKey" />
	</SettingRow>
</template>

<style scoped>
.cd-subhead {
	margin: 20px 0 4px;
	font-size: 13px;
	font-weight: 600;
	color: var(--ui-text-muted);
}
.cd-subhead:first-child {
	margin-top: 0;
}
.fp {
	font-size: 12px;
	word-break: break-all;
}
</style>
