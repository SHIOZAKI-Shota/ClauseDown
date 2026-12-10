import { describe, expect, it } from 'vitest'
import { htmlToNotes, notesOf } from '../src/main/release-notes'

const GITHUB_HTML =
	'<h2>見出し</h2>\n<p>本文の <code>#</code> と<a href="https://example.com" rel="nofollow">リンク</a>。</p>\n<ul>\n<li>一つ目</li>\n<li>二つ目</li>\n</ul>\n<p>次の段落&amp;記号</p>\n<h2>変更</h2>\n<ul>\n<li>三つ目</li>\n</ul>'

describe('更新のリリースノート', () => {
	it('タグの間の改行で空行を増やさず、項目は 1 行ずつ、段落と見出しの間は 1 行あける', () => {
		expect(htmlToNotes(GITHUB_HTML)).toBe('見出し\n\n本文の # とリンク。\n\n・一つ目\n・二つ目\n\n次の段落&記号\n\n変更\n\n・三つ目')
	})

	it('入れ子の箇条と改行タグを扱う', () => {
		expect(htmlToNotes('<ul>\n<li>親\n<ul>\n<li>子</li>\n</ul>\n</li>\n</ul>')).toBe('・親\n・子')
		expect(htmlToNotes('<p>一行目<br>\n二行目</p>')).toBe('一行目\n二行目')
	})

	it('複数の版のノートは版ごとに並べる', () => {
		expect(
			notesOf({
				releaseNotes: [
					{ version: '0.13.1', note: '<ul>\n<li>A</li>\n<li>B</li>\n</ul>' },
					{ version: '0.13.0', note: '<p>C</p>' },
				],
			}),
		).toBe('0.13.1\n・A\n・B\n\n0.13.0\nC')
		expect(notesOf({ releaseNotes: null })).toBe('')
	})
})
