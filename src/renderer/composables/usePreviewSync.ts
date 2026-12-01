import type { Ref } from 'vue'
import type PdfPagesView from '~/components/PdfPages.vue'
import { lastAtOrBefore } from '~/utils/legal-editor'
import type { EditorRef } from './editor-ref'

export function usePreviewSync(o: {
	editor: EditorRef
	preview: Ref<HTMLDivElement | undefined>
	pdfPages: { readonly value?: InstanceType<typeof PdfPagesView> }
	html: Ref<string>
	showPrint: Ref<boolean>
	cursorLine: Ref<number>
}) {
	let lineNums: number[] = []
	let lineEls: HTMLElement[] = []
	let activeEl: HTMLElement | null = null
	let scrollEl: HTMLElement | null = null
	function indexPreview() {
		activeEl?.classList.remove('cd-active')
		lineEls = []
		lineNums = []
		for (const el of o.preview.value?.querySelectorAll<HTMLElement>('[data-line]') ?? []) {
			const n = Number(el.dataset.line)
			if (n < 0) continue
			lineEls.push(el)
			lineNums.push(n)
		}
		activeEl = null
		scrollEl = null
		setActive(o.cursorLine.value, false)
	}
	watch(o.html, indexPreview, { flush: 'post' })
	function elementAt(line: number): HTMLElement | null {
		const i = lastAtOrBefore(lineNums, line)
		return i < 0 ? null : lineEls[i]
	}
	function setActive(line: number, reveal: boolean) {
		const el = elementAt(line)
		if (el === activeEl) return
		activeEl?.classList.remove('cd-active')
		activeEl = el
		if (!el) return
		el.classList.add('cd-active')
		if (reveal) el.scrollIntoView({ block: 'nearest' })
	}
	function onCursor(line: number) {
		o.cursorLine.value = line
		if (o.showPrint.value) o.pdfPages.value?.reveal(line)
		else setActive(line, true)
	}
	function onScroll(top: number) {
		if (o.showPrint.value) return o.pdfPages.value?.follow(top)
		const host = o.preview.value
		const el = elementAt(top)
		if (!host || !el || el === scrollEl) return
		scrollEl = el
		host.scrollTo({ top: el.offsetTop - 24 })
	}
	function onPreviewClick(e: MouseEvent) {
		const el = (e.target as HTMLElement).closest<HTMLElement>('[data-line]')
		if (el) o.editor.value?.goToLine(Number(el.dataset.line))
	}
	return { onCursor, onScroll, onPreviewClick }
}
