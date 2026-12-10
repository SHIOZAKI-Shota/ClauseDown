import { StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'

export interface LineBox {
	top: number
	left: number
	width: number
}

export interface NormMark {
	line: number
	items: { text: string; tone: 'ok' | 'bad' | 'draft'; title?: string }[]
}

export const setNormMarks = StateEffect.define<NormMark[]>()

class NormChips extends WidgetType {
	readonly key: string
	constructor(readonly mark: NormMark) {
		super()
		this.key = mark.items.map((i) => `${i.tone}:${i.text}:${i.title ?? ''}`).join('|')
	}
	override eq(o: NormChips) {
		return o.key === this.key
	}
	toDOM() {
		const el = document.createElement('div')
		el.className = 'cd-norms'
		for (const i of this.mark.items) {
			const chip = document.createElement('span')
			chip.className = `cd-norm cd-norm-${i.tone}`
			chip.textContent = i.text
			if (i.title) chip.title = i.title
			el.append(chip)
		}
		return el
	}
	override ignoreEvent() {
		return true
	}
}

function build(doc: Text, marks: NormMark[]): DecorationSet {
	const out: Range<Decoration>[] = []
	for (const m of [...marks].sort((a, b) => a.line - b.line)) {
		if (m.line < 0 || m.line >= doc.lines || !m.items.length) continue
		out.push(Decoration.widget({ widget: new NormChips(m), block: true, side: 1 }).range(doc.line(m.line + 1).to))
	}
	return Decoration.set(out)
}

const normMarksField = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(v, tr) {
		const e = tr.effects.findLast((x) => x.is(setNormMarks))
		return e ? build(tr.state.doc, e.value) : v.map(tr.changes)
	},
	provide: (f) => EditorView.decorations.from(f),
})

const normMarksTheme = EditorView.baseTheme({
	'.cd-norms': {
		display: 'flex',
		flexWrap: 'wrap',
		gap: '4px 6px',
		padding: '2px 0 4px',
		fontFamily: 'var(--ui-font-family)',
		fontSize: '11px',
		lineHeight: '1.6',
		userSelect: 'none',
	},
	'.cd-norm': {
		padding: '0 6px',
		borderRadius: '4px',
		border: '1px solid var(--ui-border)',
		color: 'var(--ui-text-muted)',
		background: 'var(--ui-bg-elevated)',
	},
	'.cd-norm-draft': { borderStyle: 'dashed' },
	'.cd-norm-bad': { color: 'var(--cd-syn-ref-bad)', borderColor: 'currentColor' },
})

export const normMarks = (): Extension => [normMarksField, normMarksTheme]
