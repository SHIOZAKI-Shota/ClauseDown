import { EFFECTIVE_PREFIX, effectiveTag, parseEffectiveTag, tagPath } from '../shared/tag-path'
import fs from 'node:fs'
import { t } from '../shared/i18n'
import git from './igit'
import http from 'isomorphic-git/http/node'
import type { EffectiveVersion, SaveVersionInput } from '../shared/api'
import { isDate } from '../shared/schedule'
import { author, hasHead, hasRemote, onAuth, ORIGIN } from './git-base'
import { signOpts } from './signing'
import { readAt } from './git-log'
import { peelTag, readCommitCached, tagRefs } from './git-objects'
import { addLine, addPendingTag, pendingFile, pendingTags, pendingUntags, push, untagFile, writeLines } from './git-remote'
import { realStatus } from './git-status'

const EFFECTIVE_NOTE = /\n+施行日: \S+\s*$/
export const withEffectiveNote = (message: string, date: string) => `${message}\n\n施行日: ${date}`
export const stripEffectiveNote = (message: string) => message.replace(EFFECTIVE_NOTE, '').trim()

export async function tagEffective(dir: string, docPaths: string[], date: string, oid: string) {
	const who = await author(dir)
	for (const p of docPaths) {
		const ref = effectiveTag(p, date)
		await git.annotatedTag({
			fs,
			dir,
			ref,
			object: oid,
			message: t().notify.commits.effectiveTag(p, date),
			tagger: who,
			force: true,
			...(await signOpts(dir, 'tag')),
		})
		await addPendingTag(dir, ref)
	}
	const untags = await pendingUntags(dir)
	const rest = untags.filter((t) => !docPaths.some((p) => effectiveTag(p, date) === t))
	if (rest.length !== untags.length) await writeLines(untagFile(dir), rest)
}

export interface EffectiveTag extends EffectiveVersion {
	path: string
}

export async function effectiveTags(dir: string): Promise<EffectiveTag[]> {
	const refs = (await tagRefs(dir)).filter((r) => r.tag.startsWith(EFFECTIVE_PREFIX))
	const all = await Promise.all(
		refs.map(async ({ tag, oid: tagOid }): Promise<EffectiveTag | null> => {
			const parsed = parseEffectiveTag(tag)
			if (!parsed) return null
			const oid = await peelTag(dir, tagOid)
			const commit = await readCommitCached(dir, oid).catch(() => null)
			if (!commit) return null
			return {
				tag,
				...parsed,
				oid,
				message: stripEffectiveNote(commit.message),
				author: commit.author.name,
				timestamp: commit.author.timestamp,
			}
		}),
	)
	return all.filter((e) => e !== null).sort((a, b) => b.date.localeCompare(a.date))
}

export async function listEffective(dir: string, docPath: string): Promise<EffectiveVersion[]> {
	const path = tagPath(docPath)
	return (await effectiveTags(dir))
		.filter((e) => e.path === path)
		.map(({ tag, date, oid, message, author, timestamp }) => ({ tag, date, oid, message, author, timestamp }))
}

export async function addEffective(dir: string, docPath: string, oid: string, date: string): Promise<void> {
	if (!isDate(date)) throw new Error(t().errors.git.effectiveDateFormat)
	if ((await readAt(dir, oid, docPath)) === null) throw new Error(t().errors.git.docNotInVersion)
	await tagEffective(dir, [docPath], date, oid)
	await push(dir)
}

export async function removeEffective(dir: string, docPath: string, date: string): Promise<void> {
	const tag = effectiveTag(docPath, date)
	const pending = await pendingTags(dir)
	if (await hasRemote(dir)) {
		const ok = await git.push({ fs, http, dir, remote: ORIGIN, ref: `refs/tags/${tag}`, delete: true, onAuth }).then(
			() => true,
			() => false,
		)
		if (!ok) await addLine(untagFile(dir), tag)
	}
	await git.deleteRef({ fs, dir, ref: `refs/tags/${tag}` }).catch(() => {})
	const rest = pending.filter((t) => t !== tag)
	await writeLines(pendingFile(dir), rest)
}

export async function saveVersion(dir: string, input: SaveVersionInput): Promise<string> {
	const head = await hasHead(dir)
	const changed = await realStatus(dir)
	if (changed.length === 0 && head) throw new Error(t().errors.git.noChanges)
	const gone = changed.filter(([, , work]) => work === 0).map(([p]) => p)
	const kept = changed.filter(([, , work]) => work !== 0).map(([p]) => p)
	if (gone.length) await git.remove({ fs, dir, filepath: gone })
	if (kept.length) await git.add({ fs, dir, filepath: kept })
	const message = input.effectiveDate ? withEffectiveNote(input.message, input.effectiveDate) : input.message
	const oid = await git.commit({ fs, dir, message, author: await author(dir), ...(await signOpts(dir, 'commit')) })
	if (input.effectiveDate) await tagEffective(dir, [input.docPath ?? 'all'], input.effectiveDate, oid)
	return oid
}
