import { AsyncLocalStorage } from 'node:async_hooks'
import { repoKey } from './paths'

const held = new AsyncLocalStorage<ReadonlySet<string>>()
const tails = new Map<string, Promise<void>>()
const generations = new Map<string, number>()

export const repoGeneration = (dir: string) => generations.get(repoKey(dir)) ?? 0

export function withRepoLock<T>(dir: string, fn: () => Promise<T>): Promise<T> {
	const key = repoKey(dir)
	const mine = held.getStore()
	if (mine?.has(key)) return fn()
	const prev = tails.get(key) ?? Promise.resolve()
	const run = prev.then(() => held.run(new Set([...(mine ?? []), key]), fn)).finally(() => generations.set(key, (generations.get(key) ?? 0) + 1))
	const tail = run.then(
		() => {},
		() => {},
	)
	tails.set(key, tail)
	void tail.then(() => {
		if (tails.get(key) === tail) tails.delete(key)
	})
	return run
}
