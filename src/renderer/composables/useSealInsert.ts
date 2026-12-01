import type { Ref } from 'vue'
import { DEFAULT_MARK_MM } from '@shared/seal'
import type { SealInsert } from '~/components/SealModal.vue'
import { useApp } from '~/stores/app'
import type { EditorRef } from './editor-ref'
import { useConfirm } from './useConfirm'
import { useT } from './useT'

const CLOSING_RE = /^##\s.*\{[^}]*\bclosing\b[^}]*\}/

export function useSealInsert(o: { editor: EditorRef; text: Ref<string>; path: string; addClosing: () => void }) {
	const app = useApp()
	const t = useT()
	const ask = useConfirm()

	function inClosing(): boolean {
		const lines = o.text.value.split('\n').slice(0, (o.editor.value?.cursorLineIndex() ?? 0) + 1)
		for (let i = lines.length - 1; i >= 0; i--) {
			if (/^##\s/.test(lines[i])) return CLOSING_RE.test(lines[i])
		}
		return false
	}
	function closingEnd(): number | null {
		const lines = o.text.value.split('\n')
		const start = lines.findIndex((l) => CLOSING_RE.test(l))
		if (start < 0) return null
		let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l))
		if (end < 0) end = lines.length
		while (end - 1 > start && !lines[end - 1].trim()) end--
		return end - 1
	}
	async function insertSeal(s: SealInsert) {
		if (!app.repoDir) return
		const saved = await app.run(() => window.api.saveImage(app.repoDir!, o.path, s.png, 'png'))
		if (!saved) return
		const size = s.size && s.size !== DEFAULT_MARK_MM[s.mark ?? 'seal'] ? `=${s.size}mm` : ''
		const mark = `![${s.label.replace(/[[\]]/g, '')}](${saved.src}){${s.mark ?? 'seal'}${size}}`
		const sm = t.value.signing.sealModal
		if (!inClosing() && (await ask({ title: sm.outsideClosing, description: sm.outsideClosingDesc, confirmLabel: sm.toClosing, cancelLabel: sm.here }))) {
			const end = closingEnd()
			if (end === null) {
				o.editor.value?.goToLine(o.text.value.split('\n').length - 1)
				o.addClosing()
			} else o.editor.value?.goToLine(end)
			o.editor.value?.insertBlock(mark)
			return
		}
		const line = o.editor.value?.currentLine() ?? ''
		o.editor.value?.insertAtCursor(line.trim() ? ` ${mark}` : mark)
	}
	return { insertSeal }
}
