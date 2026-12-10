import type { Ref } from 'vue'
import type { EditorIssue } from '~/utils/legal-editor'
import type { EditorRef } from './editor-ref'
import { useStoredRef } from './useStoredRef'

export type IssueKind = 'error' | 'warning'

export function useIssueNav(o: { editor: EditorRef; text: Ref<string>; skip: (d: EditorIssue) => boolean }) {
	const allIssues = shallowRef<EditorIssue[]>([])
	const issueList = computed({
		get: () => allIssues.value.filter((d) => !o.skip(d)),
		set: (l: EditorIssue[]) => (allIssues.value = l),
	})
	const issues = computed(() => {
		const errors = issueList.value.filter((i) => i.severity === 'error').length
		return { errors, warnings: issueList.value.length - errors }
	})
	const issuesOpen = useStoredRef('clausedown.issues.open', false)
	const issueFilter = ref<'all' | IssueKind>('all')
	const activeIssue = ref<number | null>(null)
	const issueNote = ref<{ kind: IssueKind; text: string } | null>(null)
	let timer: ReturnType<typeof setTimeout> | undefined
	function noteIssue(it: EditorIssue | null | undefined) {
		clearTimeout(timer)
		activeIssue.value = it?.from ?? null
		issueNote.value = it ? { kind: it.severity, text: it.message } : null
		if (it) timer = setTimeout(() => (issueNote.value = null), 10_000)
	}
	function goMatch(match: (d: EditorIssue) => boolean, dir: 1 | -1) {
		noteIssue(o.editor.value?.nextIssue(match, dir))
	}
	const goIssue = (kind: IssueKind, dir: 1 | -1) => goMatch((d) => d.severity === kind && !o.skip(d), dir)
	function pickIssue(it: EditorIssue) {
		o.editor.value?.selectIssue(it)
		noteIssue(it)
	}
	function toggleIssues(kind: 'all' | IssueKind) {
		if (issuesOpen.value && issueFilter.value === kind) issuesOpen.value = false
		else {
			issueFilter.value = kind
			issuesOpen.value = true
		}
	}
	watch(o.text, () => (issueNote.value = null))
	onBeforeUnmount(() => clearTimeout(timer))
	return { issueList, issues, issuesOpen, issueFilter, activeIssue, issueNote, goIssue, goMatch, pickIssue, toggleIssues }
}
