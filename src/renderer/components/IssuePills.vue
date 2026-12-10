<script setup lang="ts">
import { useT } from '~/composables/useT'
import type { IssueKind } from '~/composables/useIssueNav'
import { MD_SIG_COLOR, MD_SIG_ICON } from '~/utils/sig-icons'

const props = defineProps<{
	issues: { errors: number; warnings: number }
	open: boolean
	filter: 'all' | IssueKind
	disabled: boolean
	sig: { state: keyof typeof MD_SIG_ICON; count: number; open: boolean } | null
	norms: { count: number; open: boolean } | null
}>()
const emit = defineEmits<{
	toggle: [kind: IssueKind]
	go: [kind: IssueKind, dir: 1 | -1]
	toggleSig: []
	toggleNorms: []
	goNorms: [dir: 1 | -1]
}>()
const t = useT()
const ISSUE_KINDS = [
	{ kind: 'error', count: 'errors', icon: 'i-lucide-circle-x', color: 'error' },
	{ kind: 'warning', count: 'warnings', icon: 'i-lucide-triangle-alert', color: 'warning' },
] as const
interface Pill {
	key: string
	icon: string
	count: number
	color: 'error' | 'warning'
	on: boolean
	tip: string
	aria: string
	prev: string
	next: string
	guide?: string
	toggle: () => void
	go: (dir: 1 | -1) => void
}
const pills = computed(() => {
	const s = t.value.editor.status
	const n = t.value.editor.norms
	const out: Pill[] = ISSUE_KINDS.map((k) => ({
		key: k.kind,
		icon: k.icon,
		count: props.issues[k.count],
		color: k.color,
		on: props.open && props.filter === k.kind,
		tip: s.issueList(k.kind, keys('Ctrl+Shift+M')),
		aria: s.issueListAria(k.kind),
		prev: s.prevIssue(k.kind),
		next: s.nextIssue(k.kind),
		guide: 'proofread',
		toggle: () => emit('toggle', k.kind),
		go: (dir: 1 | -1) => emit('go', k.kind, dir),
	}))
	if (props.norms) {
		out.push({
			key: 'norms',
			icon: 'i-lucide-scale',
			count: props.norms.count,
			color: 'error',
			on: props.norms.open,
			tip: n.title,
			aria: n.pill(props.norms.count),
			prev: n.prev,
			next: n.next,
			toggle: () => emit('toggleNorms'),
			go: (dir) => emit('goNorms', dir),
		})
	}
	return out
})
</script>

<template>
	<div class="issue-pills">
		<RenderScope>
			<div v-for="k in pills" :key="k.key" class="pill" :data-guide="k.guide">
				<UTooltip :text="k.tip">
					<UButton
						:icon="k.icon"
						:label="String(k.count)"
						size="xs"
						variant="soft"
						:color="k.count ? k.color : 'neutral'"
						class="seg first count"
						:class="{ on: k.on }"
						:disabled="disabled"
						:aria-label="k.aria"
						@click="k.toggle()"
					/>
				</UTooltip>
				<UButton
					icon="i-lucide-chevron-up"
					size="xs"
					variant="soft"
					:color="k.count ? k.color : 'neutral'"
					class="seg mid"
					:disabled="disabled || !k.count"
					:aria-label="k.prev"
					:title="k.prev"
					@click="k.go(-1)"
				/>
				<UButton
					icon="i-lucide-chevron-down"
					size="xs"
					variant="soft"
					:color="k.count ? k.color : 'neutral'"
					class="seg last"
					:disabled="disabled || !k.count"
					:aria-label="k.next"
					:title="k.next"
					@click="k.go(1)"
				/>
			</div>
			<UTooltip v-if="sig" :text="t.mdsig.status.button">
				<UButton
					:icon="MD_SIG_ICON[sig.state]"
					:label="String(sig.count)"
					size="xs"
					variant="soft"
					:color="MD_SIG_COLOR[sig.state]"
					class="sig"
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

	&.first {
		border-radius: 999px 0 0 999px;
	}

	&.mid,
	&.last {
		margin-left: 1px;
		padding-left: 4px;
		padding-right: 4px;
	}

	&.last {
		border-radius: 0 999px 999px 0;
		padding-right: 6px;
	}

	&.count {
		min-width: 46px;
		font-variant-numeric: tabular-nums;

		&.on {
			box-shadow: inset 0 0 0 1px currentColor;
		}
	}
}

.sig {
	height: 20px;
	min-width: 46px;
	border-radius: 999px;
	font-variant-numeric: tabular-nums;

	&.on {
		box-shadow: inset 0 0 0 1px currentColor;
	}

	&.spin :deep(.iconify) {
		animation: cd-spin 1s linear infinite;
	}
}
</style>
