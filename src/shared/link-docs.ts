import { parseUncached } from './legal-parse'
import { onLocale } from './i18n'
import type { ExtDocs, LegalDoc } from './legal-doc'
import type { ResolvedLinks } from './dto/links'

const parsed = new Map<string, LegalDoc>()
const PARSED_MAX = 32
onLocale(() => parsed.clear())

function parseExt(source: string): LegalDoc {
	const hit = parsed.get(source)
	if (hit) {
		parsed.delete(source)
		parsed.set(source, hit)
		return hit
	}
	const doc = parseUncached(source)
	doc.links = Object.create(null)
	parsed.set(source, doc)
	if (parsed.size > PARSED_MAX) parsed.delete(parsed.keys().next().value!)
	return doc
}

export function extDocsOf(resolved: ResolvedLinks | null | undefined): ExtDocs | undefined {
	if (!resolved) return undefined
	const out: ExtDocs = Object.create(null)
	for (const [alias, r] of Object.entries(resolved)) {
		out[alias] = typeof r.source === 'string' ? parseExt(r.source) : { missing: r.error ?? '' }
	}
	return out
}
