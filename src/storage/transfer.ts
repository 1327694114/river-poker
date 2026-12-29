import { current, record, start, type Session } from '../game/session'
import { maxSeats, type Action, type Config } from '../core/engine'
import { db } from './db'

export function pack(h: Session) {
  const s = h.frames[0].state
  return {
    cfg: h.cfg,
    no: h.no,
    time: h.time,
    practice: h.practice,
    dealer: s.dealer,
    deck: s.deck,
    refillSeats: h.refillSeats,
    bank: s.players.map((p) => p.bank ?? 0),
    stacks: s.players.map((p) => p.start),
    actions: h.frames.slice(1).map((f) => f.action),
  }
}
export function download(rows: Session[]) {
  const a = document.createElement('a')
  a.download = 'river-poker.json'
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 1, hands: rows.map(pack) })], { type: 'application/json' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export function parse(row: ReturnType<typeof pack>) {
  const check = (ok: boolean) => {
    if (!ok) throw Error('invalid hand')
  }
  const cfg = row.cfg
  const n = cfg.seats.length
  const int = (v: number, max: number) => Number.isSafeInteger(v) && v > 0 && v <= max
  check(int(row.no, 1e9) && int(row.time, 9e13) && Array.isArray(cfg.seats) && n >= 2 && n <= maxSeats)
  check([20, 50, 100, 200].includes(cfg.blind) && [5000, 10000, 20000, 50000].includes(cfg.buyIn))
  check(row.stacks.length === n && row.stacks.every((x) => int(x, 1e9)))
  if (row.bank !== undefined)
    check(
      Array.isArray(row.bank) &&
        row.bank.length === n &&
        row.bank.every(
          (x) => Number.isSafeInteger(x) && x <= 0 && x >= -cfg.buyIn * (row.no - 1) && x % cfg.buyIn === 0,
        ),
    )
  check(row.actions.length < 500 && Array.isArray(row.actions) && Array.isArray(row.deck))
  const clean: Config = {
    blind: cfg.blind,
    buyIn: cfg.buyIn,
    seats: cfg.seats.map(({ avatar, name, human }) => {
      check(
        int(avatar + 1, maxSeats) &&
          typeof name === 'string' &&
          name.length <= 8 &&
          typeof human === 'boolean',
      )
      return { avatar, name, human }
    }),
  }
  const refills = row.refillSeats ?? []
  check(
    Array.isArray(refills) &&
      refills.length <= n &&
      refills.every(
        (i) => Number.isInteger(i) && i >= 0 && i < n && row.bank?.[i] < 0 && row.stacks[i] === cfg.buyIn,
      ),
  )
  // Exports contain the post-refill balance. Recreate the pre-deal inputs for the log.
  const stacks = row.stacks.map((v, i) => (refills.includes(i) ? 0 : v))
  const previous = row.bank?.map((v, i) => (refills.includes(i) ? v + cfg.buyIn : v))
  let h = start(clean, row.no, row.dealer, stacks, row.deck, previous)
  for (const a of row.actions) {
    check(['fold', 'check', 'call', 'raise'].includes(a!.type))
    h = record(h, a as Action)
  }
  check(current(h).street === 4)
  return { ...h, time: row.time, practice: !!row.practice }
}
export async function upload(file: File) {
  if (file.size > 5e6) throw Error()
  const data = JSON.parse(await file.text())
  if (data.version !== 1 || !Array.isArray(data.hands) || data.hands.length > 2000) throw Error()
  const existing = new Set(await db.history.orderBy('time').keys())
  const rows: Session[] = data.hands.map(parse)
  const added = rows.filter((h) => !existing.has(h.time) && !!existing.add(h.time))
  await db.history.bulkAdd(added)
  return added.length
}
