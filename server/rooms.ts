import { randomBytes, randomInt } from 'node:crypto'
import { decide } from '../src/ai/strategy'
import { shuffled } from '../src/core/cards'
import { legal, maxSeats, type Action, type State, type TableView } from '../src/core/engine'
import { observe, remember } from '../src/ai/observation'
import { current, record, start, seatNames, type Session } from '../src/game/session'
import type { RoomOptions, RoomView, Ticket, VoiceRequest, VoiceEvent } from '../src/lan/protocol'
import { isPhrase, voiceCooldown } from '../src/game/voice'

type Member = {
  chips?: { stack: number; bank: number }
  name: string
  socket: string | null
  secret: string
  offlineSince: number
  nextVoice: number
}
export type Timing = { ai: number; turn: number; grace: number; retention: number }
export const defaults: Timing = { ai: 920, turn: 75000, grace: 20000, retention: 90000 }

export function validName(text: unknown) {
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 8 || /[\u0000-\u001f]/.test(text))
    throw Error('请输入 1 至 8 个字符的昵称')
  return text.trim()
}
export function options(o: RoomOptions): RoomOptions {
  if (
    !o ||
    !Number.isInteger(o.size) ||
    o.size < 2 ||
    o.size > maxSeats ||
    ![20, 50, 100, 200].includes(o.blind) ||
    ![5000, 10000, 20000, 50000].includes(o.buyIn)
  )
    throw Error('无效的牌桌配置')
  return { size: o.size, blind: o.blind, buyIn: o.buyIn }
}

// Use an explicit allowlist. Never serialize the deck, private seat credentials or server snapshots.
export function project(s: State, viewer: number): TableView {
  const { dealer, sb, bb, blind, street, board, actor, target, lastRaise, awards, showdown } = s
  return {
    dealer,
    sb,
    bb,
    blind,
    street,
    board,
    actor,
    target,
    lastRaise,
    awards,
    showdown,
    players: s.players.map(
      ({ cards, name, avatar, human, stack, bank, start, bet, invested, folded, at, last }, i) => ({
        name,
        avatar,
        human,
        stack,
        bank,
        start,
        bet,
        invested,
        folded,
        at,
        last,
        cards: i === viewer || (showdown && !folded) ? cards : [],
      }),
    ),
  }
}

export class Room {
  readonly members: (Member | null)[]
  host = 0
  private hand?: Session
  // Ownership is fixed for a hand, even if a new arrival claims a vacated chair.
  private dealt: (string | null)[] = []
  private deadline = 0
  private alarm?: ReturnType<typeof setTimeout>
  constructor(
    readonly code: string,
    readonly cfg: RoomOptions,
    private readonly update: () => void,
    private readonly destroy: () => void,
    private readonly timing: Timing = defaults,
    private readonly access?: { origin: string; pin: string; invite: string },
  ) {
    this.members = Array(cfg.size).fill(null)
  }
  close() {
    clearTimeout(this.alarm)
  }
  seatFor(id: string) {
    return this.members.findIndex((m) => m?.socket === id)
  }
  accepts(pin?: string, invite?: string) {
    return !this.access || this.access.pin === pin || this.access.invite === invite
  }
  add(id: string, name: string): Ticket {
    const seat = this.members.indexOf(null)
    if (seat < 0) throw Error('房间已满，请联系房主')
    if (this.members.some((p) => p?.name === name)) throw Error('昵称已被使用，换一个试试')
    const secret = randomBytes(24).toString('hex')
    this.members[seat] = { name, socket: id, secret, offlineSince: 0, nextVoice: 0 }
    return { code: this.code, secret }
  }
  reconnect(id: string, secret: string) {
    const member = this.members.find((m) => m && m.secret === secret)
    if (!member) throw Error('座位已释放，请重新加入')
    const previous = member.socket
    member.socket = id
    member.offlineSince = 0
    return previous
  }
  disconnect(id: string, leave: boolean) {
    const i = this.seatFor(id)
    if (i < 0) return
    if (leave) this.members[i] = null
    else {
      const m = this.members[i]!
      m.socket = null
      m.offlineSince = Date.now()
    }
    this.sync()
  }
  private owns(i: number) {
    return !!this.members[i] && this.members[i]!.secret === this.dealt[i]
  }
  private active(i: number) {
    return this.owns(i) && !!this.members[i]?.socket
  }
  deal(id: string, hand: number) {
    const before = this.hand && current(this.hand)
    if (this.host !== this.seatFor(id)) throw Error('只有房主可以发牌')
    if (hand !== (this.hand?.no ?? 0) || (before && before.street !== 4)) throw Error('请等待当前手牌结束')
    const names = new Set(this.members.map((m) => m?.name))
    const dealt = this.members.map((m) => (m?.socket ? m.secret : null))
    const seats = this.members.map((m, avatar) => {
      let name = seatNames[avatar]
      if (!avatar || names.has(name)) {
        name = '电脑' + (avatar + 1)
        while (names.has(name)) name += '号'
      }
      return { avatar, human: !!dealt[avatar], name: m?.socket ? m.name : name }
    })
    // A disconnected human keeps their own ledger while a bot plays in this seat.
    const balances = before?.players.map((p, i) => {
      const member = this.members[i]
      const previous = { stack: p.stack, bank: p.bank ?? 0 }
      if (member && this.owns(i)) member.chips = previous
      if (dealt[i]) return member?.chips
      return this.dealt[i] === null ? previous : undefined
    })
    const stacks = balances?.map((b) => b?.stack ?? this.cfg.buyIn)
    const deck = shuffled(() => randomInt(2 ** 32) / 2 ** 32)
    const reads =
      this.hand &&
      remember(
        this.hand,
        dealt.map((key, i) => key === this.dealt[i]),
      )
    this.hand = start(
      { blind: this.cfg.blind, buyIn: this.cfg.buyIn, seats },
      hand + 1,
      before ? (before.dealer + 1) % seats.length : 0,
      stacks,
      deck,
      balances?.map((b) => b?.bank ?? 0),
    )
    this.hand.reads = reads
    this.dealt = dealt
    this.resetClock()
  }
  voice(id: string, request: VoiceRequest): VoiceEvent {
    const seat = this.seatFor(id)
    if (!this.hand || seat < 0 || !this.active(seat)) throw Error('入座后才能发送语音')
    if (request?.hand !== this.hand.no || !isPhrase(request.id)) throw Error('无效的牌桌语音')
    const member = this.members[seat]!
    const now = Date.now()
    if (now < member.nextVoice) throw Error('说慢一点，稍后再发')
    member.nextVoice = now + voiceCooldown
    return { seat, id: request.id, hand: this.hand.no }
  }
  act(id: string, hand: number, turn: number, action: Action) {
    if (!this.hand || this.hand.no !== hand || this.hand.frames.length !== turn)
      throw Error('牌局已更新，请重新操作')
    const s = current(this.hand)
    if (s.actor < 0 || this.seatFor(id) !== s.actor || !this.active(s.actor)) throw Error('还没轮到你')
    if (Date.now() >= this.deadline) throw Error('本轮行动已超时')
    if (!action || !['call', 'check', 'fold', 'raise'].includes(action.type)) throw Error('无效操作')
    const clean: Action = action.type === 'raise' ? { type: 'raise', to: action.to } : { type: action.type }
    this.hand = record(this.hand, clean)
    this.resetClock()
  }
  private resetClock() {
    const s = current(this.hand!)
    this.deadline =
      s.actor < 0 ? 0 : Date.now() + (s.players[s.actor].human ? this.timing.turn : this.timing.ai)
  }
  private expires() {
    if (!this.hand || !this.deadline) return 0
    const s = current(this.hand),
      i = s.actor
    if (!s.players[i].human || this.active(i)) return this.deadline
    if (!this.owns(i)) return 1
    return Math.min(this.deadline, this.members[i]!.offlineSince + this.timing.grace)
  }
  // One alarm per room. Joining, reloading or sending stale commands cannot reset the turn clock.
  sync() {
    this.close()
    const now = Date.now()
    const alarms: number[] = []
    this.members.forEach((m, i) => {
      if (!m || m.socket) return
      const release = m.offlineSince + this.timing.retention
      if (now >= release) this.members[i] = null
      else alarms.push(release)
    })
    if (!this.members.some(Boolean)) {
      this.destroy()
      return
    }
    const owner = this.members[this.host]
    const online = this.members.findIndex((m) => m?.socket)
    if (!owner?.socket && online >= 0) {
      const transfer = owner ? owner.offlineSince + this.timing.grace : 0
      if (transfer <= now) this.host = online
      else alarms.push(transfer)
    }
    if (this.hand && online >= 0) {
      const expires = this.expires()
      if (expires && expires <= now) {
        const s = current(this.hand),
          p = s.players[s.actor]
        const action: Action = p.human
          ? { type: legal(s).check ? 'check' : 'fold' }
          : decide(observe(this.hand), p.avatar)
        this.hand = record(this.hand, action)
        if (p.human) this.hand.frames.at(-1)!.text += '（托管）'
        this.resetClock()
      }
      const next = this.expires()
      if (next) alarms.push(next)
    }
    if (alarms.length)
      this.alarm = setTimeout(() => this.sync(), Math.max(1, Math.min(...alarms) - Date.now()))
    this.update()
  }
  view(me: number, inviteUrls: string[]): RoomView {
    const h = this.hand
    return {
      code: this.code,
      inviteUrls: this.access
        ? [this.access.origin + '/?room=' + this.code + '#invite=' + this.access.invite]
        : inviteUrls,
      internet: !!this.access,
      pin: this.host === me ? this.access?.pin : undefined,
      options: this.cfg,
      me,
      host: this.host,
      now: Date.now(),
      members: this.members.map((m, i) =>
        m ? { name: m.name, connected: !!m.socket, playing: this.owns(i) } : null,
      ),
      round: h
        ? {
            no: h.no,
            turn: h.frames.length,
            expires: this.expires(),
            table: project(current(h), this.owns(me) ? me : -1),
            log: h.frames.map((f, i) => ({
              street: h.frames[Math.max(0, i - 1)].state.street,
              text: f.text,
              board: f.state.board,
            })),
          }
        : null,
    }
  }
}
