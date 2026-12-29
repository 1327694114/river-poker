// Card IDs are suit * 13 + rank - 2. High values in a hand score win.
export type Card = number
export const suits = ['♠', '♥', '♣', '♦']
export const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
export const rank = (c: Card) => (c % 13) + 2
export const suit = (c: Card) => Math.floor(c / 13)
export const label = (c: Card) => ranks[c % 13] + suits[suit(c)]

export function shuffled(random: () => number = Math.random, exclude: Card[] = []): Card[] {
  const cards = Array.from({ length: 52 }, (_, i) => i).filter((c) => !exclude.includes(c))
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[cards[i], cards[j]] = [cards[j], cards[i]]
  }
  return cards
}

export const categories = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺']
const unit = 16 ** 5
export function category(score: number) {
  return Math.floor(score / unit)
}
export function handName(cards: Card[]) {
  if (cards.length < 5) return ''
  const value = evaluate(cards)
  return value === 8 * unit + 14 * 65536 ? '皇家同花顺' : categories[category(value)]
}

function straight(mask: number) {
  if (mask & (1 << 14)) mask |= 2
  for (let r = 14; r >= 5; r--) if (((mask >> (r - 4)) & 31) === 31) return r
  return 0
}

// Select the best five of 5–7 cards. One hex digit per kicker in descending order.
export function evaluate(cards: Card[]) {
  const hist = new Uint8Array(15),
    suited = [0, 0, 0, 0],
    counts = [0, 0, 0, 0]
  let mask = 0,
    flush = 0
  for (const c of cards) {
    const r = rank(c),
      s = suit(c)
    hist[r]++
    mask |= 1 << r
    suited[s] |= 1 << r
    if (++counts[s] >= 5) flush = suited[s]
  }
  const score = (kind: number, ...values: number[]) => {
    let n = kind * unit
    for (let i = 0; i < values.length; i++) n += values[i] * 16 ** (4 - i)
    return n
  }
  const high = (m: number, n: number) => {
    const a: number[] = []
    for (let r = 14; r >= 2 && a.length < n; r--) if (m & (1 << r)) a.push(r)
    return a
  }
  const sf = straight(flush)
  if (sf) return score(8, sf)
  let trip = 0
  const pairs: number[] = []
  for (let r = 14; r >= 2; r--) {
    if (hist[r] === 4) return score(7, r, ...high(mask ^ (1 << r), 1))
    if (hist[r] === 3 && !trip) trip = r
    else if (hist[r] >= 2) pairs.push(r)
  }
  if (trip && pairs.length) return score(6, trip, pairs[0])
  if (flush) return score(5, ...high(flush, 5))
  const run = straight(mask)
  if (run) return score(4, run)
  if (trip) return score(3, trip, ...high(mask ^ (1 << trip), 2))
  if (pairs.length >= 2)
    return score(2, pairs[0], pairs[1], ...high(mask ^ (1 << pairs[0]) ^ (1 << pairs[1]), 1))
  if (pairs.length === 1) return score(1, pairs[0], ...high(mask ^ (1 << pairs[0]), 3))
  return score(0, ...high(mask, 5))
}
