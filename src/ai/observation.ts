import { playerView, pot, type View, type Action } from '../core/engine'
import type { Session } from '../game/session'

export type Read = {
  hands: number
  entered: number
  raises: number
  calls: number
  folds: number
  defenses: number
}
type Move = { seat: number; street: number; kind: Action['type']; price: number; size: number }
export type Observation = View & { line?: Move[]; reads?: Read[] }

function actionLine(h: Session): Move[] {
  return h.frames.slice(1).map(({ action }, i) => {
    const s = h.frames[i].state,
      p = s.players[s.actor]
    const price = Math.min(p.stack, Math.max(0, s.target - p.bet))
    return {
      seat: s.actor,
      street: s.street,
      kind: action!.type,
      price,
      size:
        action!.type === 'raise' ? (action!.to - s.target) / (pot(s) + price) : price / Math.max(1, pot(s)),
    }
  })
}

// Only public action summaries are retained across hands. Reset them on seat changes.
export function observe(h: Session): Observation {
  return {
    ...playerView(h.frames.at(-1)!.state),
    line: actionLine(h),
    reads: h.reads?.map((r) => ({ ...r })),
  }
}
export function remember(h: Session, retained?: boolean[]): Read[] {
  const actions = actionLine(h)
  return h.cfg.seats.map((_, i) => {
    const r: Read = { hands: 0, entered: 0, raises: 0, calls: 0, folds: 0, defenses: 0 }
    if (retained && !retained[i]) return r
    const prev = h.reads?.[i]
    if (prev) for (const key of Object.keys(r) as (keyof Read)[]) r[key] = prev[key] * 0.96
    const own = actions.filter((a) => a.seat === i)
    r.hands++
    if (own.some((a) => !a.street && (a.kind === 'raise' || a.kind === 'call'))) r.entered++
    for (const m of own) {
      if (m.price > 0) {
        r.defenses++
        if (m.kind === 'fold') r.folds++
      }
      if (m.kind === 'raise') r.raises++
      if (m.kind === 'call') r.calls++
    }
    return r
  })
}
export function tendency(v: Observation, i: number) {
  const r = v.reads?.[i]
  if (!r) return { loose: 0, passive: 0, folds: 0 }
  // Shrink short samples toward neutral rather than labeling a player from a single pot.
  return {
    loose: (r.entered - 0.36 * r.hands) / (10 + r.hands),
    passive: (0.45 * r.calls - 0.55 * r.raises) / (12 + r.calls + r.raises),
    folds: (r.folds - 0.43 * r.defenses) / (10 + r.defenses),
  }
}
