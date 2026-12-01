import type { RenderOptions, RenderResult } from 'pele'

export type MermaidRender = (body: string, options: RenderOptions) => RenderResult
export type TexRender = (tex: string, options: Record<string, unknown>) => string

export interface MermaidEngine {
	kind(body: string): string | null
	ready(kind: string): boolean
	load(kind: string): Promise<unknown>
	render: MermaidRender
}

interface Loader {
	mermaid: () => Promise<MermaidEngine>
	tex: () => Promise<TexRender>
}

let mermaid: MermaidEngine | null = null
let tex: TexRender | null = null
let loader: Loader | null = null
let track: () => void = () => {}
let changed: () => void = () => {}
let mermaidLoading: Promise<unknown> | null = null
let texLoading: Promise<unknown> | null = null
const kinds = new Map<string, boolean>()

export function useEngines(e: { mermaid: MermaidEngine; tex: TexRender }) {
	mermaid = e.mermaid
	tex = e.tex
}

export function lazyEngines(l: Loader, hooks: { track: () => void; changed: () => void }) {
	loader = l
	track = hooks.track
	changed = hooks.changed
}

function wait(p: Promise<unknown>) {
	p.then(changed, (e: unknown) => console.error(e))
}

export function mermaidEngine(body: string): MermaidEngine | null {
	if (!loader) return mermaid
	if (!mermaid) {
		track()
		if (!mermaidLoading) {
			const load = loader.mermaid
			mermaidLoading = load().then((m) => {
				mermaid = m
			})
			wait(mermaidLoading)
		}
		return null
	}
	const kind = mermaid.kind(body)
	if (kind === null || mermaid.ready(kind) || kinds.get(kind) === true) return mermaid
	track()
	if (!kinds.has(kind)) {
		kinds.set(kind, false)
		const p = mermaid.load(kind).finally(() => kinds.set(kind, true))
		wait(p)
	}
	return null
}

export function texEngine(): TexRender | null {
	if (tex || !loader) return tex
	track()
	if (!texLoading) {
		texLoading = loader.tex().then((t) => {
			tex = t
		})
		wait(texLoading)
	}
	return null
}
