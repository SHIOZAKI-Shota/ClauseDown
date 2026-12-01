import { useElementSize } from '@vueuse/core'
import { usePane, paneStyle, type Pane } from './usePane'
import { useStoredRef } from './useStoredRef'

export type EditorMode = 'split' | 'edit' | 'preview'

const PREVIEW_MIN = 420

export function useEditorLayout() {
	const layout = useStoredRef<{ mode: EditorMode; ai: boolean }>('clausedown.editorLayout', { mode: 'split', ai: false })
	const outlinePane = usePane('outline', { size: 230, min: 160, max: 480, collapsed: isDemo() })
	const aiPane = usePane('ai', { size: 360, min: 280, max: 760 })
	const editBase = usePane('edit', { size: 0, min: 260, max: 2400 })
	const editPane: Pane = { ...editBase, collapse: () => (layout.value.mode = 'preview'), expand: () => (layout.value.mode = 'split') }
	const previewPane: Pane = {
		...editBase,
		grow: (s) => editBase.shrink(s),
		shrink: (s) => editBase.grow(s),
		collapse: () => (layout.value.mode = 'edit'),
		expand: () => (layout.value.mode = 'split'),
	}
	const editCol = ref<HTMLDivElement>()
	editBase.measure.value = () => editCol.value?.offsetWidth ?? 0

	const body = ref<HTMLDivElement>()
	const { width: bodyWidth } = useElementSize(body)
	const squeezed = computed(() => {
		if (layout.value.mode !== 'split' || !layout.value.ai || aiPane.state.value.collapsed || !bodyWidth.value) return false
		const outline = outlinePane.state.value.collapsed ? 40 : outlinePane.state.value.size || outlinePane.opts.min
		const ai = aiPane.state.value.size || aiPane.opts.min
		return bodyWidth.value - outline - ai - editBase.opts.min < PREVIEW_MIN
	})
	const mode = computed<EditorMode>(() => (squeezed.value ? 'edit' : layout.value.mode))
	const previewRail = computed<Pane>(() => (squeezed.value ? { ...previewPane, expand: () => aiPane.collapse() } : previewPane))
	const editStyle = computed(() => (mode.value === 'split' ? paneStyle(editBase) : { flex: '1 1 0' }))

	return { layout, outlinePane, aiPane, editBase, editPane, previewPane, editCol, body, squeezed, mode, previewRail, editStyle }
}
