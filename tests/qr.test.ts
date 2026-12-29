import { it, expect } from 'vitest'
import jsQR from 'jsqr'
import { inviteQr } from '../src/lan/qr'
it.each([
  'http://192.168.1.4:4173/?room=654321',
  'https://poker.example.com/?room=654321#invite=17q4_f-X9CZGykMJFMh9JX9U',
])('round trips room QR %s', (url) => {
  const svg = inviteQr(url)
  const scale = 5
  const size = Number(svg.match(/viewBox="-4 -4 (\d+)/)![1]) * scale
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255)
  for (const block of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const x = (4 + Number(block[1])) * scale,
      y = (4 + Number(block[2])) * scale
    for (let i = 0; i < scale; i++)
      for (let j = 0; j < scale; j++) {
        const index = ((y + i) * size + x + j) * 4
        pixels.fill(0, index, index + 3)
      }
  }
  expect(jsQR(pixels, size, size)?.data).toBe(url)
})
