import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

if (process.platform !== 'darwin') throw Error('Mac 版需在 macOS 上构建')
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' })
const app = 'release/River Poker.app'
const contents = join(app, 'Contents')
const resources = join(contents, 'Resources')
const tmp = await mkdtemp(join(tmpdir(), 'river-mac-'))
const cache = join(tmpdir(), 'river-swift-cache')
const icons = join(tmp, 'River.iconset')
try {
  await mkdir(join(contents, 'MacOS'), { recursive: true })
  await mkdir(resources, { recursive: true })
  await cp('mac/Info.plist', join(contents, 'Info.plist'))
  await rm(join(resources, 'dist'), { recursive: true, force: true })
  await cp('dist', join(resources, 'dist'), { recursive: true })
  await writeFile(join(resources, 'node-path.txt'), process.execPath.replace(homedir() + '/', '~/'))
  await build({
    entryPoints: ['server/start.ts'],
    platform: 'node',
    format: 'cjs',
    bundle: true,
    outfile: join(resources, 'rooms.cjs'),
    external: ['bufferutil', 'utf-8-validate'],
  })
  run('swift', '-module-cache-path', cache, 'scripts/icons.swift', icons)
  run('iconutil', '-c', 'icns', icons, '-o', join(resources, 'River.icns'))
  run(
    'swiftc',
    '-module-cache-path',
    cache,
    '-O',
    '-target',
    (process.arch === 'arm64' ? 'arm64' : 'x86_64') + '-apple-macosx14.0',
    'mac/main.swift',
    '-o',
    join(contents, 'MacOS/RiverPoker'),
  )
  run('codesign', '--force', '--sign', '-', app)
  run('codesign', '--verify', '--strict', app)
  console.log(app)
} finally {
  await rm(tmp, { recursive: true, force: true })
}
