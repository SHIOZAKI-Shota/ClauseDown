import { isLatinDoc } from './legal-styles'
import { stripInlineProps } from './cd-prop'
import { docStyle, type Article, type Chapter, type Item, type LegalDoc, type Paragraph } from './legal-doc'
import { resolveRefs } from './legal-refs'

export const articleTitle = (a: Article, doc: LegalDoc): string => (a.title ? stripInlineProps(resolveRefs(a.title, doc)) : '')

export const shownTitle = (a: Article, doc: LegalDoc): string => (doc.config.article.title === 'none' || a.deleted ? '' : articleTitle(a, doc))

export type ArticleLayout =
	| { kind: 'deleted' }
	| { kind: 'ja'; above: boolean; head: 'own' | 'alone' | 'runIn' }
	| { kind: 'latin'; head: 'stacked' | 'own' | 'runIn'; title: string; lines: string[]; runIn: string | null }

export function layoutArticle(a: Article, doc: LegalDoc): ArticleLayout {
	if (a.deleted) return { kind: 'deleted' }
	if (isLatinDoc(doc)) {
		const style = docStyle(doc)
		const title = shownTitle(a, doc)
		const h = style.head(a.label, title, !!a.paragraphs[0]?.label)
		const head = style.headKind === 'stacked' ? 'stacked' : h.runIn === null || !a.paragraphs.length ? 'own' : 'runIn'
		return { kind: 'latin', head, title, lines: h.lines, runIn: h.runIn }
	}
	const style = doc.config.article.title
	return {
		kind: 'ja',
		above: style === 'above' && !!a.title,
		head: style === 'inline' && a.title ? 'own' : a.paragraphs.length ? 'runIn' : 'alone',
	}
}

export const indentStep = (doc: LegalDoc) => (doc.config.paragraph.indent === 'nested' ? 1 : 0)

function* itemNodes(items: Item[]): Generator<Item> {
	for (const it of items) {
		yield it
		yield* itemNodes(it.children)
	}
}

export function* textNodes(paras: Paragraph[]): Generator<Paragraph | Item> {
	for (const p of paras) {
		yield p
		yield* itemNodes(p.items)
	}
}

export function* chapterNodes(ch: Chapter): Generator<Paragraph | Item> {
	yield* textNodes(ch.intro)
	for (const a of ch.articles) yield* textNodes(a.paragraphs)
}
