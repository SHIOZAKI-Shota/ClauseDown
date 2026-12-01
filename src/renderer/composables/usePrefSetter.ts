import type { AppPrefs } from '@shared/prefs'
import { useApp } from '~/stores/app'

export function usePrefSetter(onSaved: () => void) {
	const app = useApp()
	return async function setPref<K extends keyof AppPrefs>(key: K, value: AppPrefs[K]) {
		await app.setPrefs({ [key]: value })
		onSaved()
	}
}
