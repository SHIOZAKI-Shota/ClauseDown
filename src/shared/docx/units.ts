import type { DocStyle } from '../prefs'

export const A4_SHORT = 11906
export const A4_LONG = 16838
const DEFAULT_MARGIN = 25.4
export const marginTwip = (style?: DocStyle) => Math.round((style?.margin ?? DEFAULT_MARGIN) * 56.7)

export const FONT = '游明朝'
export const SIZE = 21
export const EM = 210

export function halfPoints(size: string | undefined, basePt: number): number | undefined {
	const m = size ? /^(\d+(?:\.\d+)?)(pt|px|mm|em|%)?$/.exec(size) : null
	if (!m) return undefined
	const n = Number(m[1])
	const pt = m[2] === 'px' ? n * 0.75 : m[2] === 'mm' ? n * 2.835 : m[2] === 'em' ? n * basePt : m[2] === '%' ? (n / 100) * basePt : n
	return Math.round(pt * 2)
}

export const emWidth = (s: string) => {
	let w = 0
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i)
		w += (c >= 0x20 && c <= 0x24f) || (c >= 0xff61 && c <= 0xff9f) ? 0.5 : 1
	}
	return w
}
export const LT = 720 / EM
