import { shell } from 'electron'
import { t } from '../../shared/i18n'
import type { AiStatus, McpConfig } from '../../shared/api'
import { loadSettings, saveSecret, updateSettings } from '../settings'
import { keyName, resolveAi } from '../ai/provider'
import { listAiModels } from '../ai/models'
import { loginOpenRouter } from '../ai/openrouter-auth'
import { aiBaseOf, cleanAiConfig, type AiConfig, type AiProvider } from '../../shared/ai-providers'
import { isEnabled } from '../../shared/experiments'
import { applyMcp, mcpState, mcpToken, regenerateMcpToken } from '../mcp-server'
import { desktopStatus, registerDesktop, unregisterDesktop } from '../claude-desktop'
import { emit, notifyChanged } from '../window'
import type { Handlers } from './types'

const agent = () => import('../ai-agent')

async function aiStatus(): Promise<AiStatus> {
	const r = await resolveAi()
	return { config: r.config, label: r.label, ready: r.ready, reason: r.reason, hasKey: !!r.key, local: r.local, mcp: mcpState() }
}

async function setAiKey(provider: AiProvider, key: unknown, baseUrl?: string): Promise<AiStatus> {
	const config = cleanAiConfig({ provider, baseUrl }, { lan: isEnabled(await loadSettings(), 'lanAi') })
	const name = keyName(config.provider, aiBaseOf(config))
	if (!name) throw new Error(t().errors.app.noKeyForProvider)
	await saveSecret(name, typeof key === 'string' ? key.trim() : '')
	return aiStatus()
}

async function setAiConfig(config: AiConfig): Promise<AiStatus> {
	await updateSettings((s) => ({ ...s, ai: cleanAiConfig(config, { lan: isEnabled(s, 'lanAi') }) }))
	return aiStatus()
}

export const aiHandlers = {
	aiStatus,
	setAiKey,
	setAiConfig,
	listAiModels: async (config: AiConfig) => listAiModels(cleanAiConfig(config, { lan: isEnabled(await loadSettings(), 'lanAi') })),
	aiLoginOpenRouter: async () => {
		const key = await loginOpenRouter((url) => shell.openExternal(url))
		await saveSecret('ai-key-openrouter', key)
		return aiStatus()
	},
	testAi: async () => (await agent()).testAi(),
	getMcpToken: mcpToken,
	desktopStatus,
	registerDesktop,
	unregisterDesktop,
	regenerateMcpToken: async () => {
		const token = await regenerateMcpToken()
		await applyMcp((await loadSettings()).mcp, notifyChanged('mcp'))
		return token
	},
	setMcp: async (config: McpConfig) => {
		const port = Math.trunc(Number(config?.port))
		if (!(port >= 1024 && port <= 65535)) throw new Error(t().errors.app.badPort)
		const mcp = { enabled: !!config.enabled, port }
		await updateSettings((s) => ({ ...s, mcp }))
		await applyMcp(mcp, notifyChanged('mcp'))
		return aiStatus()
	},
	aiRun: async (dir, input) => (await agent()).aiRun(dir, input, (e) => emit('onAiEvent', e), notifyChanged('ai')),
	aiStop: async (session) => (await agent()).aiStop(session),
	aiReset: async (session) => (await agent()).aiReset(session),
} satisfies Partial<Handlers>
