import type { Ref } from 'vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { articleTitle, type LegalDoc } from '@shared/legal-parser'
import type { backRefs } from '@shared/doc-view'
import { useApp } from '~/stores/app'
import type { EditorRef } from './editor-ref'
import { useT } from './useT'

export function useEditorContextMenu(o: {
	editor: EditorRef
	doc: Ref<LegalDoc>
	backs: Ref<ReturnType<typeof backRefs>>
	cursorLine: Ref<number>
	path: string
	addFormat: () => void
	addPageBreak: () => void
}) {
	const app = useApp()
	const t = useT()
	const selEmpty = ref(true)
	function onEditorMenu() {
		selEmpty.value = o.editor.value?.selectionInfo().empty ?? true
	}
	async function editCommand(cmd: 'cut' | 'copy' | 'paste') {
		o.editor.value?.focus()
		await nextTick()
		await window.api.editCommand(cmd)
	}
	const articleLineAt = (withDeleted: boolean) => {
		let line = -1
		for (const ch of o.doc.value.chapters)
			for (const a of ch.articles) if ((withDeleted || !a.deleted) && a.line >= 0 && a.line <= o.cursorLine.value) line = a.line
		return line
	}
	const refLine = computed(() => articleLineAt(true))
	const hereLine = computed(() => articleLineAt(false))
	const backRefItem = computed<DropdownMenuItem>(() => {
		const list = o.backs.value.get(refLine.value) ?? []
		return list.length
			? {
					label: t.value.editor.context.backRefs(list.length),
					icon: 'i-lucide-corner-up-left',
					children: list.map((b) => ({ label: b.label, onSelect: () => o.editor.value?.goToLine(b.line) })),
				}
			: { label: t.value.editor.context.noBackRefs, icon: 'i-lucide-corner-up-left', disabled: true }
	})
	function articleHere() {
		const doc = o.doc.value
		for (const ch of doc.chapters)
			for (const a of ch.articles) if (!a.deleted && a.line === hereLine.value) return { label: a.label, title: articleTitle(a, doc) }
		return null
	}
	function issueHere() {
		const name = app.docs.find((d) => d.path === o.path)?.title ?? o.path
		const a = articleHere()
		const where = a ? `${name} ${a.label}${a.title ? `（${a.title}）` : ''}` : name
		app.openIssues({ draft: { title: '', body: where } })
	}
	const editMenu = computed<DropdownMenuItem[][]>(() => {
		const m = t.value.editor.context
		return [
			[
				{ label: m.cut, icon: 'i-lucide-scissors', kbds: ['meta', 'x'], disabled: selEmpty.value, onSelect: () => editCommand('cut') },
				{ label: m.copy, icon: 'i-lucide-copy', kbds: ['meta', 'c'], disabled: selEmpty.value, onSelect: () => editCommand('copy') },
				{ label: m.paste, icon: 'i-lucide-clipboard', kbds: ['meta', 'v'], onSelect: () => editCommand('paste') },
			],
			[
				{ label: selEmpty.value ? m.formatLine : m.formatSelection, icon: 'i-lucide-type', onSelect: o.addFormat },
				{ label: m.pageBreakBefore, icon: 'i-lucide-separator-horizontal', onSelect: o.addPageBreak },
			],
			[{ label: m.insertRef, icon: 'i-lucide-link', onSelect: () => o.editor.value?.insertRef() }, backRefItem.value],
			[{ label: hereLine.value >= 0 ? m.issueArticle : m.issueDoc, icon: 'i-lucide-list-todo', onSelect: issueHere }],
		]
	})
	return { editMenu, onEditorMenu }
}
