export const FRONTMATTER_RE = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?=\r?\n|$)/
export const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})/
export const FENCED_BLOCK_RE = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n[ \t]*\1[ \t]*$/gm
export const MERMAID_FENCE_RE = /^(`{3,}|~{3,})\s*mermaid[^\n]*\n([\s\S]*?)\n\1\s*$/gim
export const RICH_SPLIT_RE = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\1\s*$|^(?:\|.*\|\s*\n?)+/gm
export const CONFIG_BLOCK_RE = /<!--\s*clausedown\b([\s\S]*?)-->/
export const CONFIG_MARK_RE = /<!--\s*clausedown/

export const langFenceRe = (lang: 'mermaid' | 'math') => new RegExp(`^[ \\t]*(\`{3,}|~{3,})\\s*${lang}[^\\n]*\\n([\\s\\S]*?)\\n[ \\t]*\\1[ \\t]*$`, 'gm')
export const globalRe = (re: RegExp) => new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
