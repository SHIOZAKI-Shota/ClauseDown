import type { Ref } from 'vue'
import type { LegalDoc } from '@shared/legal-doc'
import type { LeanResult, LeanStatus } from '@shared/dto/lean'
import { findDefinitions } from '@shared/definitions'
import { conflicts, formatNormLine, neverApplies, nextNormId, normTarget, type Located, type Norm, type NormBody } from '@shared/norms'
import type { NormMark } from '~/utils/norm-marks'
import type { LineIssue } from '~/utils/legal-editor'
import { useApp } from '~/stores/app'
import { toPlain } from '~/utils/ipc'
import { useT } from './useT'

const LEAN_SOURCE = 'Lean'

export interface NormRow {
	norm: Norm
	line: number
	label: string
	ok: boolean
	never: boolean
	conflicts: string[]
}

export function useNorms(o: { path: string; source: Ref<string>; doc: Ref<LegalDoc>; enabled: Ref<boolean> }) {
	const app = useApp()
	const t = useT()
	const norms = ref<Norm[]>([])
	const linked = shallowRef<Record<string, Norm[]>>({})
	const lean = ref<LeanStatus | null>(null)
	const running = ref(false)
	const result = ref<{ source: string; value: LeanResult } | null>(null)

	async function checkLean() {
		lean.value = await window.api.leanStatus()
	}
	async function load() {
		if (!o.enabled.value || !app.repoDir) return
		const [own, ext] = await Promise.all([window.api.readNorms(app.repoDir, o.path), window.api.linkedNorms(app.repoDir, o.path, o.source.value)])
		norms.value = own.norms
		linked.value = ext
		if (!lean.value) await checkLean()
	}
	watch([o.enabled, () => JSON.stringify(o.doc.value.links)], () => void load(), { immediate: true })
	onBeforeUnmount(app.onDocChanged((e) => e.dir === app.repoDir && e.path === o.path && void load()))

	async function save(next: Norm[]) {
		norms.value = next
		result.value = null
		if (app.repoDir) await app.run(() => window.api.writeNorms(app.repoDir!, o.path, toPlain(next)), undefined, { busy: false })
	}

	const rows = computed<NormRow[]>(() => {
		const others = new Map<Norm, string[]>()
		const located = [
			...norms.value.map((norm) => ({ doc: '', norm })),
			...Object.entries(linked.value).flatMap(([doc, l]) => l.map((norm) => ({ doc, norm }))),
		]
		const name = (x: Located<Norm>) => (x.doc ? `${x.doc}#${x.norm.id}` : x.norm.id)
		for (const [x, y] of conflicts(located)) {
			if (!x.doc) others.set(x.norm, [...(others.get(x.norm) ?? []), name(y)])
			if (!y.doc) others.set(y.norm, [...(others.get(y.norm) ?? []), name(x)])
		}
		const byLine = new Map(o.doc.value.chapters.flatMap((c) => c.articles).map((a) => [a.line, a]))
		return norms.value.map((norm) => {
			const target = normTarget(norm, o.doc.value)
			const a = byLine.get(target.line)
			return {
				norm,
				line: target.line,
				label: a ? `${a.refLabel}${a.title ? `（${a.title}）` : ''}` : norm.ref,
				ok: target.ok,
				never: neverApplies(norm),
				conflicts: others.get(norm) ?? [],
			}
		})
	})

	const issueCount = computed(() => rows.value.filter((r) => !r.ok || r.never || r.conflicts.length).length)

	const current = computed(() => (result.value?.source === o.source.value ? result.value.value : null))

	const lineIssues = computed<LineIssue[]>(() => {
		if (!o.enabled.value) return []
		const m = t.value.editor.norms
		const out: LineIssue[] = []
		for (const r of rows.value) {
			if (r.line < 0) continue
			if (r.never) out.push({ line: r.line, severity: 'warning', source: m.source, message: m.lintNever(r.norm.id) })
			for (const other of r.conflicts)
				out.push({ line: r.line, severity: 'error', source: m.source, message: m.lintConflict(r.norm.id, other, r.norm.actor, r.norm.action) })
		}
		for (const i of current.value?.issues ?? []) {
			if (i.doc === '' && i.line >= 0) out.push({ line: i.line, severity: 'error', source: LEAN_SOURCE, message: `${m.lintMismatch}：${i.message}` })
		}
		return out
	})

	const marks = computed<NormMark[]>(() => {
		if (!o.enabled.value) return []
		const m = t.value.editor.norms
		const byLine = new Map<number, NormMark['items']>()
		for (const r of rows.value) {
			if (r.line < 0) continue
			const para = /^\[\[[^\]:]+:(\d+)/.exec(r.norm.ref)?.[1]
			const bad = !r.ok || r.never || r.conflicts.length > 0
			const item = {
				text: `${r.norm.id} ${para ? `${m.paragraph(Number(para))} ` : ''}${formatNormLine(r.norm, m.modality)}`,
				tone: bad ? ('bad' as const) : r.norm.status === 'draft' ? ('draft' as const) : ('ok' as const),
				title:
					[r.never ? m.never : '', ...r.conflicts.map(m.conflict), r.norm.status === 'draft' ? m.draft : ''].filter(Boolean).join('\n') || undefined,
			}
			byLine.set(r.line, [...(byLine.get(r.line) ?? []), item])
		}
		return [...byLine].map(([line, items]) => ({ line, items }))
	})

	const vocab = computed(() => {
		const all = [...norms.value, ...Object.values(linked.value).flat()]
		const uniq = (l: string[]) => [...new Set(l.filter(Boolean))]
		return {
			actors: uniq([...findDefinitions(o.source.value).map((d) => d.term), ...all.map((n) => n.actor)]),
			actions: uniq(all.map((n) => n.action)),
			conds: uniq(all.flatMap((n) => n.when.map((w) => w.replace(/^!/, '')))),
		}
	})

	function put(body: NormBody, ref: string, id?: string) {
		const list = norms.value
		const old = id ? list.find((n) => n.id === id) : undefined
		const next: Norm = { ...body, id: old?.id ?? nextNormId(list), ref: old?.ref ?? ref, status: 'accepted' }
		void save(old ? list.map((n) => (n === old ? next : n)) : [...list, next])
	}
	const remove = (id: string) => void save(norms.value.filter((n) => n.id !== id))

	async function suggest(line: number): Promise<NormBody[]> {
		if (!app.repoDir) return []
		const ready = await window.api.aiStatus().then(
			(s) => s.ready,
			() => false,
		)
		if (!ready) return []
		return (await app.run(() => window.api.suggestNorms(app.repoDir!, o.path, o.source.value, line), undefined, { busy: false })) ?? []
	}

	const isNormIssue = (d: { source?: string }) => d.source === t.value.editor.norms.source || d.source === LEAN_SOURCE

	async function verify() {
		if (!app.repoDir || running.value) return
		const source = o.source.value
		running.value = true
		try {
			const value = await app.run(() => window.api.leanCheck(app.repoDir!, o.path, source), undefined, { busy: false })
			if (value) result.value = { source, value }
		} finally {
			running.value = false
		}
	}

	function cancel() {
		if (app.repoDir) void window.api.leanCancel(app.repoDir, o.path)
	}

	return { rows, lean, running, result: current, issueCount, lineIssues, marks, vocab, isNormIssue, save, put, remove, suggest, verify, cancel, checkLean }
}
