import type { RefGraph } from '@shared/ref-graph'

export interface ForceNode {
	x: number
	y: number
	vx: number
	vy: number
	charge: number
	radius: number
	pinned?: boolean
}

export interface ForceLink {
	source: number
	target: number
	length: number
	strength: number
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const DECAY = 0.6
const GRAVITY = 0.04
const COOL = 0.0228
export const ALPHA_MIN = 0.002

export function seedPositions(groups: number[]): { x: number; y: number }[] {
	const count = Math.max(...groups, 0) + 1
	const ring = count > 1 ? 160 + count * 20 : 0
	const seen = Array.from({ length: count }, () => 0)
	return groups.map((g) => {
		const k = seen[g]++
		const ga = (g / count) * Math.PI * 2
		const r = 18 * Math.sqrt(k + 0.5)
		return { x: Math.cos(ga) * ring + r * Math.cos(k * GOLDEN), y: Math.sin(ga) * ring + r * Math.sin(k * GOLDEN) }
	})
}

export function forceTick(nodes: ForceNode[], links: ForceLink[], alpha: number, aspect = 1): void {
	for (let i = 0; i < nodes.length; i++) {
		const a = nodes[i]
		for (let j = i + 1; j < nodes.length; j++) {
			const b = nodes[j]
			let dx = b.x - a.x
			let dy = b.y - a.y
			if (!dx && !dy) {
				dx = (j - i) * 0.01
				dy = 0.01
			}
			const d2 = dx * dx + dy * dy
			const f = (alpha * (a.charge + b.charge)) / 2 / d2
			a.vx -= dx * f
			a.vy -= dy * f
			b.vx += dx * f
			b.vy += dy * f
			const min = a.radius + b.radius
			if (d2 < min * min) {
				const d = Math.sqrt(d2)
				const push = ((min - d) / d) * 0.5
				a.vx -= dx * push
				a.vy -= dy * push
				b.vx += dx * push
				b.vy += dy * push
			}
		}
	}
	for (const l of links) {
		const s = nodes[l.source]
		const t = nodes[l.target]
		const dx = t.x + t.vx - s.x - s.vx
		const dy = t.y + t.vy - s.y - s.vy
		const d = Math.sqrt(dx * dx + dy * dy) || 1
		const k = ((d - l.length) / d) * l.strength * alpha * 0.5
		s.vx += dx * k
		s.vy += dy * k
		t.vx -= dx * k
		t.vy -= dy * k
	}
	const gx = GRAVITY * alpha
	const gy = gx * Math.min(Math.max(aspect, 1), 4)
	for (const n of nodes) {
		if (n.pinned) {
			n.vx = n.vy = 0
			continue
		}
		n.vx = (n.vx - n.x * gx) * DECAY
		n.vy = (n.vy - n.y * gy) * DECAY
		n.x += n.vx
		n.y += n.vy
	}
}

export const cool = (alpha: number): number => alpha - alpha * COOL

export function settle(nodes: ForceNode[], links: ForceLink[], alpha = 1, aspect = 1): number {
	while (alpha >= ALPHA_MIN) {
		forceTick(nodes, links, alpha, aspect)
		alpha = cool(alpha)
	}
	return alpha
}

export function bounds(nodes: { x: number; y: number }[], pad: number): { x: number; y: number; w: number; h: number } {
	if (!nodes.length) return { x: -pad, y: -pad, w: pad * 2, h: pad * 2 }
	let x0 = Infinity
	let y0 = Infinity
	let x1 = -Infinity
	let y1 = -Infinity
	for (const n of nodes) {
		x0 = Math.min(x0, n.x)
		y0 = Math.min(y0, n.y)
		x1 = Math.max(x1, n.x)
		y1 = Math.max(y1, n.y)
	}
	return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }
}

export function refGraphLinks(graph: RefGraph): ForceLink[] {
	const at = new Map(graph.nodes.map((n, i) => [n.id, i]))
	const self = at.get('self')
	const links: ForceLink[] = graph.edges.map((e) => {
		const part = e.kind === 'part'
		return { source: at.get(e.from)!, target: at.get(e.to)!, length: part ? 80 : 140, strength: part ? 0.5 : 0.12 }
	})
	if (self === undefined) return links
	graph.nodes.forEach((n, i) => n.kind === 'doc' && links.push({ source: self, target: i, length: 220, strength: 0.2 }))
	return links
}
