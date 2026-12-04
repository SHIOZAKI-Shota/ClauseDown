import type { DocConfig } from './config'
import { legalStyle, type DocLang, type StyleId } from './legal-styles'
import { FRONTMATTER_RE, globalRe, replaceFences } from './md-patterns'

const MASKS: (RegExp | ((s: string) => string))[] = [
	globalRe(FRONTMATTER_RE),
	/<!--[\s\S]*?-->/g,
	(s) => replaceFences(s, () => ' '),
	/\[\[[^\]\n]*\]\]/g,
	/\{[^{}\n]*\}/g,
	/https?:\/\/\S+/g,
	/!?\[[^\]\n]*\]\([^)\n]*\)/g,
]

export const MIN_DETECT_CHARS = 200
export const LATIN_RATIO = 0.7

export function detectLang(source: string, minChars = MIN_DETECT_CHARS): DocLang {
	let text = source
	for (const re of MASKS) text = typeof re === 'function' ? re(text) : text.replace(re, ' ')
	const cjk = (text.match(/[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]/g) ?? []).length
	const latinChars = (text.match(/[A-Za-zÀ-ɏ]/g) ?? []).length
	const total = cjk + latinChars
	if (total < Math.max(1, minChars)) return 'ja'
	return latinChars / total >= LATIN_RATIO ? 'en' : 'ja'
}

export function resolveLegalStyle(config: DocConfig, source: string): { id: StyleId; lang: DocLang } {
	const choice = config.doc?.style ?? 'auto'
	const detected = detectLang(source)
	const id: StyleId = choice === 'auto' ? (detected === 'en' ? 'contract' : 'ja') : choice
	const style = legalStyle(id, config, id === 'decimal' ? detectLang(source, 20) : detected)
	return { id, lang: style.lang }
}
