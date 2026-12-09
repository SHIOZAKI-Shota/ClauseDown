import { t } from '../shared/i18n'
import { knownBases, matchRemote } from '../shared/forge'
import type { LinkRepoChoice, LinkTargets, RemoteLinkTargets } from '../shared/api'
import { noLinkTargets } from '../shared/link-spec'
import { listDocTitles, log } from './git'
import { listBranches } from './git-branches'
import { peelTag, tagRefs } from './git-objects'
import { loadSettings } from './settings'
import { forgeFor } from './forge'
import { fresh } from './memo'
import { FRESH_MS, approvals, otherRepos, ownRepoId, repoId } from './link-resolver'

const COMMITS = 50

export async function linkRepos(dir: string): Promise<LinkRepoChoice[]> {
	const settings = await loadSettings()
	const bases = knownBases(settings)
	return (await otherRepos(dir, settings, bases)).flatMap((r) => {
		const m = matchRemote(r.url, bases)
		return m ? [{ name: r.name, url: `${m.base}/${m.path}` }] : []
	})
}

async function localTargets(dir: string, where: 'repo' | 'local'): Promise<LinkTargets> {
	const [docs, tags, branches, commits] = await Promise.all([
		listDocTitles(dir),
		tagRefs(dir).then((list) => Promise.all(list.map(async (x) => ({ name: x.tag, oid: await peelTag(dir, x.oid) })))),
		listBranches(dir),
		log(dir),
	])
	return {
		where,
		docs,
		tags: tags.sort((a, b) => b.name.localeCompare(a.name)),
		branches: [...new Set(branches.filter((b) => b.local || b.remote).map((b) => b.name))],
		commits: commits
			.filter((c) => c.onMain)
			.slice(0, COMMITS)
			.map((c) => ({ oid: c.oid, message: c.message.split('\n')[0], timestamp: c.timestamp })),
	}
}

const listed = new Map<string, { at: number; value: RemoteLinkTargets }>()
const listing = new Map<string, Promise<RemoteLinkTargets>>()

export async function linkTargets(dir: string, repo?: string): Promise<LinkTargets> {
	const settings = await loadSettings()
	const bases = knownBases(settings)
	const id = repo ? repoId(repo, bases) : null
	if (repo && !id) return noLinkTargets({ error: t().errors.links.unknownHost(repo) })
	if (!repo || id === (await ownRepoId(dir, bases))) return localTargets(dir, 'repo')
	const local = (await otherRepos(dir, settings, bases)).find((r) => r.id === id)
	if (local) return localTargets(local.dir, 'local')
	const m = matchRemote(repo, bases)
	if (!m || !id) return noLinkTargets({ error: t().errors.links.unknownHost(repo) })
	if (!(await approvals()).includes(id)) return noLinkTargets({ approve: repo })
	try {
		const got = await fresh(listed, listing, id, FRESH_MS, 50, () => forgeFor(m).linkTargets())
		return { where: 'remote', ...got, docs: got.docs.map((path) => ({ path })) }
	} catch (e) {
		return noLinkTargets({ error: (e as Error).message })
	}
}
