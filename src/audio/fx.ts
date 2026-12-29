import { Howl } from 'howler'

// Generate short foley buffers locally, with no remote assets or background music.
function sound(kind: 'chip' | 'card' | 'knock') {
  const rate = 22050,
    n = Math.floor(rate * 0.235)
  const buf = new ArrayBuffer(44 + n * 2),
    v = new DataView(buf)
  const text = (i: number, str: string) => [...str].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)))
  const num = (i: number, val: number) => v.setUint32(i, val, true)
  text(0, 'RIFF')
  num(4, n * 2 + 36)
  text(8, 'WAVEfmt ')
  num(16, 16)
  num(20, 65537)
  num(24, rate)
  num(28, rate * 2)
  num(32, 1048578)
  text(36, 'data')
  num(40, n * 2)
  let last = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate,
      noise = Math.random() * 2 - 1
    const knock = (t: number, f: number) =>
      t < 0 ? 0 : Math.exp(-t * 85) * (0.32 * noise + Math.sin(t * f * 6.283) * 0.65)
    let a = knock(t, 220)
    if (kind === 'chip') a = knock(t, 1700) + knock(t - 0.043, 2800) + 0.65 * knock(t - 0.095, 2120)
    if (kind === 'card')
      a = (noise - last) * Math.sin((i / n) * Math.PI) ** 2 * 0.24 + 0.33 * knock(t - 0.14, 430)
    v.setInt16(44 + i * 2, a * 20000, true)
    last = noise
  }
  return new Howl({
    src: ['data:audio/wav;base64,' + btoa(String.fromCharCode(...new Uint8Array(buf)))],
    volume: 0.33,
  })
}
const sounds = { chip: sound('chip'), card: sound('card'), knock: sound('knock') }
export function play(key: keyof typeof sounds) {
  sounds[key].play()
}
