export function remember<K, V>(map: Map<K, V>, key: K, value: V, max: number): V {
	map.delete(key)
	while (map.size >= max) map.delete(map.keys().next().value!)
	map.set(key, value)
	return value
}

export function shared<T>(inflight: Map<string, Promise<T>>, key: string, run: () => Promise<T>): Promise<T> {
	const hit = inflight.get(key)
	if (hit) return hit
	const p = run().finally(() => inflight.delete(key))
	inflight.set(key, p)
	return p
}

export function recent<K, V>(map: Map<K, V>, key: K, make: () => V, max: number): V {
	let v = map.get(key)
	if (v === undefined) v = make()
	else map.delete(key)
	map.set(key, v)
	while (map.size > max) map.delete(map.keys().next().value!)
	return v
}
