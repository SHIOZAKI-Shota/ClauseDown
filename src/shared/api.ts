import type { AiEvent, AiModel, AiRunInput, AiStatus, DocChangedEvent, ProofreadContext, ProofreadIssue } from './dto/ai'
import type { AiConfig, AiProvider } from './ai-providers'
import type { AppSettings, DesktopStatus, LicenseList, McpConfig, OpenScheduleEvent, RepoState, UpdateState } from './dto/app'
import type { LinkRepoChoice, LinkTargets, ResolvedLinks } from './dto/links'
import type { LeanResult, LeanStatus } from './dto/lean'
import type { Norm, NormBody } from './norms'
import type { DeliverInput, DeliveryRecord, DocBase, ExportRequest } from './dto/delivery'
import type { StyleLayers, StyleOverride } from './folder-style'
import type { ForgeKind } from './forge'
import type {
	BranchInfo,
	CommitInfo,
	ConflictChoice,
	DocFile,
	EffectiveVersion,
	MergeInput,
	MergePreview,
	RepoActivity,
	SaveVersionInput,
	SavedImage,
	SyncState,
} from './dto/git'
import type { HouritsuConversion } from './houritsu'
import type { PickedWord, WordImportResult } from './dto/word-import'
import type { ForgeAccount, ForgeLogin, Identity, Issue, IssueDetail, IssuePatch } from './dto/issues'
import type { AddMdKeyInput, ExportCdsignInput, MdKeyEntry, MdSigningPatch, MdVerifyReport, ReceivedCdsign } from './mdsig'
import type { Finding } from './mdsig-layout'
import type { PolicyDraft } from './policy'
import type { AppPrefs, DocStyle } from './prefs'
import type { RepoRules, ReviewAction, ReviewEvent } from './review'
import type { DueEvent, DueEventInput, EventKind, Occurrence, Period, RepoSchedule, ScheduleItem } from './schedule'
import type { ExternalSigningConfig, KeyRegistration, MynaStatus, PolicyStatus, ReceivedPdf, ReceivedPdfInput, SealMeta, SigningStatus } from './dto/sign'
import type { CertInfo, KeyStorage, PdfCertEntry, SigInfo, SigningSettings } from './signing'
import type { DeepPartial } from './types'

export type { RepoRules, ReviewAction, ReviewEvent, AppPrefs, DocStyle }
export type { CertInfo, PdfCertEntry, SigInfo }
export type * from './dto/app'
export type * from './dto/links'
export type * from './dto/ai'
export type * from './dto/git'
export type * from './dto/delivery'
export type * from './dto/issues'
export type * from './dto/sign'
export { DEFAULT_MCP_PORT } from './dto/app'
export type { DeepPartial }

export interface Api {
	getSettings(): Promise<AppSettings>
	setTheme(theme: 'light' | 'dark' | 'system'): Promise<void>
	platform(): Promise<string>
	listFonts(): Promise<string[]>
	saveSettings(s: AppSettings): Promise<void>
	resetAll(): Promise<void>
	duplicateRepo(dir: string, parent: string, name: string): Promise<string>
	forkRepo(dir: string): Promise<string>
	createSamples(parent: string): Promise<{ name: string; dir: string }[]>
	detectHouritsu(dir: string): Promise<string[]>
	convertHouritsu(dir: string, paths: string[]): Promise<HouritsuConversion>
	hasToken(): Promise<boolean>
	setToken(base: string, token: string): Promise<void>
	pickFolder(): Promise<string | null>
	pickFolders(): Promise<string[]>
	cloneRepo(url: string, dir: string): Promise<void>
	publishRepo(dir: string, url: string): Promise<string>
	changeRemote(dir: string, url: string): Promise<string>
	disconnectRemote(dir: string): Promise<void>
	openRepo(dir: string): Promise<{ ok: boolean; message?: string }>
	repoStatus(dirs: string[]): Promise<Record<string, RepoState>>
	initRepo(dir: string): Promise<void>
	pickWordFile(): Promise<PickedWord | null>
	importWord(dir: string, file: string): Promise<WordImportResult>

	listDocs(dir: string): Promise<DocFile[]>
	readDoc(dir: string, path: string): Promise<string>
	writeDoc(dir: string, path: string, content: string): Promise<void>
	createDoc(dir: string, path: string, title: string, preset?: 'law' | 'contract'): Promise<void>
	moveDoc(dir: string, from: string, toFolder: string): Promise<{ path: string; recorded: boolean }>
	copyDoc(dir: string, path: string): Promise<string>
	copyDocToRepo(dir: string, path: string, destDir: string): Promise<string>
	deleteDoc(dir: string, path: string): Promise<{ recorded: boolean }>
	showDocInFolder(dir: string, path: string): Promise<void>
	repoActivity(dir: string): Promise<RepoActivity>
	scheduleAll(today: string, days?: number): Promise<ScheduleItem[]>
	readRepoNote(dir: string): Promise<string>
	saveRepoNote(dir: string, text: string): Promise<boolean>

	log(dir: string, path?: string, all?: boolean): Promise<CommitInfo[]>
	lastChange(dir: string, path: string): Promise<{ oid: string; message: string; author: string; timestamp: number } | null>
	readAt(dir: string, oid: string, path: string): Promise<string | null>
	resolveLinks(dir: string, docPath: string, source: string, at?: string): Promise<ResolvedLinks>
	approveLinkRepo(url: string): Promise<void>
	linkRepos(dir: string): Promise<LinkRepoChoice[]>
	linkTargets(dir: string, repo?: string): Promise<LinkTargets>
	readNorms(dir: string, docPath: string, at?: string): Promise<{ norms: Norm[]; errors: string[] }>
	writeNorms(dir: string, docPath: string, norms: Norm[]): Promise<void>
	linkedNorms(dir: string, docPath: string, source: string): Promise<Record<string, Norm[]>>
	leanStatus(): Promise<LeanStatus>
	leanCheck(dir: string, docPath: string, source: string): Promise<LeanResult>
	leanCancel(dir: string, docPath: string): Promise<void>
	saveVersion(dir: string, input: SaveVersionInput): Promise<string>
	discardChanges(dir: string, path: string): Promise<void>

	sync(dir: string): Promise<SyncState>
	push(dir: string): Promise<SyncState>
	resolveConflicts(dir: string, theirs: string, choices: Record<string, ConflictChoice>): Promise<SyncState>

	listBranches(dir: string): Promise<BranchInfo[]>
	createBranch(dir: string, label: string, from?: string): Promise<string>
	switchBranch(dir: string, name: string): Promise<void>
	previewMerge(dir: string, from: string, into: string): Promise<MergePreview>
	mergeBranch(dir: string, input: MergeInput): Promise<SyncState>
	deleteBranch(dir: string, name: string): Promise<void>

	exportFile(req: ExportRequest): Promise<string | null>
	signingStatus(dir?: string): Promise<SigningStatus>
	setSigningPrefs(patch: DeepPartial<SigningSettings>): Promise<SigningSettings>
	generateSigningKey(storage?: KeyStorage): Promise<SigningStatus>
	deleteSigningKey(): Promise<SigningStatus>
	registerSigningKey(base: string): Promise<KeyRegistration>
	testExternalSigning(dir?: string): Promise<ExternalSigningConfig>
	importPdfCert(data: Uint8Array, password: string, label?: string): Promise<PdfCertEntry>
	createSelfSignedCert(opts: { name: string; email?: string; org?: string; years?: number; label?: string }): Promise<PdfCertEntry>
	addMynaCert(label?: string): Promise<PdfCertEntry>
	updatePdfCert(id: string, patch: Pick<PdfCertEntry, 'label' | 'reason' | 'location' | 'contactInfo'>): Promise<SigningSettings>
	removePdfCert(id: string): Promise<SigningSettings>
	setDefaultPdfCert(id: string): Promise<SigningSettings>
	setRepoPdfCert(dir: string, id: string | null): Promise<SigningSettings>
	exportPdfCert(id: string): Promise<string | null>
	setTsaPassword(password: string): Promise<void>
	testTimestamp(): Promise<{ ok: true }>
	mynaStatus(): Promise<MynaStatus>
	verifyCommits(dir: string, oids: string[]): Promise<Record<string, SigInfo>>
	publishSigningKey(dir: string): Promise<void>
	policyStatus(dir: string): Promise<PolicyStatus>
	signLegacyRules(dir: string): Promise<PolicyStatus>
	proposePolicy(dir: string, draft: PolicyDraft): Promise<PolicyStatus>
	cosignPolicy(dir: string, file: string): Promise<PolicyStatus>
	acceptGenesisChange(dir: string): Promise<PolicyStatus>
	forgePublicKeys(dir: string, login: string): Promise<string[]>
	pickReceivedPdf(): Promise<ReceivedPdf | null>
	saveReceivedPdf(input: ReceivedPdfInput): Promise<string | null>
	exportAllowedSigners(dir: string): Promise<string | null>
	verifyMd(dir: string, path: string, text: string, fresh?: boolean): Promise<MdVerifyReport>
	trustMdKey(signer: string, pubkey: string): Promise<void>
	addMdKey(input: AddMdKeyInput): Promise<MdKeyEntry>
	removeMdKey(id: string): Promise<void>
	registerMdDirectoryKey(id: string): Promise<void>
	removeMdDirectoryKey(id: string): Promise<void>
	setMdSigning(patch: MdSigningPatch): Promise<void>
	exportCdsign(input: ExportCdsignInput): Promise<string | null>
	cdsignFindings(dir: string, path: string, oid?: string): Promise<Finding[] | null>
	pickCdsign(dir: string, deliveryId: string): Promise<ReceivedCdsign | null>
	saveCdsign(input: { path: string; dir: string; deliveryId: string }): Promise<string | null>
	listSeals(): Promise<SealMeta[]>
	saveSeal(meta: { kind: SealMeta['kind']; label: string }, png: Uint8Array): Promise<SealMeta>
	readSeal(id: string): Promise<Uint8Array>
	deleteSeal(id: string): Promise<void>
	previewPdf(source: string, style: DocStyle, base?: DocBase): Promise<Uint8Array>
	saveImage(dir: string, docPath: string, data: Uint8Array, ext: string): Promise<SavedImage>
	proofread(text: string, ctx?: ProofreadContext): Promise<ProofreadIssue[]>
	setSpellLanguages(langs: string[]): Promise<void>
	systemLanguages(): Promise<string[]>
	listIssues(dir: string): Promise<Issue[]>
	issueDetail(dir: string, n: number): Promise<IssueDetail>
	createIssue(dir: string, input: { title: string; body: string }): Promise<Issue>
	updateIssue(dir: string, n: number, patch: IssuePatch): Promise<Issue>
	linkIssue(dir: string, n: number, oid: string): Promise<void>
	commentIssue(dir: string, n: number, body: string): Promise<void>
	closeIssue(dir: string, n: number, oid?: string): Promise<Issue>
	branchIssues(dir: string, branch: string): Promise<number[]>
	setBranchIssues(dir: string, branch: string, issues: number[]): Promise<void>
	pendingLocalIssues(dir: string): Promise<number>
	moveIssuesToForge(dir: string): Promise<{ moved: number; renumbered: { from: number; to: number }[] }>
	editCommand(cmd: 'cut' | 'copy' | 'paste' | 'selectAll'): Promise<void>

	listEffective(dir: string, docPath: string): Promise<EffectiveVersion[]>
	addEffective(dir: string, docPath: string, oid: string, date: string): Promise<void>
	removeEffective(dir: string, docPath: string, date: string): Promise<void>

	listFolderStyles(dir: string): Promise<StyleLayers>
	saveFolderStyle(dir: string, folder: string, style: StyleOverride): Promise<boolean>
	setZoom(percent: number): Promise<void>
	getRules(dir: string): Promise<RepoRules>
	saveRules(dir: string, rules: RepoRules): Promise<void>
	forgeKind(dir: string): Promise<ForgeKind | null>
	listReviews(dir: string): Promise<ReviewEvent[]>
	addReview(dir: string, input: { branch: string; action: ReviewAction; text: string }): Promise<void>

	occurrences(
		dir: string,
		from: string,
		to: string,
		today: string,
	): Promise<{ kinds: EventKind[]; events: DueEvent[]; items: Occurrence[]; periods: Period[] }>
	occurrencesAll(from: string, to: string, today: string): Promise<{ repos: RepoSchedule[]; items: ScheduleItem[]; periods: (Period & { dir: string })[] }>
	exportSchedule(dir: string, today: string): Promise<{ path: string; count: number } | null>
	listEvents(dir: string): Promise<DueEvent[]>
	saveEvent(dir: string, input: DueEventInput): Promise<DueEvent>
	deleteEvent(dir: string, id: string): Promise<void>
	setEventDone(dir: string, id: string, date: string, done: boolean): Promise<void>
	getEventKinds(dir: string): Promise<EventKind[]>
	saveEventKinds(dir: string, kinds: EventKind[]): Promise<void>

	listDeliveries(dir: string, docPath?: string): Promise<DeliveryRecord[]>
	deliver(dir: string, input: DeliverInput): Promise<DeliveryRecord | null>
	openPath(path: string): Promise<void>
	openExported(path: string): Promise<void>
	showExported(path: string): Promise<void>
	openExternal(url: string): Promise<void>
	getLicenses(): Promise<LicenseList | null>

	accounts(): Promise<ForgeAccount[]>
	identity(dir: string | null): Promise<Identity | null>
	loginStart(base: string): Promise<ForgeLogin>
	loginWait(base: string): Promise<ForgeAccount>
	logout(base: string): Promise<void>

	aiStatus(): Promise<AiStatus>
	suggestVersionMessage(dir: string): Promise<string>
	suggestNorms(dir: string, docPath: string, source: string, line: number): Promise<NormBody[]>
	setAiKey(provider: AiProvider, key: string, baseUrl?: string): Promise<AiStatus>
	setAiConfig(config: AiConfig): Promise<AiStatus>
	listAiModels(config: AiConfig): Promise<AiModel[]>
	aiLoginOpenRouter(): Promise<AiStatus>
	testAi(): Promise<string>
	getMcpToken(): Promise<string>
	regenerateMcpToken(): Promise<string>
	desktopStatus(): Promise<DesktopStatus>
	registerDesktop(): Promise<DesktopStatus>
	unregisterDesktop(): Promise<DesktopStatus>
	setMcp(config: McpConfig): Promise<AiStatus>
	aiRun(dir: string, input: AiRunInput): Promise<void>
	aiStop(session: string): Promise<void>
	aiReset(session: string): Promise<void>
	onDocChanged(cb: (e: DocChangedEvent) => void): () => void
	onAiEvent(cb: (e: AiEvent) => void): () => void
	onOpenSchedule(cb: (e: OpenScheduleEvent) => void): () => void
	onUpdateState(cb: (e: UpdateState) => void): () => void
	updateState(): Promise<UpdateState>
	checkUpdate(): Promise<UpdateState>
	downloadUpdate(): Promise<UpdateState>
	installUpdate(): Promise<void>
}
