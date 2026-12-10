export const isMdPath = (path: string) => /\.md$/i.test(path)
export const docStem = (path: string) => path.replace(/\.md$/i, '').split(/[\\/]/).pop() ?? path
export const docTitleOf = (path: string, text: string) => /^# (.+)$/m.exec(text)?.[1].trim() ?? docStem(path)

export const NORMS_EXT = '.norms.yml'
export const normsPath = (docPath: string): string => docPath.replace(/\.md$/i, '') + NORMS_EXT
