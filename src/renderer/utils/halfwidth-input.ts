import type { ChangeSpec, Extension, Transaction } from '@codemirror/state'
import { isolateHistory } from '@codemirror/commands'
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'

const INDENT_ONLY = /^[ \t]*$/
const HEADING = /^[ \t]*#{0,5}$/
const MARKER = /^[ \t]*(?:#{1,6}|[-*+]|>+)$/
const QUOTE = /^[ \t]*>*$/
const COLONS = /^[ \t]*:*$/
const BACKTICKS = /^[ \t]*`*$/
const TILDES = /^[ \t]*~*$/
const TABLE = /^[ \t]*\|/
const OPEN_REF = /\[\[[^\]\n]*\]?$/

const OPEN_BRACKETS = new Set(['「', '［'])
const CLOSE_BRACKETS = new Set(['」', '］'])

function interpretChar(left: string, ch: string, next: string | undefined): string {
	if (ch === '　') {
		if (INDENT_ONLY.test(left)) return '  '
		if (MARKER.test(left)) return ' '
		return ch
	}
	if (ch === '＃') return HEADING.test(left) ? '#' : ch
	if (ch === 'ー' || ch === '－') return INDENT_ONLY.test(left) ? '-' : ch
	if (ch === '＊') return INDENT_ONLY.test(left) ? '*' : ch
	if (ch === '＋') return INDENT_ONLY.test(left) ? '+' : ch
	if (ch === '＞') return QUOTE.test(left) ? '>' : ch
	if (ch === '：') return COLONS.test(left) ? ':' : ch
	if (ch === '｀') return BACKTICKS.test(left) ? '`' : ch
	if (ch === '～') return TILDES.test(left) ? '~' : ch
	if (ch === '｜') return INDENT_ONLY.test(left) || TABLE.test(left) ? '|' : ch
	if (OPEN_BRACKETS.has(ch)) return left.endsWith('[') || (next !== undefined && OPEN_BRACKETS.has(next)) ? '[' : ch
	if (CLOSE_BRACKETS.has(ch)) return OPEN_REF.test(left) ? ']' : ch
	return ch
}

export function interpretInput(before: string, inserted: string): string {
	const chars = inserted.split('')
	let left = before
	let out = ''
	chars.forEach((ch, i) => {
		if (ch === '\n') {
			out += ch
			left = ''
			return
		}
		const r = interpretChar(left, ch, chars[i + 1])
		out += r
		left += r
	})
	return out
}

const isTyping = (tr: Transaction) => tr.isUserEvent('input.type')

function inCode(view: EditorView, pos: number): boolean {
	for (let n: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(view.state).resolveInner(pos, -1); n; n = n.parent) {
		if (n.name === 'FencedCode' || n.name === 'CodeBlock' || n.name === 'InlineCode') return true
	}
	return false
}

interface Range {
	from: number
	to: number
}

export function halfwidthMarkdown(): Extension {
	return ViewPlugin.fromClass(
		class {
			pending: Range[] = []
			constructor(readonly view: EditorView) {}
			update(u: ViewUpdate) {
				for (const tr of u.transactions) {
					if (!tr.docChanged) continue
					this.pending = this.pending.map((r) => ({ from: tr.changes.mapPos(r.from, -1), to: tr.changes.mapPos(r.to, 1) }))
					if (!isTyping(tr)) continue
					tr.changes.iterChangedRanges((_fa, _ta, from, to) => {
						if (from < to) this.pending.push({ from, to })
					})
				}
				if (!this.pending.length || u.view.composing) return
				const ranges = this.pending
				this.pending = []
				queueMicrotask(() => this.apply(ranges))
			}
			apply(ranges: Range[]) {
				const view = this.view
				if (view.composing) return
				const doc = view.state.doc
				const changes: ChangeSpec[] = []
				for (const { from, to } of merge(ranges)) {
					if (from >= to || to > doc.length) continue
					const line = doc.lineAt(from)
					const before = doc.sliceString(line.from, from)
					if (inCode(view, from) && !BACKTICKS.test(before) && !TILDES.test(before)) continue
					const text = doc.sliceString(from, to)
					const result = interpretInput(before, text)
					if (result !== text) changes.push({ from, to, insert: result })
				}
				if (!changes.length) return
				view.dispatch({ changes, userEvent: 'input.halfwidth', annotations: isolateHistory.of('full') })
			}
		},
	)
}

function merge(ranges: Range[]): Range[] {
	const sorted = [...ranges].sort((a, b) => a.from - b.from)
	const out: Range[] = []
	for (const r of sorted) {
		const last = out[out.length - 1]
		if (last && r.from <= last.to) last.to = Math.max(last.to, r.to)
		else out.push({ ...r })
	}
	return out
}
