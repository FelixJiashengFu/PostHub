import { spawnSync } from 'node:child_process'
import { existsSync, cpSync, mkdirSync, renameSync, rmSync, mkdtempSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const output = process.argv[2]
if (!output) throw new Error('Usage: npm run stage -- <new directory>')
const target = resolve(output)
if (existsSync(target))
  throw new Error('Choose a new directory. Existing installations are never overwritten.')
const source = fileURLToPath(new URL('../', import.meta.url))
if (!existsSync(join(source, 'dist', 'index.html'))) throw new Error('Run npm run build before staging.')
mkdirSync(dirname(target), { mode: 0o700, recursive: true })
const work = mkdtempSync(join(dirname(target), '.posthub-'))
try {
  for (const entry of [
    'mcp',
    'server',
    'shared',
    'dist',
    'package.json',
    'package-lock.json',
    'PostHub.command',
  ]) {
    cpSync(join(source, entry), join(work, entry), {
      recursive: true,
      filter: (file) => !file.split(/[\\/]/).at(-1).startsWith('.'),
    })
  }
  const license = join(source, 'src/components/liquid-glass/LICENSE')
  cpSync(license, join(work, 'LICENSE-liquid-glass.txt'))
  const result = spawnSync(
    process.execPath,
    [process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-fund'],
    { cwd: work, stdio: 'inherit' },
  )
  if (result.status !== 0) throw new Error('Runtime install failed.')
  renameSync(work, target)
  console.log('PostHub runtime ready', target)
} finally {
  if (existsSync(work)) rmSync(work, { recursive: true, force: true })
}
