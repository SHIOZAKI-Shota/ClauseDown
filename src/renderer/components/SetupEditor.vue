<script setup lang="ts">
import { DEFAULT_JOSHI_ALLOW, PROOFREAD_RULES, ruleOn } from '@shared/proofread-rules'
import { EDITOR_FONTS, cssFont, EDITOR_FONT_RANGE } from '@shared/prefs'
import { useApp } from '~/stores/app'
import { useT } from '~/composables/useT'
import { usePrefSetter } from '~/composables/usePrefSetter'

const emit = defineEmits<{ saved: [] }>()
const app = useApp()
const t = useT()
const setPref = usePrefSetter(() => emit('saved'))

const SIZES = Array.from({ length: EDITOR_FONT_RANGE.max - EDITOR_FONT_RANGE.min + 1 }, (_, i) => i + EDITOR_FONT_RANGE.min).map((v) => ({
	label: `${v}px`,
	value: v,
}))
const GUIDE_KEYS = [
	{ key: 'guideChapter', name: 'chapter' },
	{ key: 'guideArticle', name: 'article' },
	{ key: 'guideBlock', name: 'block' },
	{ key: 'guideIndent', name: 'indent' },
] as const
const proofreadRuleOn = (id: string) => ruleOn(id, app.prefs.proofreadRules)
const setProofreadRule = (id: string, on: boolean) => setPref('proofreadRules', { ...app.prefs.proofreadRules, [id]: on })
const joshiText = ref((app.prefs.proofreadJoshiAllow ?? DEFAULT_JOSHI_ALLOW).join('、'))
function saveJoshi() {
	const list = [
		...new Set(
			joshiText.value
				.split(/[、,，\s]+/)
				.map((s) => s.trim())
				.filter(Boolean),
		),
	]
	joshiText.value = list.join('、')
	void setPref('proofreadJoshiAllow', list)
}
function resetJoshi() {
	joshiText.value = DEFAULT_JOSHI_ALLOW.join('、')
	void setPref('proofreadJoshiAllow', [...DEFAULT_JOSHI_ALLOW])
}
</script>

<template>
	<SettingRow :label="t.settings.editor.font">
		<FontPicker
			:model-value="app.prefs.editorFont"
			:recommended="EDITOR_FONTS"
			kind="mono"
			class="cd-w-input"
			@update:model-value="(v) => setPref('editorFont', v)"
		/>
		<USelect :model-value="app.prefs.editorFontSize" :items="SIZES" class="cd-w-small" @update:model-value="(v: number) => setPref('editorFontSize', v)" />
	</SettingRow>
	<div class="sample" :style="{ fontFamily: cssFont(app.prefs.editorFont, 'mono'), fontSize: `${app.prefs.editorFontSize}px` }">
		### 目的 {#purpose}<br />- この法律は、〇〇に関し必要な事項を定める。 0123456789 ABCabc
	</div>
	<SettingRow :label="t.settings.editor.lineNumbers">
		<USwitch :model-value="app.prefs.lineNumbers" @update:model-value="(v: boolean) => setPref('lineNumbers', v)" />
	</SettingRow>
	<SettingRow :label="t.settings.editor.lineWrap">
		<USwitch :model-value="app.prefs.lineWrap" @update:model-value="(v: boolean) => setPref('lineWrap', v)" />
	</SettingRow>
	<SettingRow :label="t.settings.editor.guides.label" :description="t.settings.editor.guides.desc">
		<div class="guide-list">
			<UCheckbox
				v-for="g in GUIDE_KEYS"
				:key="g.key"
				:label="t.settings.editor.guides[g.name]"
				:model-value="app.prefs[g.key]"
				@update:model-value="(v: boolean | 'indeterminate') => setPref(g.key, v === true)"
			/>
		</div>
	</SettingRow>
	<SettingRow :label="t.settings.editor.numberHints">
		<template #description>
			{{ t.settings.editor.numberHintsBefore }}<span class="cd-hint cd-hint-article">第3条</span> <span class="cd-hint">２</span>
			<span class="cd-hint">一</span>{{ t.settings.editor.numberHintsAfter }}
		</template>
		<USwitch :model-value="app.prefs.numberHints" @update:model-value="(v: boolean) => setPref('numberHints', v)" />
	</SettingRow>
	<SettingRow :label="t.settings.editor.spellcheck" :description="t.settings.editor.spellcheckDesc">
		<USwitch :model-value="app.prefs.spellcheck !== false" @update:model-value="(v: boolean) => setPref('spellcheck', v)" />
	</SettingRow>
	<SettingRow :label="t.settings.editor.proofread" :description="t.settings.editor.proofreadDesc">
		<USwitch :model-value="app.prefs.proofread" @update:model-value="(v: boolean) => setPref('proofread', v)" />
	</SettingRow>
	<template v-if="app.prefs.proofread">
		<SettingRow v-for="r in PROOFREAD_RULES" :key="r.id" :description="r.description" class="sub-row">
			<template #label>{{ r.label }}</template>
			<USwitch :model-value="proofreadRuleOn(r.id)" @update:model-value="(v: boolean) => setProofreadRule(r.id, v)" />
		</SettingRow>
		<SettingRow v-if="proofreadRuleOn('no-doubled-joshi')" :label="t.settings.editor.joshi" class="sub-row" :description="t.settings.editor.joshiDesc">
			<UInput v-model="joshiText" class="cd-w-input" @change="saveJoshi" />
			<UButton :label="t.settings.editor.resetDefault" size="xs" color="neutral" variant="ghost" @click="resetJoshi" />
		</SettingRow>
	</template>
</template>

<style scoped>
.guide-list {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 6px;
}

.sub-row {
	padding-left: 20px;
}

.sample {
	margin: 4px 0 8px;
	padding: 10px 12px;
	border: 1px solid var(--ui-border);
	border-radius: 6px;
	background: var(--cd-ed-bg);
	color: var(--cd-ed-text);
	line-height: 1.8;
}
</style>
