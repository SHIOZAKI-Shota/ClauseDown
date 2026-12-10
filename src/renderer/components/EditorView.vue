<script setup lang="ts">
import { useConfirm } from '~/composables/useConfirm'
import { parseLegal } from '@shared/legal-parser'
import { withLinks } from '@shared/legal-doc'
import { useDocLinks } from '~/composables/useDocLinks'
import { CONFIG_BLOCK_RE } from '@shared/md-patterns'
import { renderDoc } from '@shared/legal-renderer'
import { fillSignatureTable, signatureTableHtml } from '@shared/mdsig-table'
import { messagesOf } from '@shared/i18n'
import { CONTRACT_PRESET, DEFAULT_CONFIG, readConfig, writeConfig, type DocConfig } from '@shared/config'
import { linkNeedsAction } from '@shared/link-spec'
import { backRefs } from '@shared/doc-view'
import { spellLang } from '@shared/legal-styles'
import { useApp } from '~/stores/app'
import { useStoredRef } from '~/composables/useStoredRef'
import { useT } from '~/composables/useT'
import { paneStyle } from '~/composables/usePane'
import { vLiveStyle } from '~/utils/live-style'
import { vPatchHtml } from '~/utils/patch-html'
import type CodeEditor from '~/components/CodeEditor.vue'
import type PdfPagesView from '~/components/PdfPages.vue'
import type { SaveRequest } from '~/components/SaveVersionModal.vue'
import { usePrintPreview } from '~/composables/usePrintPreview'
import { useAutosave } from '~/composables/useAutosave'
import { useSignatureVerify } from '~/composables/useSignatureVerify'
import { useEditorLayout } from '~/composables/useEditorLayout'
import { useEditorInserts } from '~/composables/useEditorInserts'
import { useEditorContextMenu } from '~/composables/useEditorContextMenu'
import { useSealInsert } from '~/composables/useSealInsert'
import { useIssueNav } from '~/composables/useIssueNav'
import { usePreviewSync } from '~/composables/usePreviewSync'
import { useAiSession } from '~/composables/useAiSession'
import { useDocExport } from '~/composables/useDocExport'
import { useNorms } from '~/composables/useNorms'
import { refAtLine, type NormBody } from '@shared/norms'
import type { LineBox } from '~/utils/norm-marks'
import type { DocPreset } from '@shared/doc-preset'
import { docStem } from '@shared/doc-path'
import { useZoom } from '~/composables/useZoom'

const app = useApp()
const t = useT()
const ask = useConfirm()
const path = app.currentPath!
const text = ref('')
const loaded = ref(false)
const editor = ref<InstanceType<typeof CodeEditor>>()
const preview = ref<HTMLDivElement>()
const showConfig = ref(false)
const showLinks = ref(false)
watch(showConfig, (v) => v && (showLinks.value = false))
watch(showLinks, (v) => v && (showConfig.value = false))
const showSave = ref(false)
const newDoc = ref(false)
const cursorLine = ref(0)
const cursor = { line: cursorLine }
const history = ref({ undo: 0, redo: 0 })

const { layout, outlinePane, aiPane, editBase, editPane, previewPane, editCol, body, squeezed, mode, previewRail, editStyle } = useEditorLayout()

const settled = ref('')
let parseTimer: ReturnType<typeof setTimeout> | undefined
watch(text, (v) => {
	clearTimeout(parseTimer)
	parseTimer = setTimeout(() => (settled.value = v), v.length > 200_000 ? 500 : 120)
})
onBeforeUnmount(() => clearTimeout(parseTimer))
const { ext, resolved: linkResults, refresh: refreshLinks } = useDocLinks({ source: settled, path })
const doc = computed(() => withLinks(parseLegal(settled.value), ext.value))
const normsOn = computed(() => app.experiment('leanExport'))
const {
	rows: normRows,
	lean,
	running: leanRunning,
	result: leanResult,
	issueCount: normIssues,
	lineIssues,
	save: saveNorms,
	verify: verifyLean,
	cancel: cancelLean,
	checkLean,
	isNormIssue,
	marks: normMarks,
	vocab: normVocab,
	put: putNorm,
	remove: removeNorm,
	suggest: suggestNorms,
} = useNorms({
	path,
	source: settled,
	doc,
	enabled: normsOn,
})
const backs = computed(() => backRefs(settled.value, doc.value))
const countArticles = (d: typeof doc.value) => d.chapters.reduce((n, ch) => n + ch.articles.length, 0)
let referenced = new Map<string, string>()
watch(doc, (d, old) => {
	if (old && countArticles(d) < countArticles(old)) {
		const lost = [...referenced].filter(([id]) => !d.refs[id] && settled.value.includes(`[[${id}`))
		if (lost.length) app.notify(t.value.editor.lostRefs(lost.map(([, label]) => label).join(t.value.editor.listSep)), true)
	}
	referenced = new Map(Object.entries(d.refs).flatMap(([id, a]) => (backs.value.has(a.line) ? [[id, a.refLabel] as [string, string]] : [])))
})
const printKind = computed({
	get: () => app.prefs.previewKind ?? 'normal',
	set: (v: 'normal' | 'print') => app.setPrefsLive({ previewKind: v }),
})
const halfwidth = computed({
	get: () => app.prefs.halfwidthMarkdown ?? true,
	set: (v: boolean) => app.setPrefsLive({ halfwidthMarkdown: v }),
})
const PREVIEW_KINDS = computed(() => [
	{ value: 'normal' as const, label: t.value.editor.previewKinds.normal, icon: 'i-lucide-scroll-text' },
	{ value: 'print' as const, label: t.value.editor.previewKinds.print, icon: 'i-lucide-printer' },
])
const demo = isDemo()
const showPrint = computed(() => !demo && mode.value !== 'edit' && printKind.value === 'print')
const bodyHtml = computed(() => (mode.value === 'edit' || showPrint.value ? '' : withImages(renderDoc(doc.value), app.repoDir, path)))
const html = computed(() => {
	if (!doc.value.signatureTable || !bodyHtml.value) return bodyHtml.value
	const lang = doc.value.lang === 'en' ? 'en' : 'ja'
	return fillSignatureTable(bodyHtml.value, signatureTableHtml(sigReport.value?.result, lang, messagesOf(lang).mdsig.pane.overall.unsigned))
})
const PdfPages = defineAsyncComponent(() => import('~/components/PdfPages.vue'))
const pdfPages = ref<InstanceType<typeof PdfPagesView>>()
const { pdfData, pdfBusy, pdfError } = usePrintPreview({ on: showPrint, ready: loaded, source: settled, path })

const savedText = ref<string | null>(null)
async function loadSaved() {
	savedText.value = await window.api.readAt(app.repoDir!, 'HEAD', path)
}

onMounted(async () => {
	const [content] = await Promise.all([window.api.readDoc(app.repoDir!, path), loadSaved()])
	reset(content)
	settled.value = content
	loaded.value = true
})

watch(
	() => [loaded.value, app.jumpTo] as const,
	async ([ready, target]) => {
		if (!ready || !target || target.path !== path) return
		app.jumpTo = null
		await nextTick()
		setTimeout(() => editor.value?.goToLine(target.line), 50)
	},
	{ immediate: true },
)

const { saving, writeNow, reset, reloadFromDisk, cancel: cancelSave } = useAutosave({ text, loaded, path, flush: () => editor.value?.flush() })

const guides = computed(() => ({
	chapter: app.prefs.guideChapter,
	article: app.prefs.guideArticle,
	block: app.prefs.guideBlock,
	indent: app.prefs.guideIndent,
}))

const sigOpen = useStoredRef('clausedown.signatures.open', false)
const { cdsign, sigReport, sigBusy, sigState, sigCount, sigFull, verifySignatures, trustSignature } = useSignatureVerify({ doc, source: settled, path })
const hasImages = computed(() => /!\[[^\]]*\]\((?!https?:)/.test(settled.value))
let blockedNoted = false
function noteBlocked() {
	if (blockedNoted) return
	blockedNoted = true
	app.notify(t.value.mdsig.blocked, true)
	setTimeout(() => (blockedNoted = false), 5000)
}
watch(sigFull, (full) => {
	if (full) showConfig.value = showLinks.value = false
})

const ins = useEditorInserts({ editor, text, doc, path, cdsign, cursorLine })
const { insertMenu, onShortcut, addImages, propFor, applyProp, showClauses, clauseLibrary, insertClause, sealOpen } = ins
const { insertSeal } = useSealInsert({ editor, text, path, addClosing: ins.addClosing })
const { editMenu, onEditorMenu } = useEditorContextMenu({ editor, doc, backs, cursorLine, path, addFormat: ins.addFormat, addPageBreak: ins.addPageBreak })
const ADDERS = { article: ins.addArticle, paragraph: ins.addParagraph, item: ins.addItem, subitem: ins.addSubitem }

const { issueList, issues, issuesOpen, issueFilter, activeIssue, issueNote, goIssue, goMatch, pickIssue, toggleIssues } = useIssueNav({
	editor,
	text,
	skip: isNormIssue,
})
const normsOpen = ref(false)
const docks = [issuesOpen, sigOpen, normsOpen]
for (const d of docks) watch(d, (v) => v && docks.forEach((o) => o !== d && (o.value = false)))
watch(normsOpen, (v) => v && void checkLean())

const normInput = ref<{ ref: string; line: number; label: string; box: LineBox; suggestions: NormBody[] | null } | null>(null)
const normBox = (line: number) => editor.value?.lineBox(line + 1) ?? editor.value?.lineBox(line) ?? null
async function openNormInput() {
	if (!normsOn.value) return
	const target = refAtLine(doc.value, cursorLine.value)
	if (!target) return app.notify(t.value.editor.norms.noArticle, true)
	const box = normBox(target.line)
	if (!box) return
	const label = target.paragraph ? t.value.editor.norms.articleParagraph(target.article, target.paragraph) : target.article
	const fresh = !normRows.value.some((r) => r.line === target.line)
	normInput.value = { ref: target.ref, line: target.line, label, box, suggestions: fresh ? null : [] }
	if (!fresh) return
	const list = await suggestNorms(target.line)
	if (normInput.value?.line === target.line) normInput.value.suggestions = list
}
const normInputRows = computed(() => normRows.value.filter((r) => r.line === normInput.value?.line))
function closeNormInput(refocus: boolean) {
	normInput.value = null
	if (refocus) editor.value?.focus()
}
let offNormScroll: (() => void) | null = null
watch(
	() => !!normInput.value,
	(open) => {
		offNormScroll?.()
		offNormScroll = null
		const el = editor.value?.scroller()
		if (!open || !el) return
		const move = () => {
			const n = normInput.value
			const b = n && normBox(n.line)
			if (n && b) n.box = b
		}
		el.addEventListener('scroll', move, { passive: true })
		const stop = watch(normMarks, () => nextTick(move), { flush: 'post' })
		offNormScroll = () => {
			el.removeEventListener('scroll', move)
			stop()
		}
	},
)
onBeforeUnmount(() => offNormScroll?.())

function changeConfig(c: DocConfig) {
	editor.value?.flush()
	text.value = writeConfig(text.value, c)
}
const linksView = ref<'list' | 'graph'>('list')
const linkIssues = computed(() => Object.values(linkResults.value ?? {}).filter(linkNeedsAction).length)
const bodyStartLine = computed(() => {
	const src = settled.value
	const block = CONFIG_BLOCK_RE.exec(src)
	const title = /^# .*$/m.exec(src)
	const end = Math.max(block ? block.index + block[0].length : -1, title ? title.index + title[0].length : -1)
	return end < 0 ? 0 : src.slice(0, end).split('\n').length
})
const canInsertRef = computed(() => cursorLine.value >= bodyStartLine.value)
function gotoLine(n: number) {
	showLinks.value = false
	nextTick(() => editor.value?.goToLine(n))
}
function insertLinkRef(alias: string) {
	showLinks.value = false
	nextTick(() => editor.value?.insertRef(`${alias}#`))
}
const linkRequest = ref<{ alias: string; n: number } | null>(null)
function registerLink(alias: string) {
	linksView.value = 'list'
	showLinks.value = true
	linkRequest.value = { alias, n: (linkRequest.value?.n ?? 0) + 1 }
}
function changeSource(edit: (md: string) => string) {
	editor.value?.flush()
	text.value = edit(text.value)
}
function preset(kind: DocPreset) {
	const doc = { ...readConfig(text.value).config.doc }
	if (kind === 'law') return changeConfig({ ...structuredClone(DEFAULT_CONFIG), doc })
	changeConfig({ doc, ...structuredClone(CONTRACT_PRESET) })
}

const { onCursor, onScroll, onPreviewClick } = usePreviewSync({ editor, preview, pdfPages, html, showPrint, cursorLine })
const { zoomEditor, zoomPreview } = useZoom()

async function saveVersion(input: SaveRequest) {
	await writeNow()
	const oid = await app.run(async () => {
		if (input.draftName) await window.api.createBranch(app.repoDir!, input.draftName)
		return window.api.saveVersion(app.repoDir!, {
			message: input.message,
			effectiveDate: input.effectiveDate,
			docPath: path,
		})
	})
	if (input.draftName) await app.refreshDocs()
	if (!oid) return
	showSave.value = false
	await Promise.all([app.refreshDocs(), loadSaved()])
	const s = app.prefs.pushOnSave ? await app.sync() : ({ state: 'local' } as const)
	void app.refreshIssueCount()
	if (s?.state === 'local' || s?.state === 'upToDate') app.notify(t.value.editor.savedVersion(app.onDraft ? (app.currentBranch?.label ?? '') : null))
}

const { aiRunning, beforeAi, aiChanged, onAiStart, onAiEnd, revertAi } = useAiSession({ text, path, writeNow, reloadFromDisk })

async function discard() {
	const d = t.value.editor.discardConfirm
	if (!(await ask({ title: d.title, description: d.description, confirmLabel: d.confirm, color: 'error' }))) return
	editor.value?.flush()
	await nextTick()
	cancelSave()
	await app.run(() => window.api.discardChanges(app.repoDir!, path), t.value.editor.discarded)
	await app.refreshDocs()
	if (!app.docs.some((d) => d.path === path)) {
		app.view = 'docs'
		return
	}
	const [fresh] = await Promise.all([window.api.readDoc(app.repoDir!, path), loadSaved()])
	reset(fresh)
}

const { exportMenu, cdsignOpen } = useDocExport({ doc, text, path, cdsign, writeNow })

const changed = computed(() => app.currentDoc?.changed)
async function openSave() {
	const main = app.mainBranch
	newDoc.value = !main || (await window.api.readAt(app.repoDir!, main.oid, path).catch(() => null)) === null
	showSave.value = true
}
async function saveShortcut() {
	if (showSave.value || app.dialog) return
	await app.flushEditor()
	if (app.currentDoc?.changed) await openSave()
	else app.notify(t.value.editor.unchanged)
}
defineShortcuts({ meta_s: { handler: () => void saveShortcut(), usingInput: true } })
</script>

<template>
	<div v-if="loaded" class="editor-page">
		<EditorToolbar
			v-model:mode="layout.mode"
			v-model:ai="layout.ai"
			v-model:config="showConfig"
			v-model:links="showLinks"
			v-model:halfwidth="halfwidth"
			:outline="outlinePane"
			:history="history"
			:insert-menu="insertMenu"
			:export-menu="exportMenu"
			:locked="sigFull"
			:warnings="doc.warnings.length"
			:link-issues="linkIssues"
			:changed="!!changed"
			@undo="editor?.undo()"
			@redo="editor?.redo()"
			@add="(k) => ADDERS[k]()"
			@focus-editor="editor?.focus()"
			@discard="discard"
			@save="openSave"
		/>
		<div ref="body" class="body">
			<PaneRail
				v-if="outlinePane.collapsed.value"
				:pane="outlinePane"
				side="left"
				:label="t.editor.toolbar.outline"
				icon="i-lucide-list-tree"
				data-guide="outline"
			/>
			<template v-else>
				<div v-live-style="() => paneStyle(outlinePane)" class="ed-left">
					<DocTree class="ed-docs" :pane="outlinePane" />
					<EditorOutline class="ed-outline-pane" :legal="doc" :cursor="cursor" @jump="(l) => editor?.goToLine(l)" />
				</div>
				<PaneResizer :pane="outlinePane" side="left" :label="t.editor.toolbar.outline" />
			</template>

			<PaneRail v-if="mode === 'preview'" :pane="editPane" side="left" :label="t.editor.panes.edit" icon="i-lucide-square-pen" />
			<!-- v-if にすると「元に戻す」の履歴が消えるので、v-show で隠す -->
			<div v-show="mode !== 'preview'" ref="editCol" v-live-style="() => editStyle" class="cd-pane-col pane">
				<div class="cd-pane-bar">
					<span class="cd-pane-title">{{ t.editor.panes.edit }}</span>
					<PaneControls :pane="editPane" side="left" :label="t.editor.panes.edit" />
				</div>
				<UContextMenu :items="editMenu" size="sm">
					<div class="pane-body" @wheel="zoomEditor" @contextmenu="onEditorMenu">
						<CodeEditor
							ref="editor"
							v-model="text"
							:legal="doc"
							:backs="backs"
							:wrap="app.prefs.lineWrap"
							:halfwidth="halfwidth"
							:guides="guides"
							:sign-lock="cdsign"
							:proofread="app.prefs.proofread"
							:readonly="aiRunning"
							:diff-base="savedText"
							:line-issues="lineIssues"
							:norm-marks="normMarks"
							:spell-lang="app.prefs.spellcheck !== false ? spellLang(doc.styleId, doc.lang) : null"
							@cursor="onCursor"
							@scroll="onScroll"
							@shortcut="(k) => (k === 'norm' ? openNormInput() : onShortcut(k))"
							@history="(h) => (history = h)"
							@images="addImages"
							@blocked="noteBlocked"
							@issues="(l) => (issueList = l)"
							@register-link="registerLink"
							@open-issues="issuesOpen ? (issuesOpen = false) : toggleIssues('all')"
						/>
						<NormLineInput
							v-if="normInput"
							:label="normInput.label"
							:existing="normInputRows"
							:vocab="normVocab"
							:suggestions="normInput.suggestions"
							:box="normInput.box"
							@put="(b, id) => putNorm(b, normInput!.ref, id)"
							@remove="removeNorm"
							@close="closeNormInput"
						/>
					</div>
				</UContextMenu>
				<SignaturePane
					v-if="cdsign && sigOpen"
					:report="sigReport"
					:busy="sigBusy"
					@line="(n) => editor?.goToLine(n - 1)"
					@trust="trustSignature"
					@recheck="verifySignatures(true)"
					@close="sigOpen = false"
				/>
				<IssuePane
					v-if="issuesOpen"
					v-model:filter="issueFilter"
					:items="issueList"
					:doc="doc"
					:active="activeIssue"
					@pick="pickIssue"
					@close="issuesOpen = false"
				/>
				<NormsPane
					v-if="normsOpen && normsOn"
					:doc="doc"
					:rows="normRows"
					:lean="lean"
					:running="leanRunning"
					:result="leanResult"
					:cursor-line="cursorLine"
					@save="saveNorms"
					@verify="verifyLean"
					@cancel="cancelLean"
					@goto="(n) => editor?.goToLine(n)"
					@close="normsOpen = false"
				/>
			</div>
			<PaneResizer v-if="mode === 'split'" :pane="editBase" side="left" :label="t.editor.panes.edit" />

			<div v-show="mode !== 'edit'" class="cd-pane-col pane preview-col">
				<RenderScope>
					<div class="cd-pane-bar">
						<span class="cd-pane-title">{{ t.editor.panes.preview }}</span>
						<span v-if="showPrint" class="pdf-state">
							<UIcon v-if="pdfBusy" name="i-lucide-loader-circle" class="cd-spin" :aria-label="t.editor.panes.rendering" />
						</span>
						<PreviewZoom />
						<SegmentSwitch
							v-if="!demo"
							v-model="printKind"
							size="xs"
							:aria-label="t.editor.panes.previewKind"
							:items="PREVIEW_KINDS"
							class="kind"
						/>
						<PaneControls :pane="previewPane" :side="layout.ai ? 'left' : 'right'" :label="t.editor.panes.preview" />
					</div>
					<div v-if="showPrint" class="pane-body cd-canvas print-body">
						<p v-if="pdfError" class="pdf-error">{{ t.editor.panes.pdfFailed(pdfError) }}</p>
						<PdfPages
							ref="pdfPages"
							class="pdf"
							:data="pdfData"
							:zoom="app.prefs.previewZoom"
							:cursor="cursor"
							@jump="(l) => editor?.goToLine(l)"
							@wheel="zoomPreview"
						/>
					</div>
					<div v-else ref="preview" class="pane-body cd-preview cd-canvas" @click="onPreviewClick" @wheel="zoomPreview">
						<div v-live-style="() => ({ zoom: String(app.prefs.previewZoom / 100) })" class="paper cd-paper" v-patch-html="html" />
					</div>
				</RenderScope>
			</div>
			<PaneRail
				v-if="mode === 'edit'"
				:pane="previewRail"
				side="right"
				:label="squeezed ? t.editor.panes.previewSqueezed : t.editor.panes.preview"
				icon="i-lucide-book-open"
			/>

			<template v-if="layout.ai && !demo">
				<PaneRail v-if="aiPane.collapsed.value" :pane="aiPane" side="right" label="AI" icon="i-lucide-sparkles" />
				<PaneResizer v-else :pane="aiPane" side="right" label="AI" />
				<!-- 畳んでも会話を残すため、v-if ではなく v-show で隠す -->
				<AiPanel
					v-show="!aiPane.collapsed.value"
					v-live-style="() => paneStyle(aiPane)"
					:pane="aiPane"
					:path="path"
					:selection="() => editor?.selectedText() ?? ''"
					:can-revert="aiChanged && beforeAi !== null"
					@start="onAiStart"
					@end="onAiEnd"
					@revert="revertAi"
					@close="layout.ai = false"
				/>
			</template>
			<Transition name="sheet">
				<ConfigPanel
					v-if="showConfig"
					:config="doc.config"
					:warnings="doc.warnings"
					:style-id="doc.styleId"
					@change="changeConfig"
					@preset="preset"
					@close="showConfig = false"
				/>
				<DocLinksSheet
					v-else-if="showLinks"
					v-model:view="linksView"
					:source="settled"
					:doc-path="path"
					:doc="doc"
					:resolved="linkResults"
					:request="linkRequest"
					:can-insert="canInsertRef"
					@source="changeSource"
					@goto="gotoLine"
					@insert="insertLinkRef"
					@refresh="refreshLinks"
					@close="showLinks = false"
				/>
			</Transition>
		</div>
		<EditorStatusBar :doc="doc" :cursor="cursor" :path="path" :source="settled" :note="issueNote" :saving="saving" :changed="!!changed">
			<IssuePills
				:issues="issues"
				:open="issuesOpen"
				:filter="issueFilter"
				:disabled="mode === 'preview'"
				:sig="cdsign ? { state: sigState, count: sigCount, open: sigOpen } : null"
				:norms="normsOn ? { count: normIssues, open: normsOpen } : null"
				@toggle="toggleIssues"
				@go="goIssue"
				@toggle-sig="sigOpen = !sigOpen"
				@toggle-norms="normsOpen = !normsOpen"
				@go-norms="(dir) => goMatch(isNormIssue, dir)"
			/>
		</EditorStatusBar>
		<SealModal v-model:open="sealOpen" @insert="insertSeal" />
		<LazyCdsignExportModal v-if="cdsignOpen" :path="path" :title="doc.title || path" :has-images="hasImages" @close="cdsignOpen = false" />
		<LazyPropModal
			v-if="propFor"
			:sample="propFor.sample"
			:inline="propFor.inline"
			:can-inline="propFor.inline"
			@close="propFor = null"
			@apply="applyProp"
		/>
		<LazyClauseLibraryModal
			v-if="showClauses && clauseLibrary"
			:library-dir="clauseLibrary.dir"
			:library-name="clauseLibrary.name"
			:target="doc"
			:target-text="text"
			@close="showClauses = false"
			@insert="insertClause"
		/>
		<LazySaveVersionModal
			v-if="showSave"
			:busy="app.busy"
			:branch-label="app.currentBranch?.label ?? ''"
			:on-main="!app.onDraft"
			:has-history="app.branches.length > 0"
			:new-doc="newDoc"
			:doc-title="doc.title || docStem(path)"
			@close="showSave = false"
			@save="saveVersion"
		/>
	</div>
</template>

<style scoped>
.editor-page {
	display: flex;
	flex-direction: column;
	height: 100%;
	container: editor / inline-size;
}

.body {
	position: relative;
	flex: 1;
	display: flex;
	min-height: 0;
}

.ed-left {
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	min-height: 0;
	border-right: 1px solid var(--ui-border);
	background: var(--cd-sidebar);

	.ed-docs {
		flex: 1 1 0;
		margin-top: 0;
		padding: 8px 8px 0;
		border-bottom: 1px solid var(--ui-border);
	}

	.ed-outline-pane {
		flex: 1 1 0;
		height: auto;
		border-right: none;
	}
}

.pane {
	flex: 1 1 0;
	min-width: 0;
	overflow: hidden;
}

.pane-body {
	flex: 1;
	min-height: 0;
	overflow: auto;
}

.preview-col {
	min-width: 240px;
	border-left: 1px solid var(--ui-border);
	container: preview / inline-size;

	.cd-pane-title {
		@container preview (width <= 420px) {
			display: none;
		}
	}
}

.kind {
	flex-shrink: 0;
	margin-right: 4px;
}

.pdf-state {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	margin-left: 6px;
	font-size: 11px;
	color: var(--ui-text-muted);
}

.print-body {
	position: relative;
	display: flex;
	flex-direction: column;
	padding: 0;
	overflow: hidden;
}

.pdf {
	flex: 1 1 0;
	min-height: 0;
}

.pdf-error {
	margin: 16px;
	font-size: 12px;
	color: var(--ui-color-error-500);
}

.paper {
	max-width: 210mm;
	margin: 0 auto;
	padding: var(--cd-margin, 20mm);
	min-height: 100%;

	& :deep([data-line]) {
		cursor: pointer;
		border-radius: 2px;
		transition: background-color 0.15s;
	}

	& :deep(.cd-active) {
		background: var(--cd-highlight);
	}
}

.sheet-enter-active,
.sheet-leave-active {
	transition:
		transform 0.18s ease,
		opacity 0.18s ease;
}

.sheet-enter-from,
.sheet-leave-to {
	transform: translateY(16px);
	opacity: 0;
}
</style>
