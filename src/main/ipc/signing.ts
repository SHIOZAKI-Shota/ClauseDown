import * as git from '../git'
import * as sign from '../sign-service'
import * as mdsig from '../mdsig'
import * as signing from '../signing'
import * as verify from '../verify'
import { mynaStatus } from '../myna'
import * as seals from '../seals'
import * as policy from '../policy'
import * as wf from '../workflow'
import { mainWindow } from '../window'
import { assertAllowedDir } from '../access'
import type { Handlers } from './types'

export const signingHandlers = {
	signingStatus: async (dir) => {
		if (dir) await assertAllowedDir(dir)
		return sign.signingStatus(dir)
	},
	setSigningPrefs: (patch) => sign.setSigningPrefs(patch),
	generateSigningKey: async (storage) => {
		await signing.generateSigningKey(storage === 'chip' ? 'chip' : 'app')
		return sign.signingStatus()
	},
	deleteSigningKey: async () => {
		await signing.deleteSigningKey()
		return sign.signingStatus()
	},
	registerSigningKey: (base) => verify.registerSigningKey(String(base)),
	testExternalSigning: async (dir) => {
		if (dir) await assertAllowedDir(dir)
		return signing.testExternalSigning(dir)
	},
	importPdfCert: (data, password, label) => sign.importPdfCert(data, password, label),
	createSelfSignedCert: (opts) => sign.createSelfSignedCert(opts),
	addMynaCert: (label) => sign.addMynaCert(label),
	updatePdfCert: (id, patch) => sign.updatePdfCert(String(id), patch),
	removePdfCert: (id) => sign.removePdfCert(String(id)),
	setDefaultPdfCert: (id) => sign.setDefaultPdfCert(String(id)),
	setRepoPdfCert: async (dir, id) => {
		await assertAllowedDir(dir)
		return sign.setRepoPdfCert(dir, id ? String(id) : null)
	},
	exportPdfCert: (id) => sign.exportPdfCert(mainWindow(), String(id)),
	setTsaPassword: (password) => sign.setTsaPassword(password),
	testTimestamp: () => sign.testTimestamp(),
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
	pickReceivedPdf: () => sign.pickReceivedPdf(mainWindow()),
	saveReceivedPdf: async (input) => {
		await assertAllowedDir(input?.dir)
		return sign.saveReceivedPdf(mainWindow(), input)
	},
	exportAllowedSigners: (dir) => verify.exportAllowedSigners(mainWindow(), dir),
	verifyMd: (dir, path, text, fresh) => mdsig.verifyDocText(dir, path, String(text), fresh === true),
	trustMdKey: (signer, pubkey) => mdsig.trustMdKey(String(signer), String(pubkey)),
	addMdKey: (input) => mdsig.addMdKey(input),
	removeMdKey: (id) => mdsig.removeMdKey(String(id)),
	registerMdDirectoryKey: (id) => mdsig.registerMdDirectoryKey(String(id)),
	removeMdDirectoryKey: (id) => mdsig.removeMdDirectoryKey(String(id)),
	setMdSigning: (patch) => mdsig.setMdSettings(patch),
	exportCdsign: async (input) => {
		await assertAllowedDir(input?.dir)
		git.assertDocPath(input.path)
		return mdsig.exportCdsign(mainWindow(), input)
	},
	cdsignFindings: (dir, path, oid) => mdsig.cdsignFindings(dir, path, typeof oid === 'string' ? oid : undefined),
	pickCdsign: (dir, deliveryId) => mdsig.pickCdsign(mainWindow(), dir, String(deliveryId)),
	saveCdsign: async (input) => {
		await assertAllowedDir(input?.dir)
		return mdsig.saveCdsign(mainWindow(), input)
	},
	verifyCommits: (dir, oids) => verify.verifyCommits(dir, Array.isArray(oids) ? oids.map(String) : []),
} satisfies Partial<Handlers>
