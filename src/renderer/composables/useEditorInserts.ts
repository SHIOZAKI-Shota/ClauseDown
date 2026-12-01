import type { Ref } from 'vue'
import type { DropdownMenuItem } from '@nuxt/ui'
import { SIGNATURE_MARKER } from '@mdsig/core'
import type { LegalDoc } from '@shared/legal-parser'
import { extOfMime } from '@shared/images'
import { clauseInsertLine, type ClauseInsert } from '@shared/clauses'
import { docTemplates } from '@shared/doc-templates'
import { titleEndLine } from '@shared/toc'
import { useApp } from '~/stores/app'
import type { EditorRef } from './editor-ref'
import { useT } from './useT'

export type PropRequest = { open: string; close: string; mode: 'inline' | 'lines'; onlyBreak: boolean }

export function useEditorInserts(o: { editor: EditorRef; text: Ref<string>; doc: Ref<LegalDoc>; path: string; cdsign: Ref<boolean>; cursorLine: Ref<number> }) {
	const app = useApp()
	const t = useT()
	const ed = () => o.editor.value
	const tpl = () => docTemplates(o.doc.value.lang)
	const indentOf = () => /^(\s*)/.exec(ed()?.currentLine() ?? '')![1].length

	const addChapter = () => ed()?.insertAfterLine('\n## ', 4)
	const addArticle = () => ed()?.insertAfterLine('\n### \n- ', 5)
	const addBranchArticle = () => ed()?.insertAfterLine('\n###  {branch}\n- ', 5)
	const addDeletedArticle = () => ed()?.insertAfterLine('\n### {deleted}\n')
	const addNumberedArticle = () => ed()?.insertAfterLine('\n###  {n=}\n- ', 9)
	const addItemNumber = () => ed()?.insertAfterBullet('{n=} ', 3)
	const addItemBranch = () => ed()?.insertAfterBullet('{b=} ', 3)
	const addPreamble = () => ed()?.insertPreamble()
	const addParagraph = () => ed()?.insertAfterLine('- ')
	function addItem() {
		const indent = indentOf()
		ed()?.insertAfterLine(indent >= 2 ? `${' '.repeat(indent)}- ` : '  - ')
	}
	const addSubitem = () => ed()?.insertAfterLine(`${' '.repeat(Math.max(indentOf() + 2, 4))}- `)
	function addCover() {
		const doc = o.doc.value
		if (doc.cover) return ed()?.goToLine(doc.cover.line)
		const body = tpl().cover(doc.title || '')
		ed()?.insertBelow(titleEndLine(o.text.value), body, body.indexOf('\n') + 1)
	}
	function addToc() {
		const doc = o.doc.value
		if (doc.toc) return ed()?.goToLine(doc.toc.line)
		const after = doc.cover ? doc.cover.end : titleEndLine(o.text.value)
		ed()?.insertBelow(after, '[[_TOC_]]')
	}
	function addSupplement() {
		const { body, cursor } = tpl().supplement
		ed()?.insertAfterLine(body, body.indexOf(cursor))
	}
	function addSignatureTable() {
		if (o.doc.value.signatureTable) return ed()?.goToLine(o.doc.value.signatureTable.line)
		ed()?.insertAfterLine(SIGNATURE_MARKER, 0)
	}
	function addClosing() {
		const { body, cursor } = tpl().closing
		ed()?.insertAfterLine(body, body.indexOf(cursor))
	}
	function blockIndent() {
		const line = ed()?.currentLine() ?? ''
		return /^\s*[-*+]\s/.test(line) ? ' '.repeat(indentOf() + 2) : ''
	}
	function addBlock(lines: string[], cursor: (body: string, indent: string) => number) {
		const i = blockIndent()
		const body = lines.map((l) => i + l).join('\n')
		ed()?.insertAfterLine(`\n${body}\n`, cursor(body, i))
	}
	const addTable = () => addBlock(tpl().table, (_, i) => 1 + i.length + 2)
	const addMathBlock = () => addBlock(['```math', tpl().math, '```'], (_, i) => 1 + i.length + 8)
	const addFigure = () => addBlock(['```mermaid', 'flowchart LR', ...tpl().flow, '```'], (body) => 1 + body.indexOf('A['))
	const addInlineMath = () => ed()?.wrapInline('$', '$')
	function addAppendix() {
		const { appendix, table } = tpl()
		ed()?.insertAfterLine(`\n## ${appendix} {appendix}\n${table.join('\n')}\n`, 4)
	}
	const addPageBreak = () => ed()?.insertBeforeLines('{break}')

	async function addImages(files: File[]) {
		for (const f of files) {
			const data = new Uint8Array(await f.arrayBuffer())
			const saved = await app.run(() => window.api.saveImage(app.repoDir!, o.path, data, extOfMime(f.type) ?? 'png'))
			if (saved) ed()?.insertBlock(`![${tpl().figure}](${saved.src})`)
		}
	}
	function pickImages() {
		const input = document.createElement('input')
		input.type = 'file'
		input.accept = 'image/png,image/jpeg,image/gif,image/webp'
		input.multiple = true
		input.onchange = () => void addImages([...(input.files ?? [])])
		input.click()
	}

	const propFor = ref<{ sample: string; inline: boolean } | null>(null)
	function addFormat() {
		const s = ed()?.selectionInfo()
		if (s) propFor.value = { sample: s.text, inline: s.inline }
	}
	function applyProp(r: PropRequest) {
		propFor.value = null
		if (r.onlyBreak) ed()?.insertBeforeLines(r.open)
		else if (r.mode === 'inline') ed()?.wrapInline(r.open, r.close)
		else ed()?.wrapLines(r.open, r.close, r.open.length)
	}

	const clauseLibraryOn = computed(() => app.experiment('clauseLibrary'))
	const showClauses = ref(false)
	const clauseLibrary = computed(() => (clauseLibraryOn.value ? (app.settings?.repos.find((r) => r.dir === app.settings?.clauseLibrary) ?? null) : null))
	function openClauses() {
		if (!clauseLibrary.value) return app.notify(t.value.editor.clauseLibraryMissing, true)
		showClauses.value = true
	}
	function insertClause(r: ClauseInsert) {
		showClauses.value = false
		const lines = o.text.value.replace(/\r\n/g, '\n').split('\n')
		ed()?.insertClause(clauseInsertLine(o.doc.value, lines, o.cursorLine.value), r.block, r.lineEdits)
	}

	const sealOpen = ref(false)

	function onShortcut(kind: 'article' | 'paragraph' | 'item') {
		if (kind === 'article') addArticle()
		else if (kind === 'paragraph') addParagraph()
		else addItem()
	}

	const insertMenu = computed<DropdownMenuItem[][]>(() => {
		const m = t.value.editor.insert
		return [
			[
				{ label: m.chapter, icon: 'i-lucide-heading-2', onSelect: addChapter },
				{
					label: m.article,
					icon: 'i-lucide-heading-3',
					children: [
						{ label: m.article, kbds: ['meta', 'alt', 'a'], onSelect: addArticle },
						{ label: m.branchArticle, onSelect: addBranchArticle },
						{ label: m.deletedArticle, onSelect: addDeletedArticle },
						{ label: m.numberedArticle, onSelect: addNumberedArticle },
					],
				},
				{
					label: m.paraItem,
					icon: 'i-lucide-list',
					children: [
						{ label: m.paragraph, kbds: ['meta', 'alt', 'p'], onSelect: addParagraph },
						{ label: m.item, kbds: ['meta', 'alt', 'i'], onSelect: addItem },
						{ label: m.subitem, onSelect: addSubitem },
						{ label: m.itemNumber, onSelect: addItemNumber },
						{ label: m.itemBranch, onSelect: addItemBranch },
					],
				},
			],
			[
				{ label: m.cover, icon: 'i-lucide-book-open', onSelect: addCover },
				{ label: m.toc, icon: 'i-lucide-list-tree', onSelect: addToc },
				{ label: m.preamble, icon: 'i-lucide-pilcrow', onSelect: addPreamble },
				{ label: m.supplement, icon: 'i-lucide-book-plus', onSelect: addSupplement },
				{ label: m.closing, icon: 'i-lucide-pen-line', onSelect: addClosing },
				{ label: m.seal, icon: 'i-lucide-stamp', onSelect: () => (sealOpen.value = true) },
				...(o.cdsign.value ? [{ label: m.signatureTable, icon: 'i-lucide-signature', onSelect: addSignatureTable }] : []),
				{ label: m.appendix, icon: 'i-lucide-sheet', onSelect: addAppendix },
			],
			[
				{
					label: m.table,
					icon: 'i-lucide-table',
					children: [
						{ label: m.table, onSelect: addTable },
						{ label: m.mergeRight, onSelect: () => ed()?.insertAtCursor('>') },
						{ label: m.mergeUp, onSelect: () => ed()?.insertAtCursor('^') },
					],
				},
				{ label: m.figure, icon: 'i-lucide-workflow', onSelect: addFigure },
				{
					label: m.math,
					icon: 'i-lucide-sigma',
					children: [
						{ label: m.inlineMath, onSelect: addInlineMath },
						{ label: m.displayMath, onSelect: addMathBlock },
					],
				},
				{ label: m.image, icon: 'i-lucide-image', onSelect: pickImages },
				{ label: m.ref, icon: 'i-lucide-link', kbds: ['[', '['], onSelect: () => ed()?.insertRef() },
			],
			[
				{ label: m.pageBreak, icon: 'i-lucide-separator-horizontal', onSelect: addPageBreak },
				{ label: m.format, icon: 'i-lucide-type', onSelect: addFormat },
			],
			...(clauseLibraryOn.value ? [[{ label: m.clauseLibrary, icon: 'i-lucide-library', onSelect: openClauses }]] : []),
		]
	})

	return {
		insertMenu,
		onShortcut,
		addArticle,
		addParagraph,
		addItem,
		addSubitem,
		addClosing,
		addPageBreak,
		addFormat,
		addImages,
		propFor,
		applyProp,
		showClauses,
		clauseLibrary,
		insertClause,
		sealOpen,
	}
}
