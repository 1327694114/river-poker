import type { Action } from '../core/engine'
import { starting, texture, estimate, clamp } from './analysis'
import { tendency, type Observation } from './observation'

export const profiles = [
  { label: '均衡型', tight: 0, aggression: 0.55, bluff: 0.09 },
  { label: '松凶型', tight: -0.05, aggression: 0.74, bluff: 0.16 },
  { label: '岩石型', tight: 0.055, aggression: 0.36, bluff: 0.04 },
  { label: '激进型', tight: -0.07, aggression: 0.84, bluff: 0.22 },
  { label: '紧凶型', tight: 0.025, aggression: 0.67, bluff: 0.085 },
  { label: '跟注型', tight: -0.06, aggression: 0.27, bluff: 0.035 },
  { label: '变速型', tight: 0.012, aggression: 0.61, bluff: 0.125 },
]
export function equity(v: Observation, samples: number, rng = Math.random) {
  return estimate(v, samples, rng).equity
}
export function decide(v: Observation, avatar: number, samples = 420, rng = Math.random): Action {
  const style = profiles[avatar]
  const { tight, aggression, bluff } = style
  const { moves: m, blind, actor, players } = v
  const me = players[actor]
  const live = players.flatMap((p, i) => (!p.folded && i !== actor ? [i] : []))
  const n = live.length,
    multi = n > 1
  const others = live.map((i) => players[i])
  const position = (i: number) => (i - v.dealer - 1 + players.length) % players.length
  const last = live.every((i) => players[i].stack === 0 || position(i) < position(actor))
  const effective = Math.min(m.max, Math.max(...others.map((p) => p.bet + p.stack)))
  // Exclude excess bets which the acting player cannot win.
  const cap = me.invested + m.call
  const contestable = players.reduce((sum, p) => sum + Math.min(cap, p.invested), 0) + m.call
  const odds = m.call / contestable
  const after = v.pot + m.call
  const spr = Math.max(0, effective - v.target) / after
  const passive: Action = m.check ? { type: 'check' } : { type: 'call' }
  const release: Action = m.check ? passive : { type: 'fold' }
  function raise(amount: number): Action {
    if (!m.raise) return passive
    const step = Math.max(1, Math.round(blind / 10))
    let to = clamp(Math.round(amount / step) * step, m.min, m.max)
    if (to >= effective * 0.84) to = clamp(effective, m.min, m.max)
    return { type: 'raise', to }
  }
  const line = v.line ?? []
  const street = v.board.length ? v.board.length - 2 : 0
  const raises = line.filter((a) => a.kind === 'raise')
  const here = raises.filter((a) => a.street === street)
  const reads = live.map((i) => tendency(v, i))
  const foldRate = reads.reduce((sum, r) => sum + r.folds, 0) / n
  const stickiness = reads.reduce((sum, r) => sum + r.passive + r.loose, 0) / n
  const pushy = aggression - 0.5
  if (!street) {
    const { score, pair, hi, lo, suited, gap, wheel } = starting(v.cards)
    const late = last || actor === v.dealer || position(actor) === players.length - 2
    const big = me.last === '大盲'
    const limpers = others.filter((p) => p.bet === blind && p.last !== '大盲').length
    const premium = (pair && hi >= 12) || (hi === 14 && lo === 13)
    const standard =
      blind * ((late ? 2.45 : 2.95) + limpers * 0.84 + (!late && me.bet > 0 ? 0.7 : 0) + rng() * 0.34)
    const risk = effective / blind
    if (v.target <= blind) {
      const cutoff =
        0.585 +
        tight -
        (late ? 0.09 : 0) -
        (n <= 2 ? 0.055 : 0) +
        (limpers >= 2 ? 0.016 : 0) -
        foldRate * 0.12
      const open = score >= cutoff
      const isolate =
        score >= cutoff + 0.065 + Math.max(0, 0.5 - aggression) * 0.34 || premium || (pair && hi >= 8)
      if (premium || isolate || (open && rng() < (limpers ? 0.07 : 0.23) + aggression * 0.87)) {
        return raise(risk <= 9 && score > 0.6 ? effective : standard)
      }
      if (m.check) return passive
      const cheap = (me.bet > 0 || limpers >= 1) && score >= 0.39 + tight
      const speculative = ((suited && (gap <= 2 || hi === 14)) || pair) && risk > 12
      return open || cheap || speculative || score >= cutoff - 0.06 - pushy * 0.025 ? passive : release
    }
    const depth = here.length || 1
    const price = v.target / blind
    const commit = m.call >= me.stack * 0.55 || price >= 18
    const opener = tendency(v, here.at(-1)?.seat ?? live[0])
    const caution = clamp(opener.passive * 0.13 - opener.loose * 0.1, -0.065, 0.075)
    const cutoff =
      0.635 +
      tight +
      caution +
      (depth - 1) * 0.083 +
      (price >= 6 ? 0.046 : 0) -
      (late ? 0.035 : 0) -
      (big ? 0.062 : 0)
    const reraise =
      v.target * (last ? 3.05 : 3.65) +
      Math.max(0, others.filter((p) => p.bet === v.target).length - 1) * v.target
    if (pair && hi >= 13) return raise(depth >= 3 ? effective : reraise)
    if (commit || depth >= 3) {
      if (!premium && score < 0.68 && odds > 0.24) return release
      const eq = equity(v, samples, rng)
      const margin = clamp(0.09 + tight + caution + (multi ? 0.035 : 0), 0.05, 0.2)
      if (eq < odds + margin && !(premium && odds < 0.38)) return release
      return premium && eq > 0.54 ? raise(effective) : passive
    }
    const steal = suited && wheel && late && n <= 2 && rng() < bluff * 1.55
    if (
      premium ||
      score > cutoff + 0.135 - pushy * 0.09 ||
      steal ||
      (score > cutoff + 0.064 && rng() < aggression * 0.68)
    )
      return raise(reraise)
    if (score >= cutoff) return passive
    const implied = (pair || (suited && gap <= 2)) && effective > m.call * (pair ? 14 : 21)
    if ((implied && odds < 0.35) || (odds < 0.17 && score > 0.34 + tight)) return passive
    // Getting a small blind discount or closing the action changes the price substantially.
    const discount = big && depth === 1 && price <= 3.5 ? 0.085 : me.bet > 0 && depth <= 2 ? 0.04 : 0
    if (odds < 0.39 && score > cutoff - 0.115 - discount) {
      const eq = equity(v, samples, rng)
      return eq > odds + 0.022 + tight + (last ? 0 : 0.025) - discount * 0.35 ? passive : release
    }
    return release
  }

  const { equity: eq, win, tie } = estimate(v, samples, rng)
  const t = texture(v.cards, v.board)
  const river = street === 3
  const previous = raises.filter((a) => a.street < street).at(-1)
  const initiative = previous?.seat === actor
  const checkedTo = line.some((a) => a.street === street && a.kind === 'check')
  const dry = !t.wet
  const value = win >= (multi ? 0.49 : 0.61) + tight * 0.56 || (win > 0.48 && t.topPair && !t.wet)
  const monster = win > 0.86 || (t.kind >= 3 && win > 0.72)
  const pressure = m.call / Math.max(1, v.pot - m.call)
  const draw = t.draw >= 8
  const headsUp = !multi
  const sizing = monster && river ? 0.91 : t.wet || multi ? 0.68 : initiative && street === 1 ? 0.39 : 0.53
  const size = clamp(sizing + 0.13 * stickiness + pushy * 0.12 + rng() * 0.12, 0.32, 1.12)
  const bet = () => raise(v.target + after * size)
  const canBluff = others.every((p) => p.stack > 0) && spr > 0.42 && n <= 2
  const bluffFactor = clamp(bluff + foldRate * 0.35 + (last ? 0.055 : 0) - (multi ? 0.09 : 0), 0.01, 0.36)
  if (m.check) {
    if (tie > 0.9) return passive
    // Protect vulnerable made hands. Save most slow plays for deep, dry flops.
    if (monster) {
      const trap = street === 1 && dry && headsUp && !last && spr > 4 && rng() < 0.09
      return trap ? passive : bet()
    }
    if (
      value &&
      rng() <
        clamp(0.68 + pushy * 0.5 + (t.wet ? 0.13 : 0) + (last ? 0.09 : 0) + stickiness * 0.3, 0.48, 0.98)
    )
      return bet()
    if (draw && eq > 0.24 && spr > 0.38 && rng() < 0.37 + aggression * 0.42 - (multi ? 0.2 : 0)) return bet()
    if (canBluff && win < 0.39 && tie < 0.3) {
      const cbet = initiative && dry && street === 1 ? 0.14 + aggression * 0.22 : 0
      const stab = last && checkedTo ? 0.115 : 0
      const blocker = t.nutBlock ? 0.16 : 0
      if (rng() < bluffFactor + cbet + stab + blocker) return bet()
    }
    return passive
  }
  const lastRaiser = here.at(-1)?.seat
  const caution = lastRaiser === undefined ? 0 : tendency(v, lastRaiser).passive * 0.16
  const implied = draw && !river && spr >= 2 ? 0.039 : 0
  const margin = clamp(
    (last || river ? 0 : 0.022) +
      tight * 0.55 +
      caution +
      0.022 * clamp(here.length - 1, 0, 2) +
      (multi ? 0.026 : 0) +
      (pressure > 0.8 ? 0.029 : 0) -
      implied,
    -0.04,
    0.14,
  )
  if (m.raise) {
    const raiseForValue =
      win >
      clamp(0.68 + tight + Math.max(0, here.length - 1) * 0.084 + (pressure > 0.8 ? 0.04 : 0), 0.6, 0.93)
    if ((monster && (here.length < 2 || win > 0.88)) || (raiseForValue && rng() < 0.44 + aggression * 0.53))
      return bet()
    const semi = draw && eq > 0.265 && pressure < 0.78 && here.length < 2
    if (canBluff && semi && rng() < bluffFactor + 0.2 * aggression) return bet()
    if (
      canBluff &&
      headsUp &&
      river &&
      t.nutBlock &&
      win < 0.17 &&
      pressure < 0.54 &&
      rng() < bluffFactor * 0.6
    )
      return bet()
  }
  if (tie > 0.86 && eq >= odds) return passive
  if (eq >= odds + margin) return passive
  return release
}
