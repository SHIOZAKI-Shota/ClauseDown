import YAML from 'yaml'
import { collectRefs, refOk } from './legal-refs'
import type { LegalDoc } from './legal-doc'

export { NORMS_EXT, normsPath } from './doc-path'

export const MODALITIES = ['required', 'prohibited', 'allowed'] as const
export type Modality = (typeof MODALITIES)[number]
type NormStatus = 'draft' | 'accepted'

export interface Norm {
	id: string
	ref: string
	modality: Modality
	actor: string
	action: string
	when: string[]
	note?: string
	status: NormStatus
}

interface NormSet {
	version: 1
	norms: Norm[]
}

const NORM_ID_RE = /^[\w-]{1,64}$/
const TEXT_MAX = 200
const NORMS_MAX = 2000

const text = (v: unknown, max = TEXT_MAX): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function cleanNorms(input: unknown): { norms: Norm[]; errors: string[] } {
	const list = (input as { norms?: unknown } | null)?.norms
	const errors: string[] = []
	if (!Array.isArray(list)) return { norms: [], errors: input == null ? [] : ['norms'] }
	const seen = new Set<string>()
	const norms: Norm[] = []
	for (const [i, raw] of list.slice(0, NORMS_MAX).entries()) {
		const r = (raw ?? {}) as Record<string, unknown>
		const id = text(r.id, 64)
		const modality = MODALITIES.find((m) => m === r.modality)
		const ref = text(r.ref)
		const actor = text(r.actor)
		const action = text(r.action)
		if (!NORM_ID_RE.test(id) || seen.has(id) || !modality || !/^\[\[[^\]]+\]\]$/.test(ref) || !actor || !action) {
			errors.push(`norms[${i}]`)
			continue
		}
		seen.add(id)
		const when = Array.isArray(r.when) ? r.when.map((w) => text(w)).filter((w) => w && w !== '!') : []
		const note = text(r.note, 1000)
		norms.push({ id, ref, modality, actor, action, when, ...(note ? { note } : {}), status: r.status === 'accepted' ? 'accepted' : 'draft' })
	}
	return { norms, errors }
}

export type NormBody = Pick<Norm, 'modality' | 'actor' | 'action' | 'when'>

const MODALITY_WORDS: Record<string, Modality> = {
	義務: 'required',
	禁止: 'prohibited',
	許可: 'allowed',
	required: 'required',
	prohibited: 'prohibited',
	allowed: 'allowed',
}

export const normTokens = (line: string): string[] =>
	line
		.trim()
		.split(/[\s\u3000]+/)
		.filter(Boolean)

const modalityOf = (word: string): Modality | undefined => (Object.hasOwn(MODALITY_WORDS, word.toLowerCase()) ? MODALITY_WORDS[word.toLowerCase()] : undefined)

export function parseNormLine(line: string): NormBody | null {
	const [word, actor, action, ...when] = normTokens(line)
	const modality = word ? modalityOf(word) : undefined
	if (!modality || !actor || !action) return null
	return { modality, actor, action, when: when.filter((w) => w !== '!') }
}

export const formatNormLine = (n: NormBody, words: Record<Modality, string>): string => [words[n.modality], n.actor, n.action, ...n.when].join(' ')

export function nextNormId(norms: Pick<Norm, 'id'>[]): string {
	const used = new Set(norms.map((n) => n.id))
	let k = norms.length + 1
	while (used.has(`n${k}`)) k++
	return `n${k}`
}

export function refAtLine(doc: LegalDoc, line: number): { ref: string; line: number; article: string; paragraph?: number } | null {
	const a = doc.chapters.flatMap((c) => c.articles).findLast((x) => x.line <= line)
	const id = a && Object.keys(doc.refs).find((k) => doc.refs[k] === a)
	if (!a || !id || a.deleted) return null
	const p = a.paragraphs.length > 1 ? a.paragraphs.findLast((x) => x.line >= 0 && x.line <= line && !x.branchPath) : undefined
	return { ref: p ? `[[${id}:${p.number}]]` : `[[${id}]]`, line: a.line, article: a.refLabel, ...(p ? { paragraph: p.number } : {}) }
}

export function readNorms(yaml: string): { norms: Norm[]; errors: string[] } {
	try {
		return cleanNorms(YAML.parse(yaml))
	} catch {
		return { norms: [], errors: ['yaml'] }
	}
}

export function writeNorms(norms: Norm[]): string {
	const set: NormSet = { version: 1, norms: norms.map((n) => ({ ...n, when: [...n.when] })) }
	return YAML.stringify(set)
}

export interface Lit {
	atom: string
	pos: boolean
}

export const litOf = (w: string): Lit => (w.startsWith('!') ? { atom: w.slice(1).trim(), pos: false } : { atom: w, pos: true })

export const consistent = (lits: Lit[]): boolean => lits.every((l) => !lits.some((o) => o.atom === l.atom && o.pos !== l.pos))

export function clash(a: Modality, b: Modality): boolean {
	return a !== b && (a === 'prohibited' || b === 'prohibited')
}

export interface Located<T> {
	doc: string
	norm: T
}

export function conflicts<T extends Norm>(norms: Located<T>[]): [Located<T>, Located<T>][] {
	const out: [Located<T>, Located<T>][] = []
	for (let i = 0; i < norms.length; i++) {
		for (let j = i + 1; j < norms.length; j++) {
			const a = norms[i].norm
			const b = norms[j].norm
			if (a.actor === b.actor && a.action === b.action && clash(a.modality, b.modality) && consistent([...a.when, ...b.when].map(litOf))) {
				out.push([norms[i], norms[j]])
			}
		}
	}
	return out
}

export const neverApplies = (n: Norm): boolean => !consistent(n.when.map(litOf))

interface NormTarget {
	line: number
	ok: boolean
}

export function normTarget(n: Norm, doc: LegalDoc): NormTarget {
	const hit = collectRefs(n.ref, doc)[0]
	if (!hit?.article || hit.target) return { line: -1, ok: false }
	return { line: hit.article.line, ok: refOk(hit.status) && pathExists(hit.article, hit.path) }
}

export function articlePaths(a: { paragraphs: { number: number; branchPath?: number[]; items: ItemLike[] }[] }): number[][] {
	const out: number[][] = []
	const walk = (items: ItemLike[], prefix: number[]) => {
		for (const it of items) {
			if (it.branchPath) continue
			const p = [...prefix, it.number]
			out.push(p)
			walk(it.children, p)
		}
	}
	for (const p of a.paragraphs) {
		if (p.branchPath) continue
		out.push([p.number])
		walk(p.items, [p.number])
	}
	return out
}

interface ItemLike {
	number: number
	branchPath?: number[]
	children: ItemLike[]
}

export function pathExists(a: Parameters<typeof articlePaths>[0], path: number[]): boolean {
	if (!path.length) return true
	const key = path.join(':')
	return articlePaths(a).some((p) => p.join(':') === key)
}
