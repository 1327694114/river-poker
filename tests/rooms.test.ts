import type { Internet } from '../server/internet'
import { describe, afterEach, beforeEach, expect, it } from 'vitest'
import { createServer } from 'node:http'
import { io, type Socket } from 'socket.io-client'
import { attachRooms } from '../server/socket'
import {
  socketPath,
  type Command,
  type RoomView,
  type ToHost,
  type ToPlayer,
  type VoiceRequest,
} from '../src/lan/protocol'
import { legal } from '../src/core/engine'

let host: ReturnType<typeof attachRooms>, url: string
const clients: Socket<ToPlayer, ToHost>[] = []
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function startServer(internet?: Internet) {
  const http = createServer()
  host = attachRooms(http, { ai: 15, turn: 5000, grace: 120, retention: 800 }, internet)
  await new Promise<void>((ok, fail) => {
    http.once('error', fail)
    http.listen(0, '127.0.0.1', ok)
  })
  url = 'http://127.0.0.1:' + (http.address() as { port: number }).port
}
afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect()
  await host.io.close()
  host.cleanup()
})

async function client(origin?: string, mode = origin ? 'internet' : 'lan') {
  const s: Socket<ToPlayer, ToHost> = io(url, {
    transports: ['websocket'],
    auth: { mode },
    extraHeaders: origin ? { Origin: origin } : undefined,
    path: socketPath,
    reconnection: false,
  })
  clients.push(s)
  const frames: RoomView[] = []
  s.on('room', (r) => frames.push(r))
  const view = () => frames.at(-1)!
  await new Promise<void>((resolve, reject) => {
    s.on('connect', resolve)
    s.on('connect_error', reject)
  })
  const cmd = async (c: Command) => {
    const r = await s.timeout(1500).emitWithAck('command', c)
    if (!r.ok) throw Error(r.error)
    return r.ticket!
  }
  const wait = async (check: (r: RoomView) => boolean) => {
    const until = Date.now() + 2500
    while (!view() || !check(view())) {
      if (Date.now() > until) throw Error('timeout: ' + JSON.stringify(view()))
      await sleep(4)
    }
    return view()
  }
  return { s, view, cmd, wait, frames }
}
const create = (size = 2): Command => ({
  op: 'create',
  name: '甲',
  options: { size, blind: 100, buyIn: 10000 },
})
describe('LAN', () => {
  beforeEach(() => startServer())
  it('keeps real socket hands private, rejects turn theft, stale actions and non-host dealing', async () => {
    const [a, b, c] = await Promise.all([client(), client(), client()])
    const first = await a.cmd(create())
    const second = await b.cmd({ op: 'join', name: '乙', code: first.code })
    await expect(c.cmd({ op: 'join', name: '丙', code: first.code })).rejects.toThrow('已满')
    await expect(b.cmd({ op: 'deal', hand: 0 })).rejects.toThrow('房主')
    await a.cmd({ op: 'deal', hand: 0 })
    await Promise.all([a, b].map((p) => p.wait((r) => !!r.round)))
    for (const [i, p] of [a, b].entries()) {
      const t = p.view().round!.table
      expect(t.players[i].cards).toHaveLength(2)
      expect(t.players[1 - i].cards).toEqual([])
      expect(t).not.toHaveProperty('deck')
      expect(t).not.toHaveProperty('cursor')
      expect(JSON.stringify(p.frames)).not.toContain(first.secret)
      expect(JSON.stringify(p.frames)).not.toContain(second.secret)
    }
    const call: Command = { op: 'act', hand: 1, turn: 1, action: { type: 'call' } }
    await expect(b.cmd(call)).rejects.toThrow('轮到')
    await expect(a.cmd({ ...call, action: { type: 'raise', to: 105 } })).rejects.toThrow('加注')
    await a.cmd(call)
    await expect(a.cmd(call)).rejects.toThrow('已更新')
    const cards = b.view().round!.table.players[1].cards
    b.s.disconnect()
    await expect(c.cmd({ op: 'resume', ticket: { ...second, secret: 'bad' } })).rejects.toThrow('释放')
    await c.cmd({ op: 'resume', ticket: second })
    const state = await c.wait((r) => r.round?.turn === 2)
    expect(state.round!.table.players[1].cards).toEqual(cards)
    await c.cmd({ op: 'act', turn: 2, hand: 1, action: { type: 'fold' } })
    await a.wait((r) => r.round?.table.street === 4)
    expect(a.view().round!.table.players[1].cards).toEqual([])
    expect(c.view().round!.table.players[0].cards).toEqual([])
    await a.cmd({ op: 'deal', hand: 1 })
    await c.wait((r) => r.round?.no === 2)
    expect(c.view().round!.table.dealer).toBe(1)
  })
  it('plays mixed hands with AI, reveals only showdown cards, seats a late arrival on the next deal', async () => {
    const [a, b, c] = await Promise.all([client(), client(), client()])
    const { code } = await a.cmd(create(4))
    await b.cmd({ op: 'join', name: '乙', code })
    await a.cmd({ op: 'deal', hand: 0 })
    await c.cmd({ op: 'join', name: '丙', code })
    const late = await c.wait((r) => !!r.round)
    expect(late.members[late.me]!.playing).toBe(false)
    expect(late.round!.table.players.every((p) => !p.cards.length)).toBe(true)
    let last = 0
    for (let n = 0; n < 100; n++) {
      const r = await a.wait((r) => !!r.round && r.round.turn > last)
      const h = r.round!,
        t = h.table
      last = h.turn
      if (t.street === 4) break
      if (t.actor > 1) continue
      await [a, b][t.actor].cmd({
        op: 'act',
        hand: h.no,
        turn: h.turn,
        action: { type: legal(t).check ? 'check' : 'call' },
      })
    }
    const final = a.view().round!.table
    expect(final.showdown).toBe(true)
    expect(final.players.every((p) => p.cards.length === (p.folded ? 0 : 2))).toBe(true)
    expect(final.players.reduce((n, p) => n + p.stack, 0)).toBe(40000)
    await a.cmd({ op: 'deal', hand: 1 })
    const seated = await c.wait((r) => r.round?.no === 2)
    expect(seated.round!.table.players[2]).toMatchObject({ name: '丙', human: true })
    expect(seated.round!.table.players[2].cards).toHaveLength(2)
  })
  it('passes ownership after disconnect, handles timeout and prevents a replacement seeing old cards', async () => {
    const [a, b, c] = await Promise.all([client(), client(), client()])
    const { code } = await a.cmd(create())
    await b.cmd({ op: 'join', name: '乙', code })
    await a.cmd({ op: 'deal', hand: 0 })
    a.s.disconnect()
    const r = await b.wait((r) => r.host === 1 && r.round?.table.street === 4)
    expect(r.round!.log.at(-1)?.text).toContain('托管')
    await b.wait((r) => !r.members[0])
    await c.cmd({ op: 'join', name: '丙', code })
    const joined = await c.wait((r) => !!r.round)
    expect(joined.round!.table.players[0].cards).toEqual([])
    await b.cmd({ op: 'leave' })
    await c.wait((r) => r.host === 0)
    await c.cmd({ op: 'leave' })
    expect(host.rooms.size).toBe(0)
  })

  it('delivers a voice once per seat in this room without touching turn state or leaking private data', async () => {
    const [a, b, c, d] = await Promise.all([client(), client(), client(), client()])
    const { code } = await a.cmd(create(3))
    await b.cmd({ op: 'join', name: '乙', code })
    await d.cmd(create())
    const events = [a, b, c, d].map(({ s }) => {
      const inbox: unknown[] = []
      s.on('voice', (event) => inbox.push(event))
      return inbox
    })
    const say = (who: typeof a, id: string, hand = 1) =>
      who.s.timeout(1500).emitWithAck('voice', { id, hand, seat: 2 } as VoiceRequest)

    expect((await say(a, 'inspect')).ok).toBe(false)
    await a.cmd({ op: 'deal', hand: 0 })
    await c.cmd({ op: 'join', name: '丙', code })
    await Promise.all([a, b, c].map((player) => player.wait((r) => !!r.round && !!r.members[2])))
    const before = a.view().round!
    expect((await say(c, 'inspect')).ok).toBe(false)
    expect((await say(a, 'constructor')).ok).toBe(false)
    expect((await say(a, 'shoes', 0)).ok).toBe(false)
    const [, voice] = await Promise.all([
      a.cmd({ op: 'act', hand: 1, turn: 1, action: { type: 'call' } }),
      say(b, 'shoes'),
    ])
    expect(voice.ok).toBe(true)
    await a.wait((r) => r.round?.turn === 2)
    const deadline = a.view().round!.expires
    expect((await say(a, 'inspect')).ok).toBe(true)
    expect((await say(a, 'movie')).ok).toBe(false)
    // An acknowledgement per socket also flushes the preceding server events.
    await Promise.all([b, c, d].map((player) => say(player, '__proto__')))
    expect(a.view().round!.turn).toBe(before.turn + 1)
    expect(a.view().round!.expires).toBe(deadline)
    for (const inbox of events.slice(0, 3)) {
      expect(inbox).toEqual([
        { id: 'shoes', seat: 1, hand: 1 },
        { id: 'inspect', seat: 0, hand: 1 },
      ])
    }
    expect(events[3]).toEqual([])
  })
})
describe('internet', () => {
  const origin = 'https://table.example.org',
    hostKey = 'local-test-key'
  beforeEach(() => startServer({ origin, hostKey }))
  it('checks the origin, mode, host key, capacity and room passcode', async () => {
    await expect(client('https://wrong.example.org')).rejects.toThrow()
    await expect(client(origin, 'lan')).rejects.toThrow('模式')
    const owner = await client('http://127.0.0.1:4173')
    const open = { op: 'create' as const, name: '房主', options: { size: 7, blind: 100, buyIn: 10000 } }
    await expect(owner.cmd(open)).rejects.toThrow('密钥')
    await expect(owner.cmd({ ...open, hostKey, pin: 'bad' })).rejects.toThrow('密码')
    await expect(owner.cmd({ ...open, hostKey, options: { ...open.options, size: 8 } })).rejects.toThrow(
      '配置',
    )
    const { code } = await owner.cmd({ ...open, hostKey })
    const lobby = await owner.wait((r) => r.code === code)
    expect(lobby.pin).toMatch(/^\d{6}$/)
    expect(lobby.inviteUrls).toHaveLength(1)
    const link = new URL(lobby.inviteUrls[0])
    expect(link.origin).toBe(origin)
    expect(link.search).toBe('?room=' + code)
    const invite = new URLSearchParams(link.hash.slice(1)).get('invite')!
    expect(invite).toMatch(/^[\w-]{24}$/)
    const join = { op: 'join' as const, code, name: '客人' }
    const guest = await client(origin)
    await expect(guest.cmd(join)).rejects.toThrow('密码')
    await expect(guest.cmd({ ...join, pin: '1234' })).rejects.toThrow('密码')
    await expect(guest.cmd({ ...join, invite: 'bad' })).rejects.toThrow('邀请')
    const ticket = await guest.cmd({ ...join, invite })
    expect((await guest.wait((r) => r.me === 1)).pin).toBeUndefined()
    const group = [owner, guest]
    for (let i = 2; i < 7; i++) {
      const member = await client(origin)
      await member.cmd({ ...join, name: '客人' + i, pin: lobby.pin })
      group.push(member)
    }
    const extra = await client(origin)
    await expect(extra.cmd({ ...join, name: '客人8', invite })).rejects.toThrow('已满')
    await owner.cmd({ op: 'deal', hand: 0 })
    const hands = await Promise.all(group.map((p) => p.wait((r) => !!r.round)))
    const cards = hands.flatMap(({ round, me }, i) => {
      expect(me).toBe(i)
      const players = round!.table.players
      expect(players.map((p) => p.cards.length)).toEqual(players.map((_, j) => (i === j ? 2 : 0)))
      return players[me].cards
    })
    expect(new Set(cards).size).toBe(14)
    const inboxes = group.map((p) => {
      const inbox: number[] = []
      p.s.on('voice', (event) => inbox.push(event.seat))
      return inbox
    })
    const replies = await Promise.all(
      group.map((p) => p.s.timeout(1500).emitWithAck('voice', { hand: 1, id: 'fine' })),
    )
    expect(replies.every((r) => r.ok)).toBe(true)
    await Promise.all(group.map((p) => p.s.timeout(1500).emitWithAck('voice', { hand: 0, id: 'fine' })))
    expect(new Set(inboxes[0]).size).toBe(7)
    for (const inbox of inboxes) expect(inbox).toEqual(inboxes[0])
    await extra.cmd({ op: 'resume', ticket })
    const resumed = await extra.wait((r) => !!r.round)
    expect(resumed.round!.table.players[1].cards).toEqual(cards.slice(2, 4))
    expect(JSON.stringify(resumed)).not.toContain(hostKey)
  })
})
