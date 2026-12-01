<script setup lang="ts">
import type { CommitInfo } from '@shared/api'
import { firstLine, shortOid } from '~/utils/format'
import { useT } from '~/composables/useT'
import { NO_VERSION } from '~/composables/useIssues'

const props = defineProps<{ kind: 'link' | 'close' | null; n: number; versions: CommitInfo[] }>()
const oid = defineModel<string>('oid', { required: true })
const emit = defineEmits<{ close: []; confirm: [] }>()
const t = useT()
const versionItems = computed(() => [
	...(props.kind === 'close' ? [{ label: t.value.issues.noVersion, value: NO_VERSION }] : []),
	...props.versions.map((c) => ({ label: `${shortOid(c.oid)}　${firstLine(c.message)}`, value: c.oid })),
])
</script>

<template>
	<UModal
		:open="!!kind"
		:title="kind === 'close' ? t.issues.closeTitle(n) : t.issues.linkTitle(n)"
		:description="kind === 'close' ? t.issues.closeDesc : t.issues.linkDesc"
		@update:open="(v) => !v && emit('close')"
	>
		<template #body>
			<USelect v-model="oid" :items="versionItems" class="w-full" />
		</template>
		<template #footer>
			<div class="cd-modal-foot">
				<UButton :label="t.common.cancel" color="neutral" variant="outline" @click="emit('close')" />
				<UButton :label="kind === 'close' ? t.issues.close : t.issues.link" :disabled="kind === 'link' && !oid" @click="emit('confirm')" />
			</div>
		</template>
	</UModal>
</template>
