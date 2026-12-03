import type { UpdateInfo } from 'electron-updater'
import { unescHtml } from '../shared/escape'

export function htmlToNotes(html: string): string {
	return html
		.replace(/[^\S\n]*\n\s*(?=<)/g, '')
		.replace(/>[^\S\n]*\n\s*/g, '>')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|h\d|ul|ol|blockquote|pre)>/gi, '\n\n')
		.replace(/<(ul|ol)(\s[^>]*)?>/gi, '\n')
		.replace(/<\/li>/gi, '\n')
		.replace(/<li(\s[^>]*)?>/gi, '・')
		.replace(/<[^>]+>/g, '')
		.replace(/&(amp|lt|gt|quot|#39);/g, (e) => unescHtml(e))
		.replace(/[^\S\n]+\n/g, '\n')
		.replace(/\n{3,}/g, '\n\n')
		.trim()
}

export function notesOf(info: Pick<UpdateInfo, 'releaseNotes'>): string {
	const raw = info.releaseNotes
	if (Array.isArray(raw)) return raw.map((n) => `${n.version}\n${htmlToNotes(n.note ?? '')}`).join('\n\n')
	return htmlToNotes(raw ?? '')
}
