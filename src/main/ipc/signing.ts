import * as git from '../git'
import * as signing from '../signing'
import * as verify from '../verify'
import { mynaStatus } from '../myna'
import * as seals from '../seals'
import * as policy from '../policy'
import * as wf from '../workflow'
import { mainWindow } from '../window'
import { assertAllowedDir } from '../access'
import type { Handlers } from './types'

const signService = () => import('../sign-service')
const mdsigService = () => import('../mdsig')

export const signingHandlers = {
	signingStatus: async (dir) => {
		if (dir) await assertAllowedDir(dir)
		return (await signService()).signingStatus(dir)
	},
	setSigningPrefs: async (patch) => (await signService()).setSigningPrefs(patch),
	generateSigningKey: async (storage) => {
		await signing.generateSigningKey(storage === 'chip' ? 'chip' : 'app')
		return (await signService()).signingStatus()
	},
	deleteSigningKey: async () => {
		await signing.deleteSigningKey()
		return (await signService()).signingStatus()
	},
	registerSigningKey: (base) => verify.registerSigningKey(String(base)),
	testExternalSigning: async (dir) => {
		if (dir) await assertAllowedDir(dir)
		return signing.testExternalSigning(dir)
	},
	importPdfCert: async (data, password, label) => (await signService()).importPdfCert(data, password, label),
	createSelfSignedCert: async (opts) => (await signService()).createSelfSignedCert(opts),
	addMynaCert: async (label) => (await signService()).addMynaCert(label),
	updatePdfCert: async (id, patch) => (await signService()).updatePdfCert(String(id), patch),
	removePdfCert: async (id) => (await signService()).removePdfCert(String(id)),
	setDefaultPdfCert: async (id) => (await signService()).setDefaultPdfCert(String(id)),
	setRepoPdfCert: async (dir, id) => {
		await assertAllowedDir(dir)
		return (await signService()).setRepoPdfCert(dir, id ? String(id) : null)
	},
	exportPdfCert: async (id) => (await signService()).exportPdfCert(mainWindow(), String(id)),
	setTsaPassword: async (password) => (await signService()).setTsaPassword(password),
	testTimestamp: async () => (await signService()).testTimestamp(),
	mynaStatus: () => mynaStatus(),
	publishSigningKey: (dir) => wf.publishSigningKey(dir),
	listSeals: () => seals.listSeals(),
	saveSeal: (meta, png) => seals.saveSeal(meta, png),
	readSeal: (id) => seals.readSeal(id),
	deleteSeal: (id) => seals.deleteSeal(id),
	policyStatus: (dir) => policy.policyStatus(dir),
	signLegacyRules: (dir) => policy.signLegacyRules(dir),
	proposePolicy: (dir, draft) => policy.proposePolicy(dir, draft),
	cosignPolicy: (dir, file) => policy.cosignPolicy(dir, String(file)),
	acceptGenesisChange: (dir) => policy.acceptGenesisChange(dir),
	forgePublicKeys: (dir, login) => verify.forgePublicKeys(dir, String(login)),
	pickReceivedPdf: async () => (await signService()).pickReceivedPdf(mainWindow()),
	saveReceivedPdf: async (input) => {
		await assertAllowedDir(input?.dir)
		return (await signService()).saveReceivedPdf(mainWindow(), input)
	},
	exportAllowedSigners: (dir) => verify.exportAllowedSigners(mainWindow(), dir),
	verifyMd: async (dir, path, text, fresh) => (await mdsigService()).verifyDocText(dir, path, String(text), fresh === true),
	trustMdKey: async (signer, pubkey) => (await mdsigService()).trustMdKey(String(signer), String(pubkey)),
	addMdKey: async (input) => (await mdsigService()).addMdKey(input),
	removeMdKey: async (id) => (await mdsigService()).removeMdKey(String(id)),
	registerMdDirectoryKey: async (id) => (await mdsigService()).registerMdDirectoryKey(String(id)),
	removeMdDirectoryKey: async (id) => (await mdsigService()).removeMdDirectoryKey(String(id)),
	setMdSigning: async (patch) => (await mdsigService()).setMdSettings(patch),
	exportCdsign: async (input) => {
		await assertAllowedDir(input?.dir)
		git.assertDocPath(input.path)
		return (await mdsigService()).exportCdsign(mainWindow(), input)
	},
	cdsignFindings: async (dir, path, oid) => (await mdsigService()).cdsignFindings(dir, path, typeof oid === 'string' ? oid : undefined),
	pickCdsign: async (dir, deliveryId) => (await mdsigService()).pickCdsign(mainWindow(), dir, String(deliveryId)),
	saveCdsign: async (input) => {
		await assertAllowedDir(input?.dir)
		return (await mdsigService()).saveCdsign(mainWindow(), input)
	},
	verifyCommits: (dir, oids) => verify.verifyCommits(dir, Array.isArray(oids) ? oids.map(String) : []),
} satisfies Partial<Handlers>
