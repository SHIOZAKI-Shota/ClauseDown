import fs from 'node:fs'
import git from './igit'
import * as g from './git'
import { repoKey } from './paths'
import { shared } from './memo'

const rootMemo = new Map<string, string>()
const rootLoading = new Map<string, Promise<string>>()

export async function repoRoot(dir: string): Promise<string> {
	const key = repoKey(dir)
	const hit = rootMemo.get(key)
	if (hit) return hit
	return shared(rootLoading, key, async () => {
		const main = await g.mainBranch(dir)
		const commits = await git.log({ fs, dir, ref: main })
		const root = commits.at(-1)?.oid ?? ''
		if (root) rootMemo.set(key, root)
		return root
	})
}
