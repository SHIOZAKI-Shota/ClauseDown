import { EDITOR_FONT_RANGE, PREVIEW_ZOOM_RANGE } from '@shared/prefs'
import { useApp } from '~/stores/app'

const clamp = (v: number, r: { min: number; max: number }) => Math.min(r.max, Math.max(r.min, v))

export function useZoom() {
	const app = useApp()
	const linked = (d: number) => (app.prefs.zoomLinked ? d : 0)
	function zoomBy(editorSteps: number, previewSteps: number) {
		const p = app.prefs
		app.setPrefsLive({
			editorFontSize: clamp(p.editorFontSize + editorSteps * EDITOR_FONT_RANGE.step, EDITOR_FONT_RANGE),
			previewZoom: clamp(p.previewZoom + previewSteps * PREVIEW_ZOOM_RANGE.step, PREVIEW_ZOOM_RANGE),
		})
	}
	function setPreviewZoom(v: number | number[] | null | undefined) {
		const n = Number(Array.isArray(v) ? v[0] : v)
		if (!Number.isFinite(n)) return
		const next = clamp(Math.round(n), PREVIEW_ZOOM_RANGE)
		const steps = linked(Math.round((next - app.prefs.previewZoom) / PREVIEW_ZOOM_RANGE.step))
		app.setPrefsLive({ previewZoom: next, editorFontSize: clamp(app.prefs.editorFontSize + steps, EDITOR_FONT_RANGE) })
	}
	const onWheel = (zoom: (d: number) => void) => (e: WheelEvent) => {
		if (!(e.ctrlKey || e.metaKey) || !e.deltaY) return
		e.preventDefault()
		zoom(e.deltaY < 0 ? 1 : -1)
	}
	return {
		zoomBy,
		setPreviewZoom,
		zoomEditor: onWheel((d) => zoomBy(d, linked(d))),
		zoomPreview: onWheel((d) => zoomBy(linked(d), d)),
	}
}
