// Seeded, repeatable six-seat simulation. Match volumes on equal stack sizes.
import { decide } from '../src/ai/strategy'
import { observe } from '../src/ai/observation'
import { shuffled } from '../src/core/cards'
import { start, record, defaultConfig, current } from '../src/game/session'
import { legal } from '../src/core/engine'
function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2 ** 32
}
const rng = random(8990),
  deckRng = random(3344)
const games = Number(process.argv[2]) || 1000
const stats = Array.from({ length: 6 }, () => ({
  entered: 0,
  raised: 0,
  defend: 0,
  faced: 0,
  preFold: 0,
  post: 0,
  checks: 0,
  bets: 0,
  folds: 0,
  gain: 0,
}))
let flop = 0,
  showdown = 0,
  heads = 0
for (let i = 0; i < games; i++) {
  let h = start(defaultConfig, 1, i % 6, undefined, shuffled(deckRng))
  const entered = new Set<number>(),
    raised = new Set<number>()
  for (let j = 0; j < 150; j++) {
    const s = current(h)
    if (s.street === 4) {
      for (let k = 0; k < 6; k++) {
        stats[k].gain += s.players[k].stack - 10000
        stats[k].entered += +entered.has(k)
        stats[k].raised += +raised.has(k)
      }
      if (s.board.length) flop++
      if (s.showdown) showdown++
      break
    }
    const a = decide(observe(h), s.actor, 100, rng)
    const r = stats[s.actor]
    if (!s.street) {
      if (a.type === 'call' || a.type === 'raise') entered.add(s.actor)
      if (a.type === 'raise') raised.add(s.actor)
      if (a.type === 'fold') r.preFold++
      if (s.actor === s.bb && s.target > s.blind && s.players[s.actor].last === '大盲') {
        r.faced++
        if (a.type !== 'fold') r.defend++
      }
    } else {
      r.post++
      if (a.type === 'check') r.checks++
      if (a.type === 'raise') r.bets++
      if (a.type === 'fold') r.folds++
      if (!legal(s).check && !s.target) throw Error('invalid call')
    }
    h = record(h, a)
    if (!s.street && current(h).street > 0 && current(h).board.length)
      heads += current(h).players.filter((p) => !p.folded).length
  }
}
console.table(stats)
console.log({ games, flop, showdown, playersPerFlop: heads / flop })
