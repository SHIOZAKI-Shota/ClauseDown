import { findSignatureMarker, parseDocument, SIGNATURE_MARKER } from '@mdsig/core'

export interface SignatureChain {
	line: number
	count: number
}

const SECTION_MARKER_RE = /^<!--\s*\/?mdsig:section\b[^\n]*-->\s*$/

export const isSectionMarker = (html: string): boolean => SECTION_MARKER_RE.test(html.trim())

export const isSignaturesMarker = (html: string): boolean => html.replace(/[ \t]*\r?\n?$/, '') === SIGNATURE_MARKER

export const signaturesMarkerLine = (text: string): number | undefined => (text.includes(SIGNATURE_MARKER) ? findSignatureMarker(text).line : undefined)

export const SIGNATURE_TABLE_SLOT = '<div class="cd-mdsig-table" data-mdsig-table></div>'

export function blankChain(input: string): { text: string; chain?: SignatureChain } {
	if (!input.includes('<!-- md-signature')) return { text: input }
	const { chain } = parseDocument(input)
	if (!chain.length) return { text: input }
	const line = chain[0].line
	const lines = input.split(/\r\n|\r|\n/)
	const text = lines.map((l, i) => (i >= line - 1 ? '' : l)).join('\n')
	return { text, chain: { line, count: chain.length } }
}
