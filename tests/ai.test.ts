import { describe, it, expect } from 'vitest'
import { shuffled, ranks, suits } from '../src/core/cards'
import { applyAction, deal, playerView } from '../src/core/engine'
import { defaultConfig, record, start, nextHand } from '../src/game/session'
import { decide } from '../src/ai/strategy'
import { observe, tendency } from '../src/ai/observation'
import { texture } from '../src/ai/analysis'

function random() {
  let seed = 5913
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
}
const parse = (hand: string) =>
  hand.split(' ').map((c) => suits.indexOf(c.at(-1)!) * 13 + ranks.indexOf(c.slice(0, -1)))
const heads = { ...defaultConfig, seats: defaultConfig.seats.slice(0, 2) }
function river(hand: string, board: string, amount = 0) {
  let s = deal(heads, 0)
  s = applyAction(s, s.actor, { type: 'call' })
  while (s.street < 3) s = applyAction(s, s.actor, { type: 'check' })
  if (amount) s = applyAction(s, s.actor, { type: 'raise', to: amount })
  return { ...playerView(s), cards: parse(hand), board: parse(board) }
}
describe('opponent-aware decision scenarios', () => {
  it('opens pocket aces across every style and position, avoids overpaying for junk', () => {
    const rng = random()
    for (let i = 0; i < 6; i++) {
      const v = playerView(deal(defaultConfig, i))
      expect(decide({ ...v, cards: parse('A♣ A♦') }, i, 100, rng).type).toBe('raise')
      const s = deal(defaultConfig, i)
      const overbet = applyAction(s, s.actor, { type: 'raise', to: 10000 })
      expect(decide({ ...playerView(overbet), cards: parse('7♣ 2♦') }, i, 100, rng).type).toBe('fold')
    }
  })
  it('bets and raises the nuts while respecting a locked shared board and bad prices', () => {
    const rng = random()
    for (let i = 0; i < 6; i++) {
      for (const bet of [0, 150])
        expect(decide(river('A♥ K♥', 'Q♥ J♥ 10♥ 4♠ 4♦', bet), i, 150, rng).type).toBe('raise')
      expect(decide(river('A♥ J♦', '5♠ 6♠ 7♠ 8♠ J♠', 3000), i, 100, rng).type).toBe('fold')
      expect(decide(river('A♦ 2♥', '10♠ J♠ Q♠ K♠ A♠', 2000), i, 100, rng).type).toBe('call')
      expect(decide(river('6♣ 2♦', 'A♠ Q♠ K♥ 9♥ 8♣', 3000), i, 100, rng).type).toBe('fold')
    }
  })
  it('identifies combo draws, board-only draws and nut blockers', () => {
    expect(texture(parse('8♥ 9♥'), parse('10♥ 7♣ K♥')).draw).toBe(15)
    expect(texture(parse('A♥ 5♣'), parse('10♥ 7♥ K♥')).nutBlock).toBe(true)
    expect(texture(parse('3♥ 5♣'), parse('10♠ J♠ Q♠ K♠')).draw).toBe(0)
  })
  it('uses public information only, and forgets statistics at a fresh table', () => {
    const rng = random()
    let h = start(heads, 1, 0, undefined, shuffled(rng))
    h = record(h, { type: 'raise', to: 320 })
    const v = observe(h)
    expect(v.line?.[0]).toMatchObject({ seat: 0, kind: 'raise', street: 0 })
    expect(v.players[0]).not.toHaveProperty('cards')
    expect(v).not.toHaveProperty('deck')
    expect(v).not.toHaveProperty('frames')
    h = nextHand(record(h, { type: 'fold' }))
    expect(tendency(observe(h), 1).folds).toBeGreaterThan(0)
    expect(tendency(observe(start(heads)), 1).folds).toBe(0)
  })
})
