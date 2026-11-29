import { renderSignatureTableHtml, signatureTable, type VerifyResult } from '@mdsig/core'
import { SIGNATURE_TABLE_SLOT } from './mdsig-chain'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const unesc = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e]!)

export function keySourceJa(source: string): string {
	if (source === 'embedded pubkey') return '署名ブロックの公開鍵'
	const dns = /^DNS TXT (.+)$/.exec(source)
	if (dns) return `DNS の TXT レコード ${dns[1]}`
	const dir = /^key directory (\S+) \((.+)\)$/.exec(source)
	if (dir) {
		const named = /^named by (.+)$/.exec(dir[2])
		return `鍵ディレクトリ ${dir[1]}（${named ? `${named[1]} で指定` : dir[2] === 'trusted list' ? '既定の一覧' : dir[2]}）`
	}
	return source
}

export function signatureTableHtml(result: VerifyResult | null | undefined, lang: 'ja' | 'en', empty: string): string {
	if (!result || result.error || !result.signatures.length) return `<p class="mdsig-empty">${esc(empty)}</p>`
	const rows = signatureTable(result)
	return renderSignatureTableHtml(lang === 'ja' ? rows.map((r) => ({ ...r, keySource: r.keySource && keySourceJa(r.keySource) })) : rows, lang)
}

export const fillSignatureTable = (html: string, inner: string | undefined): string =>
	inner !== undefined && html.includes(SIGNATURE_TABLE_SLOT)
		? html.replace(SIGNATURE_TABLE_SLOT, () => `<div class="cd-mdsig-table" data-mdsig-table>${inner}</div>`)
		: html

export function signatureTableCells(inner: string): string[][] {
	const rows: string[][] = []
	for (const tr of inner.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) rows.push([...tr[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => unesc(c[1])))
	if (!rows.length) {
		const p = /<p[^>]*>([\s\S]*?)<\/p>/.exec(inner)
		if (p) rows.push([unesc(p[1])])
	}
	return rows
}
