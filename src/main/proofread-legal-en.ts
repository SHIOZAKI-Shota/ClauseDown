import { t } from '../shared/i18n'
import { insideSkipped, type RuleContext, type RuleNode } from './proofread-rule-types'

// 英文契約の言い回しを確かめる校正の規則（textlint の規則の形）。
// 意味があいまいになりやすい書き方と、短く言い換えられる決まり文句を指摘する。和文には当たらない。

interface Phrase {
	re: RegExp
	message: (found: string) => string
	fix?: string
}

const PHRASES: Phrase[] = [
	{
		re: /\band\/or\b/gi,
		message: () => t().errors.proofread.legalEn.andOr,
	},
	{ re: /\bin the event that\b/gi, fix: 'if', message: (f) => t().errors.proofread.legalEn.simpler(f, 'if') },
	{ re: /\bprior to\b/gi, fix: 'before', message: (f) => t().errors.proofread.legalEn.simpler(f, 'before') },
	{ re: /\bsubsequent to\b/gi, fix: 'after', message: (f) => t().errors.proofread.legalEn.simpler(f, 'after') },
	{ re: /\bshall be entitled to\b/gi, fix: 'may', message: (f) => t().errors.proofread.legalEn.simpler(f, 'may') },
	{
		re: /\b(?:herein|hereto|hereof|hereunder|hereinafter)\b/gi,
		message: (f) => t().errors.proofread.legalEn.herein(f),
	},
]

const INCLUDING = [/\bincluding,? but not limited to,?/gi, /\bincluding,? without limitation,?/gi]

const sameCase = (found: string, text: string) => (/^[A-Z]/.test(found) ? text[0].toUpperCase() + text.slice(1) : text)

function reporter(context: RuleContext) {
	const { Syntax, RuleError, report, getSource, locator, fixer } = context
	const including: { node: RuleNode; range: [number, number]; kind: number; text: string }[] = []
	return {
		[Syntax.Str](node: RuleNode) {
			if (insideSkipped(node)) return
			const src = getSource(node)
			if (!/[A-Za-z]/.test(src)) return
			for (const ph of PHRASES) {
				for (const m of src.matchAll(ph.re)) {
					const range: [number, number] = [m.index, m.index + m[0].length]
					report(
						node,
						new RuleError(
							ph.message(m[0]),
							ph.fix
								? { padding: locator.range(range), fix: fixer.replaceTextRange(range, sameCase(m[0], ph.fix)) }
								: { padding: locator.range(range) },
						),
					)
				}
			}
			INCLUDING.forEach((re, kind) => {
				for (const m of src.matchAll(re)) including.push({ node, range: [m.index, m.index + m[0].length], kind, text: m[0].replace(/,$/, '') })
			})
		},
		[Syntax.DocumentExit]() {
			const counts = [0, 0]
			for (const x of including) counts[x.kind]++
			if (!counts[0] || !counts[1]) return
			const minority = counts[0] < counts[1] ? 0 : 1
			const other = minority === 0 ? 'including without limitation' : 'including but not limited to'
			for (const x of including.filter((i) => i.kind === minority))
				report(x.node, new RuleError(t().errors.proofread.legalEn.mixed(x.text, other), { padding: locator.range(x.range) }))
		},
	}
}

export const legalEnglish = { linter: reporter, fixer: reporter }
