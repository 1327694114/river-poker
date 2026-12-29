import { evaluate, handName, shuffled, type Card } from './cards'

export const maxSeats = 7
export type Seat = { name: string; avatar: number; human: boolean }
export type Config = { seats: Seat[]; blind: number; buyIn: number }
export type Player = Seat & {
  cards: Card[]
  stack: number
  bank?: number
  start: number
  bet: number
  invested: number
  folded: boolean
  at: number | null
  last: string
}
export type Action = { type: 'fold' | 'check' | 'call' } | { type: 'raise'; to: number }
export type Award = { pot: number; winners: number[]; shares: number[]; hand: string; refund: boolean }
export const streets = ['翻牌前', '翻牌', '转牌', '河牌', '已结算']
export interface State {
  players: Player[]
  dealer: number
  sb: number
  bb: number
  blind: number
  street: number
  board: Card[]
  deck: Card[]
  cursor: number
  actor: number
  target: number
  lastRaise: number
  awards: Award[]
  showdown: boolean
}
export type TableView = Omit<State, 'deck' | 'cursor'>
export const pot = (s: TableView) => s.players.reduce((n, p) => n + p.invested, 0)
export const active = (s: TableView) => s.players.filter((p) => !p.folded)
export const canAct = (p: Player) => !p.folded && p.stack > 0
export const won = (s: TableView, i: number) =>
  s.awards.reduce((n, a) => n + (a.shares[a.winners.indexOf(i)] || 0), 0)
export const net = (s: TableView, i: number) => s.players[i].stack - s.players[i].start

function pay(p: Player, amount: number) {
  const chips = Math.min(p.stack, amount)
  p.stack -= chips
  p.bet += chips
  p.invested += chips
}

export function deal(cfg: Config, dealer: number, stacks?: number[], deck = shuffled()): State {
  const n = cfg.seats.length
  if (n < 2 || n > maxSeats || dealer < 0 || dealer >= n || !Number.isInteger(dealer)) throw Error('无效座位')
  if (
    deck.length !== 52 ||
    new Set(deck).size !== 52 ||
    deck.some((c) => !Number.isInteger(c) || c < 0 || c > 51)
  )
    throw Error('无效牌堆')
  const sb = (dealer + (n === 2 ? 0 : 1)) % n,
    bb = (sb + 1) % n
  const players = cfg.seats.map((seat, i): Player => {
    const start = stacks?.[i] || cfg.buyIn
    const order = (i + n - dealer - 1) % n
    return {
      ...seat,
      cards: [deck[order], deck[order + n]],
      start,
      stack: start,
      bet: 0,
      invested: 0,
      folded: false,
      at: null,
      last: '',
    }
  })
  const s: State = {
    players,
    dealer,
    sb,
    bb,
    blind: cfg.blind,
    street: 0,
    board: [],
    deck,
    cursor: n * 2,
    actor: bb,
    target: cfg.blind,
    lastRaise: cfg.blind,
    awards: [],
    showdown: false,
  }
  pay(players[sb], cfg.blind / 2)
  pay(players[bb], cfg.blind)
  players[sb].last = '小盲'
  players[bb].last = '大盲'
  advance(s)
  return s
}

// "to" is total chips committed on this street, never a delta.
export function legal(s: TableView) {
  const p = s.players[s.actor]
  if (!p || !canAct(p) || s.street === 4) throw Error('无需行动')
  const other = s.players.some((q) => p !== q && canAct(q))
  const target = other ? s.target : Math.max(...active(s).map((q) => q.bet))
  const call = Math.min(p.stack, Math.max(0, target - p.bet))
  const max = p.stack + p.bet
  const reopened = p.at === null || s.target - p.at >= s.lastRaise
  return {
    call,
    min: Math.min(max, s.target + s.lastRaise),
    max,
    raise: other && max > s.target && reopened,
    check: call === 0,
  }
}

export function applyAction(state: State, actor: number, action: Action): State {
  if (actor !== state.actor) throw Error('还没轮到该座位')
  const moves = legal(state)
  const p = { ...state.players[actor] }
  const s = { ...state, players: state.players.map((v, i) => (i === actor ? p : { ...v })) }
  switch (action.type) {
    case 'fold':
      p.folded = true
      p.last = '弃牌'
      break
    case 'check':
      if (!moves.check) throw Error('不能过牌')
      p.last = '过牌'
      break
    case 'call':
      if (!moves.call) throw Error('不能跟注')
      pay(p, moves.call)
      p.last = p.stack ? '跟注' : '全下'
      break
    case 'raise': {
      if (!moves.raise || !Number.isSafeInteger(action.to) || action.to < moves.min || action.to > moves.max)
        throw Error('无效加注')
      pay(p, action.to - p.bet)
      p.last = p.stack ? (s.target ? '加注' : '下注') : '全下'
      s.lastRaise = Math.max(s.lastRaise, p.bet - s.target)
      s.target = p.bet
      break
    }
    default:
      throw Error('无效动作')
  }
  p.at = p.bet
  advance(s)
  return s
}

function advance(s: State) {
  const n = s.players.length
  while (active(s).length > 1) {
    const live = s.players.filter(canAct)
    for (let k = 1; k <= n; k++) {
      const i = (s.actor + k) % n,
        p = s.players[i]
      if (!canAct(p)) continue
      // A lone non-all-in player only acts if there is a live bet to match.
      const needs =
        live.length === 1 ? active(s).some((q) => q.bet > p.bet) : p.at === null || p.bet < s.target
      if (needs) {
        s.actor = i
        return
      }
    }
    if (s.street === 3) break
    s.street++
    s.cursor++ // burn one
    const count = s.street === 1 ? 3 : 1
    s.board = s.board.concat(s.deck.slice(s.cursor, s.cursor + count))
    s.cursor += count
    s.target = 0
    s.lastRaise = s.blind
    s.actor = s.dealer
    for (const p of s.players) {
      p.bet = 0
      p.at = null
      if (canAct(p)) p.last = ''
    }
  }
  s.showdown = active(s).length > 1
  s.awards = settle(s)
  s.awards.forEach((a) => a.winners.forEach((i, k) => (s.players[i].stack += a.shares[k])))
  s.street = 4
  s.actor = -1
}

export function settle(s: State): Award[] {
  const ps = s.players
  const levels = [...new Set(ps.map((p) => p.invested))].filter(Boolean).sort((a, b) => a - b)
  const awards: Award[] = []
  const pools: { pot: number; eligible: number[]; refund: boolean }[] = []
  let prev = 0
  for (const level of levels) {
    const contributors = ps.map((_, i) => i).filter((i) => ps[i].invested >= level)
    const pot = (level - prev) * contributors.length
    prev = level
    const eligible = contributors.filter((i) => !ps[i].folded)
    const refund = contributors.length === 1
    // A folded hand contributes dead money, but doesn't set a side pot limit.
    // Merge before splitting to avoid awarding an extra odd chip at each level.
    const previous = pools.at(-1)
    if (previous && !refund && previous.eligible.length === eligible.length) previous.pot += pot
    else pools.push({ pot, eligible, refund })
  }
  for (const { pot, eligible, refund } of pools) {
    const cards = (i: number) => ps[i].cards.concat(s.board)
    const scores = eligible.map((i) => (eligible.length > 1 ? evaluate(cards(i)) : 0))
    const winners = eligible.filter((_, i) => scores[i] === Math.max(...scores))
    const order = (i: number) => (i - 1 - s.dealer + ps.length) % ps.length
    winners.sort((i, j) => order(i) - order(j))
    if (!winners.length) throw Error('底池缺少可分配玩家')
    const shares = winners.map((_, i) => Math.floor(pot / winners.length) + Number(i < pot % winners.length))
    const hand = refund ? '退回' : s.showdown ? handName(cards(winners[0])) : '其他玩家弃牌'
    awards.push({ pot, winners, shares, hand, refund })
  }
  return awards
}

// Construct a restricted view; never hand the deck, burn cards or rivals' hands to a strategy.
export function playerView(s: State) {
  return {
    actor: s.actor,
    cards: s.players[s.actor].cards.slice(),
    board: s.board.slice(),
    dealer: s.dealer,
    pot: pot(s),
    target: s.target,
    blind: s.blind,
    moves: legal(s),
    players: s.players.map(({ stack, bet, folded, last, invested }) => ({
      stack,
      bet,
      folded,
      last,
      invested,
    })),
  }
}
export type View = ReturnType<typeof playerView>
