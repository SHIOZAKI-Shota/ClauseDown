<script setup lang="ts">
import type { Occurrence } from '@shared/schedule'
import { useT } from '~/composables/useT'

defineProps<{ o: Occurrence }>()
const emit = defineEmits<{ toggle: [] }>()
const t = useT()
</script>

<template>
	<UButton
		:label="o.done ? t.schedule.undoDone : t.schedule.markDone"
		:icon="o.done ? 'i-lucide-undo-2' : 'i-lucide-check'"
		size="sm"
		:color="o.done ? 'neutral' : 'primary'"
		:variant="o.done ? 'outline' : 'solid'"
		@click="emit('toggle')"
	/>
</template>
