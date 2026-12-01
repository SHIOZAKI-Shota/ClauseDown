<script setup lang="ts">
import type { DocFile } from '@shared/api'
import type { FolderNode } from '~/utils/folders'
import { fmtDate, relTime } from '~/utils/format'
import type { DocActions } from '~/composables/useDocActions'
import type { SortKey } from '~/composables/useDocSort'
import type { DocStats } from '~/composables/useRepoActivity'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'

const props = defineProps<{
	folders: FolderNode[]
	docs: DocFile[]
	searching: boolean
	shownPath: (d: DocFile) => string
	stats: DocStats
	actions: DocActions
	sortIcon: (k: SortKey) => string
}>()
const emit = defineEmits<{ folder: [path: string]; sort: [key: SortKey] }>()
const app = useApp()
const t = useT()
const { info, effectiveOf } = props.stats
const { dragging, dropFolder, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop } = props.actions
const COLS: { key: SortKey; num?: boolean }[] = [{ key: 'name' }, { key: 'articles', num: true }, { key: 'effective' }, { key: 'next' }, { key: 'updated' }]
</script>

<template>
	<table class="table">
		<thead>
			<tr>
				<th v-for="c in COLS" :key="c.key" :class="{ num: c.num }">
					<button class="th" @click="emit('sort', c.key)">
						{{ t.docs.list.col[c.key] }}
						<UIcon v-if="sortIcon(c.key)" :name="sortIcon(c.key)" />
					</button>
				</th>
				<th>{{ t.docs.list.col.status }}</th>
			</tr>
		</thead>
		<tbody>
			<tr
				v-for="f in folders"
				:key="`f:${f.path}`"
				class="frow"
				:class="{ drop: dropFolder === f.path }"
				:data-folder="f.path"
				@click="emit('folder', f.path)"
				@dragover="onDragOver(f.path, $event)"
				@dragleave="onDragLeave(f.path)"
				@drop="onDrop(f.path, $event)"
			>
				<td colspan="6">
					<div class="name">
						<UIcon name="i-lucide-folder" class="ficon folder" />
						<span class="t">{{ searching ? f.path : f.name }}</span>
						<span class="muted">{{ t.docs.list.docsInFolder(f.count) }}</span>
					</div>
				</td>
			</tr>
			<tr
				v-for="d in docs"
				:key="d.path"
				:data-path="d.path"
				draggable="true"
				:class="{ dragging: dragging?.path === d.path }"
				@click="app.openDoc(d.path)"
				@dragstart="onDragStart(d, $event)"
				@dragend="onDragEnd"
			>
				<td>
					<div class="name">
						<UIcon name="i-lucide-file-text" class="ficon" />
						<div class="min">
							<div class="t">{{ d.title }}</div>
							<div class="cd-muted path">{{ shownPath(d) }}</div>
						</div>
					</div>
				</td>
				<td class="num">{{ info(d)?.articles ?? '' }}</td>
				<td>{{ effectiveOf(d).current ? fmtDate(effectiveOf(d).current!, 'ymd') : '—' }}</td>
				<td :class="{ next: effectiveOf(d).next }">
					{{ effectiveOf(d).next ? fmtDate(effectiveOf(d).next!, 'ymd') : '—' }}
				</td>
				<td>
					<span v-if="info(d)?.timestamp" :title="fmtDate(info(d)!.timestamp!, 'ymdhm')">
						{{ t.docs.list.byline(info(d)!.author, relTime(info(d)!.timestamp!)) }}
					</span>
					<span v-else class="cd-muted">{{ t.docs.list.noVersion }}</span>
				</td>
				<td>
					<UBadge v-if="d.changed" :label="t.docs.list.unsaved" color="warning" variant="subtle" size="sm" />
				</td>
			</tr>
		</tbody>
	</table>
</template>

<style scoped>
.muted {
	color: var(--ui-text-muted);
	font-size: 12px;
}

.ficon {
	flex-shrink: 0;
	width: 18px;
	height: 18px;
	color: var(--ui-text-muted);

	&.folder {
		color: var(--ui-color-warning-500);
	}
}

.min {
	display: flex;
	flex-direction: column;
	min-width: 0;

	.t,
	.path {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
}

.frow {
	&.drop {
		background: color-mix(in oklab, var(--ui-color-primary-500) 12%, transparent);
		outline: 1px dashed var(--ui-color-primary-500);
	}

	.muted {
		margin-left: 8px;
	}
}

.dragging {
	opacity: 0.5;
}

.path {
	font-size: 12px;
}

.next {
	color: var(--ui-color-primary-500);
}

.table {
	width: 100%;
	border-collapse: collapse;
	font-size: 13px;

	th {
		text-align: left;
		font-size: 12px;
		font-weight: 600;
		color: var(--ui-text-muted);
		padding: 0 10px 6px;
		border-bottom: 1px solid var(--ui-border-accented);
	}

	td {
		padding: 7px 10px;
		border-bottom: 1px solid var(--ui-border);
		vertical-align: middle;
	}
}

.th {
	display: inline-flex;
	align-items: center;
	gap: 3px;
	font-weight: 600;
	cursor: pointer;

	&:hover {
		color: var(--ui-text-highlighted);
	}
}

.table {
	tbody {
		tr {
			cursor: pointer;

			&:hover {
				background: var(--ui-bg-elevated);
			}
		}
	}

	.name {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}

	.t {
		font-size: 14px;
		font-weight: 600;
	}

	th.num .th {
		justify-content: flex-end;
	}
}

.num {
	text-align: right;
	font-variant-numeric: tabular-nums;
	width: 48px;
}
</style>
