import { LineRuleType, Paragraph as DocxParagraph } from 'docx'
import { docStyle, layoutArticle, resolveRefs, type Article, type ArticleLayout, type Item, type LegalDoc, type Paragraph } from '../legal-parser'
import { indentStep } from '../legal-layout'
import { isLatinDoc } from '../legal-styles'
import { mergeProps, type CdProps } from '../cd-prop'
import { attachBlocks, inherited, para, plain, runs, textParas } from './primitives'
import type { Block, Ctx } from './types'
import { LT, emWidth } from './units'

const hangOf = (doc: LegalDoc, head: string, left: number) =>
	doc.config.paragraph.hang === 'text' && head ? { left: left - 1 + emWidth(head), hanging: emWidth(head) } : { left, hanging: 1 }

function items(list: Item[], out: Block[], ctx: Ctx, inherit?: CdProps) {
	const { doc } = ctx
	for (const it of list) {
		const props = mergeProps(inherit, it.props)
		const h = hangOf(doc, `${it.label}　`, it.level + 1 + indentStep(doc))
		textParas(`${it.label}　`, it.text, h.left, h.hanging, out, ctx, { props })
		attachBlocks(it.blocks, it.level + 1 + indentStep(doc), out, ctx, it.blockProps, inherited(props))
		items(it.children, out, ctx, inherited(props))
	}
}

export function paragraphs(list: Paragraph[], out: Block[], ctx: Ctx, head?: string, inherit?: CdProps, first?: CdProps) {
	const { doc } = ctx
	list.forEach((p, idx) => {
		const lead = idx === 0 && head ? `${head}　` : ''
		const label = p.label ? `${p.label}　` : ''
		const left = lead ? 1 : 1 + indentStep(doc)
		const props = mergeProps(inherit, idx === 0 ? first : undefined, p.props)
		const h = hangOf(doc, `${lead}${label}`, left)
		textParas(`${lead}${label}`, p.text, h.left, h.hanging, out, ctx, { props })
		attachBlocks(p.blocks, 1 + indentStep(doc), out, ctx, p.blockProps, inherited(props))
		items(p.items, out, ctx, inherited(props))
	})
}

function latinItems(list: Item[], out: Block[], ctx: Ctx, base: number, inherit?: CdProps) {
	for (const it of list) {
		const props = mergeProps(inherit, it.props)
		const left = (base + it.level + 1) * LT
		textParas(it.label ? `${it.label}\t` : '', it.text, left, it.label ? LT : 0, out, ctx, { props })
		attachBlocks(it.blocks, left, out, ctx, it.blockProps, inherited(props))
		latinItems(it.children, out, ctx, base, inherited(props))
	}
}

function latinParagraphs(list: Paragraph[], out: Block[], ctx: Ctx, lead?: { text: string; bold?: boolean }, inherit?: CdProps, first?: CdProps) {
	const labeled = list.some((p) => p.label)
	list.forEach((p, idx) => {
		const props = mergeProps(inherit, idx === 0 ? first : undefined, p.props)
		const left = labeled ? LT : 0
		const label = p.label ? `${p.label}\t` : ''
		if (idx === 0 && lead) {
			out.push(
				new DocxParagraph({
					children: [
						...runs(ctx, `${lead.text} `, { bold: true, props }),
						...runs(ctx, `${p.label ? `${p.label} ` : ''}${plain(p.text, ctx.doc)}`, { props }),
					],
				}),
			)
		} else textParas(label, p.text, left, p.label ? LT : 0, out, ctx, { props })
		attachBlocks(p.blocks, left, out, ctx, p.blockProps, inherited(props))
		latinItems(p.items, out, ctx, labeled ? 0 : -1, inherited(props))
	})
}

function latinArticle(a: Article, lay: Extract<ArticleLayout, { kind: 'latin' }>, out: Block[], ctx: Ctx, own?: CdProps) {
	const style = docStyle(ctx.doc)
	const body = inherited(own)
	const title = lay.title ? plain(a.title, ctx.doc) : ''
	const label = style.headLabel(a.label)
	const titleText = title ? `${title}${style.titleSuffix(title)}` : ''
	if (lay.head === 'stacked') {
		out.push(para(ctx, label, 0, 0, { center: true, props: own }))
		if (titleText) out.push(para(ctx, titleText, 0, 0, { center: true, bold: true, props: body }))
		latinParagraphs(a.paragraphs, out, ctx, undefined, body)
		return
	}
	const headRuns = () => [
		...runs(ctx, label, { bold: true, props: own }),
		...(titleText ? runs(ctx, ` ${titleText}`, { bold: true, allCaps: style.titleUpper, props: own }) : []),
	]
	if (lay.head === 'own') {
		out.push(new DocxParagraph({ pageBreakBefore: own?.break || undefined, keepNext: true, children: headRuns() }))
		latinParagraphs(a.paragraphs, out, ctx, undefined, body)
		return
	}
	const [first, ...rest] = a.paragraphs
	out.push(
		new DocxParagraph({
			pageBreakBefore: own?.break || undefined,
			children: [...headRuns(), ...runs(ctx, ` ${first.label ? `${first.label} ` : ''}${plain(first.text, ctx.doc)}`, { props: body })],
		}),
	)
	attachBlocks(first.blocks, 0, out, ctx, first.blockProps, body)
	latinItems(first.items, out, ctx, rest.some((p) => p.label) ? 0 : -1, body)
	if (rest.length) latinParagraphs(rest, out, ctx, undefined, body)
}

export const articleGap = () => new DocxParagraph({ spacing: { before: 0, after: 0, line: 120, lineRule: LineRuleType.EXACT }, children: [] })

export function article(a: Article, out: Block[], ctx: Ctx, inherit?: CdProps) {
	const lay = layoutArticle(a, ctx.doc)
	const own = mergeProps(inherit, a.props)
	const body = inherited(own)
	if (lay.kind === 'deleted') {
		const pad = isLatinDoc(ctx.doc) ? 0 : 1
		out.push(para(ctx, docStyle(ctx.doc).deletedLine(a.label), pad, pad, { props: own }))
		return
	}
	if (lay.kind === 'latin') return latinArticle(a, lay, out, ctx, own)
	if (lay.above) out.push(para(ctx, `（${resolveRefs(a.title, ctx.doc)}）`, 1, 0, { props: own }))
	const lead = lay.above ? body : own
	if (lay.head === 'own') {
		out.push(para(ctx, `${a.label}（${resolveRefs(a.title, ctx.doc)}）`, 0, 0, { bold: true, props: own }))
		paragraphs(a.paragraphs, out, ctx, undefined, body)
	} else if (lay.head === 'alone') out.push(para(ctx, a.label, 1, 1, { props: lead }))
	else paragraphs(a.paragraphs, out, ctx, a.label, body, lead?.break ? { break: true } : undefined)
}
