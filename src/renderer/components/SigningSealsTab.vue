<script setup lang="ts">
import { useConfirm } from '~/composables/useConfirm'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useSealThumbs } from '~/composables/useSealThumbs'

const app = useApp()
const t = useT()
const ask = useConfirm()
const s = computed(() => t.value.signing)

const { seals, urls: sealUrls, load: loadSeals } = useSealThumbs(() => app.run(() => window.api.listSeals()))
const sealOpen = ref(false)
onMounted(loadSeals)
async function removeSeal(id: string) {
	if (!(await ask({ title: s.value.seals.confirmRemove, confirmLabel: t.value.common.delete, color: 'error' }))) return
	await app.run(() => window.api.deleteSeal(id))
	await loadSeals()
}
</script>

<template>
	<p class="cd-muted note">{{ s.seals.desc }}</p>
	<div class="seals">
		<figure v-for="seal in seals" :key="seal.id" class="seal">
			<img v-if="sealUrls[seal.id]" :src="sealUrls[seal.id]" :alt="seal.label" />
			<figcaption>
				<span>{{ seal.label || s.seals.kinds[seal.kind] }}</span>
				<UButton icon="i-lucide-trash-2" size="xs" color="error" variant="ghost" :aria-label="s.seals.remove" @click="removeSeal(seal.id)" />
			</figcaption>
		</figure>
		<span v-if="!seals.length" class="cd-muted">{{ s.seals.empty }}</span>
	</div>
	<UButton :label="s.seals.create" size="sm" color="neutral" variant="outline" icon="i-lucide-stamp" class="self-start" @click="sealOpen = true" />
	<SealModal v-model:open="sealOpen" library @saved="loadSeals" />
</template>

<style scoped>
.note {
	font-size: 12px;
	margin: 4px 0 8px;
}

.seals {
	display: flex;
	flex-wrap: wrap;
	gap: 12px;
	margin: 4px 0 12px;
}

.seal {
	margin: 0;
	width: 112px;
	border: 1px solid var(--ui-border);
	border-radius: 6px;
	padding: 8px;

	img {
		display: block;
		width: 100%;
		height: 72px;
		object-fit: contain;
	}

	figcaption {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 12px;
		margin-top: 4px;
	}
}
</style>
