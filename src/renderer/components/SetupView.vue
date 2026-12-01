<script setup lang="ts">
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import type { LanguagePref } from '@shared/i18n'
import { useTheme, type ThemeMode } from '~/composables/useTheme'
import { useSavedFlash } from '~/composables/useSavedFlash'
import { usePrefSetter } from '~/composables/usePrefSetter'

const app = useApp()
const t = useT()
const { set: setTheme } = useTheme()

const demo = isDemo()
const DEMO_SECTIONS = new Set(['display', 'editor', 'print'])
const shown = (id: string) => !demo || DEMO_SECTIONS.has(id)
const SECTION_ICONS = {
	profile: 'i-lucide-user',
	display: 'i-lucide-monitor',
	editor: 'i-lucide-square-pen',
	sync: 'i-lucide-refresh-cw',
	due: 'i-lucide-calendar-clock',
	export: 'i-lucide-download',
	signature: 'i-lucide-signature',
	print: 'i-lucide-type',
	remote: 'i-lucide-cloud',
	ai: 'i-lucide-sparkles',
	repos: 'i-lucide-archive',
	developer: 'i-lucide-code-xml',
} as const
const SECTIONS = computed(() =>
	(Object.keys(SECTION_ICONS) as (keyof typeof SECTION_ICONS)[])
		.filter((id) => shown(id))
		.map((id) => ({ id, label: t.value.settings.sections[id], icon: SECTION_ICONS[id] })),
)
const { saved, flash } = useSavedFlash()
const setPref = usePrefSetter(flash)

const theme = computed({
	get: () => app.settings?.theme ?? 'system',
	set: async (v: ThemeMode) => {
		await setTheme(v)
		flash()
	},
})
const SCALES = [90, 100, 110, 125].map((v) => ({ label: `${v}%`, value: v }))
async function pickExportDir() {
	const d = await window.api.pickFolder()
	if (d) await setPref('exportDir', d)
}
</script>

<template>
	<SettingsLayout :sections="SECTIONS" :title="t.settings.title" :scope="t.settings.scope" :note="t.settings.note" :saved="saved" id-prefix="s">
		<SettingsSection v-if="shown('profile')" id="profile" :title="t.settings.sections.profile">
			<SetupProfile @saved="flash" />
		</SettingsSection>

		<SettingsSection id="display" :title="t.settings.sections.display">
			<SettingRow :label="t.settings.language" :description="t.settings.languageDesc">
				<USelect
					:model-value="app.prefs.language"
					:items="(['system', 'ja', 'en'] as const).map((value) => ({ value, label: t.settings.languageOptions[value] }))"
					class="cd-w-small"
					@update:model-value="(v: LanguagePref) => setPref('language', v)"
				/>
			</SettingRow>
			<SettingRow :label="t.settings.display.theme">
				<SegmentSwitch
					v-model="theme"
					:aria-label="t.settings.display.theme"
					:items="[
						{ value: 'light', label: t.settings.display.light, icon: 'i-lucide-sun' },
						{ value: 'dark', label: t.settings.display.dark, icon: 'i-lucide-moon' },
						{ value: 'system', label: t.settings.display.system, icon: 'i-lucide-monitor' },
					]"
				/>
			</SettingRow>
			<SettingRow :label="t.settings.display.uiScale">
				<USelect :model-value="app.prefs.uiScale" :items="SCALES" class="cd-w-small" @update:model-value="(v: number) => setPref('uiScale', v)" />
			</SettingRow>
			<SettingRow :label="t.settings.display.reopenLastDoc">
				<USwitch :model-value="app.prefs.reopenLastDoc" @update:model-value="(v: boolean) => setPref('reopenLastDoc', v)" />
			</SettingRow>
		</SettingsSection>

		<SettingsSection id="editor" :title="t.settings.sections.editor">
			<SetupEditor @saved="flash" />
		</SettingsSection>

		<SettingsSection v-if="shown('sync')" id="sync" :title="t.settings.sections.sync">
			<SettingRow :label="t.settings.sync.onStart" :description="t.settings.sync.onStartDesc">
				<USwitch :model-value="app.prefs.syncOnStart" @update:model-value="(v: boolean) => setPref('syncOnStart', v)" />
			</SettingRow>
			<SettingRow :label="t.settings.sync.pushOnSave" :description="t.settings.sync.pushOnSaveDesc">
				<USwitch :model-value="app.prefs.pushOnSave" @update:model-value="(v: boolean) => setPref('pushOnSave', v)" />
			</SettingRow>
		</SettingsSection>

		<SettingsSection v-if="shown('due')" id="due" :title="t.settings.sections.due">
			<SettingRow :label="t.settings.due.notify" :description="t.settings.due.notifyDesc">
				<USwitch :model-value="app.prefs.notifyDue" @update:model-value="(v: boolean) => setPref('notifyDue', v)" />
			</SettingRow>
			<SettingRow :label="t.settings.due.kinds" :description="t.settings.due.kindsDesc">
				<UButton
					:label="t.settings.due.kindsButton"
					icon="i-lucide-calendar-cog"
					size="sm"
					color="neutral"
					variant="outline"
					:disabled="!app.repoDir"
					@click="app.openSettings('repo', 'kinds')"
				/>
			</SettingRow>
		</SettingsSection>

		<SettingsSection v-if="shown('export')" id="export" :title="t.settings.sections.export">
			<SettingRow :label="t.settings.export.dir" :description="t.settings.export.dirDesc">
				<span class="path">{{ app.prefs.exportDir || t.settings.export.askEachTime }}</span>
				<UButton :label="t.settings.choose" size="sm" color="neutral" variant="outline" @click="pickExportDir" />
				<UButton
					v-if="app.prefs.exportDir"
					:label="t.settings.export.clear"
					size="sm"
					color="neutral"
					variant="ghost"
					@click="setPref('exportDir', '')"
				/>
			</SettingRow>
			<SettingRow :label="t.settings.export.dateSuffix" :description="t.settings.export.dateSuffixDesc">
				<USwitch :model-value="app.prefs.exportDateSuffix" @update:model-value="(v: boolean) => setPref('exportDateSuffix', v)" />
			</SettingRow>
		</SettingsSection>

		<SettingsSection v-if="shown('signature')" id="signature" :title="t.settings.sections.signature">
			<SigningSettings />
		</SettingsSection>

		<SettingsSection id="print" :title="t.settings.sections.print">
			<p class="cd-muted note">{{ t.settings.print.note }}</p>
			<StyleEditor
				:model-value="app.prefs.docStyle"
				:inherited="app.prefs.docStyle"
				full
				@update:model-value="(v) => setPref('docStyle', { ...app.prefs.docStyle, ...v })"
			/>
		</SettingsSection>

		<SettingsSection v-if="shown('remote')" id="remote" :title="t.settings.sections.remote">
			<ForgeAccountRow v-for="acc in app.accounts" :key="acc.base" :account="acc" />
			<GitLabHostAdd />
		</SettingsSection>

		<SettingsSection v-if="shown('ai')" id="ai" :title="t.settings.sections.ai">
			<AiMcpSettings @saved="flash" />
		</SettingsSection>

		<SettingsSection v-if="shown('repos')" id="repos" :title="t.settings.sections.repos">
			<ReposSettings />
		</SettingsSection>

		<SettingsSection v-if="shown('developer')" id="developer" :title="t.settings.sections.developer">
			<SetupDeveloper @saved="flash" />
		</SettingsSection>
	</SettingsLayout>
</template>

<style scoped>
.note {
	margin: 8px 0 4px;
	line-height: 1.7;
}
</style>
