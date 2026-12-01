<script setup lang="ts">
import type { SegmentItem } from '~/components/SegmentSwitch.vue'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { useDebounced } from '~/composables/useDebounced'

const emit = defineEmits<{ saved: [] }>()
const app = useApp()
const t = useT()
const st = computed(() => t.value.settings)
const flash = () => emit('saved')

const signedIn = computed(() => app.accounts.filter((a) => a.login && a.name))
const profileUrl = (base: string, kind: string) =>
	kind === 'github' ? 'https://github.com/settings/profile' : `${base.replace(/\/+$/, '')}/-/user_settings/profile`
const openProfile = (base: string, kind: string) => void window.api.openExternal(profileUrl(base, kind))
const goLogin = () => (app.settingsTab.setup = 'remote')
const identityDefault = computed({
	get: () => app.settings?.identityDefault ?? 'auto',
	set: async (v: string) => {
		await app.saveSettings({ ...app.settings!, identityDefault: v === 'auto' ? undefined : v })
		flash()
	},
})
const defaultItems = computed(() => [
	{ label: st.value.profile.auto, value: 'auto' },
	...signedIn.value.map((a) => ({ label: st.value.profile.accountItem(a.label, a.name ?? '', a.login ?? ''), value: a.base })),
])
const nameSource = computed({
	get: () => (identityDefault.value === 'manual' ? 'manual' : 'login'),
	set: (v: 'login' | 'manual') => (identityDefault.value = v === 'manual' ? 'manual' : 'auto'),
})
const SOURCES = computed<SegmentItem[]>(() => [
	{ value: 'login', label: st.value.profile.sourceLogin, icon: 'i-lucide-log-in' },
	{ value: 'manual', label: st.value.profile.sourceManual, icon: 'i-lucide-pencil' },
])

const name = ref(app.settings?.author.name ?? '')
const email = ref(app.settings?.author.email ?? '')
watch(
	[name, email],
	useDebounced(async () => {
		await app.saveSettings({ ...app.settings!, author: { name: name.value.trim(), email: email.value.trim() } })
		flash()
	}, 500),
)
</script>

<template>
	<UAlert
		v-if="app.repoDir && app.identity"
		color="neutral"
		variant="subtle"
		icon="i-lucide-user-check"
		:title="t.settings.profile.recordingAs(app.repo?.name ?? '', `${app.identity.name}${app.identity.email ? ` <${app.identity.email}>` : ''}`)"
		:description="t.settings.profile.nameOf(app.identity.label)"
	/>
	<UAlert
		v-else-if="!app.identity"
		color="warning"
		variant="subtle"
		icon="i-lucide-user-x"
		:title="t.settings.profile.noName"
		:description="t.settings.profile.noNameDesc"
	/>

	<SettingRow :label="t.settings.profile.nameSource" stacked>
		<SegmentSwitch v-model="nameSource" :items="SOURCES" :aria-label="t.settings.profile.nameSource" />
	</SettingRow>

	<template v-if="nameSource === 'login'">
		<SettingRow :label="t.settings.profile.accounts" :description="t.settings.profile.accountsDesc" stacked>
			<div v-if="signedIn.length" class="accounts">
				<div v-for="a in signedIn" :key="a.base" class="account">
					<UIcon :name="a.kind === 'github' ? 'i-lucide-github' : 'i-lucide-gitlab'" class="kind" />
					<div class="who">
						<strong>{{ a.name }}</strong>
						<span class="cd-muted">@{{ a.login }}{{ t.common.sep }}{{ a.email || t.settings.profile.noEmail }}{{ t.common.sep }}{{ a.label }}</span>
					</div>
					<UButton
						:label="t.settings.profile.changeInProfile"
						icon="i-lucide-external-link"
						size="xs"
						color="neutral"
						variant="ghost"
						@click="openProfile(a.base, a.kind)"
					/>
				</div>
			</div>
			<div v-else class="accounts empty">
				<span class="cd-muted">{{ t.settings.profile.notSignedIn }}</span>
				<UButton :label="t.settings.profile.signIn" icon="i-lucide-log-in" size="sm" @click="goLogin" />
			</div>
		</SettingRow>

		<SettingRow v-if="signedIn.length > 1" :label="t.settings.profile.defaultAccount" :description="t.settings.profile.defaultAccountDesc">
			<USelect v-model="identityDefault" :items="defaultItems" class="cd-w-input" />
		</SettingRow>
	</template>

	<template v-else>
		<SettingRow :label="t.settings.profile.name" :description="t.settings.profile.nameDesc">
			<UInput v-model="name" class="cd-w-input" :placeholder="t.settings.profile.namePlaceholder" />
		</SettingRow>
		<SettingRow :label="t.settings.profile.email" :description="t.settings.profile.emailDesc">
			<UInput v-model="email" class="cd-w-input" placeholder="you@example.com" />
		</SettingRow>
	</template>
</template>

<style scoped>
.accounts {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.accounts.empty {
	align-items: flex-start;
	font-size: 13px;
}

.account {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 10px;
	border: 1px solid var(--ui-border);
	border-radius: 8px;
}

.account .kind {
	width: 18px;
	height: 18px;
	flex-shrink: 0;
}

.account .who {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
	font-size: 13px;
}

.account .who .cd-muted {
	font-size: 12px;
	overflow: hidden;
	white-space: nowrap;
	text-overflow: ellipsis;
}
</style>
