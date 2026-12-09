import { describe, expect, it } from 'vitest'
import { parseLegal } from '../src/shared/legal-parser'
import { withLinks, type ExtDocs } from '../src/shared/legal-doc'
import { refGraph } from '../src/shared/ref-graph'
import { bounds, refGraphLinks, seedPositions, settle, type ForceNode } from '../src/renderer/utils/force-layout'

const JOREI = `# 空き家等適正管理条例
### 目的 {#目的}
- この条例は、目的を定める。
- 第2項
### 定義 {#定義}
- 用語を定める。
### 旧規定 {#旧 .deleted}
`

const YOKO = `# 補助金交付要綱
<!-- clausedown
over_links:
  条例: 空き家条例.md
  規則: 規則.md
  未使用: 未使用.md
-->
### 趣旨 {#趣旨}
- この要綱は、[[条例#目的:2]]の定めるところによる。
- 必要な事項は[[規則]]で定める。
### 対象
- [[条例#目的]]、[[条例#定義]]、[[条例#旧]]、[[条例#ない]]。[[趣旨]]による。[[どこにもない]]。[[未登録#x]]
### 雑則
- 特になし。
`

const ext = (): ExtDocs => ({ 条例: parseLegal(JOREI), 規則: { missing: '取得できません' }, 未使用: parseLegal('# 未使用の規程\n') })
const graph = () => {
	const doc = withLinks(parseLegal(YOKO), ext())
	return refGraph(YOKO, doc)
}

describe('refGraph', () => {
	it('この文書・参照先の文書・条を節点にする', () => {
		const g = graph()
		const kinds = Object.fromEntries(g.nodes.map((n) => [n.id, n.kind]))
		expect(kinds.self).toBe('self')
		expect(kinds['doc:条例']).toBe('doc')
		expect(g.nodes.find((n) => n.id === 'doc:条例')!.label).toBe('空き家等適正管理条例')
		expect(g.nodes.filter((n) => n.kind === 'article' && n.group === '').map((n) => n.label)).toEqual(['第1条', '第2条', '[[どこにもない]]'])
		expect(g.nodes.some((n) => n.group === '' && n.label === '第3条')).toBe(false)
		expect(g.refs).toBe(9)
	})

	it('同じ条から同じ参照先への参照は1本の辺にまとめ、行を集める', () => {
		const g = graph()
		const e = g.edges.filter((x) => x.kind === 'ref' && x.to === 'doc:条例')
		expect(e).toEqual([])
		const toJorei = g.edges.filter((x) => x.kind === 'ref' && x.to.startsWith('ext:条例#'))
		expect(toJorei.length).toBe(5)
		expect(new Set(toJorei.map((x) => x.from)).size).toBe(2)
	})

	it('参照先の状態を節点と辺に反映する', () => {
		const g = graph()
		const node = (label: string) => g.nodes.find((n) => n.label === label)!
		expect(node('第3条').state).toBe('deleted')
		expect(node('ない').state).toBe('missing')
		expect(node('[[どこにもない]]').state).toBe('missing')
		expect(g.nodes.find((n) => n.id === 'doc:規則')!.state).toBe('unavailable')
		expect(g.nodes.find((n) => n.id === 'doc:未登録')!.state).toBe('missing')
		const broken = g.edges.filter((e) => e.broken).map((e) => e.to)
		expect(broken).toContain('ext:条例#?ない')
		expect(broken).toContain('doc:規則')
		expect(broken).not.toContain('doc:条例')
	})

	it('本文で使っていない別名は未使用の文書として残す', () => {
		const g = graph()
		const unused = g.nodes.find((n) => n.id === 'doc:未使用')!
		expect(unused.used).toBe(false)
		expect(unused.label).toBe('未使用の規程')
		expect(g.nodes.find((n) => n.id === 'doc:条例')!.used).toBe(true)
		expect(g.nodes.find((n) => n.id === 'self')!.used).toBe(true)
	})

	it('この文書の条には移動先の行を持たせる', () => {
		const g = graph()
		const own = g.nodes.filter((n) => n.kind === 'article' && n.state !== 'missing')
		expect(own.every((n) => typeof n.line === 'number')).toBe(true)
		expect(g.nodes.filter((n) => n.kind === 'ext').every((n) => n.line === undefined)).toBe(true)
	})

	it('参照がなければ この文書だけになる', () => {
		const src = '# a\n### 第一\n- 本文。\n'
		const g = refGraph(src, parseLegal(src))
		expect(g.nodes.map((n) => n.id)).toEqual(['self'])
		expect(g.edges).toEqual([])
		expect(g.refs).toBe(0)
	})
})

describe('force-layout', () => {
	const make = (groups: number[]): ForceNode[] => seedPositions(groups).map((p) => ({ ...p, vx: 0, vy: 0, charge: 400, radius: 20 }))

	it('初期配置は決定的で重ならない', () => {
		const a = seedPositions([0, 0, 1, 1, 2])
		expect(seedPositions([0, 0, 1, 1, 2])).toEqual(a)
		const keys = new Set(a.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`))
		expect(keys.size).toBe(a.length)
	})

	it('ばねでつないだ節点は近づき、つないでいない節点は離れる', () => {
		const nodes = make([0, 0, 0, 0])
		settle(nodes, [{ source: 0, target: 1, length: 60, strength: 0.6 }])
		const d = (i: number, j: number) => Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y)
		expect(d(0, 1)).toBeLessThan(d(2, 3))
		for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(d(i, j)).toBeGreaterThan(30)
		expect(nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true)
	})

	it('固定した節点は動かない', () => {
		const nodes = make([0, 1])
		nodes[0].pinned = true
		const { x, y } = nodes[0]
		settle(nodes, [{ source: 0, target: 1, length: 50, strength: 1 }])
		expect(nodes[0]).toMatchObject({ x, y })
	})

	it('範囲は余白を含む', () => {
		expect(
			bounds(
				[
					{ x: 0, y: 0 },
					{ x: 10, y: 20 },
				],
				5,
			),
		).toEqual({ x: -5, y: -5, w: 20, h: 30 })
	})

	it('本文で使っていない文書も この文書の近くに置く', () => {
		const g = graph()
		const groups = [...new Set(g.nodes.map((n) => n.group))]
		const nodes = seedPositions(g.nodes.map((n) => groups.indexOf(n.group))).map((p, i) => ({
			...p,
			vx: 0,
			vy: 0,
			charge: g.nodes[i].kind === 'doc' || g.nodes[i].kind === 'self' ? 2200 : 700,
			radius: 32,
		}))
		settle(nodes, refGraphLinks(g))
		const at = (id: string) => nodes[g.nodes.findIndex((n) => n.id === id)]
		const self = at('self')
		const unused = at('doc:未使用')
		expect(Math.hypot(unused.x - self.x, unused.y - self.y)).toBeLessThan(380)
	})

	it('横長の場所では横に広げて配置する', () => {
		const spread = (aspect: number) => {
			const nodes = make(Array.from({ length: 12 }, (_, i) => i % 3))
			settle(nodes, [], 1, aspect)
			const b = bounds(nodes, 0)
			return b.w / b.h
		}
		expect(spread(4)).toBeGreaterThan(spread(1) * 1.5)
	})
})
