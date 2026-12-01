<script setup lang="ts">
import { KIND_COLORS, type EventKind } from '@shared/schedule'

defineProps<{ kind: EventKind }>()
</script>

<template>
	<span class="cd-kind" :style="{ '--k': KIND_COLORS[kind.color] }">{{ kind.label }}</span>
</template>
