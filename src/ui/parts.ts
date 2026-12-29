import {
  createElement,
  type IconNode,
  Volume2,
  VolumeX,
  Settings2,
  History,
  UserRoundPlus,
  X,
  Check,
  Plus,
  Minus,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  AudioLines,
  ChevronsUp,
  ChevronsRight,
  List,
  Eye,
  EyeOff,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  BookOpen,
  Trophy,
  UsersRound,
  ArrowLeft,
  CircleHelp,
  Download,
  Upload,
  Layers,
  FastForward,
  Dices,
  Hand,
  Wifi,
  Globe,
  QrCode,
  Copy,
  LogOut,
  Crown,
  Link2,
  LockKeyhole,
} from 'lucide'
import { label, ranks, suit, handName } from '../core/cards'
import { net, pot, streets, won, type TableView } from '../core/engine'
import { fmt, signed, summary, type Session } from '../game/session'
const icons: Record<string, IconNode> = {
  Volume2,
  VolumeX,
  Settings2,
  History,
  UserRoundPlus,
  X,
  Check,
  Plus,
  Minus,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  AudioLines,
  ChevronsUp,
  ChevronsRight,
  List,
  Eye,
  EyeOff,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  BookOpen,
  Trophy,
  UsersRound,
  ArrowLeft,
  CircleHelp,
  Download,
  Upload,
  Layers,
  FastForward,
  Dices,
  Hand,
  Wifi,
  Globe,
  QrCode,
  Copy,
  LogOut,
  Crown,
  Link2,
  LockKeyhole,
}
export const icon = (key: string) => createElement(icons[key]).outerHTML
export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const btn = (act: string, text: string, glyph = '', cls = '', hint = '') =>
  `<button type="button" class="${cls}" data-do="${act}" ${hint ? 'title="' + hint + '" aria-label="' + hint + '"' : ''}>${glyph ? icon(glyph) : ''}${text ? '<span>' + text + '</span>' : ''}</button>`
export const portrait = (id: number) =>
  `<div class="portrait"><i class="${id === 6 ? 'spade-player' : ''}" style="background-position:${(id % 3) * 50}% ${id > 2 ? 100 : 0}%"></i></div>`
const paths = [
  'M20 1C16 10 1 16 1 26C1 36 12 39 18 31Q18 38 13 41H27Q22 38 22 31C28 39 39 36 39 26C39 16 24 10 20 1',
  'M20 40C17 34 1 23 1 13C1 1 15 -2 20 9C25 -2 39 1 39 13C39 23 23 34 20 40',
  'M20 1A10 10 0 0 0 14 19A9.8 9.8 0 1 0 18 31Q18 37 13 41H27Q22 37 22 31A9.8 9.8 0 1 0 26 19A10 10 0 0 0 20 1',
  'M20 0L37 21L20 42L3 21Z',
]
export const pip = (s: number) => `<svg viewBox="0 0 40 42" fill="currentColor"><path d="${paths[s]}"/></svg>`
export function card(c: number, extra = '') {
  const symbol = pip(suit(c))
  return `<div class="card ${suit(c) % 2 ? 'red' : ''} ${extra}" aria-label="${label(c)}"><strong>${ranks[c % 13]}${symbol}</strong>${symbol}</div>`
}
export function chip(c = 'gold', n = 1) {
  return `<b class="stack ${c}">${'<i></i>'.repeat(n)}</b>`
}
export function chips(value: number) {
  return `<span class="chips">${value >= 500 ? chip('blue', 3) : ''}${chip('redchip', Math.min(5, Math.ceil(value / 100)))}${value >= 150 ? chip('gold', 2) : ''}</span>`
}
export function board(s: TableView) {
  const amount = pot(s)
  return `<div class="middle">
    <div class="pot">${chips(amount)}<span>底池</span><b>${fmt(amount)}</b></div>
    <div class="community">${Array.from({ length: 5 }, (_, i) => (i < s.board.length ? card(s.board[i]) : '<div class="empty">' + pip(0) + '</div>')).join('')}</div>
    <div class="stamp"><em></em>♦ &nbsp; TEXAS HOLD’EM &nbsp; ♦<em></em></div>
  </div>`
}
export const layout: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 6, 4, 5],
}
export function bankTable(s: TableView) {
  const entries = s.players.filter((p) => p.bank)
  if (!entries.length) return ''
  return `<section class="bank-record"><h3>银行记账</h3><p>本桌累计补码，无需偿还，不影响本手盈亏。</p>${entries.map((p) => `<div class="event"><span>${esc(p.name)}</span><b>${fmt(p.bank!)}</b></div>`).join('')}</section>`
}
export function seats(s: TableView, viewer: number, seeAll: boolean, hideHero = false) {
  return s.players
    .map((p, i) => {
      const pos = layout[s.players.length][(i - viewer + s.players.length) % s.players.length]
      const hero = pos === 0
      const show = p.cards.length === 2 && (seeAll || (s.showdown && !p.folded) || (hero && !hideHero))
      const cards = show
        ? p.cards.map((c) => card(c)).join('')
        : '<div class="back"></div><div class="back"></div>'
      const winner = s.awards.some((a) => !a.refund && a.winners.includes(i))
      const detail = hero && show && !p.folded ? handName(p.cards.concat(s.board)) : ''
      const tag = winner ? '胜出 ' + signed(net(s, i)) : detail
      const bet = p.bet > 0 && s.street !== 4
      const action = p.folded ? '弃牌' : p.last
      const note = hero && !hideHero ? (['大盲', '小盲'].includes(action) ? '我 · ' : '我') + action : action
      return `<div class="seat pos${pos} ${i === s.actor ? 'turn' : ''} ${p.folded ? 'folded' : ''} ${winner ? 'winner' : ''}" data-seat="${i}">
      <div class="person">
        <div class="pocket ${show ? 'shown' : ''}">${cards}</div>
        ${portrait(p.avatar)}
        ${p.bank ? `<small class="bank" title="银行累计记账 ${fmt(p.bank)}，无需偿还">${p.bank / 1000}K</small>` : ''}
        <div class="plate"><span>${esc(p.name)}</span><strong>${chip()}${fmt(p.stack)}</strong></div>
        ${s.dealer === i ? '<b class="dealer" title="庄家">D</b>' : ''}
        ${tag ? '<div class="tag">' + (winner ? icon('Trophy') : '') + tag + '</div>' : ''}
      </div>
      ${bet || (note && !hero && s.street < 4) ? `<div class="bet">${bet ? chips(p.bet) : ''}<span>${note}${bet ? ' <b>' + fmt(p.bet) + '</b>' : ''}</span></div>` : ''}
    </div>`
    })
    .join('')
}
export function result(h: Session) {
  const s = h.frames.at(-1)!.state
  return `<div class="results">${icon('Trophy')}<div><b>${esc(summary(h))}</b><small>${s.players.flatMap((p, i) => (won(s, i) ? [esc(p.name) + ' ' + signed(net(s, i))] : [])).join(' · ')}</small></div>
    ${btn('detail', '结算详情', 'List', 'light')}
    ${btn('next', '下一手', 'ChevronRight', 'goldBtn')}</div>`
}
export function info(s: TableView, no: number, practice: boolean) {
  return `<span>第 ${no} 手</span><i></i><b>${streets[s.street]}${s.street > 0 && s.street < 4 ? '圈' : ''}</b>${practice ? '<i></i><span>开场练习</span>' : ''}`
}
