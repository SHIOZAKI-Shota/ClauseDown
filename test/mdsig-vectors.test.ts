import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { signatureTable, signatureTableToJson, verifyDocument } from '@mdsig/core'
import { vectorOptions } from '@mdsig/core/testing'
import { overallStatus, type MdVerifyReport } from '../src/shared/mdsig'
import { layout, locks, scanBody } from '../src/shared/mdsig-layout'
import { signaturesMarkerLine } from '../src/shared/mdsig-chain'

const DIR = dirname(createRequire(import.meta.url).resolve('@mdsig/core/examples/expected.json'))
const read = (p: string) => readFileSync(join(DIR, p))
const expected = JSON.parse(read('expected.json').toString('utf8')) as Record<string, { verdict: string; table: unknown; marker: number | null }>
const keys = JSON.parse(read('keys.json').toString('utf8'))
const readFile = (p: string) => {
	const full = resolve(DIR, p)
	if (!full.startsWith(DIR + sep)) return null
	try {
		return new Uint8Array(readFileSync(full))
	} catch {
		return null
	}
}

describe('md-signature の実装間テストベクタ（@mdsig/core/examples）', () => {
	it.each(Object.keys(expected))('%s', async (name) => {
		const text = read(name).toString('utf8')
		const result = await verifyDocument(text, vectorOptions(keys, readFile))
		const l = layout(text)
		const report: MdVerifyReport = { result, findings: scanBody(text), layout: l, locks: locks(l) }
		const e = expected[name]
		const overall = overallStatus(report)
		expect(overall === 'none' ? 'unsigned' : overall).toBe(e.verdict)
		expect(signatureTableToJson(signatureTable(result))).toEqual(e.table)
		expect(signaturesMarkerLine(text) ?? null).toBe(e.marker)
	})
})
