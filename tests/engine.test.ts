import { it, expect } from 'vitest'
import { evaluate, handName, ranks, suits, shuffled } from '../src/core/cards'
import {
  active,
  applyAction,
  deal,
  legal,
  playerView,
  pot,
  settle,
  won,
  type Action,
} from '../src/core/engine'
import { defaultConfig, seatNames, start, current, opening, record, nextHand } from '../src/game/session'
import { decide } from '../src/ai/strategy'

const cfg = (n: number) => ({
  ...defaultConfig,
  seats: seatNames.slice(0, n).map((name, avatar) => ({ name, avatar, human: avatar === 0 })),
})
const parse = (hand: string) =>
  hand.split(' ').map((c) => suits.indexOf(c.at(-1)!) * 13 + ranks.indexOf(c.slice(0, -1)))

it('orders all categories, wheel, kickers, two triples, three pairs', () => {
  const hands = [
    'A♠ 3♦ 6♦ 7♦ J♣',
    'A♠ A♦ 6♦ 7♦ J♣',
    '2♣ 2♠ 4♥ 4♠ 6♥',
    '8♠ 8♦ 8♣ 3♥ A♠',
    'A♠ 2♥ 3♠ 4♦ 5♣',
    '2♥ 3♠ 4♦ 5♣ 6♦',
    '2♥ 4♥ 5♥ 8♥ A♥',
    'K♥ K♣ K♠ 2♣ 2♥',
    '2♥ 2♣ 2♠ 2♦ 3♥',
    'A♣ 2♣ 3♣ 4♣ 5♣',
    '10♦ J♦ Q♦ K♦ A♦',
  ]
  const values = hands.map((h) => evaluate(parse(h)))
  for (let i = 1; i < hands.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1])
  expect(handName(parse(hands.at(-1)!))).toBe('皇家同花顺')
  expect(evaluate(parse('A♥ A♠ A♣ K♥ K♠ K♣ J♠'))).toBe(evaluate(parse('A♥ A♠ A♣ K♥ K♠')))
  expect(evaluate(parse('A♥ A♠ K♥ K♠ Q♣ Q♦ J♠'))).toBeGreaterThan(evaluate(parse('A♥ A♠ K♥ K♠ J♠')))
})
it('uses the button as heads up small blind and big blind acts first postflop', () => {
  let s = deal(cfg(2), 0)
  expect(s.actor).toBe(0)
  expect(() => applyAction(s, 1, { type: 'call' })).toThrow()
  expect(() => applyAction(s, 0, { type: 'check' })).toThrow()
  expect(() => applyAction(s, 0, { type: 'raise', to: 150 })).toThrow()
  s = applyAction(s, 0, { type: 'call' })
  s = applyAction(s, 1, { type: 'check' })
  expect([s.actor, s.street]).toEqual([1, 1])
})
it('distinguishes a short all-in from cumulative reopening', () => {
  for (const size of [490, 500]) {
    let s = deal(cfg(4), 0, [370, size, 2000, 2000])
    for (const to of [300, 370, size]) s = applyAction(s, s.actor, { type: 'raise', to })
    s = applyAction(s, 2, { type: 'call' })
    expect(legal(s).raise).toBe(size === 500)
    expect(legal(s).min).toBe(size + 200)
  }
})
it('settles main pot, side pot and uncalled excess separately', () => {
  let s = deal(cfg(3), 0, [1000, 600, 300])
  s = applyAction(s, 0, { type: 'raise', to: 1000 })
  s = applyAction(s, 1, { type: 'call' })
  s = applyAction(s, 2, { type: 'call' })
  expect(s.awards.map((a) => a.pot)).toEqual([900, 600, 400])
  expect(s.awards.at(-1)?.refund).toBe(true)
  expect(s.board.length).toBe(5)
  expect(s.players.reduce((n, p) => n + p.stack, 0)).toBe(1900)
})
it('odd chips go clockwise after the button, folded dead money counts', () => {
  const s = deal(cfg(3), 0)
  s.board = parse('10♦ J♦ Q♦ K♦ A♦')
  s.players.forEach((p, i) => {
    p.invested = 101
    p.cards = [i, i + 13]
  })
  s.players[1].folded = true
  expect(settle(s)[0]).toMatchObject({ winners: [2, 0], shares: [152, 151] })
})
it('folded money does not create artificial side pots or extra odd chips', () => {
  const s = deal(cfg(5), 0)
  s.board = parse('10♦ J♦ Q♦ K♦ A♦')
  s.players.forEach((p, i) => {
    p.invested = [500, 101, 200, 301, 500][i]
    p.cards = [i, i + 13]
    p.folded = i > 0 && i < 4
  })
  expect(settle(s)).toMatchObject([{ pot: 1602, winners: [4, 0], shares: [801, 801] }])
})
it('stores the real action timeline and passes no private information to bots', () => {
  let h = opening()
  const s = current(h)
  expect([s.actor, s.street, pot(s)]).toEqual([0, 1, 1000])
  const v = playerView(s)
  expect(v).not.toHaveProperty('deck')
  expect(v.players[1]).not.toHaveProperty('cards')
  while (current(h).actor !== -1) h = record(h, { type: 'fold' })
  expect(current(h).showdown).toBe(false)
  expect(current(nextHand(h)).dealer).toBe(2)
  expect(s.players[0].folded).toBe(false)
  let replay = h.frames[0].state
  for (const f of h.frames.slice(1)) replay = applyAction(replay, replay.actor, f.action!)
  expect(replay).toEqual(current(h))
})

function random() {
  let seed = 4242
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
}
it('conserves chips and card uniqueness through 20,000 seeded random hands', () => {
  const rng = random()
  for (let k = 0; k < 20000; k++) {
    const n = (k % 6) + 2
    const chips = Array.from({ length: n }, () => 1 + Math.floor(rng() * 12000))
    const total = chips.reduce((n, c) => n + c, 0)
    let s = deal(cfg(n), Math.floor(rng() * n), chips, shuffled(rng))
    let count = 0
    while (s.street !== 4) {
      if (count++ > 150 || !active(s).length) throw Error('stalled')
      const l = legal(s),
        u = rng()
      const a: Action =
        u < 0.12
          ? { type: 'fold' }
          : u < 0.4 && l.raise
            ? { type: 'raise', to: u < 0.21 ? l.max : Math.floor(l.min + (l.max - l.min) * rng()) }
            : { type: l.check ? 'check' : 'call' }
      s = applyAction(s, s.actor, a)
    }
    const seen = s.players.flatMap((p) => p.cards).concat(s.board)
    if (
      new Set(seen).size !== seen.length ||
      s.players.some((p, i) => p.stack < 0 || p.stack !== p.start - p.invested + won(s, i)) ||
      s.players.reduce((n, p) => n + p.stack, 0) !== total
    )
      throw Error('invariant failed: ' + k)
  }
}, 30000)
it.each([6, 7])(
  '%i AI players complete 100 hands',
  (n) => {
    const rng = random()
    for (let i = 0; i < 100; i++) {
      let s = deal(cfg(n), i % n, undefined, shuffled(rng))
      for (let j = 0; s.actor >= 0 && j < 160; j++)
        s = applyAction(s, s.actor, decide(playerView(s), s.actor, 24, rng))
      expect(s.street).toBe(4)
    }
  },
  30000,
)
it('seven-card scoring agrees with enumerating all 21 five-card choices', () => {
  const rng = random()
  for (let k = 0; k < 3000; k++) {
    const cards = shuffled(rng).slice(0, 7)
    let best = 0
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 7; j++) {
        best = Math.max(best, evaluate(cards.filter((_, n) => n !== i && n !== j)))
      }
    expect(evaluate(cards)).toBe(best)
  }
})
it('does not force a player to cover a short all-in big blind heads up', () => {
  const s = deal(cfg(2), 0, [800, 65])
  expect(legal(s)).toMatchObject({ call: 15, raise: false })
  const end = applyAction(s, 0, { type: 'call' })
  expect(end.board).toHaveLength(5)
  expect(end.street).toBe(4)
  expect(pot(end)).toBe(130)
})

it.each([5000, 10000, 20000, 50000])(
  'banks actual refills of %i once without taxing wins or the initial stack',
  (buyIn) => {
    const config = { ...cfg(2), buyIn }
    const h = start(config)
    expect(current(h).players.map((p) => p.bank)).toEqual([0, 0])
    const refilled = start(config, 2, 0, [0, 2 * buyIn])
    expect(current(refilled).players[0]).toMatchObject({ bank: -buyIn, start: buyIn, stack: buyIn - 50 })
    const winning = record(record(refilled, { type: 'raise', to: 300 }), { type: 'fold' })
    const carried = current(nextHand(winning))
    expect(carried.players[0]).toMatchObject({ bank: -buyIn, start: buyIn + 100 })
    expect(carried.players[1].bank).toBe(0)
    const lost = start(
      config,
      4,
      0,
      [0, 3 * buyIn],
      undefined,
      carried.players.map((p) => p.bank!),
    )
    expect(current(lost).players[0]).toMatchObject({ bank: -2 * buyIn, start: buyIn })
    expect(current(refilled).players[0].bank).toBe(-buyIn)
  },
)
