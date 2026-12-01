import MarkdownIt from 'markdown-it'

export function noteMarkdown(opts: { links?: boolean } = {}) {
	const md = new MarkdownIt({ html: false, linkify: !!opts.links, breaks: true }).disable('image')
	if (opts.links)
		md.renderer.rules.link_open = (tokens, idx, options, _env, self) => {
			tokens[idx].attrSet('target', '_blank')
			tokens[idx].attrSet('rel', 'noopener')
			return self.renderToken(tokens, idx, options)
		}
	return md
}
