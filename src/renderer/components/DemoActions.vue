<script setup lang="ts">
import { useConfirm } from '~/composables/useConfirm'
import { PROJECT } from '@shared/about'
import { useT } from '~/composables/useT'

const t = useT()
const ask = useConfirm()

async function reset() {
	if (!(await ask({ title: t.value.demo.resetTitle, description: t.value.demo.resetDesc, confirmLabel: t.value.demo.reset, color: 'error' }))) return
	if (!__CD_DEMO__) return
	const { resetDemo } = await import('~/demo/api')
	resetDemo()
	location.reload()
}
</script>

<template>
	<div class="demo-actions">
		<UTooltip :text="t.demo.badgeTooltip">
			<UBadge :label="t.demo.badge" color="primary" variant="subtle" size="sm" />
		</UTooltip>
		<UButton :label="t.demo.reset" icon="i-lucide-rotate-ccw" size="xs" color="neutral" variant="ghost" data-guide="reset" @click="reset" />
		<UButton :label="t.demo.getApp" icon="i-lucide-download" size="xs" :to="`${PROJECT.repo}/releases/latest`" target="_blank" data-guide="get" />
	</div>
</template>

<style scoped>
.demo-actions {
	-webkit-app-region: no-drag;
	display: flex;
	align-items: center;
	gap: 6px;
}
</style>
