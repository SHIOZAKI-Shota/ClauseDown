import { Paragraph as DocxParagraph, Table } from 'docx'
import type { LegalDoc } from '../legal-parser'

export type Figures = Map<string, { png: Uint8Array; width: number; height: number }>
export type Images = Map<string, { data: Uint8Array; type: 'png' | 'jpg' | 'gif'; width: number; height: number }>

export type Block = DocxParagraph | Table

export interface Ctx {
	doc: LegalDoc
	figures?: Figures
	images?: Images
	width: number
	signatures?: string[][]
	basePt: number
}
