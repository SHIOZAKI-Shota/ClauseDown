const HTML_ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const HTML_UNESC: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

export const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => HTML_ESC[c])
export const unescHtml = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => HTML_UNESC[e])
export const escRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
