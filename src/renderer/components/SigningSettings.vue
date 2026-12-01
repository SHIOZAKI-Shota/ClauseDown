<script setup lang="ts">
import type { DeepPartial, MynaStatus, SigningStatus } from '@shared/api'
import type { SigningSettings } from '@shared/signing'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useStoredRef } from '~/composables/useStoredRef'

const app = useApp()
const t = useT()
const s = computed(() => t.value.signing)

const status = ref<SigningStatus | null>(null)
const myna = ref<MynaStatus | null>(null)

async function refresh() {
	status.value = (await app.run(() => window.api.signingStatus(app.repoDir ?? undefined))) ?? null
	if (status.value?.signing.pdf.certs.some((c) => c.kind === 'myna')) myna.value = (await app.run(() => window.api.mynaStatus())) ?? null
}
onMounted(refresh)

const cfg = computed(() => status.value?.signing)
type SignTab = 'versions' | 'pdf' | 'markdown' | 'seals'
const cdsign = computed(() => app.experiment('cdsign'))
const mdCfg = computed(() => cfg.value?.md)
const mdAppKey = computed(() => !!cfg.value?.commit.key && cfg.value.commit.key.storage !== 'chip')
const storedTab = useStoredRef<SignTab>('clausedown.signing.tab', 'versions')
const tab = computed<SignTab>({
	get: () => (storedTab.value === 'markdown' && !cdsign.value ? 'versions' : storedTab.value),
	set: (v) => (storedTab.value = v),
})
const tabItems = computed(() => [
	{ value: 'versions', label: s.value.tabs.versions },
	{ value: 'pdf', label: s.value.tabs.pdf },
	...(cdsign.value ? [{ value: 'markdown', label: s.value.tabs.markdown }] : []),
	{ value: 'seals', label: s.value.tabs.seals },
])
async function patch(p: DeepPartial<SigningSettings>) {
	const next = await app.run(() => window.api.setSigningPrefs(p))
	if (next && status.value) status.value = { ...status.value, signing: next }
}
</script>

<template>
	<div v-if="status" class="signing">
		<UTabs v-model="tab" :items="tabItems" :content="false" size="sm" variant="link" class="tabs" />
		<SigningVersionsTab v-if="tab === 'versions'" v-model:status="status" :patch="patch" :refresh="refresh" />
		<SigningPdfTab v-else-if="tab === 'pdf'" v-model:status="status" v-model:myna="myna" :patch="patch" :refresh="refresh" />
		<MdSigningSettings v-else-if="tab === 'markdown' && cdsign && mdCfg" :md="mdCfg" :app-key="mdAppKey" @changed="refresh" />
		<SigningSealsTab v-else />
	</div>
</template>

<style scoped>
.signing {
	display: flex;
	flex-direction: column;
}

.tabs {
	margin-bottom: 12px;
}
</style>
