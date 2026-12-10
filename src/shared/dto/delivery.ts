import type { ForgeKind } from '../forge'
import type { DocStyle } from '../prefs'
import type { UsedLink } from './links'

export type DeliveryItem = 'docPdf' | 'docDocx' | 'cmpPdf' | 'cmpDocx'

export interface DeliverInput {
	docPath: string
	oid: string
	baseOid?: string
	effectiveDate?: string
	to: string
	memo: string
	items: DeliveryItem[]
	publishRelease: boolean
	sign?: boolean
	pin?: string
	certId?: string
}

export interface DeliveryRecord {
	id: string
	docPath: string
	title: string
	client: string
	oid: string
	baseOid?: string
	effectiveDate?: string
	to: string
	memo: string
	items: DeliveryItem[]
	signed?: boolean
	received?: {
		file: string
		at: string
		by: string
		signers: string[]
		kind?: 'pdf' | 'cdsign'
		agreement?: 'none' | 'complete' | 'pending' | 'violated' | 'undetermined' | 'unsupported' | 'invalid'
	}[]
	files: string[]
	folder: string
	at: string
	by: string
	releaseUrl?: string
	releaseError?: string
	releaseForge?: ForgeKind
	links?: UsedLink[]
}

export interface DocBase {
	dir: string
	docPath: string
}

export interface ExportSign {
	sign?: boolean
	pin?: string
	certId?: string
}

export type ExportRequest =
	| ({ kind: 'doc'; format: 'pdf' | 'docx' | 'html' | 'md' | 'lean'; source: string; name: string; style?: DocStyle } & Partial<DocBase> & ExportSign)
	| ({
			kind: 'compare'
			format: 'pdf' | 'docx'
			oldSource: string
			newSource: string
			title: string
			name: string
			omitUnchanged: boolean
			compareStyle?: 'table' | 'inline'
			style?: DocStyle
			oldOid?: string
			newOid?: string
	  } & Partial<DocBase> &
			ExportSign)
