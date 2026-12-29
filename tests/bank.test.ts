import { expect, it, vi } from 'vitest'
import { Room } from '../server/rooms'
import * as cards from '../src/core/cards'
import { current, defaultConfig, nextHand, record, start } from '../src/game/session'
import { pack, parse } from '../src/storage/transfer'

it('restores the bank and the refill event once, including exports and legacy hands', () => {
  const cfg = { ...defaultConfig, seats: defaultConfig.seats.slice(0, 2) }
  let hand = start(cfg, 3, 0, [0, 30000], undefined, [-10000, 0])
  hand = record(hand, { type: 'raise', to: 200 })
  hand = record(hand, { type: 'fold' })
  const saved = pack(hand)
  const restored = parse(JSON.parse(JSON.stringify(saved)))
  expect(restored.frames).toEqual(hand.frames)
  expect(current(nextHand(restored)).players[0]).toMatchObject({ bank: -20000, start: 10100 })
  const legacy = JSON.parse(JSON.stringify(saved))
  delete legacy.bank
  delete legacy.refillSeats
  expect(current(parse(legacy)).players[0].bank).toBe(0)
  for (const bank of [[0, 1], [-1, 0], [-30000, 0], [-10000]])
    expect(() => parse({ ...saved, bank })).toThrow()
})

it('keeps a human ledger through disconnection and AI cover, then clears it for a new occupant', () => {
  // Seat 0 has a pair of aces, seat 1 a low pair. No tie on this runout.
  const fixed = [0, 12, 13, 25, 4, 16, 34, 37, 3, 49, 5, 20]
  const deck = fixed.concat(cards.shuffled(Math.random, fixed))
  const stub = vi.spyOn(cards, 'shuffled').mockReturnValueOnce(deck)
  const room = new Room(
    '123456',
    { size: 2, buyIn: 10000, blind: 100 },
    () => {},
    () => {},
  )
  const players = () => room.view(0, []).round!.table.players
  try {
    room.add('a', '甲')
    const b = room.add('b', '乙')
    room.deal('a', 0)
    room.act('a', 1, 1, { type: 'raise', to: 10000 })
    room.act('b', 1, 2, { type: 'call' })
    expect(players()[1]).toMatchObject({ stack: 0, bank: 0 })
    room.deal('a', 1)
    expect(players()[1]).toMatchObject({ start: 10000, bank: -10000 })
    room.act('b', 2, 1, { type: 'fold' })
    room.disconnect('b', false)
    room.deal('a', 2)
    expect(players()[1]).toMatchObject({ human: false, start: 10000, bank: 0 })
    room.reconnect('c', b.secret)
    room.act('a', 3, 1, { type: 'fold' })
    room.deal('a', 3)
    expect(players()[1]).toMatchObject({ human: true, start: 9950, bank: -10000 })
    room.act('c', 4, 1, { type: 'fold' })
    room.disconnect('c', true)
    room.add('d', '丁')
    room.deal('a', 4)
    expect(players()[1]).toMatchObject({ human: true, start: 10000, bank: 0 })
  } finally {
    stub.mockRestore()
    room.close()
  }
})
