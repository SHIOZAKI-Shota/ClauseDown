import type { Directive } from 'vue'

const sources = new WeakMap<Node, string>()
const MAX_DEPTH = 3

function sourceOf(n: Node): string {
	const hit = sources.get(n)
	if (hit !== undefined) return hit
	const s = n instanceof Element ? n.outerHTML : (n.textContent ?? '')
	sources.set(n, s)
	return s
}

function sameShell(a: Node, b: Node): boolean {
	if (!(a instanceof Element) || !(b instanceof Element) || a.tagName !== b.tagName) return false
	if (a.attributes.length !== b.attributes.length) return false
	for (const attr of b.attributes) {
		if (attr.name === 'class') continue
		if (a.getAttribute(attr.name) !== attr.value) return false
	}
	return sources.get(a) !== undefined && attrClass(a) === attrClass(b)
}

const shells = new WeakMap<Element, string>()
const attrClass = (e: Element) => shells.get(e) ?? e.getAttribute('class') ?? ''

function remember(n: Node) {
	sourceOf(n)
	if (n instanceof Element) shells.set(n, n.getAttribute('class') ?? '')
}

function patchChildren(target: Node, next: Node, depth: number) {
	const olds = [...target.childNodes]
	const news = [...next.childNodes]
	let start = 0
	while (start < olds.length && start < news.length && sourceOf(olds[start]) === sourceOf(news[start])) start++
	let endOld = olds.length
	let endNew = news.length
	while (endOld > start && endNew > start && sourceOf(olds[endOld - 1]) === sourceOf(news[endNew - 1])) {
		endOld--
		endNew--
	}
	const middleOld = olds.slice(start, endOld)
	const middleNew = news.slice(start, endNew)
	if (depth < MAX_DEPTH && middleOld.length === middleNew.length) {
		middleOld.forEach((o, i) => {
			const n = middleNew[i]
			if (sameShell(o, n)) {
				patchChildren(o, n, depth + 1)
				sources.set(o, sourceOf(n))
			} else {
				remember(n)
				target.replaceChild(n, o)
			}
		})
		return
	}
	const anchor = olds[endOld] ?? null
	for (const o of middleOld) target.removeChild(o)
	for (const n of middleNew) {
		remember(n)
		target.insertBefore(n, anchor)
	}
}

export function patchHtml(el: HTMLElement, html: string) {
	const tpl = document.createElement('template')
	tpl.innerHTML = html
	if (!sources.has(el)) {
		el.replaceChildren(...tpl.content.childNodes)
		for (const n of el.childNodes) remember(n)
		sources.set(el, html)
		return
	}
	patchChildren(el, tpl.content, 0)
	sources.set(el, html)
}

export const vPatchHtml: Directive<HTMLElement, string> = {
	beforeMount: (el, b) => patchHtml(el, b.value),
	beforeUpdate: (el, b) => {
		if (b.value !== b.oldValue) patchHtml(el, b.value)
	},
	unmounted: (el) => {
		sources.delete(el)
	},
}
