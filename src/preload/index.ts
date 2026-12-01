import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'
import { API_EVENTS, API_METHODS } from '../shared/api-methods'

function listen(channel: string) {
	return (cb: (e: unknown) => void) => {
		const fn = (_: unknown, e: unknown) => cb(e)
		ipcRenderer.on(channel, fn)
		return () => {
			ipcRenderer.off(channel, fn)
		}
	}
}

const api = {
	...Object.fromEntries(API_METHODS.map((n) => [n, (...args: unknown[]) => ipcRenderer.invoke(n, ...args)])),
	...Object.fromEntries(Object.entries(API_EVENTS).map(([n, channel]) => [n, listen(channel)])),
} as unknown as Api

contextBridge.exposeInMainWorld('api', api)
