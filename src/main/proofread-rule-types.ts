export const SKIP_NODES = new Set(['Link', 'Image', 'BlockQuote', 'Emphasis'])

export interface RuleNode {
	type: string
	parent?: RuleNode
}

export interface RuleContext {
	Syntax: { Str: string; DocumentExit: string }
	RuleError: new (message: string, options: { padding: unknown; fix?: unknown }) => unknown
	report: (node: RuleNode, error: unknown) => void
	getSource: (node: RuleNode) => string
	locator: { range: (range: [number, number]) => unknown }
	fixer: { replaceTextRange: (range: [number, number], text: string) => unknown }
}

export const insideSkipped = (node: RuleNode) => {
	for (let p = node.parent; p; p = p.parent) if (SKIP_NODES.has(p.type)) return true
	return false
}
