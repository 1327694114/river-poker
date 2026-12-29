import { io, type Socket } from 'socket.io-client'
import { legal, net, type TableView } from '../core/engine'
import { signed } from '../game/session'
import { controls, preset, setSize } from '../ui/controls'
import { board, btn, esc, icon, info, seats } from '../ui/parts'
import { animate } from '../animation/effects'
import { play } from '../audio/fx'
import type { TableVoice } from '../ui/voice'
import type { Phrase } from '../game/voice'
import { socketPath, type Command, type RoomView, type Ticket, type ToHost, type ToPlayer } from './protocol'
import { portal, lobby, records, awards, note, winners } from './panels'

const key = 'river.lan.seat'
const hosted = document.querySelector<HTMLMetaElement>('meta[name=river-internet]')?.content
const directClient = /^http:\/\/(localhost|127\.0\.0\.1):(4173|5173)$/.test(location.origin)
const loopback = ['localhost', '127.0.0.1', '[::1]']
function endpoint(value: string) {
  try {
    const u = new URL(value)
    if (
      u.href === u.origin + '/' &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && loopback.includes(u.hostname)))
    )
      return u.origin
  } catch {}
  return ''
}
const selector = (q: string) => document.querySelector<HTMLElement>(q)!
type Hooks = {
  voice: TableVoice
  pause: () => void
  back: () => void
  sound: () => boolean
  toggle: () => void
  motion: () => boolean
  notify: (text: string) => void
}
type Page = 'create' | 'join' | 'room' | 'confirm' | 'log' | 'result' | 'connect' | 'table'
export class Lan {
  active = false
  private screen: Page = 'create'
  private modal = document.createElement('dialog')
  private socket?: Socket<ToPlayer, ToHost>
  private view?: RoomView
  private ticket?: Ticket
  private internet = !!hosted
  private server = hosted
    ? location.origin
    : loopback.includes(location.hostname)
      ? 'http://127.0.0.1:4180'
      : ''
  private invite?: string
  private code = ''
  private nick = ''
  private url = ''
  private busy = false
  private interval = 0
  private clock = 0
  private generation = 0
  constructor(private hooks: Hooks) {
    this.modal.id = 'network'
    document.body.append(this.modal)
    this.modal.oncancel = (e) => {
      e.preventDefault()
      this.dismiss()
    }
    this.modal.addEventListener('submit', (event) => {
      event.preventDefault()
      const form = new FormData(event.target as HTMLFormElement)
      if (this.internet && !hosted) {
        this.server = endpoint(String(form.get('server')))
        if (!this.server) return this.error('请输入 HTTPS 服务根地址，本机可用 http://127.0.0.1:4180')
      }
      if (this.internet && !hosted && !directClient) {
        if (!this.server.startsWith('https:')) return this.error('请使用云端 HTTPS 地址')
        location.assign(this.server)
        return
      }
      this.nick = String(form.get('nick')).trim()
      if (!this.nick) return this.error('请输入昵称')
      const pin = this.internet && form.get('pin') ? String(form.get('pin')) : undefined
      if (this.screen === 'create') {
        this.enter({
          op: 'create',
          pin,
          hostKey: form.get('hostKey') ? String(form.get('hostKey')) : undefined,
          name: this.nick,
          options: {
            size: Number(form.get('size')),
            blind: Number(form.get('blind')),
            buyIn: Number(form.get('buyIn')),
          },
        })
      } else {
        this.code = String(form.get('code'))
        this.enter({ op: 'join', code: this.code, name: this.nick, pin, invite: this.invite })
      }
    })
    this.modal.addEventListener('change', (e) => {
      const t = e.target as HTMLSelectElement
      if (t.id === 'nic') {
        this.url = t.value
        this.panel('room')
      }
    })
  }
  init() {
    if (location.protocol === 'file:') return
    const code = new URLSearchParams(location.search).get('room') || ''
    const token = new URLSearchParams(location.hash.slice(1)).get('invite')
    if (hosted && /^\d{6}$/.test(code) && token && /^[\w-]{24}$/.test(token)) this.invite = token
    try {
      if (!hosted) this.server = endpoint(localStorage.getItem('river.internet.url') || '') || this.server
      const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
      const target = saved?.internet ? this.server : location.origin
      if (
        saved?.secret &&
        (!code || code === saved.code) &&
        (!hosted || saved.internet) &&
        target &&
        (saved.endpoint ?? location.origin) === target
      ) {
        this.internet = !!saved.internet
        this.ticket = { code: saved.code, secret: saved.secret }
      }
      this.nick = localStorage.getItem('river.nickname') || ''
    } catch {}
    if (this.ticket) {
      this.launch(this.ticket.code)
      this.panel('connect')
      this.enter({ op: 'resume', ticket: this.ticket })
    } else if (/^\d{6}$/.test(code)) this.launch(code)
  }
  launch(code = '') {
    this.active = true
    this.hooks.pause()
    this.code = code
    this.panel(code ? 'join' : 'create')
  }
  private store(ticket?: Ticket) {
    this.ticket = ticket
    try {
      if (ticket) {
        const target = this.internet ? this.server : location.origin
        sessionStorage.setItem(key, JSON.stringify({ ...ticket, internet: this.internet, endpoint: target }))
        if (this.internet && !hosted) localStorage.setItem('river.internet.url', target)
        localStorage.setItem('river.nickname', this.nick)
      } else sessionStorage.removeItem(key)
    } catch {}
    if (location.protocol !== 'file:') {
      const u = new URL(location.href)
      this.invite = undefined
      if (u.hash.startsWith('#invite=')) u.hash = ''
      if (ticket) u.searchParams.set('room', ticket.code)
      else u.searchParams.delete('room')
      window.history.replaceState(null, '', u)
    }
  }
  private stop() {
    this.hooks.voice.reset()
    this.generation++
    this.socket?.disconnect()
    this.socket = undefined
    this.busy = false
    clearInterval(this.interval)
  }
  private exit() {
    this.stop()
    this.store()
    this.view = undefined
    this.url = ''
    this.active = false
    this.modal.close()
    document.body.classList.remove('online')
    this.hooks.back()
  }
  private dismiss() {
    if (this.screen === 'connect') return this.exit()
    if (!this.view) return this.exit()
    if (this.screen === 'confirm' || !this.view.round) {
      this.panel(this.screen === 'confirm' ? 'room' : 'confirm')
    } else this.panel('table')
  }
  private error(text: string) {
    const msg = this.modal.querySelector('.lan-msg')
    if (this.modal.open && msg) msg.textContent = text
    else this.hooks.notify(text)
  }
  private panel(screen: Page) {
    this.screen = screen
    this.modal.classList.toggle('large', screen === 'room')
    if (screen === 'table') {
      this.modal.close()
      return
    }
    const r = this.view
    switch (screen) {
      case 'create':
      case 'join':
        this.modal.innerHTML = portal(screen === 'join', this.code, this.nick, {
          internet: this.internet,
          hosted,
          directClient,
          server: this.server,
          invited: !!this.invite,
        })
        break
      case 'connect':
        this.modal.innerHTML = note(
          '重新连接',
          this.internet
            ? '正在恢复你的座位，请检查网络连接。'
            : '正在恢复你的座位。请确认仍连接房主的 Wi-Fi。',
          '返回单机',
          'abandon',
        )
        this.modal.querySelector('[data-do=cancel]')?.remove()
        break
      case 'room':
        this.modal.innerHTML = lobby(r!, this.url)
        break
      case 'result':
        this.modal.innerHTML = awards(r!.round!)
        break
      case 'log':
        this.modal.innerHTML = records(r!.round!)
        break
      case 'confirm':
        this.modal.innerHTML = note(
          '离开房间',
          '退出后会释放座位，重新加入需等下一手。房主离开将自动移交权限。',
          '确认离开',
          'leave',
        )
        break
    }
    if (!this.modal.open) this.modal.showModal()
  }
  private enter(join: Command) {
    if (this.busy) return
    this.stop()
    this.busy = true
    const current = this.generation
    const socket = (this.socket = io(this.internet ? this.server : location.origin, {
      auth: { mode: this.internet ? 'internet' : 'lan' },
      path: socketPath,
      transports: ['websocket'],
      forceNew: true,
      timeout: 4000,
      reconnectionDelayMax: 2000,
    }))
    const fail = (reason: string) => {
      if (current !== this.generation) return
      this.stop()
      if (this.ticket) this.store()
      if (join.op === 'join' && reason.includes('邀请已失效')) this.invite = undefined
      this.view = undefined
      this.panel(join.op === 'create' ? 'create' : 'join')
      this.error(reason)
    }
    this.error('正在连接牌桌…')
    socket.on('connect_error', (err) => {
      if (!socket.active) return fail(err.message)
      if (!this.ticket)
        fail(
          this.internet
            ? '无法连接互联网牌桌，请检查服务地址和网络。'
            : '无法连接房间服务，请确认房主已启动游戏。',
        )
    })
    socket.on('connect', async () => {
      const command: Command = this.ticket ? { op: 'resume', ticket: this.ticket } : join
      try {
        const reply = await socket.timeout(5000).emitWithAck('command', command)
        if (current !== this.generation) return
        if (!reply.ok) return fail(reply.error)
        if (reply.ticket) this.store(reply.ticket)
        this.busy = false
      } catch {
        if (socket.connected) fail('连接超时，请重新加入')
      }
    })
    socket.on('room', (room) => {
      if (current === this.generation) this.receive(room)
    })
    socket.on('voice', ({ seat, hand, id }) => {
      if (current === this.generation && hand === this.view?.round?.no) this.hooks.voice.receive(seat, id)
    })
    socket.on('disconnect', () => {
      if (current !== this.generation) return
      this.hooks.voice.reset()
      if (!socket.active || !this.ticket) return fail('连接中断，请重试')
      this.busy = false
      this.panel('connect')
    })
    socket.on('replaced', () => fail('这个座位已在另一个页面恢复'))
    this.interval = window.setInterval(() => this.tick(), 300)
  }
  // Voice has its own acknowledgement, never lock out a bet while it is in flight.
  async speak(id: Phrase) {
    const socket = this.socket,
      hand = this.view?.round?.no
    if (!socket?.connected || !hand) return this.error('连接中断，语音未发送')
    try {
      const result = await socket.timeout(2500).emitWithAck('voice', { id, hand })
      if (!result.ok && socket === this.socket) this.error(result.error)
    } catch {
      if (socket === this.socket) this.error('语音发送超时，请检查房间连接或更新房主版本')
    }
  }
  private async send(cmd: Command) {
    if (this.busy || !this.socket?.connected) return
    const generation = this.generation
    this.busy = true
    try {
      const result = await this.socket.timeout(5000).emitWithAck('command', cmd)
      if (this.generation !== generation) return
      if (!result.ok) this.error(result.error)
      else if (cmd.op === 'leave') this.exit()
    } catch {
      if (generation === this.generation && this.socket?.connected && this.ticket) {
        this.panel('connect')
        this.busy = false
        this.enter({ op: 'resume', ticket: this.ticket })
      }
    } finally {
      if (this.generation === generation) this.busy = false
    }
  }
  private tick() {
    const clock = document.querySelector('#turn-clock')
    if (clock) clock.textContent = Math.max(0, Math.ceil((this.clock - Date.now()) / 1000)) + 's'
  }
  private receive(r: RoomView) {
    const prev = this.view?.round
    this.view = r
    const h = r.round
    document.body.classList.add('online')
    if (!r.inviteUrls.includes(this.url))
      this.url = r.inviteUrls.find((s) => new URL(s).hostname === location.hostname) || r.inviteUrls[0] || ''
    if (!h) {
      if (this.screen !== 'confirm') this.panel('room')
      return
    }
    const newHand = prev?.no !== h.no
    const changed = newHand || prev?.turn !== h.turn
    this.clock = Date.now() + h.expires - r.now
    this.draw(changed)
    if (this.screen !== 'confirm' && (newHand || this.screen === 'connect' || (changed && this.mine())))
      this.panel('table')
    else if (this.screen === 'room' || this.screen === 'log') this.panel(this.screen)
    if (changed) {
      if (this.hooks.motion()) animate(newHand ? undefined : prev?.table, h.table)
      if (this.hooks.sound()) play(newHand ? 'card' : this.mine() ? 'knock' : 'chip')
    }
  }
  private mine() {
    const r = this.view!
    return !!r.members[r.me]?.playing && r.round?.table.actor === r.me
  }
  private draw(changed = false) {
    const r = this.view!,
      h = r.round!,
      s = h.table,
      owner = r.host === r.me
    const playing = r.members[r.me]?.playing
    const name = esc(r.members[r.me]!.name)
    const app = selector('#app')
    app.inert = false
    selector('.handover').hidden = true
    selector('header').innerHTML =
      `<div class="brand"><img src="./spade.svg" alt="">RIVER<span>POKER</span></div>
      <div class="blinds"><span>盲注</span> ${s.blind / 2} / ${s.blind}</div>
      <nav>${btn('room', '房间 ' + r.code, r.internet ? 'Globe' : 'Wifi', 'nav-btn lan-btn', '房间 ' + r.code)}
      ${btn('room', '', 'QrCode', 'iconbtn', '邀请玩家')}
      ${btn('lanSound', '', this.hooks.sound() ? 'Volume2' : 'VolumeX', 'iconbtn', '游戏音效')}
      ${btn('quit', '', 'LogOut', 'iconbtn', '离开房间')}</nav>`
    selector('#board').innerHTML = board(s)
    selector('#seats').innerHTML = seats(s, r.me, false, !playing)
    selector('#meta').innerHTML = info(s, h.no, false)
    this.hooks.voice.table(r.code + ':' + h.no, playing ? r.me : -1)
    if (s.actor >= 0 && s.players[s.actor].human) {
      const tag = selector('[data-seat="' + s.actor + '"] .portrait')
      tag.insertAdjacentHTML('beforeend', '<small id="turn-clock"></small>')
      this.tick()
    }
    const tail = selector('footer')
    if (s.street === 4) {
      tail.innerHTML = `<div class="results">${icon('Trophy')}<div><b>${winners(h)} 获胜</b><small>${playing ? '本手盈亏 ' + signed(net(s, r.me)) : '下一手入座'}</small></div>
        ${btn('detail', '结算详情', 'List', 'light')}${owner ? btn('deal', '下一手', 'ChevronRight', 'goldBtn') : '<span>等待房主发牌</span>'}</div>`
    } else if (this.mine()) {
      if (changed || !tail.querySelector('.actions')) tail.innerHTML = controls(s)
    } else {
      const p = s.players[s.actor],
        member = r.members[s.actor]
      const status = !p.human
        ? '电脑思考中'
        : member?.playing && member.connected
          ? '正在行动'
          : '已掉线，等待重连'
      tail.innerHTML = `<div class="thinking"><span>${playing ? '' : name + ' 将于下一手入座 · '}<b>${esc(p.name)}</b> ${status}</span>${btn('room', '邀请玩家', 'QrCode', 'light')}</div>`
    }
  }
  click(button: HTMLButtonElement) {
    const [op, index] = button.dataset.do!.split('-')
    switch (op) {
      case 'dismiss':
        return this.dismiss()
      case 'lanMode':
      case 'netMode':
      case 'hostTab':
      case 'guestTab':
        if (this.busy) return
        this.nick = this.modal.querySelector<HTMLInputElement>('[name=nick]')?.value ?? this.nick
        this.server = this.modal.querySelector<HTMLInputElement>('[name=server]')?.value ?? this.server
        if (op === 'lanMode' || op === 'netMode') {
          this.internet = !!hosted || op === 'netMode'
          this.panel(this.screen)
        } else this.panel(op === 'guestTab' ? 'join' : 'create')
        return
      case 'room':
      case 'cancel':
        return this.panel('room')
      case 'copy':
        return void this.copy()
      case 'quit':
        return this.panel('confirm')
      case 'leave':
        return void this.send({ op: 'leave' })
      case 'abandon':
        return this.exit()
      case 'deal':
        return void this.send({ op: 'deal', hand: this.view!.round?.no ?? 0 })
      case 'log':
        return this.panel('log')
      case 'detail':
        return this.panel('result')
      case 'lanSound':
        this.hooks.toggle()
        this.draw()
        return
    }
    if (!this.view?.round || !this.mine()) return
    const h = this.view.round,
      s = h.table
    const amount = Number(document.querySelector<HTMLInputElement>('.slider [type=range]')!.value)
    if (op === 'size') {
      setSize(s, preset(s, Number(index)))
      button.classList.add('chosen')
    }
    if (op === 'less' || op === 'more') setSize(s, amount + ((op === 'less' ? -1 : 1) * s.blind) / 2)
    if (['fold', 'call', 'raise'].includes(op)) {
      void this.send({
        op: 'act',
        hand: h.no,
        turn: h.turn,
        action:
          op === 'raise'
            ? { type: 'raise', to: amount }
            : { type: op === 'fold' ? 'fold' : legal(s).check ? 'check' : 'call' },
      })
    }
  }
  table(): TableView | undefined {
    return this.view?.round?.table
  }
  private async copy() {
    const field = this.modal.querySelector<HTMLInputElement>('.invite-link input')!
    try {
      await navigator.clipboard.writeText(this.url)
    } catch {
      field.focus()
      field.select()
      if (!document.execCommand('copy')) return this.error('请长按选中的链接复制')
    }
    this.error('邀请链接已复制')
  }
}
