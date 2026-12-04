import { describe, expect, it } from 'vitest'
import { findFences, replaceFences } from '../src/shared/md-patterns'
import { detectLang } from '../src/shared/doc-lang'

describe('フェンスの検出', () => {
	it('閉じたフェンスと表を位置つきで拾い、閉じないフェンスは無視する', () => {
		const src = '前\n```mermaid\ngraph TD\n```\n| a | b |\n|---|---|\n後\n~~~\n閉じない'
		const all = findFences(src, { tables: true })
		expect(all.map((f) => f.text)).toEqual(['```mermaid\ngraph TD\n```', '| a | b |\n|---|---|\n'])
		expect(all[0].body).toBe('graph TD')
		expect(src.slice(all[0].index, all[0].end)).toBe(all[0].text)
		expect(findFences(src, { lang: 'math' })).toEqual([])
		expect(findFences('  ```math\n  x\n  ```', { indent: true, lang: 'math' })[0].body).toBe('  x')
		expect(findFences('  ```math\n  x\n  ```', { lang: 'math' })).toEqual([])
	})

	it('記号の長さが違う行では閉じない', () => {
		expect(findFences('````\na\n```\nb\n````').map((f) => f.body)).toEqual(['a\n```\nb'])
	})

	it('閉じないフェンスが大量にあっても時間がかからない', () => {
		const t = performance.now()
		for (const src of ['```a\n'.repeat(100_000), '``````x\n'.repeat(50_000) + '```\n'.repeat(50_000)]) {
			detectLang(src)
			replaceFences(src, () => '')
			findFences(src, { tables: true })
		}
		expect(performance.now() - t).toBeLessThan(2000)
	})
})
