<script setup lang="ts">
import { useConfirm } from '~/composables/useConfirm'
import { EXPERIMENTS, type ExperimentId } from '@shared/experiments'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useTheme } from '~/composables/useTheme'
import { useDebounced } from '~/composables/useDebounced'
import { usePrefSetter } from '~/composables/usePrefSetter'
import { LEGAL_CSS } from '@shared/legal-css'

const emit = defineEmits<{ saved: [] }>()
const app = useApp()
const t = useT()
const ask = useConfirm()
const { set: setTheme } = useTheme()
const st = computed(() => t.value.settings)
const setPref = usePrefSetter(() => emit('saved'))

function resetPrefs() {
	const d = st.value.developer
	return ask({
		title: d.resetPrefsTitle,
		description: d.resetPrefsConfirm,
		confirmLabel: d.resetPrefsButton,
		action: async () => {
			await app.resetPrefs()
			await setTheme('system')
			app.notify(d.resetPrefsDone)
		},
	})
}
function resetAll() {
	const d = st.value.developer
	return ask({
		title: d.resetAll,
		description: d.resetAllConfirm,
		confirmLabel: d.resetAllButton,
		color: 'error',
		action: () => app.run(() => window.api.resetAll()),
	})
}

const defaultCss = LEGAL_CSS.trim()
const typesetCss = ref(app.prefs.typesetCss || defaultCss)
const isDefaultCss = computed(() => typesetCss.value.trim() === defaultCss)
watch(
	typesetCss,
	useDebounced(async () => {
		await setPref('typesetCss', isDefaultCss.value || !typesetCss.value.trim() ? '' : typesetCss.value)
	}, 400),
)

async function setExperiment(id: ExperimentId, on: boolean) {
	const s = app.settings!
	await app.saveSettings({ ...s, experiments: { ...s.experiments, [id]: on } })
}
const libraryItems = computed(() => app.settings!.repos.map((r) => ({ label: r.name, value: r.dir })))
const libraryDir = computed(() => app.settings?.clauseLibrary)
async function setLibrary(dir: string) {
	await app.saveSettings({ ...app.settings!, clauseLibrary: dir })
}
const samplesBusy = ref(false)
async function addSamples() {
	const parent = await window.api.pickFolder()
	if (!parent) return
	const made = await app.run(() => window.api.createSamples(parent), undefined, { flag: samplesBusy })
	if (!made) return
	const repos = [...app.settings!.repos.filter((r) => !made.some((m) => m.dir === r.dir)), ...made]
	await app.saveSettings({ ...app.settings!, repos })
	app.notify(st.value.developer.samplesAdded(made.length))
	const h = made.find((m) => m.name.startsWith('SAMPLE_houritsu'))
	if (h) await app.checkHouritsu(h.dir)
}
</script>

<template>
	<SettingRow :label="t.settings.developer.samples" :description="t.settings.developer.samplesDesc">
		<UButton :label="t.settings.add" icon="i-lucide-folder-plus" size="sm" color="neutral" variant="outline" :loading="samplesBusy" @click="addSamples" />
	</SettingRow>
	<SettingRow :label="t.settings.developer.css" :description="t.settings.developer.cssDesc" stacked>
		<div class="css-box">
			<CssEditor v-model="typesetCss" />
			<div class="css-actions">
				<span v-if="!isDefaultCss" class="cd-muted">{{ t.settings.developer.cssModified }}</span>
				<UButton
					:label="t.settings.developer.cssReset"
					icon="i-lucide-rotate-ccw"
					size="xs"
					color="neutral"
					variant="outline"
					:disabled="isDefaultCss"
					@click="typesetCss = defaultCss"
				/>
			</div>
		</div>
	</SettingRow>
	<SettingRow :label="t.settings.developer.resetPrefs" :description="t.settings.developer.resetPrefsDesc">
		<UButton :label="t.settings.developer.resetPrefsButton" icon="i-lucide-rotate-ccw" size="sm" color="neutral" variant="outline" @click="resetPrefs" />
	</SettingRow>
	<SettingRow :label="t.settings.developer.resetAll" :description="t.settings.developer.resetAllDesc">
		<UButton :label="t.settings.developer.resetAllButton" icon="i-lucide-trash-2" size="sm" color="error" variant="outline" @click="resetAll" />
	</SettingRow>

	<h3>{{ t.settings.developer.experiments }}</h3>
	<template v-for="e in EXPERIMENTS" :key="e.id">
		<SettingRow :description="e.description">
			<template #label>
				<span class="exp-label"
					>{{ e.label }}
					<UBadge :label="t.settings.developer.experimental" size="sm" color="warning" variant="subtle" icon="i-lucide-flask-conical" />
				</span>
			</template>
			<USwitch :model-value="app.experiment(e.id)" @update:model-value="(v: boolean) => setExperiment(e.id, v)" />
		</SettingRow>
		<SettingRow
			v-if="e.id === 'clauseLibrary' && app.experiment('clauseLibrary')"
			:label="t.settings.developer.library"
			:description="t.settings.developer.libraryDesc"
		>
			<USelect
				:model-value="libraryDir"
				:items="libraryItems"
				:placeholder="t.settings.developer.choosePlaceholder"
				class="cd-w-input"
				@update:model-value="setLibrary"
			/>
		</SettingRow>
	</template>
</template>

<style scoped>
.exp-label {
	display: inline-flex;
	align-items: center;
	gap: 8px;
}

h3 {
	font-size: 13px;
	font-weight: 700;
	margin: 24px 0 0;
}

.css-box {
	display: flex;
	flex-direction: column;
	gap: 6px;
	width: 100%;
}

.css-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 10px;
	font-size: 12px;
}
</style>
