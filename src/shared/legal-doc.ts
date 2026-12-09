import type { SignatureChain } from './mdsig-chain'
import type { DocConfig, DocLinks } from './config'
import { legalStyle, type DocLang, type LegalStyle, type StyleId } from './legal-styles'
import type { CdProps } from './cd-prop'

export interface Item {
	level: number
	number: number
	branchPath?: number[]
	label: string
	text: string
	line: number
	children: Item[]
	blocks: string[]
	props?: CdProps
	blockProps?: (CdProps | undefined)[]
}

export interface Paragraph {
	number: number
	branchPath?: number[]
	label: string
	text: string
	line: number
	items: Item[]
	blocks: string[]
	props?: CdProps
	blockProps?: (CdProps | undefined)[]
}

export interface Article {
	id?: string
	title: string
	number: number
	branch: number
	deleted: boolean
	fixed?: number
	branchPath?: number[]
	label: string
	refLabel: string
	line: number
	paragraphs: Paragraph[]
	props?: CdProps
}

export type ChapterKind = 'chapter' | 'supplement' | 'appendix' | 'closing' | 'none'

export interface Chapter {
	kind: ChapterKind
	title: string
	number: number
	label: string
	line: number
	intro: Paragraph[]
	articles: Article[]
	raw: string
	props?: CdProps
	parts?: RawPart[]
}

export interface RawPart {
	md: string
	props?: CdProps
	toc?: true
	signatures?: true
}

export interface LegalDoc {
	title: string
	config: DocConfig
	warnings: string[]
	preamble: string
	preambleParts?: RawPart[]
	cover?: { line: number; end: number; parts: RawPart[] }
	toc?: { line: number }
	signatures?: SignatureChain
	signatureTable?: { line: number }
	chapters: Chapter[]
	refs: Record<string, Article>
	styleId: StyleId
	lang: DocLang
	links: DocLinks
	ext?: ExtDocs
}

export type ExtDoc = LegalDoc | { missing: string; pending?: true }
export type ExtDocs = Record<string, ExtDoc>

export const isExtDoc = (d: ExtDoc | undefined): d is LegalDoc => !!d && !('missing' in d)

export function withLinks(doc: LegalDoc, ext: ExtDocs | undefined): LegalDoc {
	return ext ? { ...doc, ext } : doc
}

// 警告の先頭の行番号（1 始まり）。行番号がなければ 0。日本語の「3行目:」と英語の「Line 3:」のどちらも読む
export function warningLine(warning: string): number {
	const m = /^(?:(\d+)行目|Line (\d+):)/.exec(warning)
	return m ? Number(m[1] ?? m[2]) : 0
}

export const docStyle = (doc: Pick<LegalDoc, 'styleId' | 'lang' | 'config'>): LegalStyle => legalStyle(doc.styleId ?? 'ja', doc.config, doc.lang ?? 'ja')
