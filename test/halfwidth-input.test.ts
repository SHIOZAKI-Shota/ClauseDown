import { describe, expect, it } from 'vitest'
import { interpretInput } from '../src/renderer/utils/halfwidth-input'

describe('Markdown記号の入力を半角で解釈する', () => {
	it('行頭の見出し・箇条・引用・ブロックの記号は半角になる', () => {
		expect(interpretInput('', '＃＃＃　')).toBe('### ')
		expect(interpretInput('##', '＃')).toBe('#')
		expect(interpretInput('###', '　')).toBe(' ')
		expect(interpretInput('', 'ー　')).toBe('- ')
		expect(interpretInput('  ', '－')).toBe('-')
		expect(interpretInput('', '＊　')).toBe('* ')
		expect(interpretInput('', '＋')).toBe('+')
		expect(interpretInput('', '＞　')).toBe('> ')
		expect(interpretInput('', '：：：')).toBe(':::')
		expect(interpretInput('::', '：')).toBe(':')
		expect(interpretInput('', '｀｀｀')).toBe('```')
		expect(interpretInput('', '～～～')).toBe('~~~')
	})

	it('行頭の全角スペースは半角スペース 2 つの字下げになる', () => {
		expect(interpretInput('', '　')).toBe('  ')
		expect(interpretInput('  ', '　ー　')).toBe('  - ')
	})

	it('表の行と条の参照の記号は半角になる', () => {
		expect(interpretInput('', '｜')).toBe('|')
		expect(interpretInput('| 甲 ', '｜')).toBe('|')
		expect(interpretInput('第1条は', '「「')).toBe('[[')
		expect(interpretInput('第1条は[', '「')).toBe('[')
		expect(interpretInput('[[第3条', '」」')).toBe(']]')
		expect(interpretInput('[[第3条]', '」')).toBe(']')
	})

	it('本文の中の全角の記号とスペースはそのまま入力される', () => {
		expect(interpretInput('第1条', '　')).toBe('　')
		expect(interpretInput('番号', '＃')).toBe('＃')
		expect(interpretInput('コ', 'ー')).toBe('ー')
		expect(interpretInput('甲', '｜')).toBe('｜')
		expect(interpretInput('', '「')).toBe('「')
		expect(interpretInput('彼は', '「行く」')).toBe('「行く」')
		expect(interpretInput('', '＃＃＃＃＃＃＃')).toBe('######＃')
		expect(interpretInput('', 'ーー')).toBe('-ー')
	})

	it('入力した部分だけを返し、左の文字は含めない', () => {
		const before = '＃＃'
		expect(interpretInput(before, '＃')).toBe('＃')
		expect(interpretInput('### 見出し', '　')).toBe('　')
	})
})
