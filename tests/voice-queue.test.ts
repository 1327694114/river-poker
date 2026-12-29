import { afterEach, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import type { Howl } from 'howler'
import { VoiceQueue } from '../src/game/voice-queue'

afterEach(() => {
  vi.useRealTimers()
})
function speaker() {
  vi.useFakeTimers()
  let live = false,
    loading = false
  const played: number[] = []
  const events = Object.assign(new EventEmitter(), {
    state: () => (loading ? 'loading' : 'loaded'),
    duration: () => 1,
    play: vi.fn(() => {
      if (live) throw Error('overlap')
      live = true
      played.push(queue.current!.seat)
      return played.length
    }),
    stop: vi.fn(() => {
      live = false
    }),
  })
  const queue: VoiceQueue = new VoiceQueue(
    () => events as unknown as Howl,
    () => {},
  )
  return {
    events,
    queue,
    played,
    wait: () => {
      loading = true
    },
  }
}

it('serializes all seven voices and handles slow playback and a repeated request', () => {
  const { events, queue, played } = speaker()
  for (let i = 0; i < 7; i++) queue.enqueue(i, 'inspect')
  queue.enqueue(1, 'shoes')
  for (let i = 0; i < 7; i++) {
    vi.advanceTimersByTime(4000)
    expect(played).toHaveLength(i + 1)
    events.emit('end')
    vi.advanceTimersByTime(180)
  }
  expect(played).toEqual([0, 1, 2, 3, 4, 5, 6])
  expect(queue.current).toBeUndefined()
})
it('cancels late loads and clears queued speech on reset, mute, and error', () => {
  const { events, queue, played, wait } = speaker()
  queue.enqueue(0, 'movie')
  queue.enqueue(1, 'acting')
  events.emit('playerror')
  vi.advanceTimersByTime(1600)
  expect(played).toEqual([0, 1])
  queue.silence()
  expect(events.stop).toHaveBeenCalledTimes(2)
  vi.runAllTimers()
  wait()
  queue.enqueue(2, 'movie')
  queue.enqueue(3, 'acting')
  queue.reset()
  events.emit('load')
  vi.runAllTimers()
  expect(events.play).toHaveBeenCalledTimes(2)
  expect(queue.current).toBeUndefined()
})
