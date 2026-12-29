import { applyAction, deal, pot, streets, type Action, type Config, type State } from '../core/engine'
import { shuffled } from '../core/cards'
import { remember, type Read } from '../ai/observation'

export const seatNames = ['你', '阿福', '老布', '班尼', '露娜', '杰克', '黑桃']
export const defaultConfig: Config = {
  blind: 100,
  buyIn: 10000,
  seats: seatNames.slice(0, 6).map((name, avatar) => ({
    name,
    avatar,
    human: avatar === 0,
  })),
}

export type Frame = { state: State; text: string; action?: Action }
export type Session = {
  reads?: Read[]
  refillSeats?: number[]
  id: string
  time: number
  no: number
  cfg: Config
  frames: Frame[]
  practice: boolean
  version: 1
}
export const current = (h: Session) => h.frames.at(-1)!.state
export const fmt = (n: number) => n.toLocaleString('en-US')
export const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n)

export function start(
  cfg: Config,
  no = 1,
  dealer = 0,
  stacks?: number[],
  deck?: number[],
  priorBank?: number[],
): Session {
  const state = deal(cfg, dealer, stacks, deck)
  // Only a busted stack carried into a new hand incurs a bank entry.
  state.players.forEach((p, i) => {
    p.bank = (priorBank?.[i] ?? 0) - (stacks?.[i] === 0 ? cfg.buyIn : 0)
  })
  const refillSeats = stacks?.flatMap((p, i) => (p === 0 ? [i] : [])) ?? []
  const refill = refillSeats.map((i) => cfg.seats[i].name)
  const text =
    (refill.length ? refill.join('、') + ` 自动补码，每人记 -${fmt(cfg.buyIn)} · ` : '') + '下盲注，发底牌'
  return {
    id: Date.now() + '-' + Math.random().toString(36).slice(2),
    time: Date.now(),
    refillSeats,
    cfg,
    no,
    frames: [{ state, text }],
    practice: false,
    version: 1,
  }
}

export function nextHand(h: Session) {
  const s = current(h)
  const next = start(
    h.cfg,
    h.no + 1,
    (s.dealer + 1) % s.players.length,
    s.players.map((p) => p.stack),
    undefined,
    s.players.map((p) => p.bank ?? 0),
  )
  next.reads = remember(h)
  return next
}

export function record(h: Session, action: Action) {
  const before = current(h)
  const i = before.actor
  const state = applyAction(before, i, action)
  const p = state.players[i]
  const amount =
    action.type === 'raise' ? action.to : action.type === 'call' ? p.invested - before.players[i].invested : 0
  const move = { fold: '弃牌', check: '过牌', call: '跟注', raise: before.target ? '加注至' : '下注' }[
    action.type
  ]
  const text =
    p.name + ' ' + move + (amount ? ' ' + fmt(amount) : '') + (p.invested === p.start ? ' (全下)' : '')
  return { ...h, frames: h.frames.concat({ state, text, action }) }
}

// A playable opener. Only the hero's cards and flop are set. All unknown cards stay random.
export function opening() {
  const fixed = new Map([
    [4, 12],
    [10, 24],
    [13, 50],
    [14, 5],
    [15, 13],
  ])
  const rest = shuffled(Math.random, [...fixed.values()])
  const deck = Array.from({ length: 52 }, (_, i) => fixed.get(i) ?? rest.pop()!)
  let h = start(defaultConfig, 1, 1, undefined, deck)
  for (let i = 0; i < 5; i++) h = record(h, { type: 'call' })
  for (let i = 0; i < 3; i++) h = record(h, { type: 'check' })
  h = record(h, { type: 'raise', to: 200 })
  h = record(h, { type: 'call' })
  return { ...h, practice: true }
}

export function summary(h: Session) {
  const s = current(h)
  const names = Array.from(new Set(s.awards.filter((a) => !a.refund).flatMap((a) => a.winners))).map(
    (i) => s.players[i].name,
  )
  return names.length ? names.join('、') + ' 获胜' : streets[s.street] + ' · 底池 ' + fmt(pot(s))
}
