import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, rm } from 'node:fs/promises'

const dir = 'release/docker'
await mkdir(dir, { recursive: true })
const templates = [
  'Dockerfile',
  '.dockerignore',
  'compose.yaml',
  'compose.cloud.yaml',
  'Caddyfile',
  '.env.example',
  'README.md',
]
for (const file of templates) await cp('deploy/' + file, dir + '/' + file)
await rm(dir + '/dist', { recursive: true, force: true })
await cp('dist', dir + '/dist', { recursive: true, filter: (src) => !src.endsWith('River-Poker.html') })
await build({
  entryPoints: ['server/start.ts'],
  platform: 'node',
  format: 'cjs',
  bundle: true,
  outfile: dir + '/rooms.cjs',
  external: ['bufferutil', 'utf-8-validate'],
})
// Ship a fixed allowlist so local overrides and .env can never enter the archive.
execFileSync(
  'tar',
  ['-czf', 'release/river-poker-docker.tar.gz', '-C', dir, ...templates, 'dist', 'rooms.cjs'],
  {
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  },
)
console.log('release/river-poker-docker.tar.gz')
