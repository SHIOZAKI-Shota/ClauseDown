<script setup lang="ts">
defineProps<{ title: string; closeLabel: string }>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
	<aside class="sheet" :aria-label="title">
		<div class="head">
			<div class="lead">
				<span class="title">{{ title }}</span>
				<slot name="head" />
			</div>
			<UButton icon="i-lucide-x" size="xs" square color="neutral" variant="ghost" :aria-label="closeLabel" @click="emit('close')" />
		</div>
		<slot />
	</aside>
</template>

<style scoped>
.sheet {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	z-index: 6;
	display: flex;
	flex-direction: column;
	max-height: min(60%, 520px);
	border-top: 1px solid var(--ui-border);
	background: var(--ui-bg);
	box-shadow: 0 -10px 30px rgb(0 0 0 / 0.08);
}

.head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	height: 36px;
	flex: none;
	padding: 0 8px 0 16px;
	border-bottom: 1px solid var(--ui-border);
}

.lead {
	display: flex;
	align-items: center;
	gap: 14px;
}

.title {
	font-size: 13px;
	font-weight: 600;
}
</style>
