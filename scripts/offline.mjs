import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

// Build again in memory: inline local artwork, fonts, CSS and the worker so the
// portable edition runs from file:// without a dev server or network requests.
const result = await build({ logLevel: 'warn', build: { write: false, assetsInlineLimit: 2_000_000 } })
const output = result.output
const asset = (ext) => output.find((f) => f.fileName.endsWith(ext)).source
const js = output.find((f) => f.type === 'chunk' && f.isEntry).code
const spade = 'data:image/svg+xml;base64,' + (await readFile('public/spade.svg')).toString('base64')
const html = asset('.html')
  .replace(/<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g, '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + asset('.css') + '</style>')
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script>',
  )
  .replaceAll('./spade.svg', spade)
if (/(?:src|href)="\.\/assets\//.test(html) || html.includes('url(./assets/'))
  throw Error('Portable edition contains external assets')
await writeFile('dist/River-Poker.html', html)
