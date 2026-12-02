export interface XmlNode {
	name: string
	attrs: Record<string, string>
	children: (XmlNode | string)[]
}

const ENTITY: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }

export function decodeEntities(s: string): string {
	return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|amp|quot|apos);/g, (_, e: string) => {
		if (e[0] !== '#') return ENTITY[e]
		const code = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
		return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : ''
	})
}

const TAG_RE =
	/<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>/g
const ATTR_RE = /([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g

export function parseXml(xml: string): XmlNode {
	const root: XmlNode = { name: '#root', attrs: {}, children: [] }
	const stack = [root]
	let last = 0
	for (const m of xml.matchAll(TAG_RE)) {
		const top = stack[stack.length - 1]
		if (m.index > last) top.children.push(decodeEntities(xml.slice(last, m.index)))
		last = m.index + m[0].length
		if (m[5] !== undefined) {
			top.children.push(m[5])
			continue
		}
		if (!m[2]) continue
		if (m[1]) {
			const at = stack.findLastIndex((n) => n.name === m[2])
			if (at > 0) stack.length = at
			continue
		}
		const attrs: Record<string, string> = {}
		for (const a of m[3].matchAll(ATTR_RE)) attrs[a[1]] = decodeEntities(a[2] ?? a[3])
		const node: XmlNode = { name: m[2], attrs, children: [] }
		top.children.push(node)
		if (!m[4]) stack.push(node)
	}
	return root
}

export const elements = (n: XmlNode, name?: string): XmlNode[] =>
	n.children.filter((c): c is XmlNode => typeof c !== 'string' && (name === undefined || c.name === name))

export const child = (n: XmlNode | undefined, name: string): XmlNode | undefined =>
	n?.children.find((c): c is XmlNode => typeof c !== 'string' && c.name === name)

export function find(n: XmlNode, name: string): XmlNode | undefined {
	for (const c of n.children) {
		if (typeof c === 'string') continue
		if (c.name === name) return c
		const hit = find(c, name)
		if (hit) return hit
	}
	return undefined
}

export const attr = (n: XmlNode | undefined, name: string): string | undefined => n?.attrs[name]
