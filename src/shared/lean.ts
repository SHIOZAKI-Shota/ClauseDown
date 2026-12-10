import { parseLegal } from './legal-parse'
import { collectRefs, refOk, type RefHit } from './legal-refs'
import { isExtDoc, withLinks, type Article, type ExtDocs, type LegalDoc } from './legal-doc'
import { articlePaths, conflicts, litOf, neverApplies, normTarget, pathExists, type Located, type Modality, type Norm } from './norms'

const LEAN_TOOLCHAIN = 'leanprover/lean4:v4.36.0'

export interface LeanLine {
	file: string
	line: number
	doc: string
	docLine: number
	kind: 'ref' | 'nodup' | 'conflict' | 'never' | 'conflicts'
}

export interface LeanProject {
	files: Record<string, string>
	lineMap: LeanLine[]
	expect: { refs: number; unresolved: number; nodup: number; conflicts: number; never: number }
}

export interface LeanInput {
	path: string
	source: string
	ext?: ExtDocs
	norms?: Record<string, Norm[]>
	toolchain?: string
}

const KERNEL = `namespace ClauseDown

structure Article where
  key : Nat
  deleted : Bool
  paths : List (List Nat)

structure Doc where
  key : Nat
  articles : List Article

structure Ref where
  toDoc : Nat
  toArticle : Option Nat
  path : List Nat

def nodup : List Nat → Bool
  | [] => true
  | x :: xs => !xs.contains x && nodup xs

def Doc.keysNodup (d : Doc) : Bool := nodup (d.articles.map (·.key))

def resolves (ds : List Doc) (r : Ref) : Bool :=
  match ds.find? (fun d => d.key == r.toDoc) with
  | none => false
  | some d =>
    match r.toArticle with
    | none => true
    | some k =>
      match d.articles.find? (fun a => a.key == k) with
      | none => false
      | some a => !a.deleted && (r.path.isEmpty || a.paths.contains r.path)

end ClauseDown
`

const DEONTIC = `namespace ClauseDown

inductive Modality where
  | required
  | prohibited
  | allowed
deriving DecidableEq

structure Lit where
  atom : Nat
  pos : Bool
deriving DecidableEq

structure Norm where
  key : Nat
  actor : Nat
  action : Nat
  m : Modality
  cond : List Lit

axiom Required : Prop → Prop
axiom Prohibited : Prop → Prop
axiom Allowed : Prop → Prop
axiom required_prohibited_excl (p : Prop) : Required p → Prohibited p → False
axiom allowed_prohibited_excl (p : Prop) : Allowed p → Prohibited p → False

def Modality.holds : Modality → Prop → Prop
  | .required, p => Required p
  | .prohibited, p => Prohibited p
  | .allowed, p => Allowed p

abbrev Sat (w : Nat → Bool) (c : List Lit) : Prop := ∀ l, l ∈ c → w l.atom = l.pos

def Norm.holds (w : Nat → Bool) (act : Nat → Nat → Prop) (n : Norm) : Prop :=
  Sat w n.cond → n.m.holds (act n.actor n.action)

def clash : Modality → Modality → Bool
  | .required, .prohibited => true
  | .prohibited, .required => true
  | .allowed, .prohibited => true
  | .prohibited, .allowed => true
  | _, _ => false

def consistent (c : List Lit) : Bool :=
  c.all fun l => !c.any fun o => o.atom == l.atom && o.pos != l.pos

def conflict (a b : Norm) : Bool :=
  a.actor == b.actor && a.action == b.action && clash a.m b.m && consistent (a.cond ++ b.cond)

def pairs : List Norm → List (Norm × Norm)
  | [] => []
  | n :: ns => ns.map (fun m => (n, m)) ++ pairs ns

def conflicts (ns : List Norm) : List (Nat × Nat) :=
  (pairs ns).filterMap fun p => if conflict p.1 p.2 then some (p.1.key, p.2.key) else none

end ClauseDown
`

const LAKEFILE = `name = "clausedown"
defaultTargets = ["ClauseDown"]

[[lean_lib]]
name = "ClauseDown"
`

const comment = (s: string): string =>
	s
		.replace(/[\r\n]+/g, ' ')
		.replace(/-\//g, '- /')
		.replace(/\/-/g, '/ -')

class Names {
	private map = new Map<string, number>()
	readonly list: string[] = []
	of(name: string): number {
		let n = this.map.get(name)
		if (n === undefined) {
			n = this.list.length
			this.map.set(name, n)
			this.list.push(name)
		}
		return n
	}
	has(name: string): boolean {
		return this.map.has(name)
	}
}

interface DocEntry {
	key: number
	alias: string
	doc: LegalDoc
	ids: Names
	articles: Article[]
}

const natList = (xs: number[]) => `[${xs.join(', ')}]`
const paths = (a: Article) => `[${articlePaths(a).map(natList).join(', ')}]`
const lean = (lines: string[]) => lines.join('\n') + '\n'
const MODALITY: Record<Modality, string> = { required: '.required', prohibited: '.prohibited', allowed: '.allowed' }

function articlesOf(doc: LegalDoc): Article[] {
	return doc.chapters.flatMap((c) => c.articles).filter((a) => !!a.id)
}

function expectedRef(h: RefHit): boolean {
	if (!refOk(h.status)) return false
	if (h.status === 'doc') return true
	return !!h.article && !h.article.deleted && pathExists(h.article, h.path)
}

export function leanProject(input: LeanInput): LeanProject {
	const main = withLinks(parseLegal(input.source), input.ext)
	const docs = new Names()
	const entries: DocEntry[] = []
	const add = (alias: string, doc: LegalDoc) => {
		const e: DocEntry = { key: docs.of(alias), alias, doc, ids: new Names(), articles: articlesOf(doc) }
		for (const a of e.articles) e.ids.of(a.id!)
		entries.push(e)
		return e
	}
	add('', main)
	for (const alias of Object.keys(input.ext ?? {}).sort()) {
		const d = input.ext![alias]
		if (isExtDoc(d)) add(alias, d)
	}
	const entryOf = (alias: string) => entries.find((e) => e.alias === alias)

	const lineMap: LeanLine[] = []
	const expect = { refs: 0, unresolved: 0, nodup: 0, conflicts: 0, never: 0 }

	const docsLean = ['import ClauseDown.Kernel', '', 'namespace ClauseDown.Docs', '', 'open ClauseDown', '']
	for (const e of entries) {
		docsLean.push(`/-- ${comment(e.alias ? `${e.alias}: ${e.doc.title}` : `${input.path}: ${e.doc.title}`)} -/`)
		docsLean.push(`def d${e.key} : Doc := { key := ${e.key}, articles := [`)
		e.articles.forEach((a, i) => {
			const sep = i < e.articles.length - 1 ? ',' : ''
			docsLean.push(`  { key := ${e.ids.of(a.id!)}, deleted := ${a.deleted}, paths := ${paths(a)} }${sep} -- ${comment(`${a.id} ${a.refLabel}`)}`)
		})
		docsLean.push('] }', '')
	}
	docsLean.push(`def docs : List Doc := [${entries.map((e) => `d${e.key}`).join(', ')}]`, '')

	const refsLean = ['import ClauseDown.Docs', '', 'namespace ClauseDown.Refs', '', 'open ClauseDown ClauseDown.Docs', '', 'set_option maxRecDepth 100000', '']
	const mark = (file: string, out: string[], kind: LeanLine['kind'], doc: string, docLine: number) => {
		out.push(`-- cd:${kind}:${docLine + 1}`)
		lineMap.push({ file, line: out.length, doc, docLine, kind })
	}

	for (const e of entries) {
		const ok = new Set(e.articles.map((a) => a.id)).size === e.articles.length
		mark('ClauseDown/Refs.lean', refsLean, 'nodup', e.alias, 0)
		refsLean.push(`theorem nodup_d${e.key} : d${e.key}.keysNodup = ${ok} := by decide`, '')
		expect.nodup++
	}

	const hits = collectRefs(input.source, main)
	hits.forEach((h, i) => {
		const alias = h.alias ?? ''
		const target = entryOf(alias)
		const toDoc = target ? target.key : docs.of(alias)
		const toArticle = h.status === 'doc' || !h.id ? 'none' : `some ${target ? target.ids.of(h.id) : 0}`
		const want = expectedRef(h)
		mark('ClauseDown/Refs.lean', refsLean, 'ref', '', h.line)
		refsLean.push(`/-- ${comment(h.raw)} -/`)
		refsLean.push(
			`theorem ref_${i} : resolves docs { toDoc := ${toDoc}, toArticle := ${toArticle}, path := ${natList(h.path)} } = ${want} := by decide`,
			'',
		)
		expect.refs++
		if (!want) expect.unresolved++
	})

	const files: Record<string, string> = {
		'lakefile.toml': LAKEFILE,
		'lean-toolchain': `${input.toolchain ?? LEAN_TOOLCHAIN}\n`,
		'ClauseDown/Kernel.lean': KERNEL,
		'ClauseDown/Deontic.lean': DEONTIC,
	}
	const roots = ['ClauseDown.Kernel', 'ClauseDown.Deontic', 'ClauseDown.Docs', 'ClauseDown.Refs']

	const located: Located<Norm>[] = []
	for (const e of entries) {
		for (const n of input.norms?.[e.alias] ?? []) located.push({ doc: e.alias, norm: n })
	}
	if (located.length) {
		files['ClauseDown/Norms.lean'] = lean(normsLean(located, entries, lineMap, expect))
		roots.push('ClauseDown.Norms')
	}

	files['ClauseDown/Docs.lean'] = lean(docsLean)
	files['ClauseDown/Refs.lean'] = lean(refsLean)
	files['ClauseDown.lean'] = lean(roots.map((r) => `import ${r}`))
	files['README.md'] = readme(input.path, entries, expect)
	return { files: sortKeys(files), lineMap, expect }
}

function normsLean(located: Located<Norm>[], entries: DocEntry[], lineMap: LeanLine[], expect: LeanProject['expect']): string[] {
	const actors = new Names()
	const actions = new Names()
	const atoms = new Names()
	const file = 'ClauseDown/Norms.lean'
	const out = ['import ClauseDown.Deontic', '', 'namespace ClauseDown.Norms', '', 'open ClauseDown', '', 'set_option maxRecDepth 100000', '']
	const lineOf = (l: Located<Norm>) => {
		const e = entries.find((x) => x.alias === l.doc)
		return e ? normTarget(l.norm, e.doc).line : -1
	}
	const mark = (kind: LeanLine['kind'], l: Located<Norm>) => {
		const docLine = lineOf(l)
		out.push(`-- cd:${kind}:${docLine + 1}`)
		lineMap.push({ file, line: out.length, doc: l.doc, docLine, kind })
	}
	located.forEach((l, i) => {
		const n = l.norm
		const cond = n.when.map(litOf).map((x) => `⟨${atoms.of(x.atom)}, ${x.pos}⟩`)
		out.push(
			`/-- ${comment(`${l.doc || '本文'} ${n.id} ${n.ref} ${n.actor} ${n.modality} ${n.action}${n.when.length ? ` when ${n.when.join(', ')}` : ''}`)} -/`,
		)
		out.push(
			`def n${i} : Norm := { key := ${i}, actor := ${actors.of(n.actor)}, action := ${actions.of(n.action)}, m := ${MODALITY[n.modality]}, cond := [${cond.join(', ')}] }`,
			'',
		)
	})
	out.push(`def norms : List Norm := [${located.map((_, i) => `n${i}`).join(', ')}]`, '')
	const index = (l: Located<Norm>) => located.indexOf(l)

	const found = conflicts(located)
	for (const [a, b] of found) {
		const i = index(a)
		const j = index(b)
		const w = witness([...a.norm.when, ...b.norm.when], atoms)
		const [first, second] = a.norm.modality === 'prohibited' ? [`h${j}`, `h${i}`] : [`h${i}`, `h${j}`]
		const axiom = a.norm.modality === 'required' || b.norm.modality === 'required' ? 'required_prohibited_excl' : 'allowed_prohibited_excl'
		mark('conflict', a)
		out.push(`def w${i}_${j} : Nat → Bool := ${w}`)
		out.push(`theorem conflict_${i}_${j} (act : Nat → Nat → Prop) (h${i} : n${i}.holds w${i}_${j} act) (h${j} : n${j}.holds w${i}_${j} act) : False :=`)
		out.push(`  ${axiom} _ (${first} (by decide)) (${second} (by decide))`, '')
		expect.conflicts++
	}
	mark('conflicts', located[0])
	out.push(`theorem all_conflicts : conflicts norms = [${found.map(([a, b]) => `(${index(a)}, ${index(b)})`).join(', ')}] := by decide`, '')

	located.forEach((l, i) => {
		if (!neverApplies(l.norm)) return
		const lits = l.norm.when.map(litOf)
		const p = lits.find((x) => x.pos && lits.some((o) => o.atom === x.atom && !o.pos))!
		const k = atoms.of(p.atom)
		mark('never', l)
		out.push(`theorem never_${i} (w : Nat → Bool) : ¬ Sat w n${i}.cond := fun h =>`)
		out.push(`  absurd ((h ⟨${k}, true⟩ (by decide)).symm.trans (h ⟨${k}, false⟩ (by decide))) (by decide)`, '')
		expect.never++
	})
	return out
}

function witness(when: string[], atoms: Names): string {
	const lits = when.map(litOf)
	const set = [...new Map(lits.map((l) => [atoms.of(l.atom), l.pos])).entries()].sort((x, y) => x[0] - y[0])
	if (!set.length) return 'fun _ => true'
	return `fun x => ${set.map(([k, pos]) => `if x = ${k} then ${pos} else`).join(' ')} true`
}

function readme(path: string, entries: DocEntry[], expect: LeanProject['expect']): string {
	return [
		`# ${path}`,
		'',
		'ClauseDown から書き出した Lean 4 のプロジェクトです。',
		'',
		...entries.map((e) => `- d${e.key}: ${e.alias ? `${e.alias}（${e.doc.title}）` : e.doc.title}`),
		'',
		`参照 ${expect.refs} 件（うち解決しない ${expect.unresolved} 件）、規範の衝突 ${expect.conflicts} 件、適用されない規範 ${expect.never} 件`,
		'',
		'```sh',
		'lake build',
		'```',
		'',
	].join('\n')
}

function sortKeys<T>(o: Record<string, T>): Record<string, T> {
	return Object.fromEntries(
		Object.keys(o)
			.sort()
			.map((k) => [k, o[k]]),
	)
}

interface LeanFailure {
	file: string
	line: number
	message: string
	origin?: LeanLine
}

const LEAN_ERROR_RE = /(?:^|\s)(?:\.\/)*(ClauseDown(?:\/[^\s:]+)?\.lean):(\d+):\d+:\s*(?:error:\s*)?(.*)$/

const LEAN_LOG_LINE_RE = /^(?:error|warning|info|trace|Some required|- |[✖⚠✔ℹ])/

export function leanFailures(log: string, lineMap: LeanLine[]): LeanFailure[] {
	const out: LeanFailure[] = []
	const lines = log.split('\n')
	lines.forEach((raw, i) => {
		if (!/error/i.test(raw)) return
		const m = LEAN_ERROR_RE.exec(raw.trim())
		if (!m) return
		const file = m[1]
		const line = Number(m[2])
		if (out.some((f) => f.file === file && f.line === line)) return
		const rest = lines.slice(i + 1)
		const end = rest.findIndex((l) => !l.trim() || LEAN_LOG_LINE_RE.test(l))
		const more = end < 0 ? rest : rest.slice(0, end)
		const message = [m[3], ...more]
			.map((l) => l.trim())
			.filter(Boolean)
			.join(' ')
		out.push({ file, line, message, origin: lineMap.findLast((l) => l.file === file && l.line <= line) })
	})
	return out
}
