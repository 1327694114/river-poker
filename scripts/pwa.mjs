import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'

// Build the cache from this release only. Never include the portable HTML, server or room URLs.
const files = ['index.html', 'manifest.webmanifest', 'spade.svg']
for (const dir of ['assets', 'icons']) {
  for (const name of (await readdir('dist/' + dir)).sort()) files.push(dir + '/' + name)
}
const source = await readFile('scripts/sw.js', 'utf8')
const hash = createHash('sha256').update(source).update(JSON.stringify(files))
for (const name of files) hash.update(await readFile('dist/' + name))
const worker = source
  .replace('__VERSION__', hash.digest('hex').slice(0, 16))
  .replace('__PRECACHE__', JSON.stringify(files))
await writeFile('dist/sw.js', worker)
