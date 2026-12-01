<script setup lang="ts">
import type { Occurrence } from '@shared/schedule'
import { useT } from '~/composables/useT'

defineProps<{ o: Occurrence }>()
const t = useT()
</script>

<template>
	<UBadge v-if="o.overdue" :label="t.schedule.overdue" color="error" variant="subtle" size="sm" />
	<UBadge v-else-if="o.done" :label="t.schedule.done" color="success" variant="subtle" size="sm" />
</template>
