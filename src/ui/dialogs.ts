import { bankTable, btn, esc, icon, portrait, card } from './parts'
import { installPanel } from './install'
import { current, fmt, signed, summary, type Session } from '../game/session'
import { maxSeats, net, pot, streets, type Config } from '../core/engine'
import { profiles } from '../ai/strategy'

export function panel(title: string, contents: string, glyph: string) {
  return `<div class="dialog-head">${icon(glyph)}<h2>${title}</h2>${btn('close', '', 'X', '', '关闭')}</div><div class="dialog-body">${contents}</div>`
}
export function setup(draft: Config) {
  const count = draft.seats.filter((p) => p.human).length
  return panel(
    '牌桌与玩家',
    `<p>同一设备轮流操作。把电脑切换为真人，即可添加玩家。</p>
  <div class="roster">${draft.seats
    .map(
      (p, i) => `<div class="roster-row">${portrait(p.avatar)}
    <input aria-label="座位 ${i + 1} 昵称" maxlength="8" value="${esc(p.name)}">
    <small>${p.human ? '本地玩家' : profiles[p.avatar].label}</small>
    ${i === 0 ? '<b>真人</b>' : btn('swap-' + i, p.human ? '真人' : '电脑', p.human ? 'UsersRound' : 'UserRoundPlus', p.human ? 'is-human' : 'light')}
    ${i >= 2 ? btn('remove-' + i, '', 'Minus', '', '移除座位') : '<i></i>'}
  </div>`,
    )
    .join('')}</div>
  ${draft.seats.length < maxSeats ? btn('add', '添加真人座位', 'Plus', 'light') : ''}
  <div class="formrow"><label>大小盲注<select id="blind">${[20, 50, 100, 200].map((n) => `<option value="${n}" ${draft.blind === n ? 'selected' : ''}>${n / 2} / ${n}</option>`).join('')}</select></label>
    <label>初始筹码<select id="buy">${[5000, 10000, 20000, 50000].map((n) => `<option value="${n}" ${draft.buyIn === n ? 'selected' : ''}>${fmt(n)}</option>`).join('')}</select></label>
  </div>
  <p>${count} 名真人 · ${draft.seats.length - count} 名电脑。重新开桌将结束当前牌局，保留已完成的复盘记录。输光后下一手按初始筹码补码，银行累计记负数，无需偿还。</p>
  ${btn('new', '重新开桌', 'Dices', 'goldBtn wide')}`,
    'UsersRound',
  )
}
export function settings(sound: boolean, fast: boolean, animate: boolean) {
  return panel(
    '游戏设置',
    `<div id="install" aria-live="polite">${installPanel()}</div><div class="setting-list">${[
      ['sound', '游戏音效', sound],
      ['fast', '电脑快速行动', fast],
      ['motion', '牌桌动画', animate],
    ]
      .map(([key, t, b]) => `<button data-do="${key}" role="switch" aria-checked="${b}">${t}<i></i></button>`)
      .join('')}</div>
    ${btn('rules', '玩法与牌型', 'BookOpen', 'light wide')}
    ${btn('setup', '重新开桌 / 管理玩家', 'UsersRound', 'light wide')}
    <p>虚拟筹码，仅供娱乐。进度和复盘保存在本机，清除应用或网站数据会删除记录。</p>`,
    'Settings2',
  )
}
export function rules() {
  return panel(
    '玩法与牌型',
    `<h3>无限注德州扑克</h3>
    <p>首手为开场练习，从翻牌圈接手。点击“重新开桌”可以直接随机开局。庄家标记为 D，顺时针依次为小盲、大盲。单挑时庄家下小盲。</p>
    <p>每人两张底牌，桌面依次发出三张翻牌、一张转牌和一张河牌。用七张牌中最好的五张比大小，也可以让其他人全部弃牌获胜。</p>
    <p>跟注补足当前差额。加注金额为本轮投入的总数，快捷比例按跟注后的底池计算。筹码不足可全下，超出部分由仍有资格的玩家争夺。</p>
    <h3>由强到弱</h3><p>皇家同花顺 › 同花顺 › 四条 › 葫芦 › 同花 › 顺子 › 三条 › 两对 › 一对 › 高牌</p>
    <h3>同屏多人</h3><p>在“添加玩家”中点击电脑切换真人，重新开桌后传递设备。遮牌只用于交接时保护隐私，已结算的牌局可通过复盘查看所有底牌。</p>
    ${btn('settings', '返回设置', 'ArrowLeft', 'light wide')}`,
    'BookOpen',
  )
}
export function timeline(h: Session, idx: number) {
  return panel(
    '操作记录',
    bankTable(h.frames[idx].state) +
      h.frames
        .slice(0, idx + 1)
        .map((f, i) => {
          const s = f.state
          return `<div class="event"><em>${String(i + 1).padStart(2, '0')}</em><span>${esc(f.text)}</span><small>${streets[h.frames[Math.max(0, i - 1)].state.street]}</small></div>${s.street !== 4 && s.board.length !== (h.frames[i - 1]?.state.board.length || 0) ? '<div class="tiny">' + s.board.map((c) => card(c)).join('') + '</div>' : ''}`
        })
        .join('') +
      (h.frames[idx].state.street === 4 ? btn('detail', '查看结算', 'Trophy', 'light wide') : ''),
    'List',
  )
}
export function settlement(h: Session) {
  const s = current(h)
  return panel(
    '结算详情',
    `<h3>底池 ${fmt(pot(s))}</h3>${s.awards.map((a, i) => `<p>${a.refund ? '退回未跟注筹码' : i ? '边池 ' + i : '主池'} · ${fmt(a.pot)}　${a.winners.map((k, j) => esc(s.players[k].name) + ' ' + fmt(a.shares[j])).join('、')}${a.refund ? '' : ' · ' + a.hand}</p>`).join('')}
    ${s.players.map((p, i) => `<div class="event"><span>${esc(p.name)}</span><span class="tiny">${!p.folded && s.showdown ? p.cards.map((c) => card(c)).join('') : p.folded ? '弃牌' : '未亮牌'}</span><b>${signed(net(s, i))}</b></div>`).join('')}
    ${bankTable(s)}${btn('watch', '复盘本手', 'History', 'goldBtn wide')}`,
    'Trophy',
  )
}
export function list(rows: Session[]) {
  return panel(
    '牌局复盘',
    `<div class="history-head"><small>已完成 ${rows.length} 手</small>${rows.length ? btn('export', '导出', 'Download', 'light') : ''}${btn('import', '导入', 'Upload', 'light')}<input type="file" hidden accept=".json" id="file"></div>
    ${rows.length ? rows.map((h, i) => `<button class="history-item" data-do="watch-${i}"><span>第 ${h.no} 手 · ${esc(summary(h))}<small>${new Date(h.time).toLocaleString('zh-CN', { hour12: false })} · 底池 ${fmt(pot(current(h)))}</small></span>${icon('ChevronRight')}</button>`).join('') : '<p>完成第一手后，可以在这里逐步回看每次行动并查看所有底牌。</p>'}`,
    'History',
  )
}
