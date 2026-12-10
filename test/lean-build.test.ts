import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { leanFailures, leanProject, type LeanInput } from '../src/shared/lean'
import { parseLegal } from '../src/shared/legal-parse'
import type { Norm } from '../src/shared/norms'

const LAKE = join(homedir(), '.elan', 'bin', 'lake')
const hasLake = existsSync(LAKE) && !!process.env.CLAUSEDOWN_LEAN

const SRC = [
	'<!-- clausedown',
	'over_links:',
	'  基本: 基本.md',
	'-->',
	'# 個別契約',
	'',
	'### 目的 {#目的}',
	'',
	'1. 本契約は[[基本#秘密:2:1]]と[[基本#秘密:3]]と[[無い]]による。',
	'2. 乙は、書面による承諾を得て開示できる。',
	'',
	'### 削除 {#del .deleted}',
	'',
	'### 参照 {#ref}',
	'',
	'[[del]]、[[目的:1]]、[[目的:9]]、[[基本]]',
	'',
].join('\n')

const norm = (id: string, modality: Norm['modality'], when: string[], ref = '[[目的]]'): Norm => ({
	id,
	ref,
	modality,
	actor: '乙',
	action: '開示',
	when,
	status: 'accepted',
})

function lake(files: Record<string, string>) {
	const dir = mkdtempSync(join(tmpdir(), 'cd-lean-'))
	try {
		for (const [name, text] of Object.entries(files)) {
			mkdirSync(dirname(join(dir, name)), { recursive: true })
			writeFileSync(join(dir, name), text)
		}
		execFileSync(LAKE, ['build'], { cwd: dir, encoding: 'utf8', stdio: 'pipe', timeout: 600_000 })
		return ''
	} catch (e) {
		const err = e as { stdout?: string; stderr?: string }
		return `${err.stdout ?? ''}\n${err.stderr ?? ''}`
	} finally {
		rmSync(dir, { recursive: true, force: true })
	}
}

function build(input: LeanInput) {
	const project = leanProject(input)
	return { project, log: lake(project.files) }
}

describe.skipIf(!hasLake)('Lean で実際にビルドする', () => {
	const ext = { 基本: parseLegal('# 基本契約書\n\n### 秘密保持 {#秘密}\n\n1. 甲は\n2. 乙は\n   1. 一\n') }

	it('参照・規範の衝突・適用されない規範の定理が通る', () => {
		const r = build({
			path: '個別.md',
			source: SRC,
			ext,
			norms: {
				'': [
					norm('n1', 'required', ['承諾']),
					norm('n2', 'prohibited', []),
					norm('n3', 'allowed', ['承諾', '!承諾']),
					norm('n4', 'allowed', ['!承諾'], '[[ref]]'),
				],
				基本: [norm('b1', 'prohibited', ['!承諾'], '[[秘密]]')],
			},
		})
		expect(r.log).toBe('')
		expect(r.project.expect.conflicts).toBeGreaterThan(0)
		expect(r.project.expect.never).toBe(1)
	}, 600_000)

	it('規範がなくても通る', () => {
		expect(build({ path: '個別.md', source: SRC, ext }).log).toBe('')
	}, 600_000)

	it('TS の答えと食い違うと落ち、元の行に戻せる', () => {
		const p = leanProject({ path: '個別.md', source: SRC, ext })
		const refs = p.files['ClauseDown/Refs.lean']
		const broken = refs.replace(/(theorem ref_0 : .*= )(true|false)/, (_, a: string, b: string) => a + (b === 'true' ? 'false' : 'true'))
		const fails = leanFailures(lake({ ...p.files, 'ClauseDown/Refs.lean': broken }), p.lineMap)
		expect(fails).toHaveLength(1)
		expect(fails[0].origin?.kind).toBe('ref')
		expect(fails[0].message).toContain('is false')
	}, 600_000)
})
