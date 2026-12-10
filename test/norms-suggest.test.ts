import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const asked: { system: string; prompt: string }[] = []
vi.mock('../src/main/ai-agent', () => ({
	aiAsk: async (system: string, prompt: string) => {
		asked.push({ system, prompt })
		return '- 禁止 乙 第三者への開示 !書面承諾\n1. 義務 乙 秘密の保持\nこれは説明です\n許可 乙'
	},
}))
const { suggestNorms } = await import('../src/main/ai-message')

describe('AI に規範の候補を聞く', () => {
	it('カーソルの条だけを渡し、読める行だけを候補にする', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'cd-suggest-'))
		writeFileSync(
			join(dir, '契約.norms.yml'),
			'version: 1\nnorms:\n  - {id: n1, ref: "[[目的]]", modality: required, actor: 甲, action: 業務の委託, when: [], status: accepted}\n',
		)
		const src =
			'# 契約\n\n甲（以下「甲」という。）と乙（以下「乙」という。）は契約する。\n\n### 目的 {#目的}\n\n本文\n\n### 秘密 {#秘密}\n\n乙は、甲の書面による承諾なく、秘密情報を第三者に開示してはならない。\n'
		const list = await suggestNorms(dir, '契約.md', src, 9)
		expect(list).toEqual([
			{ modality: 'prohibited', actor: '乙', action: '第三者への開示', when: ['!書面承諾'] },
			{ modality: 'required', actor: '乙', action: '秘密の保持', when: [] },
		])
		expect(asked[0].prompt).toContain('秘密情報を第三者に開示してはならない')
		expect(asked[0].prompt).not.toContain('### 目的')
		expect(asked[0].prompt).toContain('業務の委託')
		expect(asked[0].prompt).toMatch(/甲、乙|甲, 乙/)
	})
})
