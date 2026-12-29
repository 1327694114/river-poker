import { category, evaluate, rank, suit, shuffled } from '../core/cards'
import { tendency, type Observation } from './observation'

export const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))

// Relative starting-hand quality, not showdown probability.
export function starting(cards: number[]) {
  const a = rank(cards[0]),
    b = rank(cards[1]),
    hi = Math.max(a, b),
    lo = Math.min(a, b)
  const pair = a === b,
    suited = suit(cards[0]) === suit(cards[1])
  const gap = hi - lo
  const wheel = hi === 14 && lo <= 5
  const score = pair
    ? 0.48 + hi * 0.036
    : (3 * hi +
        1.7 * lo +
        (suited ? 7 : 0) +
        (gap <= 1 ? 6 : gap === 2 ? 3 : gap >= 5 ? -3 : 0) +
        (lo >= 10 ? 5 : 0) +
        (hi === 14 ? 4 : 0) +
        (wheel && suited ? 4 : 0)) /
      100
  return { score, pair, suited, gap, hi, lo, wheel }
}

export function texture(hole: number[], board: number[]) {
  const suited = [0, 0, 0, 0],
    values = board.map(rank)
  let mask = 0
  for (const c of board) {
    suited[suit(c)]++
    mask |= 1 << rank(c)
  }
  const colors = Math.max(...suited)
  const nutBlock = hole.some((c) => rank(c) === 14 && suited[suit(c)] >= 3)
  const flushDraw =
    board.length < 5 &&
    hole.some((c) => suited[suit(c)] + hole.filter((k) => suit(k) === suit(c)).length === 4)
  const lowAce = (x: number) => x | ((x >> 13) & 2)
  const full = lowAce(mask | (1 << rank(hole[0])) | (1 << rank(hole[1])))
  mask = lowAce(mask)
  const outs = new Set<number>()
  let connected = 0
  for (let i = 1; i <= 10; i++) {
    let hits = 0,
      missing = 0,
      needed = 0
    for (let j = i; j < i + 5; j++) {
      if (mask & (1 << j)) hits++
      if (!(full & (1 << j))) {
        missing++
        needed = j === 1 ? 14 : j
      }
    }
    connected = Math.max(connected, hits)
    if (missing === 1 && hits < 4 && board.length < 5) outs.add(needed)
  }
  const kind = category(evaluate([...hole, ...board]))
  const top = Math.max(...values)
  const topPair =
    kind === 1 &&
    (hole.some((c) => rank(c) === top) || (rank(hole[0]) === rank(hole[1]) && rank(hole[0]) > top))
  const wet = colors >= 3 || connected >= 3
  const draw = kind < 4 ? (flushDraw ? 9 : 0) + Math.min(2, outs.size) * (flushDraw ? 3 : 4) : 0
  return { kind, topPair, wet, draw, nutBlock }
}

// Weight possible hands using the board that existed WHEN the bet was made.
function rangeModel(v: Observation, i: number) {
  const line = v.line?.filter((a) => a.seat === i && a.kind !== 'fold') ?? []
  const read = tendency(v, i)
  const pre = line.filter((a) => !a.street)
  const post = line.filter((a) => a.street && a.kind !== 'check')
  const raised = pre.some((a) => a.kind === 'raise')
  const called = pre.some((a) => a.kind === 'call')
  const cache = new Map<number, number>()
  const weight = (a: number, b: number) => {
    const key = Math.min(a, b) * 52 + Math.max(a, b)
    const prev = cache.get(key)
    if (prev !== undefined) return prev
    const cards = [a, b],
      quality = starting(cards).score
    const strength = quality + read.loose * 0.2
    let w = raised
      ? clamp((strength - 0.35) * 2.1, 0.04) ** 2
      : called
        ? clamp((strength - 0.23) * 2.7, 0.16) * (strength > 0.82 ? 0.55 : 1)
        : quality > 0.75
          ? 0.42
          : 1
    for (const m of post) {
      const t = texture(cards, v.board.slice(0, m.street + 2))
      const strong = t.kind >= 2 || t.topPair,
        hit = t.kind > 0 || t.draw >= 8
      if (m.kind === 'raise')
        w *= strong ? 1 : hit ? 0.48 : clamp(0.16 - read.passive * 0.23 - m.size * 0.04, 0.05, 0.32)
      else w *= hit ? 1 : clamp(0.28 + read.loose * 0.3 - m.size * 0.33, 0.08, 0.52)
    }
    cache.set(key, w)
    return w
  }
  return { weight, trials: post.length || raised ? 6 : called ? 3 : 1 }
}

// Weighted sampling without replacement. Draw rivals first, then complete the board.
export function estimate(v: Observation, samples: number, rng: () => number) {
  const opponents = v.players.flatMap((p, i) => (!p.folded && i !== v.actor ? [rangeModel(v, i)] : []))
  const excluded = v.cards.concat(v.board)
  let wins = 0,
    shares = 0,
    tie = 0
  for (let i = 0; i < samples; i++) {
    const deck = shuffled(rng, excluded)
    const hands = opponents.map(({ weight, trials }) => {
      let index = 0,
        total = 0
      for (let j = 0; j < trials; j++) {
        const w = trials === 1 ? 1 : weight(deck[2 * j], deck[2 * j + 1])
        total += w
        if (!j || rng() * total < w) index = 2 * j
      }
      const hand = deck.splice(index, 2)
      // Re-randomize the candidates rejected by a range before sampling another player.
      for (let k = 0; k < (trials - 1) * 2; k++) {
        const j = k + Math.floor(rng() * (deck.length - k))
        ;[deck[k], deck[j]] = [deck[j], deck[k]]
      }
      return hand
    })
    const board = v.board.concat(deck.slice(0, 5 - v.board.length))
    const ours = evaluate(v.cards.concat(board))
    let split = 1
    for (const hand of hands) {
      const score = evaluate(hand.concat(board))
      if (score > ours) {
        split = 0
        break
      }
      if (score === ours) split++
    }
    if (split === 1) wins++
    if (split > 1) tie++
    if (split) shares += 1 / split
  }
  return { equity: shares / samples, win: wins / samples, tie: tie / samples }
}
