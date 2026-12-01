export const queryWords = (q: string) => q.trim().toLowerCase().split(/\s+/).filter(Boolean)

export const matchesAll = (words: string[], hay: string) => {
	const h = hay.toLowerCase()
	return words.every((w) => h.includes(w))
}
