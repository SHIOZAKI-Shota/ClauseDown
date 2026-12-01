<script setup lang="ts">
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useZoom } from '~/composables/useZoom'
import { PREVIEW_ZOOM_RANGE } from '@shared/prefs'

const app = useApp()
const t = useT()
const { setPreviewZoom } = useZoom()
const Z = PREVIEW_ZOOM_RANGE
</script>

<template>
	<div class="zoom" data-guide="zoom">
		<USlider
			:model-value="app.prefs.previewZoom"
			:min="Z.min"
			:max="Z.max"
			:step="Z.step"
			size="xs"
			class="zoom-slider"
			:aria-label="t.editor.panes.zoom"
			@update:model-value="setPreviewZoom"
		/>
		<UInputNumber
			:model-value="app.prefs.previewZoom"
			:min="Z.min"
			:max="Z.max"
			:step="1"
			size="xs"
			class="zoom-input"
			:aria-label="t.editor.panes.zoomPercent"
			@update:model-value="setPreviewZoom"
		/>
		<span class="zoom-unit">%</span>
		<UTooltip :text="t.editor.panes.zoomLink">
			<UButton
				:icon="app.prefs.zoomLinked ? 'i-lucide-link' : 'i-lucide-unlink'"
				size="xs"
				:color="app.prefs.zoomLinked ? 'primary' : 'neutral'"
				:variant="app.prefs.zoomLinked ? 'soft' : 'ghost'"
				:aria-label="t.editor.panes.zoomLink"
				:aria-pressed="app.prefs.zoomLinked"
				@click="app.setPrefsLive({ zoomLinked: !app.prefs.zoomLinked })"
			/>
		</UTooltip>
	</div>
</template>

<style scoped>
.zoom {
	display: flex;
	align-items: center;
	gap: 6px;
	margin-left: auto;
	margin-right: 6px;
}

.zoom-slider {
	width: 96px;
}

.zoom-input {
	width: 84px;
}

@container preview (max-width: 560px) {
	.zoom-slider {
		display: none;
	}
}

.zoom-unit {
	font-size: 12px;
	color: var(--ui-text-muted);
}
</style>
