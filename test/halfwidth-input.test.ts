import { describe, expect, it } from 'vitest'
import { interpretInput, isDelimiterRow, shouldCommit } from '../src/renderer/utils/halfwidth-input'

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

	it('変換中の文字が記号だけで、半角になるときは変換待ちを解除する', () => {
		expect(shouldCommit('', '＃')).toBe(true)
		expect(shouldCommit('##', '＃')).toBe(true)
		expect(shouldCommit('', 'ー')).toBe(true)
		expect(shouldCommit('第1条は', '「「')).toBe(true)
		expect(shouldCommit('第1条は[', '「')).toBe(true)
		expect(shouldCommit('[[第3条', '」')).toBe(true)
	})

	it('記号以外を含む変換中の文字や、半角にならない記号は変換を待つ', () => {
		expect(shouldCommit('第1条は', '「')).toBe(false)
		expect(shouldCommit('本文', '＃')).toBe(false)
		expect(shouldCommit('', 'ーす')).toBe(false)
		expect(shouldCommit('[[', 'けいやく」')).toBe(false)
		expect(shouldCommit('', 'あ')).toBe(false)
	})

	it('表の区切り行の線とコロンは半角になる', () => {
		const ctx = { delimiterRow: true }
		expect(interpretInput('|', 'ーーー', ctx)).toBe('---')
		expect(interpretInput('|---|', '：－－', ctx)).toBe(':--')
		expect(interpretInput('| :-- | ', 'ー', ctx)).toBe('-')
		expect(interpretInput('|', 'ーーー')).toBe('ーーー')
		expect(interpretInput('| 甲 |', 'ー', ctx)).toBe('ー')
		expect(isDelimiterRow('| 項目 | 内容 |', undefined)).toBe(true)
		expect(isDelimiterRow('| 項目 | 内容 |', '本文')).toBe(true)
		expect(isDelimiterRow('| 甲 | 乙 |', '| --- | --- |')).toBe(false)
		expect(isDelimiterRow('本文', undefined)).toBe(false)
	})

	it('表のセルの先頭の結合の記号は半角になる', () => {
		expect(interpretInput('| 甲 | ', '＞')).toBe('>')
		expect(interpretInput('| 甲 |', '＾')).toBe('^')
		expect(interpretInput('| 甲 | 乙', '＞')).toBe('＞')
		expect(interpretInput('本文', '＾')).toBe('＾')
	})

	it('画像とリンクの記号は半角になる', () => {
		expect(interpretInput('', '！「')).toBe('![')
		expect(interpretInput('![山田', '」（')).toBe('](')
		expect(interpretInput('![山田](images/a.png', '）')).toBe(')')
		expect(interpretInput('[[第3条]]', '（')).toBe('(')
		expect(interpretInput('', '！')).toBe('！')
		expect(interpretInput('危ない', '！「')).toBe('！「')
		expect(interpretInput('本文', '（')).toBe('（')
		expect(interpretInput('本文（', '）')).toBe('）')
	})

	it('見出し・箇条・画像の後ろの属性の波かっこは半角になる', () => {
		expect(interpretInput('## 附則 ', '｛')).toBe('{')
		expect(interpretInput('## 附則　', '｛')).toBe('{')
		expect(interpretInput('## ', '｛')).toBe('{')
		expect(interpretInput('- ', '｛')).toBe('{')
		expect(interpretInput('### 第5条 {', '｝')).toBe('}')
		expect(interpretInput('![山田](images/a.png)', '｛')).toBe('{')
		expect(interpretInput('本文 ', '｛')).toBe('｛')
		expect(interpretInput('## 附則', '｛')).toBe('｛')
		expect(interpretInput('本文', '｝')).toBe('｝')
	})

	it('新しい記号も、変換中に半角になるときは変換待ちを解除する', () => {
		expect(shouldCommit('', '！「')).toBe(true)
		expect(shouldCommit('', '！')).toBe(false)
		expect(shouldCommit('| 甲 | ', '＾')).toBe(true)
		expect(shouldCommit('|', 'ー', { delimiterRow: true })).toBe(true)
		expect(shouldCommit('## 附則 ', '｛')).toBe(true)
		expect(shouldCommit('![山田', '」')).toBe(true)
	})
})
