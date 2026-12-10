<script setup lang="ts">
import { useVerticalResize } from '~/composables/useVerticalResize'
import { vLiveStyle } from '~/utils/live-style'

const props = defineProps<{ storageKey: string; initial: number; title: string; closeLabel: string; resizeLabel: string; embedded?: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { height, dragging, down, move, up, reset } = useVerticalResize(props.storageKey, props.initial, { min: 80, max: () => 600, grow: 'up' })
</script>

<template>
	<section class="dock" :class="{ embedded }" v-live-style="() => (embedded ? undefined : { height: `${height}px` })">
		<div
			v-if="!embedded"
			class="grip"
			:class="{ dragging }"
			role="separator"
			aria-orientation="horizontal"
			:aria-label="resizeLabel"
			@pointerdown="down"
			@pointermove="move"
			@pointerup="up"
			@pointercancel="up"
			@dblclick="reset"
		/>
		<div class="cd-pane-bar">
			<span class="cd-pane-title">{{ title }}</span>
			<slot name="bar" />
			<UTooltip v-if="!embedded" :text="closeLabel">
				<UButton icon="i-lucide-panel-bottom-close" size="xs" square color="neutral" variant="ghost" :aria-label="closeLabel" @click="emit('close')" />
			</UTooltip>
		</div>
		<slot />
	</section>
</template>

<style scoped>
.dock {
	position: relative;
	display: flex;
	flex-direction: column;
	flex-shrink: 0;
	min-height: 0;
	border-top: 1px solid var(--ui-border);
	background: var(--cd-sidebar);

	&.embedded {
		max-height: 340px;
		border-top: 0;
	}
}

.grip {
	position: absolute;
	top: -3px;
	left: 0;
	right: 0;
	height: 6px;
	z-index: 2;
	cursor: row-resize;

	&:hover,
	&.dragging {
		background: color-mix(in oklab, var(--ui-color-primary-500) 40%, transparent);
	}
}
</style>
