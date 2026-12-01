import type { Api } from '../../shared/api'
import type { ApiMethod } from '../../shared/api-methods'

export type Handlers = { [K in ApiMethod]: (...args: any[]) => ReturnType<Api[K]> | Awaited<ReturnType<Api[K]>> }
