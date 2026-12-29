import type { Howl } from 'howler'
import type { Phrase } from './voice'

type Line = { seat: number; id: Phrase }

// A clip may start late while the device loads or unlocks audio. Let the actual
// playback end drive the queue. Timers only cover captions, gaps and failures.
export class VoiceQueue {
  current?: Line
  private pending: Line[] = []
  private cancel?: () => void
  private timer?: ReturnType<typeof setTimeout>

  constructor(
    private clipFor: (id: Phrase) => Howl | undefined,
    private render: (line: Line | undefined, waiting: number) => void,
  ) {}

  waiting(seat: number) {
    return this.pending.some((line) => line.seat === seat)
  }

  enqueue(seat: number, id: Phrase) {
    // One outstanding request per chair keeps a burst from displacing other players.
    if (this.waiting(seat)) return
    this.pending.push({ seat, id })
    if (!this.current) this.next()
    else this.render(this.current, this.pending.length)
  }

  private next() {
    const line = (this.current = this.pending.shift())
    this.render(line, this.pending.length)
    if (!line) return
    const clip = this.clipFor(line.id)
    if (!clip) {
      this.timer = setTimeout(() => this.next(), 1800)
      return
    }

    const since = Date.now()
    let sound: number | undefined
    const detach = () => {
      clearTimeout(this.timer)
      this.cancel = undefined
      clip.off('load', play)
      clip.off('loaderror', fail)
      clip.off('end', end, sound)
      clip.off('playerror', fail, sound)
      if (sound !== undefined) clip.stop(sound)
    }
    const end = () => {
      if (this.cancel !== detach) return
      detach()
      this.timer = setTimeout(() => this.next(), Math.max(180, 1580 - (Date.now() - since)))
    }
    const fail = () => end()
    const play = () => {
      if (this.cancel !== detach) return
      clearTimeout(this.timer)
      try {
        sound = clip.play()
        if (typeof sound !== 'number') return fail()
        clip.once('end', end, sound)
        clip.once('playerror', fail, sound)
        this.timer = setTimeout(fail, Math.max(10000, clip.duration() * 1000 + 5000))
      } catch {
        fail()
      }
    }
    this.cancel = detach
    if (clip.state() === 'loaded') play()
    else {
      this.timer = setTimeout(fail, 4000)
      clip.once('load', play)
      clip.once('loaderror', fail)
      if (clip.state() === 'unloaded') clip.load()
    }
  }

  silence() {
    if (!this.cancel) return
    this.cancel()
    this.timer = setTimeout(() => this.next(), 1200)
  }

  reset() {
    this.cancel?.()
    clearTimeout(this.timer)
    this.current = undefined
    this.pending = []
    this.render(undefined, 0)
  }
}
