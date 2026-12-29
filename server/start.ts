import { createServer, type RequestListener } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { existsSync, createReadStream, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { internetConfig } from './internet'
import { attachRooms } from './socket'
import { lanAddresses } from './network'

const root = join(process.cwd(), 'dist')
if (!existsSync(join(root, 'index.html'))) throw Error('请先运行 pnpm build')
const types: Record<string, string> = {
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
}
const internet = internetConfig(process.env)
const index = readFileSync(join(root, 'index.html'), 'utf8').replace(
  '</head>',
  internet
    ? `<meta name="river-internet" content="${internet.hostKey ? 'locked' : 'open'}"></head>`
    : '</head>',
)
const serve: RequestListener = (req, res) => {
  const url = req.url?.split('?')[0]
  if (url === '/healthz') {
    res
      .writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      .end(JSON.stringify({ ok: true, mode: internet ? 'internet' : 'lan' }))
    return
  }
  const path = url === '/' ? '/index.html' : url
  if (
    !path ||
    !['GET', 'HEAD'].includes(req.method || '') ||
    !/^\/(index\.html|spade\.svg|manifest\.webmanifest|sw\.js|icons\/[a-z0-9-]+\.png|assets\/[a-zA-Z0-9_.-]+\.(js|css|woff2?|svg|webp|mp3))$/.test(
      path,
    )
  ) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', types[extname(path)])
  res.setHeader(
    'Cache-Control',
    path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
  )
  if (path === '/index.html') {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.end(index)
    return
  }
  createReadStream(join(root, path))
    .on('error', () => {
      res.writeHead(404).end()
    })
    .pipe(res)
}
const { RIVER_TLS_CERT: cert, RIVER_TLS_KEY: key } = process.env
if (!!cert !== !!key) throw Error('请同时提供 RIVER_TLS_CERT 和 RIVER_TLS_KEY')
const server =
  cert && key
    ? createSecureServer({ cert: readFileSync(cert), key: readFileSync(key) }, serve)
    : createServer(serve)
attachRooms(server, undefined, internet)
const port = Number(process.env.PORT || 4173)
server.listen(port, '0.0.0.0', () => {
  if (internet) return console.log('River Poker  ' + internet.origin + '/')
  for (const host of ['127.0.0.1', ...lanAddresses()])
    console.log('River Poker  ' + (cert ? 'https' : 'http') + '://' + host + ':' + port + '/')
})
