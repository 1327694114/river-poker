import Dexie, { type Table } from 'dexie'
import type { Session } from '../game/session'
import { current } from '../game/session'

class PokerDB extends Dexie {
  live!: Table<Session, string>
  history!: Table<Session, string>
  constructor() {
    super('river-poker')
    this.version(1).stores({ live: '', history: 'id,time' })
  }
}
export const db = new PokerDB()
const fallback = new Map<string, Session>()
let failed = false
const fail = () => {
  if (!failed) window.dispatchEvent(new Event('storage-failure'))
  failed = true
}
export async function resume() {
  try {
    const h = await db.live.get('current')
    if (h?.version === 1) return h
  } catch {
    fail()
  }
}
export function save(h: Session) {
  const ended = current(h).street === 4
  if (ended) fallback.set(h.id, h)
  return db
    .transaction('rw', db.live, db.history, async () => {
      await db.live.put(h, 'current')
      if (ended) await db.history.put(h)
    })
    .then(() => fallback.delete(h.id))
    .catch(fail)
}
export async function history() {
  try {
    const rows = await db.history.orderBy('time').reverse().toArray()
    return [
      ...new Map([
        ...fallback,
        ...rows.filter((h) => h.version === 1).map((h) => [h.id, h] as const),
      ]).values(),
    ].sort((a, b) => b.time - a.time)
  } catch {
    fail()
    return [...fallback.values()].reverse()
  }
}
