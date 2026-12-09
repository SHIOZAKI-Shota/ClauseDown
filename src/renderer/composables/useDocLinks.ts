import type { Ref } from 'vue'
import { readConfig } from '@shared/config'
import { CONFIG_BLOCK_RE } from '@shared/md-patterns'
import type { ExtDocs } from '@shared/legal-doc'
import type { ResolvedLinks } from '@shared/api'
import { extDocsOf } from '@shared/link-docs'
import { useApp } from '~/stores/app'
import { useConfirm } from '~/composables/useConfirm'
import { useT } from '~/composables/useT'

const asked = new Set<string>()
const notedCache = new Set<string>()

function sameResults(a: ResolvedLinks | null, b: ResolvedLinks | null): boolean {
	if (!a || !b) return a === b
	const ka = Object.keys(a)
	if (ka.length !== Object.keys(b).length) return false
	return ka.every((k) => {
		const x = a[k]
		const y = b[k]
		return !!y && x.source === y.source && x.oid === y.oid && x.from === y.from && x.error === y.error && x.approve === y.approve
	})
}

export function useDocLinks(o: { source: Ref<string | null | undefined>; path: Ref<string | null | undefined> | string; at?: Ref<string | null | undefined> }) {
	const app = useApp()
	const t = useT()
	const ask = useConfirm()
	const ext = shallowRef<ExtDocs | undefined>()
	const results = shallowRef<ResolvedLinks | null>(null)
	const pathOf = () => (typeof o.path === 'string' ? o.path : o.path.value)
	let lastBlock: string | null = null
	let lastKey = ''
	const linksKey = computed(() => {
		const src = o.source.value
		const block = typeof src === 'string' ? (CONFIG_BLOCK_RE.exec(src)?.[0] ?? null) : null
		if (block === lastBlock) return lastKey
		lastBlock = block
		const links = block ? readConfig(block).links : {}
		lastKey = Object.keys(links).length ? JSON.stringify(links) : ''
		return lastKey
	})
	let seq = 0
	async function refresh() {
		const n = ++seq
		const src = o.source.value
		const path = pathOf()
		if (!linksKey.value || typeof src !== 'string' || !path || !app.repoDir) {
			ext.value = undefined
			results.value = null
			return
		}
		const at = o.at?.value ?? undefined
		const pending: ExtDocs = Object.create(null)
		for (const alias of Object.keys(JSON.parse(linksKey.value))) pending[alias] = { missing: '', pending: true }
		if (!ext.value) ext.value = pending
		const resolved = await window.api.resolveLinks(app.repoDir, path, src, at).catch(() => null)
		if (n !== seq) return
		if (!sameResults(results.value, resolved) || !ext.value || Object.values(ext.value).some((e) => 'pending' in e && e.pending)) {
			ext.value = extDocsOf(resolved) ?? undefined
			results.value = resolved
		}
		if (!resolved) return
		for (const [alias, r] of Object.entries(resolved)) {
			if (r.from === 'cache' && !notedCache.has(`${path}\0${alias}`)) {
				notedCache.add(`${path}\0${alias}`)
				app.notify(t.value.editor.links.fromCache(alias))
			}
		}
		const approve = [...new Set(Object.values(resolved).flatMap((r) => (r.approve && !asked.has(r.approve) ? [r.approve] : [])))]
		if (!approve.length) return
		approve.forEach((u) => asked.add(u))
		const m = t.value.editor.links.approve
		const ok = await ask({ title: m.title, description: m.description, body: approve.join('\n'), confirmLabel: m.confirm })
		if (!ok || n !== seq) return
		for (const url of approve) await window.api.approveLinkRepo(url).catch(() => {})
		await refresh()
	}
	watch([linksKey, () => o.at?.value, () => pathOf(), () => app.docs], () => void refresh(), { immediate: true })
	return { ext, resolved: results, refresh }
}
