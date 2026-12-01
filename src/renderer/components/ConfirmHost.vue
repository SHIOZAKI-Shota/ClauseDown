<script setup lang="ts">
import { useConfirmHost } from '~/composables/useConfirm'

const { current, open, busy, confirm } = useConfirmHost()
</script>

<template>
	<ConfirmModal
		v-if="current"
		v-model:open="open"
		:title="current.title"
		:description="current.description"
		:confirm-label="current.confirmLabel"
		:cancel-label="current.cancelLabel"
		:color="current.color"
		:loading="busy"
		@confirm="confirm"
	>
		<template v-if="current.body || current.note" #default>
			<p v-if="current.body" class="cd-confirm-body">{{ current.body }}</p>
			<p v-if="current.note" class="cd-confirm-body cd-muted">{{ current.note }}</p>
		</template>
	</ConfirmModal>
</template>

<style scoped>
.cd-confirm-body {
	margin: 0 0 8px;
	font-size: 13px;
	line-height: 1.7;
}
</style>
