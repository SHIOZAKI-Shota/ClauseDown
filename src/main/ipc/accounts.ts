import { shell } from 'electron'
import * as accounts from '../accounts'
import { identity } from '../git-base'
import { assertAllowedDir } from '../access'
import type { Handlers } from './types'

export const accountsHandlers = {
	hasToken: accounts.hasToken,
	setToken: accounts.setToken,
	accounts: accounts.accounts,
	identity: async (dir: unknown) => {
		if (dir) await assertAllowedDir(dir)
		return identity(typeof dir === 'string' ? dir : null)
	},
	loginStart: async (base: string) => {
		const info = await accounts.loginStart(base)
		if (info.verificationUri.startsWith('https://')) await shell.openExternal(info.verificationUri)
		return info
	},
	loginWait: accounts.loginWait,
	logout: accounts.logout,
} satisfies Partial<Handlers>
