<script setup lang="ts">
import { useT } from '~/composables/useT'
import type { IssueKind } from '~/composables/useIssueNav'
import { MD_SIG_COLOR, MD_SIG_ICON } from '~/utils/sig-icons'

defineProps<{
	issues: { errors: number; warnings: number }
	open: boolean
	filter: 'all' | IssueKind
	disabled: boolean
	sig: { state: keyof typeof MD_SIG_ICON; count: number; open: boolean } | null
}>()
const emit = defineEmits<{ toggle: [kind: IssueKind]; go: [kind: IssueKind, dir: 1 | -1]; toggleSig: [] }>()
const t = useT()
const ISSUE_KINDS = [
	{ kind: 'error', count: 'errors', icon: 'i-lucide-circle-x', color: 'error' },
	{ kind: 'warning', count: 'warnings', icon: 'i-lucide-triangle-alert', color: 'warning' },
] as const
</script>

<template>
	<div class="issue-pills">
		<RenderScope>
			<div v-for="k in ISSUE_KINDS" :key="k.kind" class="pill" data-guide="proofread">
				<UTooltip :text="t.editor.status.issueList(k.kind, keys('Ctrl+Shift+M'))">
					<UButton
						:icon="k.icon"
						:label="String(issues[k.count])"
						size="xs"
						variant="soft"
						:color="issues[k.count] ? k.color : 'neutral'"
						class="seg first count"
						:class="{ on: open && filter === k.kind }"
						:disabled="disabled"
						:aria-label="t.editor.status.issueListAria(k.kind)"
						@click="emit('toggle', k.kind)"
					/>
				</UTooltip>
				<UButton
					icon="i-lucide-chevron-up"
					size="xs"
					variant="soft"
					:color="issues[k.count] ? k.color : 'neutral'"
					class="seg mid"
					:disabled="disabled || !issues[k.count]"
					:aria-label="t.editor.status.prevIssue(k.kind)"
					:title="t.editor.status.prevIssue(k.kind)"
					@click="emit('go', k.kind, -1)"
				/>
				<UButton
					icon="i-lucide-chevron-down"
					size="xs"
					variant="soft"
					:color="issues[k.count] ? k.color : 'neutral'"
					class="seg last"
					:disabled="disabled || !issues[k.count]"
					:aria-label="t.editor.status.nextIssue(k.kind)"
					:title="t.editor.status.nextIssue(k.kind)"
					@click="emit('go', k.kind, 1)"
				/>
			</div>
			<UTooltip v-if="sig" :text="t.mdsig.status.button">
				<UButton
					:icon="MD_SIG_ICON[sig.state]"
					:label="String(sig.count)"
					size="xs"
					variant="soft"
					:color="MD_SIG_COLOR[sig.state]"
					class="count sig"
					:class="{ on: sig.open, spin: sig.state === 'busy' }"
					:disabled="disabled"
					:aria-label="t.mdsig.status.aria(sig.count)"
					@click="emit('toggleSig')"
				/>
			</UTooltip>
		</RenderScope>
	</div>
</template>

<style scoped>
.issue-pills {
	display: inline-flex;
	gap: 6px;
}

.pill {
	display: inline-flex;
	align-items: stretch;
}

.seg {
	height: 20px;
	border-radius: 0;
}

.seg.first {
	border-radius: 999px 0 0 999px;
}

.seg.mid,
.seg.last {
	margin-left: 1px;
	padding-left: 4px;
	padding-right: 4px;
}

.seg.last {
	border-radius: 0 999px 999px 0;
	padding-right: 6px;
}

.seg.count {
	min-width: 46px;
	font-variant-numeric: tabular-nums;
}

.seg.count.on {
	box-shadow: inset 0 0 0 1px currentColor;
}

.sig {
	height: 20px;
	min-width: 46px;
	border-radius: 999px;
	font-variant-numeric: tabular-nums;
}

.sig.on {
	box-shadow: inset 0 0 0 1px currentColor;
}

.sig.spin :deep(.iconify) {
	animation: cd-spin 1s linear infinite;
}
</style>
