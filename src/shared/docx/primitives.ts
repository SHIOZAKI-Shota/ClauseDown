import { AlignmentType, ImageRun, Paragraph as DocxParagraph, Tab, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } from 'docx'
import MarkdownIt from 'markdown-it'
import { docStyle, resolveRefs, type LegalDoc } from '../legal-parser'
import { parseFence, parseTable } from '../blocks'
import { inlineRuns, mergeProps, parseImageProps, stripImageMarks, type CdProps } from '../cd-prop'
import { tableSpans } from '../table-span'
import { imageLine, inlineImages } from '../images'
import { displayLine, mathKey, useMath } from '../math'
import { RICH_SPLIT_RE } from '../md-patterns'
import { borders } from './compare'
import type { Block, Ctx } from './types'
import { EM, halfPoints } from './units'

const inlineMd = useMath(new MarkdownIt({ html: false, linkify: false }))

export function plain(text: string, doc: LegalDoc): string {
	let out = ''
	for (const block of inlineMd.parseInline(resolveRefs(stripImageMarks(text), doc), {})) {
		for (const t of block.children ?? []) {
			if (t.type === 'text' || t.type === 'code_inline' || t.type === 'image' || t.type === 'math_inline') out += t.content
			else if (t.type === 'hardbreak') out += '\n'
		}
	}
	return out
}

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT } as const

export function runs(ctx: Ctx, text: string, opts: { bold?: boolean; allCaps?: boolean; props?: CdProps } = {}): TextRun[] {
	const out: TextRun[] = []
	for (const r of inlineRuns(text)) {
		const p = mergeProps(opts.props, r.props)
		const base = { bold: opts.bold, allCaps: opts.allCaps, size: halfPoints(p?.fontSize, ctx.basePt), font: p?.fontFamily }
		r.text.split('\n').forEach((line, i) => {
			const cells = line.split('\t')
			if (cells.length === 1) {
				out.push(new TextRun({ ...base, text: line, break: i ? 1 : undefined }))
				return
			}
			cells.forEach((t, j) => {
				if (j) out.push(new TextRun({ ...base, children: [new Tab()] }))
				if (t || (!j && i)) out.push(new TextRun({ ...base, text: t, break: !j && i ? 1 : undefined }))
			})
		})
	}
	return out
}

export function para(ctx: Ctx, text: string, left: number, hanging: number, opts: { bold?: boolean; center?: boolean; props?: CdProps } = {}) {
	const p = opts.props
	return new DocxParagraph({
		alignment: p?.textAlign ? ALIGN[p.textAlign] : opts.center ? AlignmentType.CENTER : undefined,
		indent: { left: Math.round(left * EM), hanging: Math.round(hanging * EM) },
		pageBreakBefore: p?.break || undefined,
		spacing: p?.lineHeight ? { line: Math.round(Number(p.lineHeight) * 240 * 0.8) } : undefined,
		children: runs(ctx, text, { bold: opts.bold, props: p }),
	})
}

const PX_PER_MM = 96 / 25.4
const alignmentOf = (p?: CdProps) => (p?.textAlign ? ALIGN[p.textAlign] : undefined)

function imageRun(src: string, attrs: string | undefined, maxPx: number, ctx: Ctx): ImageRun | null {
	const img = ctx.images?.get(src)
	if (!img) return null
	const mark = attrs !== undefined ? parseImageProps(attrs) : null
	const scale = mark ? (parseFloat(mark.height) * PX_PER_MM) / img.height : Math.min(1, maxPx / img.width)
	return new ImageRun({ type: img.type, data: img.data, transformation: { width: Math.round(img.width * scale), height: Math.round(img.height * scale) } })
}

const missing = (alt: string, ctx: Ctx) => docStyle(ctx.doc).words.figure(alt)

function imagePara(src: string, alt: string, indent: number, ctx: Ctx, attrs?: string, props?: CdProps): DocxParagraph {
	const run = imageRun(src, attrs, ((ctx.width - Math.round(indent * EM)) / 1440) * 96, ctx)
	if (!run) return para(ctx, missing(alt, ctx), indent, 0, { props })
	return new DocxParagraph({
		alignment: alignmentOf(props),
		indent: { left: Math.round(indent * EM) },
		children: [run],
	})
}

function lineWithImages(line: string, ctx: Ctx, props?: CdProps): DocxParagraph {
	const children: (TextRun | ImageRun)[] = []
	let last = 0
	for (const im of inlineImages(line)) {
		if (im.index > last) children.push(...runs(ctx, plain(line.slice(last, im.index), ctx.doc), { props }))
		const run = imageRun(im.src, im.attrs, (ctx.width / 1440) * 96, ctx)
		children.push(run ?? new TextRun(missing(im.alt, ctx)))
		last = im.index + im.length
	}
	if (last < line.length) children.push(...runs(ctx, plain(line.slice(last), ctx.doc), { props }))
	return new DocxParagraph({ alignment: alignmentOf(props), children })
}

function figurePara(fig: { png: Uint8Array; width: number; height: number }, indent: number, ctx: Ctx, center = false): DocxParagraph {
	const maxPx = ((ctx.width - Math.round(indent * EM)) / 1440) * 96
	const scale = Math.min(1, maxPx / fig.width)
	return new DocxParagraph({
		alignment: center ? AlignmentType.CENTER : undefined,
		indent: { left: Math.round(indent * EM) },
		children: [
			new ImageRun({ type: 'png', data: fig.png, transformation: { width: Math.round(fig.width * scale), height: Math.round(fig.height * scale) } }),
		],
	})
}

function mathPara(tex: string, indent: number, ctx: Ctx): DocxParagraph {
	const fig = ctx.figures?.get(mathKey(tex))
	return fig ? figurePara(fig, indent, ctx, true) : para(ctx, tex.trim(), indent, 0)
}

export function textParas(lead: string, text: string, left: number, hanging: number, out: Block[], ctx: Ctx, opts: { props?: CdProps } = {}) {
	let buf: string[] = []
	let leadDone = false
	const flush = () => {
		if (!buf.length && (leadDone || !lead)) return
		out.push(para(ctx, `${leadDone ? '' : lead}${plain(buf.join('\n'), ctx.doc)}`, left, hanging, opts))
		leadDone = true
		buf = []
	}
	for (const line of text.split('\n')) {
		const tex = displayLine(line)
		if (tex) {
			flush()
			out.push(mathPara(tex, left, ctx))
			continue
		}
		const im = imageLine(line)
		if (!im) {
			buf.push(line)
			continue
		}
		flush()
		out.push(imagePara(im.src, im.alt, left, ctx, im.attrs))
	}
	flush()
}

export function inherited(p: CdProps | undefined): CdProps | undefined {
	if (!p?.break) return p
	const rest = { ...p }
	delete rest.break
	return mergeProps(rest)
}

function colWidths(cols: number, width: number, props?: CdProps): number[] {
	const spec = props?.cols
	if (!spec?.length) return Array.from({ length: cols }, () => Math.floor(width / cols))
	const raw = Array.from({ length: cols }, (_, i) => {
		const c = spec[i]
		const m = c ? /^(\d+(?:\.\d+)?)(%|mm|em|pt)?$/.exec(c) : null
		if (!m) return 0
		const n = Number(m[1])
		return m[2] === 'mm' ? n * 56.7 : m[2] === 'pt' ? n * 20 : m[2] === 'em' ? n * EM : (n / 100) * width
	})
	const fixed = raw.reduce((a, b) => a + b, 0)
	const blanks = raw.filter((w) => !w).length
	const rest = blanks ? Math.max(0, width - fixed) / blanks : 0
	return raw.map((w) => Math.floor(w || rest))
}

function tableBlock(rows: string[][], indent: number, ctx: Ctx, props?: CdProps): Table {
	const cols = Math.max(...rows.map((r) => r.length))
	const grid = rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? ''))
	const spans = tableSpans(grid)
	const width = ctx.width - Math.round(indent * EM)
	const widths = colWidths(cols, width, props)
	const spanWidth = (c: number, n: number) => widths.slice(c - n + 1, c + 1).reduce((a, b) => a + b, 0)
	return new Table({
		columnWidths: widths,
		indent: { size: Math.round(indent * EM), type: WidthType.DXA },
		width: { size: width, type: WidthType.DXA },
		rows: grid.map(
			(r, i) =>
				new TableRow({
					tableHeader: i === 0,
					children: r.flatMap((text, c) => {
						const s = spans[i][c]
						if (s.hidden) return []
						return [
							new TableCell({
								borders,
								columnSpan: s.colspan > 1 ? s.colspan : undefined,
								rowSpan: s.rowspan > 1 ? s.rowspan : undefined,
								verticalAlign: s.rowspan > 1 ? VerticalAlign.CENTER : undefined,
								width: { size: spanWidth(c, s.colspan), type: WidthType.DXA },
								shading: i === 0 ? { fill: 'F3F3F3' } : undefined,
								children: [
									new DocxParagraph({
										alignment: props?.textAlign ? ALIGN[props.textAlign] : undefined,
										children: runs(ctx, text, { props: inherited(props) }),
									}),
								],
							}),
						]
					}),
				}),
		),
	})
}

export function attachBlocks(blocks: string[], indent: number, out: Block[], ctx: Ctx, blockProps?: (CdProps | undefined)[], inherit?: CdProps) {
	blocks.forEach((raw, bi) => {
		const props = mergeProps(inherit, blockProps?.[bi])
		if (props?.break) out.push(new DocxParagraph({ pageBreakBefore: true, children: [] }))
		const fence = parseFence(raw)
		if (fence?.lang === 'mermaid') {
			const fig = ctx.figures?.get(fence.body)
			out.push(fig ? figurePara(fig, indent, ctx) : para(ctx, docStyle(ctx.doc).words.figureInPdf, indent, 0))
			return
		}
		if (fence?.lang === 'math') {
			out.push(mathPara(fence.body, indent, ctx))
			return
		}
		const rows = parseTable(raw)
		if (rows?.length) {
			out.push(tableBlock(rows, indent, ctx, props))
			out.push(new DocxParagraph({}))
			return
		}
		for (const line of raw.split('\n')) out.push(para(ctx, line, indent, 0, { props: inherited(props) }))
	})
}

export function richBlocks(raw: string, out: Block[], ctx: Ctx, inherit?: CdProps) {
	const re = RICH_SPLIT_RE
	let last = 0
	let first = inherit
	const take = () => {
		const p = first
		first = inherited(inherit)
		return p
	}
	const text = (chunk: string) => {
		for (const line of chunk.split('\n')) {
			if (!line.trim()) continue
			const im = imageLine(line)
			if (im) out.push(imagePara(im.src, im.alt, 0, ctx, im.attrs, take()))
			else if (inlineImages(line).length) out.push(lineWithImages(line, ctx, take()))
			else out.push(para(ctx, plain(line, ctx.doc), 0, 0, { props: take() }))
		}
	}
	for (const m of raw.matchAll(re)) {
		text(raw.slice(last, m.index))
		attachBlocks([m[0].trim()], 0, out, ctx, [take()])
		last = m.index + m[0].length
	}
	text(raw.slice(last))
}

export function partsBlocks(parts: { md: string; props?: CdProps; signatures?: true }[], out: Block[], ctx: Ctx, inherit?: CdProps) {
	for (const part of parts) {
		if (part.signatures) {
			if (ctx.signatures?.length) out.push(tableBlock(ctx.signatures, 0, ctx))
		} else richBlocks(part.md, out, ctx, mergeProps(inherit, part.props))
	}
}
