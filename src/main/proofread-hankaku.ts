import { t } from '../shared/i18n'
import { insideSkipped, type RuleContext, type RuleNode } from './proofread-rule-types'

// 半角カタカナを見つける校正の規則（textlint の規則の形）。
// リンク・画像・引用・強調の中は、元の文をそのまま写していることが多いので見ない。
const HANKAKU = /[｡-ﾟ]+/g

function reporter(context: RuleContext) {
	const { Syntax, RuleError, report, getSource, locator, fixer } = context
	return {
		[Syntax.Str](node: RuleNode) {
			if (insideSkipped(node)) return
			for (const m of getSource(node).matchAll(HANKAKU)) {
				const range: [number, number] = [m.index, m.index + m[0].length]
				const zenkaku = m[0].normalize('NFKC')
				report(
					node,
					new RuleError(t().errors.proofread.hankaku(m[0], zenkaku), {
						padding: locator.range(range),
						fix: fixer.replaceTextRange(range, zenkaku),
					}),
				)
			}
		},
	}
}

export const noHankakuKana = { linter: reporter, fixer: reporter }
