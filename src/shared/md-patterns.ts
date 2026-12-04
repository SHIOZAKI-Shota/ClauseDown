export const FRONTMATTER_RE = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/
export const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})/
export const CONFIG_BLOCK_RE = /<!--\s*clausedown\b([\s\S]*?)-->/
export const CONFIG_MARK_RE = /<!--\s*clausedown/
export const globalRe = (re: RegExp) => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')

export interface FenceMatch {
	index: number
	end: number
	text: string
	body: string
}

export interface FenceOpts {
	indent?: boolean
	lang?: string
	tables?: boolean
}

const TABLE_RUN_RE = /(?:\|.*\|\s*\n?)+/y

// 閉じないフェンスで二乗の時間がかからないよう、行単位で探す
export function findFences(source: string, opts: FenceOpts = {}): FenceMatch[] {
	const starts = [0]
	for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1)
	const lineEnd = (k: number) => (k + 1 < starts.length ? starts[k + 1] - 1 : source.length)
	const line = (k: number) => source.slice(starts[k], lineEnd(k)).replace(/\r$/, '')
	const lead = opts.indent ? '[ \\t]*' : ''
	const openRe = new RegExp(`^${lead}(\`{3,}|~{3,})(.*)$`)
	const closeRe = new RegExp(`^${lead}(\`{3,}|~{3,})[ \\t]*$`)
	const closers = new Map<string, number[]>()
	for (let k = 0; k < starts.length; k++) {
		const m = closeRe.exec(line(k))
		if (!m) continue
		const list = closers.get(m[1])
		if (list) list.push(k)
		else closers.set(m[1], [k])
	}
	const closerAfter = (marker: string, from: number) => {
		const list = closers.get(marker) ?? []
		let lo = 0
		let hi = list.length
		while (lo < hi) {
			const mid = (lo + hi) >> 1
			if (list[mid] < from) lo = mid + 1
			else hi = mid
		}
		return lo < list.length ? list[lo] : -1
	}
	const lang = opts.lang ? new RegExp(`^\\s*${opts.lang}`, 'i') : null
	const out: FenceMatch[] = []
	for (let k = 0; k < starts.length; k++) {
		const text = line(k)
		const m = openRe.exec(text)
		if (m && (!lang || lang.test(m[2]))) {
			const j = closerAfter(m[1], k + 1)
			if (j >= 0) {
				out.push({
					index: starts[k],
					end: lineEnd(j),
					text: source.slice(starts[k], lineEnd(j)),
					body: source.slice(starts[k + 1], starts[j] - 1).replace(/\r$/, ''),
				})
				k = j
				continue
			}
		}
		if (opts.tables && text.startsWith('|')) {
			TABLE_RUN_RE.lastIndex = starts[k]
			const t = TABLE_RUN_RE.exec(source)
			if (t) {
				const end = starts[k] + t[0].length
				out.push({ index: starts[k], end, text: t[0], body: '' })
				while (k + 1 < starts.length && starts[k + 1] < end) k++
			}
		}
	}
	return out
}

export function replaceFences(source: string, fn: (text: string) => string, opts: FenceOpts = { indent: true }): string {
	let last = 0
	let out = ''
	for (const f of findFences(source, opts)) {
		out += source.slice(last, f.index) + fn(f.text)
		last = f.end
	}
	return out + source.slice(last)
}
