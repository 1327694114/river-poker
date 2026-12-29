import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

it('ships correctly sized standalone and maskable icons', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf-8'))
  expect(manifest).toMatchObject({ start_url: './', scope: './', display: 'standalone', orientation: 'any' })
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: '192x192', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'any' }),
      expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
    ]),
  )
  for (const { src, sizes } of manifest.icons) {
    const png = readFileSync('public/' + src)
    expect(png.toString('ascii', 1, 4)).toBe('PNG')
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
  }
})

it('keeps invitations out of the cache, bypasses sockets and only retires its own releases', async () => {
  const scope = 'https://table.example/game/'
  const prefix = 'river-poker:' + scope + ':'
  const files = ['index.html', 'assets/game.js']
  const cache = { addAll: vi.fn(), match: vi.fn(async (url: string) => url) }
  const caches = {
    keys: async () => [
      'other-app',
      prefix + 'old',
      prefix + 'new',
      'river-poker:https://table.example/other/:v1',
    ],
    open: vi.fn(async () => cache),
    delete: vi.fn(),
  }
  const listeners = new Map<string, (event: object) => void>()
  const self = {
    registration: { scope },
    clients: { claim: vi.fn() },
    addEventListener: (name: string, listener: (event: object) => void) => listeners.set(name, listener),
  }
  runInNewContext(readFileSync('scripts/sw.js', 'utf8').replace('__VERSION__', 'new'), {
    self,
    URL,
    Request,
    caches,
    __PRECACHE__: files,
  })
  function dispatch(name: string, path = '', mode = 'navigate', method = 'GET') {
    let work: Promise<unknown> | undefined
    const capture = (value: Promise<unknown>) => {
      work = value
    }
    listeners.get(name)!({
      waitUntil: capture,
      respondWith: capture,
      request: { url: scope + path, mode, method },
    })
    return work
  }
  await dispatch('install')
  expect(cache.addAll.mock.calls[0][0].map((r: Request) => r.url)).toEqual(files.map((name) => scope + name))
  await dispatch('activate')
  expect(caches.delete.mock.calls).toEqual([[prefix + 'old']])
  expect(await dispatch('fetch', '?room=012345')).toBe(scope + 'index.html')
  expect(await dispatch('fetch', 'assets/game.js', 'cors')).toBe(scope + 'assets/game.js')
  expect(dispatch('fetch', 'river/socket.io/?EIO=4', 'cors')).toBeUndefined()
  expect(dispatch('fetch', 'index.html', 'navigate', 'POST')).toBeUndefined()
  expect(dispatch('fetch', 'other-app/')).toBeUndefined()
})
