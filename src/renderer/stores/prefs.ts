import { computed, ref, shallowReactive, watch, type ShallowRef } from 'vue'
import type { AppSettings } from '@shared/api'
import { DEFAULT_PREFS, type AppPrefs } from '@shared/prefs'
import { messagesOf, resolveLocale, setLocale } from '@shared/i18n'
import { sameJson } from '~/utils/ipc'
import { useDebounced } from '~/composables/useDebounced'

export function usePrefs(settings: ShallowRef<AppSettings | null>, saveSettings: (next: AppSettings) => Promise<void>) {
	const prefsState = shallowReactive<AppPrefs>({ ...DEFAULT_PREFS })
	watch(
		() => settings.value?.prefs,
		(saved) => {
			const next: AppPrefs = { ...DEFAULT_PREFS, ...saved }
			for (const key of Object.keys(next) as (keyof AppPrefs)[]) {
				if (!sameJson(prefsState[key], next[key])) Object.assign(prefsState, { [key]: next[key] })
			}
		},
		{ immediate: true, flush: 'sync' },
	)
	const prefs = computed<AppPrefs>(() => prefsState)
	const systemLanguages = ref<string[]>([...navigator.languages])
	const locale = computed(() => resolveLocale(prefs.value.language, systemLanguages.value))
	watch(locale, (l) => setLocale(l), { immediate: true, flush: 'sync' })
	const t = computed(() => messagesOf(locale.value))

	async function setPrefs(patch: Partial<AppPrefs>) {
		if (!settings.value) return
		await saveSettings({ ...settings.value, prefs: { ...prefs.value, ...patch } })
		if (patch.uiScale !== undefined) await window.api.setZoom(patch.uiScale)
	}

	const saveLive = useDebounced(() => settings.value && saveSettings(settings.value), 500)
	function setPrefsLive(patch: Partial<AppPrefs>) {
		if (!settings.value) return
		settings.value = { ...settings.value, prefs: { ...prefs.value, ...patch } }
		saveLive()
	}

	async function resetPrefs() {
		if (!settings.value) return
		const { lastDoc, recentDocs } = prefs.value
		await saveSettings({ ...settings.value, prefs: { ...structuredClone(DEFAULT_PREFS), lastDoc, recentDocs } })
		await window.api.setZoom(DEFAULT_PREFS.uiScale)
	}

	return { prefs, systemLanguages, locale, t, setPrefs, setPrefsLive, resetPrefs }
}
