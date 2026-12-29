import type { Server as HttpServer } from 'node:http'
import { Server as HttpsServer } from 'node:https'
import { randomInt, randomBytes } from 'node:crypto'
import { Server } from 'socket.io'
import { socketPath, type ToPlayer, type ToHost } from '../src/lan/protocol'
import { Room, validName, options, type Timing } from './rooms'
import { addressOf, Limits, type Internet } from './internet'
import { lanAddresses } from './network'

export function attachRooms(http: HttpServer | HttpsServer, timing?: Timing, internet?: Internet) {
  const limits = new Limits()
  const live = new Map<string, number>()
  const protocol = http instanceof HttpsServer ? 'https://' : 'http://'
  const io = new Server<ToHost, ToPlayer>(http, {
    path: socketPath,
    serveClient: false,
    transports: ['websocket'],
    destroyUpgrade: false,
    maxHttpBufferSize: 4096,
    pingInterval: 10000,
    pingTimeout: 10000,
    allowRequest(req, cb) {
      const origin = req.headers.origin
      if (internet) {
        const ip = addressOf(req, internet)
        const allowed =
          origin === internet.origin ||
          (internet.origin === 'http://127.0.0.1:4180' && origin === 'http://localhost:4180') ||
          (!!origin && /^http:\/\/(localhost|127\.0\.0\.1):(4173|5173)$/.test(origin))
        return cb(
          null,
          allowed &&
            limits.take('connect:' + ip, 100) &&
            (live.get(ip) ?? 0) < 32 &&
            io.engine.clientsCount < 500,
        )
      }
      cb(null, !origin || origin === 'http://' + req.headers.host || origin === 'https://' + req.headers.host)
    },
  })
  const rooms = new Map<string, Room>()
  const addresses = internet ? [] : lanAddresses()
  io.use((socket, next) => {
    if ((socket.handshake.auth?.mode === 'internet') !== !!internet)
      return next(new Error('服务地址与联机模式不匹配'))
    next()
  })
  function inviteUrls(r: Room) {
    const address = http.address()
    return addresses.map(
      (ip) =>
        protocol +
        ip +
        ':' +
        (typeof address === 'object' && address ? address.port : 5173) +
        '/?room=' +
        r.code,
    )
  }
  function broadcast(r: Room) {
    const urls = inviteUrls(r)
    r.members.forEach((m, i) => {
      if (m?.socket) io.sockets.sockets.get(m.socket)?.emit('room', r.view(i, urls))
    })
  }
  function create(cfg: ReturnType<typeof options>, pin?: string) {
    if (internet && pin !== undefined && (typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)))
      throw Error('请输入 4 至 8 位数字房间密码')
    if (rooms.size >= 50) throw Error('房间数量已达上限')
    let code: string
    do {
      code = String(randomInt(100000, 1000000))
    } while (rooms.has(code))
    const r: Room = new Room(
      code,
      cfg,
      () => broadcast(r),
      () => rooms.delete(code),
      timing,
      internet
        ? {
            origin: internet.origin,
            pin: pin ?? String(randomInt(100000, 1000000)),
            invite: randomBytes(18).toString('base64url'),
          }
        : undefined,
    )
    rooms.set(code, r)
    return r
  }
  io.on('connection', (socket) => {
    let room: Room | undefined
    const id = socket.id
    const ip = internet ? addressOf(socket.request, internet) : ''
    if (internet) {
      live.set(ip, (live.get(ip) ?? 0) + 1)
      socket.once('disconnect', () => {
        const count = (live.get(ip) ?? 1) - 1
        if (count) live.set(ip, count)
        else live.delete(ip)
      })
      const messages = new Limits()
      socket.use((_, next) => {
        if (!messages.take('events', 30, 1000)) socket.disconnect(true)
        else next()
      })
    }
    // Transient room chat never advances a hand or restarts its timer.
    socket.on('voice', (request, reply) => {
      if (typeof reply !== 'function') return
      try {
        if (!room) throw Error('请先加入房间')
        const event = room.voice(id, request)
        for (const m of room.members) {
          if (m?.socket) io.sockets.sockets.get(m.socket)?.emit('voice', event)
        }
        reply({ ok: true })
      } catch (err) {
        reply({ ok: false, error: err instanceof Error ? err.message : '语音发送失败' })
      }
    })
    socket.on('command', (msg, reply) => {
      if (typeof reply !== 'function') return
      try {
        if (!msg || typeof msg !== 'object') throw Error('请求无效')
        if (msg.op === 'create' || msg.op === 'join' || msg.op === 'resume') {
          if (room) throw Error('已在房间中')
          if (internet && !limits.take('enter:' + ip, 60)) throw Error('操作频繁，请稍后重试')
          if (msg.op === 'resume') {
            const r = rooms.get(msg.ticket?.code)
            if (!r) throw Error('房间已关闭，请重新开房')
            const previous = r.reconnect(id, msg.ticket.secret)
            room = r
            if (previous && previous !== id) {
              const stale = io.sockets.sockets.get(previous)
              stale?.emit('replaced')
              stale?.disconnect()
            }
            reply({ ok: true })
          } else {
            const name = validName(msg.name)
            if (internet && msg.op === 'create') {
              if (!limits.take('create:' + ip, 12)) throw Error('开房频繁，请稍后重试')
              if (internet.hostKey && msg.hostKey !== internet.hostKey) throw Error('开房密钥错误')
            }
            const r = msg.op === 'create' ? create(options(msg.options), msg.pin) : rooms.get(msg.code)
            if (internet && msg.op === 'join' && !r?.accepts(msg.pin, msg.invite))
              throw Error('房号或密码错误，或邀请已失效')
            if (!r) throw Error('找不到该房间，请检查房间号和 Wi-Fi')
            const ticket = r.add(id, name)
            room = r
            reply({ ok: true, ticket })
          }
          room.sync()
          return
        }
        if (!room || room.seatFor(id) < 0) throw Error('请先加入房间')
        switch (msg.op) {
          case 'leave':
            room.disconnect(id, true)
            room = undefined
            reply({ ok: true })
            return
          case 'act':
            room.act(id, msg.hand, msg.turn, msg.action)
            break
          case 'deal':
            room.deal(id, msg.hand)
            break
          default:
            throw Error('请求无效')
        }
        reply({ ok: true })
        room.sync()
      } catch (err) {
        reply({ ok: false, error: err instanceof Error ? err.message : '操作失败' })
        if (room && room.seatFor(id) >= 0) socket.emit('room', room.view(room.seatFor(id), inviteUrls(room)))
      }
    })
    socket.on('disconnect', () => room?.disconnect(id, false))
  })
  function cleanup() {
    rooms.forEach((r) => r.close())
    rooms.clear()
  }
  http.once('close', cleanup)
  return { io, rooms, cleanup }
}
