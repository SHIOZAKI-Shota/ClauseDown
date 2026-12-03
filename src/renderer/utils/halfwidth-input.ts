import type { ChangeSpec, Extension, Text, Transaction } from '@codemirror/state'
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
const OPEN_IMAGE = /!\[[^\]\n]*$/
const DELIMITER_ROW = /^[ \t]*\|[ \t|:-]*$/
const CELL_START = /\|[ \t]*$/
const IMAGE_START = /^[ \t]*!$/
const OPEN_PAREN = /\]\([^)\n]*$/
const ATTR_LINE = /^[ \t]*(?:#{1,6}|[-*+])[ \t]/
const ATTR_AFTER_SPACE = /[ \t　]$/
const IMAGE_END = /!\[[^\]\n]*\]\([^)\n]*\)$/
const OPEN_ATTR = /\{[^{}\n]*$/

const SYMBOLS_ONLY = /^[　＃ー－＊＋＞＾：｀～｜「［」］！（）｛｝]+$/

const OPEN_BRACKETS = new Set(['「', '［'])
const CLOSE_BRACKETS = new Set(['」', '］'])

export interface InputContext {
	delimiterRow?: boolean
}

function interpretChar(left: string, ch: string, next: string | undefined, ctx: InputContext): string {
	if (ch === '　') {
		if (INDENT_ONLY.test(left)) return '  '
		if (MARKER.test(left)) return ' '
		return ch
	}
	if (ch === '＃') return HEADING.test(left) ? '#' : ch
	if (ch === 'ー' || ch === '－') return INDENT_ONLY.test(left) || (ctx.delimiterRow && DELIMITER_ROW.test(left)) ? '-' : ch
	if (ch === '＊') return INDENT_ONLY.test(left) ? '*' : ch
	if (ch === '＋') return INDENT_ONLY.test(left) ? '+' : ch
	if (ch === '＞') return QUOTE.test(left) || (TABLE.test(left) && CELL_START.test(left)) ? '>' : ch
	if (ch === '＾') return TABLE.test(left) && CELL_START.test(left) ? '^' : ch
	if (ch === '：') return COLONS.test(left) || (ctx.delimiterRow && DELIMITER_ROW.test(left)) ? ':' : ch
	if (ch === '｀') return BACKTICKS.test(left) ? '`' : ch
	if (ch === '～') return TILDES.test(left) ? '~' : ch
	if (ch === '｜') return INDENT_ONLY.test(left) || TABLE.test(left) ? '|' : ch
	if (ch === '！') return INDENT_ONLY.test(left) && next !== undefined && OPEN_BRACKETS.has(next) ? '!' : ch
	if (OPEN_BRACKETS.has(ch)) return left.endsWith('[') || IMAGE_START.test(left) || (next !== undefined && OPEN_BRACKETS.has(next)) ? '[' : ch
	if (CLOSE_BRACKETS.has(ch)) return OPEN_REF.test(left) || OPEN_IMAGE.test(left) ? ']' : ch
	if (ch === '（') return left.endsWith(']') ? '(' : ch
	if (ch === '）') return OPEN_PAREN.test(left) ? ')' : ch
	if (ch === '｛') return (ATTR_LINE.test(left) && ATTR_AFTER_SPACE.test(left)) || IMAGE_END.test(left) ? '{' : ch
	if (ch === '｝') return OPEN_ATTR.test(left) ? '}' : ch
	return ch
}

export function interpretInput(before: string, inserted: string, ctx: InputContext = {}): string {
	const chars = inserted.split('')
	let left = before
	let out = ''
	let context = ctx
	chars.forEach((ch, i) => {
		if (ch === '\n') {
			out += ch
			left = ''
			context = {}
			return
		}
		const r = interpretChar(left, ch, chars[i + 1], context)
		out += r
		left += r
	})
	return out
}

export function isDelimiterRow(lineAbove: string | undefined, lineAbove2: string | undefined): boolean {
	return lineAbove !== undefined && TABLE.test(lineAbove) && (lineAbove2 === undefined || !TABLE.test(lineAbove2))
}

export function shouldCommit(before: string, composing: string, ctx: InputContext = {}): boolean {
	return SYMBOLS_ONLY.test(composing) && interpretInput(before, composing, ctx) !== composing
}

const isTyping = (tr: Transaction) => tr.isUserEvent('input.type')

function inCode(view: EditorView, pos: number): boolean {
	for (let n: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(view.state).resolveInner(pos, -1); n; n = n.parent) {
		if (n.name === 'FencedCode' || n.name === 'CodeBlock' || n.name === 'InlineCode') return true
	}
	return false
}

function contextAt(doc: Text, lineNumber: number): InputContext {
	const text = (n: number) => (n >= 1 ? doc.line(n).text : undefined)
	return { delimiterRow: isDelimiterRow(text(lineNumber - 1), text(lineNumber - 2)) }
}

interface Range {
	from: number
	to: number
}

export function halfwidthMarkdown(): Extension {
	return ViewPlugin.fromClass(
		class {
			pending: Range[] = []
			committing = false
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
				if (!this.pending.length) return
				if (u.view.composing) this.checkComposition()
				else queueMicrotask(() => this.flush())
			}
			checkComposition() {
				if (this.committing) return
				const view = this.view
				const doc = view.state.doc
				const head = view.state.selection.main.head
				const range = merge(this.pending).find((r) => r.from <= head && head <= r.to)
				if (!range || range.to > doc.length) return
				const line = doc.lineAt(range.from)
				if (line.number !== doc.lineAt(range.to).number) return
				const before = doc.sliceString(line.from, range.from)
				if (inCode(view, range.from) && !BACKTICKS.test(before) && !TILDES.test(before)) return
				if (!shouldCommit(before, doc.sliceString(range.from, range.to), contextAt(doc, line.number))) return
				this.committing = true
				setTimeout(() => {
					this.committing = false
					if (!view.composing) return
					view.contentDOM.blur()
					view.focus()
					setTimeout(() => this.flush(), 0)
				}, 0)
			}
			flush() {
				if (this.view.composing || !this.pending.length) return
				const ranges = this.pending
				this.pending = []
				this.apply(ranges)
			}
			apply(ranges: Range[]) {
				const view = this.view
				const doc = view.state.doc
				const changes: ChangeSpec[] = []
				for (const { from, to } of merge(ranges)) {
					if (from >= to || to > doc.length) continue
					const line = doc.lineAt(from)
					const before = doc.sliceString(line.from, from)
					if (inCode(view, from) && !BACKTICKS.test(before) && !TILDES.test(before)) continue
					const text = doc.sliceString(from, to)
					const result = interpretInput(before, text, contextAt(doc, line.number))
					if (result !== text) changes.push({ from, to, insert: result })
				}
				if (!changes.length) return
				view.dispatch({ changes, userEvent: 'input.halfwidth', annotations: isolateHistory.of('full') })
			}
		},
		{
			eventHandlers: {
				compositionend() {
					setTimeout(() => this.flush(), 0)
				},
			},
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
