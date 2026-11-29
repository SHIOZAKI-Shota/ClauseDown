import { spawnSync } from 'node:child_process'
import os from 'node:os'

const env = { ...process.env, RUSTFLAGS: `--remap-path-prefix=${os.homedir()}=~` }

const targets = ['', ...process.argv.slice(2).map((t) => ` --target ${t}`)]

for (const name of ['myna', 'keychip'])
	for (const target of targets) {
		const r = spawnSync(`npx napi build --release --platform${target} --cwd native/${name} --output-dir .`, { stdio: 'inherit', env, shell: true })
		if (r.status !== 0) process.exit(r.status ?? 1)
	}
