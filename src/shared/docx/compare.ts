import { AlignmentType, BorderStyle, Paragraph as DocxParagraph, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'
import { docWords, isLatinLang } from '../legal-styles'
import type { CompareOptions } from '../legal-renderer'
import { partLines, shownRows, type CompareRow, type Part } from '../article-diff'
import type { DocStyle } from '../prefs'
import { build } from './document'
import { articleGap } from './legal'
import { EM } from './units'

export type DocxCompareOptions = CompareOptions & { style?: DocStyle }

function cellParas(parts: Part[], fallback?: string): DocxParagraph[] {
	if (fallback) return [new DocxParagraph({ children: [new TextRun(fallback)] })]
	const lines = partLines(parts, (p, s) => new TextRun({ text: s, underline: p.changed ? {} : undefined }))
	return lines.map((runs) => new DocxParagraph({ indent: { left: EM, hanging: EM }, children: runs }))
}

const centered = (text: string) => new DocxParagraph({ alignment: AlignmentType.CENTER, children: [new TextRun(text)] })

function compareDoc(head: (DocxParagraph | Table)[], opts: DocxCompareOptions, landscape: boolean) {
	return build([...(opts.title ? [centered(opts.title)] : []), ...head], landscape, opts.style, isLatinLang(opts.lang))
}

const border = { style: BorderStyle.SINGLE, size: 4, color: '333333' }
export const borders = { top: border, bottom: border, left: border, right: border }

function cell(children: DocxParagraph[], shade = false) {
	return new TableCell({
		borders,
		width: { size: 50, type: WidthType.PERCENTAGE },
		shading: shade ? { fill: 'F3F3F3' } : undefined,
		children,
	})
}

export function compareToDocx(rows: CompareRow[], opts: DocxCompareOptions = {}): Promise<Buffer> {
	const w = docWords(opts.lang)
	const list = shownRows(rows, opts.omitUnchanged)
	const center = (t: string) => [centered(t)]
	const tableRows = [
		new TableRow({ tableHeader: true, children: [cell(center(w.revised), true), cell(center(w.current), true)] }),
		...list.map((r) =>
			r.status === 'omitted'
				? new TableRow({ children: [cell(center(w.omitted)), cell(center(w.omitted))] })
				: new TableRow({
						cantSplit: true,
						children: [
							cell(cellParas(r.newParts, r.status === 'removed' ? w.removed : undefined)),
							cell(cellParas(r.oldParts, r.status === 'added' ? w.added : undefined)),
						],
					}),
		),
	]
	return compareDoc([new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: tableRows })], opts, true)
}

function inlineParas(r: CompareRow): DocxParagraph[] {
	const lines = partLines(r.inline, (p, s) =>
		p.op === 'add'
			? new TextRun({ text: s, color: '1D4ED8', underline: {} })
			: p.op === 'del'
				? new TextRun({ text: s, color: 'C02626', strike: true })
				: new TextRun(s),
	)
	return lines.map(
		(children, i) =>
			new DocxParagraph({
				alignment: r.kind === 'chapter' && i === 0 ? AlignmentType.CENTER : undefined,
				indent: r.kind === 'chapter' && i === 0 ? undefined : { left: EM, hanging: EM },
				children,
			}),
	)
}

export function inlineToDocx(rows: CompareRow[], opts: DocxCompareOptions = {}): Promise<Buffer> {
	const w = docWords(opts.lang)
	const list = shownRows(rows, opts.omitUnchanged)
	const children: DocxParagraph[] = [
		new DocxParagraph({
			alignment: AlignmentType.CENTER,
			children: [
				new TextRun({ text: w.deletedText, color: 'C02626', strike: true }),
				new TextRun(isLatinLang(opts.lang) ? '  ' : '　'),
				new TextRun({ text: w.addedText, color: '1D4ED8', underline: {} }),
			],
		}),
	]
	list.forEach((r, i) => {
		if (i) children.push(articleGap())
		if (r.status === 'omitted') children.push(centered(w.omitted))
		else children.push(...inlineParas(r))
	})
	return compareDoc(children, opts, false)
}
