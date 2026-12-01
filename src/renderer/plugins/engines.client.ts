import type { DiagramType } from 'pele'
import { lazyEngines } from '@shared/engines'

export default defineNuxtPlugin(() => {
	const version = shallowRef(0)
	lazyEngines(
		{
			mermaid: async () => {
				const pele = await import('pele/lazy')
				return {
					kind: (body) => pele.detectType(body),
					ready: (kind) => pele.registered(kind as DiagramType),
					load: (kind) => pele.load(kind as DiagramType),
					render: pele.render,
				}
			},
			tex: async () => {
				const { default: temml } = await import('temml')
				return (tex, options) => temml.renderToString(tex, options)
			},
		},
		{ track: () => void version.value, changed: () => version.value++ },
	)
})
