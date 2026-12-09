import { shell } from 'electron'
import { t } from '../../shared/i18n'
import { dirname } from 'node:path'
import * as git from '../git'
import * as docOps from '../doc-ops'
import * as repoHome from '../repo-home'
import * as wf from '../workflow'
import { convertHouritsu, detectHouritsu } from '../houritsu'
import { duplicateRepo, forkRepo } from '../repo-copy'
import { createSamples } from '../samples'
import { suggestVersionMessage } from '../ai-message'
import * as fstyle from '../folder-style'
import { saveImage } from '../images'
import * as issues from '../issues'
import { proofread } from '../proofread'
import { repoKey } from '../paths'
import { approveLinkRepo, resolveLinks } from '../link-resolver'
import { linkRepos, linkTargets } from '../link-targets'
import { addPicked, assertAllowedDir, assertPicked } from '../access'
import { mainWindow } from '../window'
import type { Handlers } from './types'

const wordImport = () => import('../word-import')

export const repoHandlers = {
	detectHouritsu,
	duplicateRepo: async (dir: string, parent: string, name: string) => {
		if (typeof parent !== 'string' || repoKey(parent) !== repoKey(dirname(dir))) assertPicked(parent)
		const dest = await duplicateRepo(dir, parent, name)
		addPicked(dest)
		return dest
	},
	forkRepo,
	suggestVersionMessage,
	createSamples: async (parent: string) => {
		assertPicked(parent)
		const made = await createSamples(parent)
		for (const m of made) addPicked(m.dir)
		return made
	},
	convertHouritsu,
	cloneRepo: async (url: string, dir: string) => {
		await assertAllowedDir(dir, true)
		await git.cloneRepo(url, dir)
	},
	openRepo: git.openRepo,
	repoStatus: git.repoStatus,
	initRepo: git.initRepo,
	pickWordFile: async () => (await wordImport()).pickWordFile(mainWindow()),
	importWord: async (dir: string, file: string) => (await wordImport()).importWord(dir, file),
	listDocs: git.listDocs,
	readDoc: git.readDoc,
	writeDoc: git.writeDoc,
	createDoc: git.createDoc,
	moveDoc: docOps.moveDoc,
	copyDoc: docOps.copyDoc,
	copyDocToRepo: async (dir: string, path: string, destDir: string) => {
		await assertAllowedDir(destDir)
		return docOps.copyDocToRepo(dir, path, destDir)
	},
	deleteDoc: docOps.deleteDoc,
	showDocInFolder: async (dir: string, path: string) => {
		if (typeof path !== 'string') throw new Error(t().errors.app.docRequired)
		shell.showItemInFolder(git.safeJoin(dir, path))
	},
	repoActivity: repoHome.repoActivity,
	readRepoNote: repoHome.readRepoNote,
	saveRepoNote: repoHome.saveRepoNote,
	log: git.log,
	lastChange: git.lastChange,
	readAt: git.readAt,
	resolveLinks: (dir: string, docPath: string, source: string, at?: string) => resolveLinks(dir, docPath, source, typeof at === 'string' ? at : undefined),
	approveLinkRepo: (url: string) => approveLinkRepo(String(url)),
	linkRepos: (dir: string) => linkRepos(dir),
	linkTargets: (dir: string, repo?: string) => linkTargets(dir, typeof repo === 'string' && repo ? repo : undefined),
	saveVersion: async (dir: string, input: Parameters<typeof git.saveVersion>[1]) => {
		const oid = await git.saveVersion(dir, input)
		await issues.afterSave(dir, oid).catch((e) => console.error('[issues]', e))
		return oid
	},
	listIssues: issues.listIssues,
	issueDetail: issues.issueDetail,
	createIssue: issues.createIssue,
	updateIssue: issues.updateIssue,
	linkIssue: issues.linkIssue,
	closeIssue: issues.closeIssue,
	commentIssue: issues.commentIssue,
	branchIssues: issues.branchIssues,
	setBranchIssues: issues.setBranchIssues,
	pendingLocalIssues: issues.pendingLocalIssues,
	moveIssuesToForge: issues.moveIssuesToForge,
	discardChanges: git.discardChanges,
	sync: git.sync,
	push: git.push,
	publishRepo: git.publishRepo,
	changeRemote: git.changeRemote,
	disconnectRemote: git.disconnectRemote,
	resolveConflicts: git.resolveConflicts,
	listBranches: git.listBranches,
	createBranch: git.createBranch,
	switchBranch: git.switchBranch,
	previewMerge: git.previewMerge,
	mergeBranch: wf.adoptOrMerge,
	deleteBranch: git.deleteBranch,
	saveImage,
	proofread,
	listEffective: git.listEffective,
	addEffective: git.addEffective,
	removeEffective: git.removeEffective,
	listFolderStyles: fstyle.listFolderStyles,
	saveFolderStyle: fstyle.saveFolderStyle,
	getRules: wf.getRules,
	saveRules: wf.saveRules,
	forgeKind: wf.forgeKind,
	listReviews: wf.listReviews,
	addReview: wf.addReview,
} satisfies Partial<Handlers>
