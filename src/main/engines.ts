import { render } from 'pele'
import temml from 'temml'
import { useEngines } from '../shared/engines'

useEngines({
	mermaid: { kind: () => null, ready: () => true, load: async () => {}, render },
	tex: (tex, options) => temml.renderToString(tex, options),
})
