import type { DocFile } from '@shared/api'
import { useStoredRef } from './useStoredRef'
import { useT } from './useT'
import type { DocStats } from './useRepoActivity'

export type SortKey = 'name' | 'articles' | 'effective' | 'next' | 'updated'
type SortDir = 'asc' | 'desc'

const DEFAULT_DIR: Record<SortKey, SortDir> = { name: 'asc', articles: 'desc', effective: 'desc', next: 'asc', updated: 'desc' }
const byName = (a: DocFile, b: DocFile) => a.title.localeCompare(b.title, 'ja', { numeric: true })

export function useDocSort({ info, effectiveOf }: DocStats) {
	const t = useT()
	const sortKey = useStoredRef<SortKey>('clausedown.docListSort', 'name')
	const sortDir = useStoredRef<SortDir>('clausedown.docListSortDir', 'asc')

	const sortItems = computed(() => {
		const labels: Record<SortKey, string> = t.value.docs.list.sort
		return (Object.keys(DEFAULT_DIR) as SortKey[]).map((k) => ({
			value: k,
			label: k === sortKey.value && sortDir.value !== DEFAULT_DIR[k] ? t.value.docs.list.reversed(labels[k]) : labels[k],
		}))
	})
	const sortSelect = computed({
		get: () => sortKey.value,
		set: (k: SortKey) => {
			sortKey.value = k
			sortDir.value = DEFAULT_DIR[k]
		},
	})
	function sortBy(k: SortKey) {
		if (sortKey.value === k) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
		else sortSelect.value = k
	}
	const sortIcon = (k: SortKey) => (sortKey.value !== k ? '' : sortDir.value === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down')

	function sortValue(d: DocFile): string | number | null {
		switch (sortKey.value) {
			case 'articles':
				return info(d)?.articles ?? null
			case 'effective':
				return effectiveOf(d).current ?? null
			case 'next':
				return effectiveOf(d).next ?? null
			case 'updated':
				return info(d)?.timestamp ?? null
			default:
				return null
		}
	}
	function sortDocs(list: DocFile[]): DocFile[] {
		const sign = sortDir.value === 'asc' ? 1 : -1
		if (sortKey.value === 'name') return [...list].sort((a, b) => sign * byName(a, b))
		return [...list].sort((a, b) => {
			const x = sortValue(a)
			const y = sortValue(b)
			if (x === null || y === null) return x === y ? byName(a, b) : x === null ? 1 : -1
			return (x < y ? -1 : x > y ? 1 : 0) * sign || byName(a, b)
		})
	}

	return { sortItems, sortSelect, sortBy, sortIcon, sortDocs }
}
