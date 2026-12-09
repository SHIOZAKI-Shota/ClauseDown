import YAML from 'yaml'
import { t } from './i18n'
import { CONFIG_BLOCK_RE, FRONTMATTER_RE } from './md-patterns'
import { LINK_ALIAS_BAD_RE, isLinkRepoUrl } from './link-spec'
import type { DocPreset } from './doc-preset'

export interface DocConfig {
	doc: {
		style: 'auto' | 'ja' | 'contract' | 'us-law' | 'uk-law' | 'eu' | 'de' | 'fr' | 'decimal'
		contractType: 'section' | 'plain' | 'article'
	}
	chapter: { numeral: 'kanji' | 'arabic' | 'fullwidth' | 'none' }
	article: {
		numeral: 'kanji' | 'arabic' | 'fullwidth'
		title: 'above' | 'inline' | 'none'
		numbering: 'continuous' | 'perChapter'
	}
	paragraph: { firstNumbered: boolean; numeral: 'fullwidth' | 'arabic' | 'circled'; indent: 'nested' | 'flush'; hang: 'char' | 'text' }
	item: { style: 'kanji' | 'paren' | 'circled' }
	subitem: { style: 'iroha' | 'paren' | 'roman' }
}

export const CONTRACT_PRESET: Omit<DocConfig, 'doc'> = {
	chapter: { numeral: 'arabic' },
	article: { numeral: 'arabic', title: 'inline', numbering: 'continuous' },
	paragraph: { firstNumbered: false, numeral: 'arabic', indent: 'nested', hang: 'text' },
	item: { style: 'paren' },
	subitem: { style: 'iroha' },
}

export function presetOf(config: DocConfig): DocPreset | null {
	const same = (a: Omit<DocConfig, 'doc'>) =>
		(['chapter', 'article', 'paragraph', 'item', 'subitem'] as const).every((k) => JSON.stringify(config[k]) === JSON.stringify(a[k]))
	if (same(DEFAULT_CONFIG)) return 'law'
	if (same(CONTRACT_PRESET)) return 'contract'
	return null
}

export const DEFAULT_CONFIG: DocConfig = {
	doc: { style: 'auto', contractType: 'section' },
	chapter: { numeral: 'kanji' },
	article: { numeral: 'arabic', title: 'above', numbering: 'continuous' },
	paragraph: { firstNumbered: false, numeral: 'fullwidth', indent: 'nested', hang: 'char' },
	item: { style: 'kanji' },
	subitem: { style: 'iroha' },
}

const c = () => t().config

// label と options は読むたびに今の言語で返す。番号の見本（第一章 など）は文書の書式なので訳さない
export const CONFIG_CHOICES = {
	'doc.style': {
		get label() {
			return c().docStyle
		},
		get options() {
			return c().docStyleOptions
		},
	},
	'doc.contractType': {
		get label() {
			return c().contractType
		},
		options: { section: 'Section 1', plain: '1.', article: 'Article 1' },
	},
	'chapter.numeral': {
		get label() {
			return c().chapterNumeral
		},
		get options() {
			return { kanji: '第一章', arabic: '第1章', fullwidth: '第１章', none: c().noNumber }
		},
	},
	'article.numeral': {
		get label() {
			return c().articleNumeral
		},
		options: { kanji: '第二条', arabic: '第2条', fullwidth: '第２条' },
	},
	'article.title': {
		get label() {
			return c().articleTitle
		},
		get options() {
			return c().articleTitleOptions
		},
	},
	'article.numbering': {
		get label() {
			return c().articleNumbering
		},
		get options() {
			return c().articleNumberingOptions
		},
	},
	'paragraph.firstNumbered': {
		get label() {
			return c().firstNumbered
		},
		get options() {
			return c().firstNumberedOptions
		},
	},
	'paragraph.numeral': {
		get label() {
			return c().paragraphNumeral
		},
		options: { fullwidth: '２', arabic: '2', circled: '②' },
	},
	'paragraph.indent': {
		get label() {
			return c().paragraphIndent
		},
		get options() {
			return c().paragraphIndentOptions
		},
	},
	'paragraph.hang': {
		get label() {
			return c().paragraphHang
		},
		get options() {
			return c().paragraphHangOptions
		},
	},
	'item.style': {
		get label() {
			return c().itemStyle
		},
		options: { kanji: '一', paren: '（1）', circled: '①' },
	},
	'subitem.style': {
		get label() {
			return c().subitemStyle
		},
		options: { iroha: 'イ', paren: '（1）', roman: '（i）' },
	},
} as const

export type ConfigKey = keyof typeof CONFIG_CHOICES

const isBooleanKey = (section: string, key: string) => typeof (DEFAULT_CONFIG as any)[section]?.[key] === 'boolean'

function normalizeValue(section: string, key: string, value: unknown): unknown {
	if (!isBooleanKey(section, key)) return String(value)
	return value === true || value === 'true' ? true : value === false || value === 'false' ? false : String(value)
}

export interface ConfigResult {
	config: DocConfig
	warnings: string[]
	links: DocLinks
}

export interface LinkSpec {
	path: string
	repo?: string
	ref?: string
}
export type DocLinks = Record<string, LinkSpec>

export const LINKS_KEY = 'over_links'
export const LINKS_MAX = 50
const REF_BAD_RE = /[~^:?*[\\\s]|\.\.|@\{|^[-/]|\/$|\.lock$/
const hasControl = (s: string) => {
	for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) < 0x20 || s.charCodeAt(i) === 0x7f) return true
	return false
}

function badLinkPath(path: string, sameRepo: boolean): boolean {
	if (!/\.md$/i.test(path) || path.includes('\0') || path.includes('\\')) return true
	if (/^\/|^[a-z]:/i.test(path)) return true
	const parts = path.split('/')
	if (parts.some((p) => p === '' || p === '.')) return true
	return !sameRepo && parts.includes('..')
}

function readLinks(raw: unknown, warnings: string[]): DocLinks {
	const out: DocLinks = Object.create(null)
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
		warnings.push(c().linkInvalid(LINKS_KEY))
		return out
	}
	const entries = Object.entries(raw as Record<string, unknown>)
	if (entries.length > LINKS_MAX) warnings.push(c().linkTooMany(LINKS_MAX))
	for (const [alias, value] of entries.slice(0, LINKS_MAX)) {
		const name = alias.trim()
		if (!name || LINK_ALIAS_BAD_RE.test(name)) {
			warnings.push(c().linkBadAlias(alias))
			continue
		}
		const spec: Partial<LinkSpec> = typeof value === 'string' ? { path: value } : typeof value === 'object' && value !== null ? value : {}
		const path = typeof spec.path === 'string' ? spec.path.trim() : ''
		const repo = spec.repo === undefined || spec.repo === null ? undefined : typeof spec.repo === 'string' ? spec.repo.trim() : null
		const ref = spec.ref === undefined || spec.ref === null ? undefined : typeof spec.ref === 'string' ? spec.ref.trim() : null
		if (repo === null || (repo !== undefined && !isLinkRepoUrl(repo))) {
			warnings.push(c().linkBadRepo(name))
			continue
		}
		if (!path || badLinkPath(path, !repo)) {
			warnings.push(c().linkBadPath(name))
			continue
		}
		if (typeof spec.ref === 'number') {
			warnings.push(c().linkRefNumber(name))
			continue
		}
		if (ref === null || (ref !== undefined && (!ref || REF_BAD_RE.test(ref) || hasControl(ref)))) {
			warnings.push(c().linkBadRef(name))
			continue
		}
		const extra = typeof value === 'object' && value !== null ? Object.keys(value).filter((k) => !['path', 'repo', 'ref'].includes(k)) : []
		for (const k of extra) warnings.push(c().unknownKey(`${LINKS_KEY}.${name}.${k}`))
		out[name] = { path, ...(repo ? { repo } : {}), ...(ref ? { ref } : {}) }
	}
	return out
}

function rawLinks(md: string): unknown {
	const m = CONFIG_BLOCK_RE.exec(md)
	if (!m) return undefined
	try {
		const raw = YAML.parse(m[1])
		return typeof raw === 'object' && raw !== null && Object.hasOwn(raw, LINKS_KEY) ? (raw as Record<string, unknown>)[LINKS_KEY] : undefined
	} catch {
		return undefined
	}
}

function yamlLinks(links: unknown): string {
	if (links === undefined || links === null) return ''
	if (typeof links === 'object' && !Array.isArray(links) && !Object.keys(links).length) return ''
	return YAML.stringify({ [LINKS_KEY]: links }).trimEnd()
}

export function readConfig(md: string): ConfigResult {
	const warnings: string[] = []
	const config = structuredClone(DEFAULT_CONFIG)
	let links: DocLinks = Object.create(null)
	const m = CONFIG_BLOCK_RE.exec(md)
	if (!m) return { config, warnings, links }
	let raw: unknown
	try {
		raw = YAML.parse(m[1]) ?? {}
	} catch (e) {
		warnings.push(c().invalidYaml((e as Error).message))
		return { config, warnings, links }
	}
	if (typeof raw !== 'object' || raw === null) return { config, warnings, links }
	for (const [section, values] of Object.entries(raw as Record<string, unknown>)) {
		if (section === LINKS_KEY) {
			links = readLinks(values, warnings)
			continue
		}
		if (!Object.hasOwn(config, section)) {
			warnings.push(c().unknownKey(section))
			continue
		}
		if (typeof values !== 'object' || values === null) continue
		for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
			const full = `${section}.${key}` as ConfigKey
			const choice = Object.hasOwn(CONFIG_CHOICES, full) ? CONFIG_CHOICES[full] : undefined
			if (!choice) {
				warnings.push(c().unknownKey(full))
				continue
			}
			if (!Object.keys(choice.options).includes(String(value))) {
				warnings.push(c().invalidValue(choice.label, full, String(value)))
				continue
			}
			;(config as any)[section][key] = normalizeValue(section, key, value)
		}
	}
	return { config, warnings, links }
}

export function getConfigValue(config: DocConfig, key: ConfigKey): string {
	const [section, name] = key.split('.')
	return String((config as any)[section][name])
}

export function setConfigValue(config: DocConfig, key: ConfigKey, value: string): DocConfig {
	const next = structuredClone(config)
	const [section, name] = key.split('.')
	;(next as any)[section][name] = normalizeValue(section, name, value)
	return next
}

export function serializeConfig(config: DocConfig, links?: unknown): string {
	const diff: Record<string, Record<string, unknown>> = {}
	for (const key of Object.keys(CONFIG_CHOICES) as ConfigKey[]) {
		const [section, name] = key.split('.')
		const value = (config as any)[section][name]
		if (value !== (DEFAULT_CONFIG as any)[section][name]) {
			;(diff[section] ??= {})[name] = value
		}
	}
	const lines = Object.entries(diff).map(
		([section, values]) =>
			`${section}: { ${Object.entries(values)
				.map(([k, v]) => `${k}: ${String(v)}`)
				.join(', ')} }`,
	)
	const extra = yamlLinks(links)
	if (extra) lines.push(extra)
	return lines.join('\n')
}

function titleEnd(md: string, from: number): number {
	let fence: string | null = null
	for (let at = from; at <= md.length;) {
		const nl = md.indexOf('\n', at)
		const end = nl < 0 ? md.length : nl
		const line = md.slice(at, end).replace(/\r$/, '')
		const f = /^ {0,3}(`{3,}|~{3,})/.exec(line)
		if (fence) {
			if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.slice(f[0].length).trim()) fence = null
		} else if (f) fence = f[1]
		else if (line.startsWith('# ')) return at + line.length
		if (nl < 0) break
		at = nl + 1
	}
	return -1
}

export function readRawLinks(md: string): Record<string, unknown> {
	const raw = rawLinks(md)
	const out: Record<string, unknown> = Object.create(null)
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out
	for (const [k, v] of Object.entries(raw as Record<string, unknown>)) out[k] = v
	return out
}

export function writeLinks(md: string, links: Record<string, unknown>): string {
	const value: Record<string, unknown> = Object.create(null)
	for (const [alias, spec] of Object.entries(links)) {
		const s = spec as Partial<LinkSpec>
		const plain =
			typeof spec === 'object' && spec !== null && Object.keys(spec).every((k) => k === 'path' || (k === 'ref' && !s.ref) || (k === 'repo' && !s.repo))
		value[alias] = plain && typeof s.path === 'string' ? s.path : spec
	}
	const m = CONFIG_BLOCK_RE.exec(md)
	if (m) {
		const eol = md.includes('\r\n') ? '\r\n' : '\n'
		const doc = YAML.parseDocument(m[1])
		if (!doc.errors.length && (doc.contents === null || YAML.isMap(doc.contents))) {
			if (Object.keys(value).length) doc.set(LINKS_KEY, doc.createNode(value))
			else doc.delete(LINKS_KEY)
			const body = doc.contents && YAML.isMap(doc.contents) && doc.contents.items.length ? doc.toString().trimEnd() : ''
			if (!body) return md.replace(new RegExp(CONFIG_BLOCK_RE.source + '\\r?\\n?'), '')
			return md.replace(CONFIG_BLOCK_RE, () => `<!-- clausedown${eol}${body.replace(/\r?\n/g, eol)}${eol}-->`)
		}
	}
	return writeBlock(md, readConfig(md).config, Object.keys(value).length ? value : undefined)
}

export function writeConfig(md: string, config: DocConfig): string {
	return writeBlock(md, config, rawLinks(md))
}

function writeBlock(md: string, config: DocConfig, links: unknown): string {
	const eol = md.includes('\r\n') ? '\r\n' : '\n'
	const body = serializeConfig(config, links)
	const block = body ? `<!-- clausedown${eol}${body.replace(/\n/g, eol)}${eol}-->` : ''
	if (CONFIG_BLOCK_RE.test(md)) {
		if (!block) return md.replace(new RegExp(CONFIG_BLOCK_RE.source + '\\r?\\n?'), '')
		return md.replace(CONFIG_BLOCK_RE, () => block)
	}
	if (!block) return md
	const fmEnd = FRONTMATTER_RE.exec(md)?.[0].length ?? 0
	const at = titleEnd(md, fmEnd)
	if (at >= 0) return `${md.slice(0, at)}${eol}${block}${md.slice(at)}`
	if (fmEnd) return `${md.slice(0, fmEnd)}${eol}${block}${md.slice(fmEnd)}`
	return `${block}${eol}${md}`
}
