import { inviteQr } from './qr'
import { bankTable, btn, card, esc, icon, portrait } from '../ui/parts'
import { fmt, signed } from '../game/session'
import { maxSeats, net, pot, streets } from '../core/engine'
import type { RoomView, Round } from './protocol'

const head = (title: string, ico: string, close = true) =>
  `<div class="dialog-head">${icon(ico)}<h2>${title}</h2>${close ? btn('dismiss', '', 'X', '', '关闭') : ''}</div>`
const message = '<p class="lan-msg" role="status"></p>'

type Network = { directClient: boolean; internet: boolean; hosted?: string; server: string; invited: boolean }
export function portal(
  join: boolean,
  code: string,
  name: string,
  { internet, hosted, server, invited, directClient }: Network,
) {
  if (location.protocol === 'file:')
    return (
      head('局域网联机', 'Wifi') +
      '<div class="dialog-body"><p>离线文件只能单机或同屏游玩。请连接房主的 Wi-Fi，扫描房间二维码。自己开房时，请在 Mac 项目目录运行 pnpm start，并从终端显示的地址打开游戏。</p></div>'
    )
  if (internet && !hosted && !directClient)
    return (
      head('互联网联机', 'Globe') +
      `<div class="dialog-body">
    <div class="lan-tabs mode">${btn('lanMode', '局域网', 'Wifi')}${btn('netMode', '互联网', 'Globe', 'selected')}</div>
    <form class="lan-form" autocomplete="off"><label>云端牌桌地址<input name="server" type="url" required placeholder="https://poker.example.com" value="${esc(server)}"></label>
    <p>输入云服务器的 HTTPS 地址后打开互联网大厅，也可以直接扫描朋友发来的房间码。</p>${message}<button type="submit" class="goldBtn wide">打开互联网大厅${icon('ChevronRight')}</button></form></div>`
    )
  return (
    head(hosted ? '互联网联机' : '联机游戏', internet ? 'Globe' : 'Wifi') +
    `<div class="dialog-body">
    ${hosted ? '' : `<div class="lan-tabs mode">${btn('lanMode', '局域网', 'Wifi', internet ? '' : 'selected')}${btn('netMode', '互联网', 'Globe', internet ? 'selected' : '')}</div>`}
    <div class="lan-tabs">${btn('hostTab', '创建房间', 'Plus', join ? '' : 'selected')}${btn('guestTab', '加入房间', 'UsersRound', join ? 'selected' : '')}</div>
    <form class="lan-form" autocomplete="off">
      ${internet && !hosted ? `<label>互联网服务地址<input name="server" aria-label="互联网服务地址" type="url" required placeholder="https://poker.example.com" value="${esc(server)}"></label>` : ''}
      <label>你的昵称<input name="nick" aria-label="你的昵称" placeholder="输入昵称" required maxlength="8" value="${esc(name)}"></label>
      ${
        join
          ? `<label>房间号<input name="code" aria-label="房间号" placeholder="6 位数字" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required ${invited ? 'readonly' : ''} value="${esc(code)}"></label>`
          : `<div class="options"><label>牌桌人数<select name="size">${Array.from(
              { length: maxSeats - 1 },
              (_, i) => i + 2,
            )
              .map((n) => `<option value="${n}" ${n === maxSeats ? 'selected' : ''}>${n} 人</option>`)
              .join('')}</select></label>
      <label>大小盲注<select name="blind">${[20, 50, 100, 200].map((n) => `<option value="${n}" ${n === 100 ? 'selected' : ''}>${n / 2} / ${n}</option>`).join('')}</select></label>
      <label>初始筹码<select name="buyIn">${[5000, 10000, 20000, 50000].map((n) => `<option value="${n}" ${n === 10000 ? 'selected' : ''}>${fmt(n)}</option>`).join('')}</select></label></div>`
      }
      ${internet && !(join && invited) ? `<label>房间密码<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" ${join ? 'required' : ''} placeholder="${join ? '4 至 8 位数字' : '留空自动生成 6 位数字'}"></label>` : ''}
      ${internet && !join && hosted !== 'open' ? `<label>开房密钥<input type="password" name="hostKey" maxlength="128" ${hosted ? 'required' : ''} placeholder="${hosted ? '由服务器管理员提供' : '服务器未设置时留空'}"></label>` : ''}
      <p>${internet ? (join && invited ? '使用邀请链接，无需密码。' : server.startsWith('http://') ? '当前为本机测试，仅这台电脑可加入。' : '朋友可跨网络加入同一服务器。') : '请和房主连接同一 Wi-Fi。'}${join ? '已开局时，下一手入座。' : '发牌时空位由电脑补齐。输光后补码记账，无需偿还。'}</p>
      ${message}<button type="submit" class="goldBtn wide">${join ? '加入房间' : '创建房间'}${icon('ChevronRight')}</button>
    </form>
  </div>`
  )
}

export function lobby(r: RoomView, url: string) {
  const host = r.host === r.me,
    round = r.round
  const count = r.members.filter((m) => m?.connected).length
  const players = r.members
    .map(
      (p, i) => `<div class="lan-seat ${p ? '' : 'vacancy'}">${portrait(i)}
    <b>${p ? esc(p.name) : '等待加入'}${p && i === r.me ? ' <em>你</em>' : ''}</b>
    ${i === r.host ? icon('Crown') : ''}
    <small>${p ? (p.connected ? (round && !p.playing ? '下一手入座' : i === r.host ? '房主' : '在线') : '掉线保留') : 'AI 补位'}</small>
  </div>`,
    )
    .join('')
  return (
    head('房间 ' + r.code, r.internet ? 'Globe' : 'Wifi', !!round) +
    `<div class="dialog-body">
    <div class="lan-grid">
      <div class="invite">
        ${url ? inviteQr(url) : icon('Wifi')}
        <b>${r.internet ? (new URL(url).protocol === 'http:' ? '本机测试 · 仅限本机' : '扫码或复制链接加入') : url ? '同一 Wi-Fi 扫码加入' : '未检测到局域网地址'}</b>
        ${r.pin ? `<small>房间密码　<strong>${esc(r.pin)}</strong></small>` : ''}
        ${url ? `<div class="invite-link"><input readonly aria-label="邀请链接" value="${esc(url)}">${btn('copy', '', 'Copy', 'light', '复制邀请链接')}</div>` : '<small>请用房主的局域网地址打开游戏，输入房间号。</small>'}
        ${r.inviteUrls.length > 1 ? `<select aria-label="局域网地址" id="nic">${r.inviteUrls.map((addr) => `<option value="${esc(addr)}" ${addr === url ? 'selected' : ''}>${new URL(addr).host}</option>`).join('')}</select>` : ''}
      </div>
      <div class="lan-roster"><p>${count} 人在线 · ${r.options.size} 人桌 · 盲注 ${r.options.blind / 2} / ${r.options.blind}</p>${players}</div>
    </div>
    ${message}
    <div class="lan-bottom">${btn('quit', '离开房间', 'LogOut', 'light')}
      ${round ? btn('dismiss', '返回牌桌', 'ChevronRight', 'goldBtn') : host ? btn('deal', '开始游戏', 'Play', 'goldBtn') : '<b>等待房主发牌…</b>'}
    </div></div>`
  )
}
export function records(h: Round) {
  return (
    head('第 ' + h.no + ' 手 · 操作记录', 'List') +
    '<div class="dialog-body">' +
    bankTable(h.table) +
    h.log
      .map(
        (f, i) =>
          `<div class="event"><em>${i + 1}</em><span>${esc(f.text)}</span><small>${streets[f.street]}</small></div>${f.board.length !== (h.log[i - 1]?.board.length || 0) ? '<div class="tiny">' + f.board.map((c) => card(c)).join('') + '</div>' : ''}`,
      )
      .join('') +
    '</div>'
  )
}
export function winners(h: Round) {
  return [...new Set(h.table.awards.filter((a) => !a.refund).flatMap((a) => a.winners))]
    .map((i) => esc(h.table.players[i].name))
    .join('、')
}
export function awards(h: Round) {
  const s = h.table
  return (
    head('第 ' + h.no + ' 手 · 结算详情', 'Trophy') +
    `<div class="dialog-body">
  <h3>${winners(h)} 获胜 · 底池 ${fmt(pot(s))}</h3>
  ${s.awards.map((a, i) => `<p>${a.refund ? '退回' : i ? '边池 ' + i : '主池'} · ${a.winners.map((id, j) => esc(s.players[id].name) + ' ' + fmt(a.shares[j])).join('、')} · ${a.hand}</p>`).join('')}
  ${s.players.map((p, i) => `<div class="event"><span>${esc(p.name)}</span><span class="tiny">${p.cards.length ? p.cards.map((c) => card(c)).join('') : p.folded ? '弃牌' : '未亮牌'}</span><b>${signed(net(s, i))}</b></div>`).join('')}${bankTable(s)}</div>`
  )
}
export function note(title: string, txt: string, button: string, op: string) {
  return (
    head(title, 'Wifi', false) +
    `<div class="dialog-body"><p>${esc(txt)}</p><div class="lan-bottom">${btn('cancel', '取消', '', 'light')}${btn(op, button, 'ChevronRight', 'goldBtn')}</div>${message}</div>`
  )
}
