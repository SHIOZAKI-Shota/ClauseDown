import MarkdownIt from 'markdown-it'
import { lookupRef } from './legal-refs'
import {
	chapterHeading,
	docStyle,
	layoutArticle,
	resolveRefs,
	type Article,
	type ArticleLayout,
	type Item,
	type LegalDoc,
	type Paragraph,
} from './legal-parser'
import { docWords, isLatinDoc, type DocLang } from './legal-styles'
import { partLines, shownRows, type CompareRow, type InlinePart, type Part } from './article-diff'
import { renderBlock, renderRich, renderRichParts } from './blocks'
import { inlinePropsHtml, propsAttrs, type CdProps } from './cd-prop'
import { useMath } from './math'
import { useLocalImages } from './images'
import { t } from './i18n'
import { tocEntries, tocName, type TocEntry } from './toc'
import { SIGNATURE_TABLE_SLOT } from './mdsig-chain'
import { escHtml } from './escape'

const md = useLocalImages(useMath(new MarkdownIt({ html: false, linkify: false, breaks: true })))

function inline(text: string, doc: LegalDoc): string {
	const resolved = resolveRefs(text, doc, (id) => `[[${id}]]`)
	return inlinePropsHtml(
		md
			.renderInline(resolved)
			.replace(/\[\[([^\]]+)\]\]/g, (_, id) =>
				lookupRef(id.replace(/&amp;/g, '&'), doc).status === 'pending'
					? `<span class="cd-pending">[[${id}]]</span>`
					: `<span class="cd-missing" title="${escHtml(t().checks.missingTarget)}">[[${id}]]</span>`,
			),
	)
}

type Anchors = Map<Article, string> | null
const idOf = (a: Article, anchors: Anchors) => {
	const v = a.id ? `art-${a.id}` : anchors?.get(a)
	return v ? ` id="${escHtml(v)}"` : ''
}

const sepOf = (doc: LegalDoc) => (isLatinDoc(doc) ? ' ' : '　')
const num = (label: string, doc: LegalDoc) => (label ? `<span class="cd-num">${escHtml(label)}</span>${sepOf(doc)}` : '')
const hangText = (doc: LegalDoc) => !isLatinDoc(doc) && doc.config.paragraph.hang === 'text'
const line = (head: string, text: string, doc: LegalDoc) =>
	head && hangText(doc) ? `<span class="cd-lbl">${head}</span><span class="cd-txt">${text}</span>` : `${head}${text}`

function renderItems(items: Item[], doc: LegalDoc): string {
	return items
		.map(
			(it) =>
				`<p${propsAttrs(it.props, `cd-item cd-lv${Math.min(it.level, 4)}`)} data-line="${it.line}">${line(num(it.label, doc), inline(it.text, doc), doc)}</p>` +
				blocks(it.blocks, it.level + 1, it.blockProps) +
				renderItems(it.children, doc),
		)
		.join('')
}

function blocks(list: string[], level: number, props?: (CdProps | undefined)[]): string {
	return list.map((b, i) => `<div class="cd-attach cd-lv${Math.min(level, 4)}">${renderBlock(b, props?.[i])}</div>`).join('')
}

function renderParagraphs(paras: Paragraph[], doc: LegalDoc, head?: string, headHtml?: string): string {
	return paras
		.map((p, idx) => {
			const lead = idx === 0 && headHtml ? headHtml : idx === 0 && head ? `<span class="cd-num">${escHtml(head)}</span>　` : ''
			const cls = lead ? 'cd-para cd-first' : 'cd-para'
			const body =
				p.text || p.label || lead
					? `<p${propsAttrs(p.props, cls)} data-line="${p.line}">${line(`${lead}${num(p.label, doc)}`, inline(p.text, doc), doc)}</p>`
					: ''
			return `${body}${blocks(p.blocks, 1, p.blockProps)}${renderItems(p.items, doc)}`
		})
		.join('')
}

function deletedHtml(a: Article, doc: LegalDoc): string {
	if (!isLatinDoc(doc)) return `<p class="cd-para cd-first"><span class="cd-num">${escHtml(a.label)}</span>　削除</p>`
	const style = docStyle(doc)
	return `<p class="cd-para cd-first"><span class="cd-num cd-art-label">${escHtml(style.headLabel(a.label))}</span> ${escHtml(style.deletedWord)}</p>`
}

function jaArticleBody(a: Article, doc: LegalDoc, lay: Extract<ArticleLayout, { kind: 'ja' }>): string {
	const above = lay.above ? `<p class="cd-art-title">（${inline(a.title, doc)}）</p>` : ''
	if (lay.head === 'own')
		return `${above}<p class="cd-art-head"><span class="cd-num">${escHtml(a.label)}</span>（${inline(a.title, doc)}）</p>${renderParagraphs(a.paragraphs, doc)}`
	if (lay.head === 'alone') return `${above}<p class="cd-para cd-first"><span class="cd-num">${escHtml(a.label)}</span></p>`
	return above + renderParagraphs(a.paragraphs, doc, a.label)
}

function latinArticleBody(a: Article, doc: LegalDoc, lay: Extract<ArticleLayout, { kind: 'latin' }>): string {
	const style = docStyle(doc)
	const label = `<span class="cd-num cd-art-label">${escHtml(style.headLabel(a.label))}</span>`
	const title = lay.title ? `<span class="cd-art-name">${inline(a.title, doc)}${escHtml(style.titleSuffix(lay.title))}</span>` : ''
	if (lay.head === 'stacked')
		return `<p class="cd-art-head cd-stacked">${label}</p>${title ? `<p class="cd-art-title">${title}</p>` : ''}${renderParagraphs(a.paragraphs, doc)}`
	const lead = title ? `${label} ${title}` : label
	if (lay.head === 'own') return `<p class="cd-art-head">${lead}</p>${renderParagraphs(a.paragraphs, doc)}`
	return renderParagraphs(a.paragraphs, doc, undefined, `${lead} `)
}

function renderArticle(a: Article, doc: LegalDoc, anchors: Anchors): string {
	const lay = layoutArticle(a, doc)
	const body = lay.kind === 'deleted' ? deletedHtml(a, doc) : lay.kind === 'ja' ? jaArticleBody(a, doc, lay) : latinArticleBody(a, doc, lay)
	return `<div${propsAttrs(a.props, 'cd-article')}${idOf(a, anchors)} data-line="${a.line}">${body}</div>`
}

export interface RenderOptions {
	tocPages?: Map<string, number> | 'placeholder'
	part?: 'all' | 'cover' | 'body'
}

export const TOC_PLACEHOLDER = '000'

function renderToc(doc: LegalDoc, entries: TocEntry[], pages: RenderOptions['tocPages']): string {
	const items = entries
		.filter((e) => !e.deleted)
		.map((e) => {
			const page = pages === 'placeholder' ? TOC_PLACEHOLDER : (pages?.get(e.key)?.toString() ?? '')
			return `<li class="cd-toc-${e.kind}"><a href="#${escHtml(e.anchor)}"><span class="cd-toc-text">${escHtml(e.text)}</span><span class="cd-toc-leader"></span><span class="cd-toc-page">${page}</span></a></li>`
		})
		.join('')
	return `<nav class="cd-toc" data-line="${doc.toc!.line}"><p class="cd-toc-title">${escHtml(tocName(doc.lang))}</p><ol>${items}</ol></nav>`
}

export function renderCover(doc: LegalDoc): string {
	return doc.cover ? `<section class="cd-cover" data-line="${doc.cover.line}">${renderRichParts(doc.cover.parts)}</section>` : ''
}

export function renderDoc(doc: LegalDoc, opts: RenderOptions = {}): string {
	const part = opts.part ?? 'all'
	let html = isLatinDoc(doc)
		? `<article class="cd-doc cd-latin cd-style-${doc.styleId} cd-lang-${doc.lang}" lang="${doc.lang}">`
		: `<article class="cd-doc cd-indent-${doc.config.paragraph.indent}${doc.config.paragraph.hang === 'text' ? ' cd-hang-text' : ''}">`
	if (part !== 'body') html += renderCover(doc)
	if (part === 'cover') return html + `</article>`
	const entries = doc.toc ? tocEntries(doc) : []
	const anchors = doc.toc ? new Map(entries.filter((e) => e.article).map((e) => [e.article!, e.anchor])) : null
	return renderBody(doc, html, entries, anchors, opts)
}

function renderBody(doc: LegalDoc, start: string, entries: TocEntry[], anchors: Anchors, opts: RenderOptions): string {
	let html = start
	const parts = doc.preambleParts ?? []
	const tocFirst = parts[0]?.toc === true
	if (tocFirst) html += renderToc(doc, entries, opts.tocPages)
	if (doc.title) html += `<h1 class="cd-title">${escHtml(doc.title)}</h1>`
	const rest = tocFirst ? parts.slice(1) : parts
	if (rest.length)
		html += `<section class="cd-preamble">${rest.map((p) => (p.toc ? renderToc(doc, entries, opts.tocPages) : p.signatures ? SIGNATURE_TABLE_SLOT : renderRich(p.md, p.props))).join('')}</section>`
	else if (!doc.preambleParts && doc.preamble) html += `<section class="cd-preamble">${inlinePropsHtml(md.render(doc.preamble))}</section>`
	doc.chapters.forEach((ch, ci) => {
		const chId = doc.toc ? ` id="toc-c${ci}"` : ''
		const body = () => (ch.parts ? renderRichParts(ch.parts) : renderRich(ch.raw))
		if (ch.kind === 'appendix') {
			html += `<section${propsAttrs(ch.props, 'cd-appendix')} data-line="${ch.line}"><h2 class="cd-appendix-title"${chId}>${escHtml(chapterHeading(ch, doc))}</h2>${body()}</section>`
			return
		}
		if (ch.kind === 'closing') {
			html += `<section${propsAttrs(ch.props, 'cd-closing')} data-line="${ch.line}">${body()}</section>`
			return
		}
		html += `<section${propsAttrs(ch.props, `cd-chapter cd-${ch.kind}`)}>`
		const heading = chapterHeading(ch, doc)
		if (heading) html += `<h2 class="cd-chapter-title"${chId} data-line="${ch.line}">${escHtml(heading)}</h2>`
		html += renderParagraphs(ch.intro, doc)
		html += ch.articles.map((a) => renderArticle(a, doc, anchors)).join('')
		html += `</section>`
	})
	return html + `</article>`
}

const htmlLines = (lines: string[][]) => lines.map((l) => `<p>${l.join('') || '&nbsp;'}</p>`).join('')

const renderParts = (parts: Part[]) => htmlLines(partLines(parts, (p, s) => (p.changed ? `<u class="cd-chg">${escHtml(s)}</u>` : escHtml(s))))

const renderInline = (parts: InlinePart[]) =>
	htmlLines(
		partLines(parts, (p, s) => {
			const t = escHtml(s)
			return p.op === 'add' ? `<ins class="cd-ins">${t}</ins>` : p.op === 'del' ? `<del class="cd-del">${t}</del>` : t
		}),
	)

export function renderInlineDiff(rows: CompareRow[], opts: CompareOptions = {}): string {
	const words = docWords(opts.lang)
	const list = shownRows(rows, opts.omitUnchanged)
	const body = list
		.map((r) =>
			r.status === 'omitted'
				? `<div class="cd-inline-row cd-omit"><p>${words.omitted}</p></div>`
				: `<div class="cd-inline-row cd-${r.status} cd-row-${r.kind}">${renderInline(r.inline)}</div>`,
		)
		.join('')
	return `<div class="cd-inline">${body}</div>`
}

export interface CompareOptions {
	title?: string
	omitUnchanged?: boolean
	lang?: DocLang
}

export function renderCompareTable(rows: CompareRow[], opts: CompareOptions = {}): string {
	const words = docWords(opts.lang)
	const list = shownRows(rows, opts.omitUnchanged)
	const body = list
		.map((r) => {
			if (r.status === 'omitted') return `<tr class="cd-omit"><td>${words.omitted}</td><td>${words.omitted}</td></tr>`
			const cls = `cd-${r.status} cd-row-${r.kind}`
			const left = r.status === 'removed' ? `<p>${words.removed}</p>` : renderParts(r.newParts)
			const right = r.status === 'added' ? `<p>${words.added}</p>` : renderParts(r.oldParts)
			return `<tr class="${cls}"><td>${left}</td><td>${right}</td></tr>`
		})
		.join('')
	const caption = opts.title ? `<caption>${escHtml(opts.title)}</caption>` : ''
	return `<table class="cd-compare">${caption}<thead><tr><th>${words.revised}</th><th>${words.current}</th></tr></thead><tbody>${body}</tbody></table>`
}
