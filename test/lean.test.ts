import { describe, expect, it } from 'vitest'
import { leanFailures, leanProject } from '../src/shared/lean'
import { parseLegal } from '../src/shared/legal-parse'
import { conflicts, formatNormLine, neverApplies, nextNormId, normsPath, parseNormLine, readNorms, refAtLine, writeNorms, type Norm } from '../src/shared/norms'

const ext = { 基本: parseLegal('# 基本契約書\n\n### 秘密保持 {#秘密}\n\n1. 甲は\n2. 乙は\n   1. 一\n') }
const SRC = [
	'<!-- clausedown',
	'over_links:',
	'  基本: 基本.md',
	'  無効: 無効.md',
	'-->',
	'# 個別契約',
	'',
	'### 目的 {#目的}',
	'',
	'本契約は[[基本#秘密:2:1]]と[[基本#秘密:3]]と[[無い]]と[[無効#x]]による。',
	'',
	'### 削除 {#del .deleted}',
	'',
	'### 参照 {#ref}',
	'',
	'[[del]]、[[目的:1]]、[[基本]]',
	'',
].join('\n')

const norm = (id: string, modality: Norm['modality'], when: string[] = [], extra: Partial<Norm> = {}): Norm => ({
	id,
	ref: '[[目的]]',
	modality,
	actor: '乙',
	action: '開示',
	when,
	status: 'draft',
	...extra,
})

const theorems = (lean: string) => [...lean.matchAll(/theorem (ref_\d+) : .* = (true|false) := by decide/g)].map((m) => [m[1], m[2]])

describe('Lean のプロジェクトを作る', () => {
	const p = leanProject({ path: '個別.md', source: SRC, ext: { ...ext, 無効: { missing: '見つからない' } } })

	it('参照ごとに、解決するかどうかを定理にする', () => {
		expect(theorems(p.files['ClauseDown/Refs.lean'])).toEqual([
			['ref_0', 'true'],
			['ref_1', 'false'],
			['ref_2', 'false'],
			['ref_3', 'false'],
			['ref_4', 'false'],
			['ref_5', 'true'],
			['ref_6', 'true'],
		])
		expect(p.expect.refs).toBe(7)
	})

	it('参照先の文書の条と、有効な項・号を持つ', () => {
		const docs = p.files['ClauseDown/Docs.lean']
		expect(docs).toContain('paths := [[1], [2], [2, 1]] } -- 秘密 第1条')
		expect(docs).toContain('deleted := true')
		expect(docs).toContain('def docs : List Doc := [d0, d1]')
	})

	it('出力は毎回同じで、元の行を辿れる', () => {
		expect(leanProject({ path: '個別.md', source: SRC, ext: { ...ext, 無効: { missing: '見つからない' } } })).toEqual(p)
		const refs = p.files['ClauseDown/Refs.lean'].split('\n')
		const first = p.lineMap.find((l) => l.kind === 'ref')!
		expect(refs[first.line - 1]).toBe('-- cd:ref:10')
		expect(first.docLine).toBe(9)
		expect(Object.keys(p.files)).toEqual(Object.keys(p.files).toSorted())
	})

	it('コメントの中で Lean のコメントを閉じない', () => {
		const q = leanProject({ path: 'a.md', source: '# 題 -/ /-\n\n### 条 {#a}\n\n本文\n' })
		expect(q.files['ClauseDown/Docs.lean']).toContain('/-- a.md: 題 - / / - -/')
	})

	it('id の重複を定理にする', () => {
		const q = leanProject({ path: 'a.md', source: '# 題\n\n### 一 {#a}\n\n本文\n\n### 二 {#a}\n\n本文\n' })
		expect(q.files['ClauseDown/Refs.lean']).toContain('theorem nodup_d0 : d0.keysNodup = false := by decide')
	})
})

describe('規範', () => {
	const L = (n: Norm, doc = '') => ({ doc, norm: n })

	it('同じ人の同じ行為で、両立しない様相だけを衝突とする', () => {
		const pairs = (a: Norm['modality'], b: Norm['modality']) => conflicts([L(norm('a', a)), L(norm('b', b))]).length
		expect(pairs('required', 'prohibited')).toBe(1)
		expect(pairs('prohibited', 'allowed')).toBe(1)
		expect(pairs('required', 'allowed')).toBe(0)
		expect(pairs('required', 'required')).toBe(0)
		expect(conflicts([L(norm('a', 'required')), L(norm('b', 'prohibited', [], { actor: '甲' }))])).toEqual([])
		expect(conflicts([L(norm('a', 'required')), L(norm('b', 'prohibited', [], { action: '複製' }))])).toEqual([])
	})

	it('条件が両立しないときは衝突しない', () => {
		expect(conflicts([L(norm('a', 'required', ['承諾'])), L(norm('b', 'prohibited', ['!承諾']))])).toEqual([])
		expect(conflicts([L(norm('a', 'required', ['承諾'])), L(norm('b', 'prohibited', ['緊急']))])).toHaveLength(1)
	})

	it('条件が矛盾する規範は適用されない', () => {
		expect(neverApplies(norm('a', 'required', ['承諾', '!承諾']))).toBe(true)
		expect(neverApplies(norm('a', 'required', ['承諾']))).toBe(false)
	})

	it('YAML を読み書きし、不正な規範は外す', () => {
		const list = [norm('n1', 'required', ['承諾']), norm('n2', 'prohibited')]
		expect(readNorms(writeNorms(list)).norms).toEqual(list)
		const bad = readNorms('norms:\n  - id: n1\n    ref: x\n    modality: required\n    actor: 乙\n    action: 開示\n  - id: "a b"\n')
		expect(bad.norms).toEqual([])
		expect(bad.errors).toEqual(['norms[0]', 'norms[1]'])
		expect(readNorms('{').errors).toEqual(['yaml'])
		expect(normsPath('規程/就業規則.md')).toBe('規程/就業規則.norms.yml')
	})

	it('衝突と適用されない規範を Lean の定理にする', () => {
		const p = leanProject({
			path: '個別.md',
			source: SRC,
			ext,
			norms: { '': [norm('n1', 'required', ['承諾']), norm('n2', 'prohibited', [], { ref: '[[ref]]' }), norm('n3', 'allowed', ['承諾', '!承諾'])] },
		})
		const lean = p.files['ClauseDown/Norms.lean']
		expect(lean).toContain('required_prohibited_excl _ (h0 (by decide)) (h1 (by decide))')
		expect(lean).toContain('theorem all_conflicts : conflicts norms = [(0, 1)] := by decide')
		expect(lean).toContain('theorem never_2')
		expect(p.expect).toMatchObject({ conflicts: 1, never: 1 })
		expect(p.lineMap.find((l) => l.kind === 'conflict')?.docLine).toBe(7)
		expect(p.files['ClauseDown.lean']).toContain('import ClauseDown.Norms')
	})

	it('禁止が先に来ても、公理の引数の順をそろえる', () => {
		const p = leanProject({ path: 'a.md', source: SRC, ext, norms: { '': [norm('n1', 'prohibited'), norm('n2', 'allowed')] } })
		expect(p.files['ClauseDown/Norms.lean']).toContain('allowed_prohibited_excl _ (h1 (by decide)) (h0 (by decide))')
	})
})

describe('Lean の出力を読む', () => {
	it('エラーの行を、直前の目印から元の文書の行に戻す', () => {
		const p = leanProject({ path: '個別.md', source: SRC, ext })
		const ref = p.lineMap.find((l) => l.kind === 'ref')!
		const log = `✖ [4/6] Building ClauseDown.Refs\nerror: ././ClauseDown/Refs.lean:${ref.line + 2}:88: decide failed\nerror: build failed`
		const [f] = leanFailures(log, p.lineMap)
		expect(f).toMatchObject({ file: 'ClauseDown/Refs.lean', message: 'decide failed', origin: { kind: 'ref', docLine: 9 } })
		const real =
			'error: ClauseDown/Kernel.lean:3:5: Tactic `decide` proved that the proposition\n  conflicts norms = []\nis false\nSome required targets logged failures:\n- ClauseDown.Norms\nerror: build failed'
		expect(leanFailures(real, p.lineMap)).toEqual([
			expect.objectContaining({ line: 3, message: 'Tactic `decide` proved that the proposition conflicts norms = [] is false' }),
		])
		expect(leanFailures('ClauseDown/Kernel.lean:3:1: error: unknown identifier', p.lineMap)[0]).toMatchObject({
			file: 'ClauseDown/Kernel.lean',
			origin: undefined,
		})
	})
})

describe('規範の1行の書き方', () => {
	const words = { required: '義務', prohibited: '禁止', allowed: '許可' } as const
	it('読んで書き戻せる', () => {
		const n = parseNormLine('禁止　乙 第三者への開示 !書面承諾 ! 法令')
		expect(n).toEqual({ modality: 'prohibited', actor: '乙', action: '第三者への開示', when: ['!書面承諾', '法令'] })
		expect(formatNormLine(n!, words)).toBe('禁止 乙 第三者への開示 !書面承諾 法令')
		expect(parseNormLine('Allowed 乙 開示')?.modality).toBe('allowed')
	})
	it('様相・主体・行為が欠けると読まない', () => {
		expect(parseNormLine('禁止 乙')).toBeNull()
		expect(parseNormLine('たぶん 乙 開示')).toBeNull()
		expect(parseNormLine('constructor 乙 開示')).toBeNull()
	})
	it('空いている ID を選ぶ', () => {
		expect(nextNormId([{ id: 'n1' }, { id: 'n3' }])).toBe('n4')
		expect(nextNormId([{ id: 'n2' }, { id: 'n3' }])).toBe('n4')
		expect(nextNormId([{ id: 'x' }])).toBe('n2')
	})
	it('カーソルの行から条・項の参照を作る', () => {
		const doc = parseLegal('# 契約\n\n### 秘密 {#秘密}\n\n1. 甲は\n2. 乙は\n\n### 名前なし\n\n本文\n')
		expect(refAtLine(doc, 2)?.ref).toBe('[[秘密]]')
		expect(refAtLine(doc, 5)).toMatchObject({ ref: '[[秘密:2]]', paragraph: 2 })
		expect(refAtLine(doc, 9)).toBeNull()
		expect(refAtLine(doc, 0)).toBeNull()
	})
})
