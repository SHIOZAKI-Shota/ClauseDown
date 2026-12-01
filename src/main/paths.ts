import { resolve, sep } from 'node:path'

const CASE_FOLD = process.platform === 'win32' || process.platform === 'darwin'

export const repoKey = (dir: string) => (CASE_FOLD ? resolve(dir).toLowerCase() : resolve(dir))

export const isUnder = (path: string, root: string) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
