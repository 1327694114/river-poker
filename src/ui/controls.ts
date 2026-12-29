import { btn, esc, icon } from './parts'
import { legal, pot, type TableView } from '../core/engine'
import { fmt } from '../game/session'

export function controls(s: TableView) {
  const m = legal(s)
  const raise = m.raise
  const presets = ['1/3 池', '1/2 池', '2/3 池', '满池', '全下']
  return `<div class="actions">
    <fieldset class="sizing" ${raise ? '' : 'disabled'}>
      <div class="quick">${presets.map((txt, i) => btn('size-' + i, txt)).join('')}</div>
      <div class="slider">${btn('less', '', 'Minus', '', '减少筹码')}
      <input aria-label="加注滑块" type="range" min="${m.min}" max="${m.max}" value="${m.min}">
      ${btn('more', '', 'Plus', '', '增加筹码')}
      <input aria-label="加注到" type="number" inputmode="numeric" min="${m.min}" max="${m.max}" value="${m.min}"></div>
    </fieldset>
    <div class="actgroup">
      ${btn('fold', '弃牌', 'X', 'fold')}
      ${btn('call', m.check ? '过牌' : (m.call === s.players[s.actor].stack ? '全下 ' : '跟注 ') + '<b>' + fmt(m.call) + '</b>', 'Check', 'call')}
      <button class="goldBtn" data-do="raise" ${raise ? '' : 'disabled'}>${icon('ChevronsUp')}<span>${s.target ? '加注至' : '下注'} <b>${raise ? fmt(m.min) : '—'}</b></span></button>
    </div>
  </div>`
}
export function setSize(s: TableView, n: number, typing = false) {
  const { min, max } = legal(s)
  const amount = Math.max(min, Math.min(max, Math.round(n) || min))
  const range = document.querySelector<HTMLInputElement>('.slider input[type=range]')!
  const field = document.querySelector<HTMLInputElement>('.slider input[type=number]')!
  range.value = String(amount)
  range.style.setProperty('--progress', (100 * (amount - min)) / Math.max(1, max - min) + '%')
  if (!typing) field.value = String(amount)
  document.querySelector('[data-do=raise] span')!.innerHTML =
    (amount === max ? '全下' : s.target ? '加注至' : '下注') + ' <b>' + fmt(amount) + '</b>'
  document.querySelectorAll('.quick button').forEach((b) => b.classList.remove('chosen'))
}
export function preset(s: TableView, k: number) {
  const m = legal(s)
  const after = pot(s) + m.call
  return k === 4 ? m.max : s.target + Math.round(after * [1 / 3, 0.5, 2 / 3, 1][k])
}
export function thinking(s: TableView, fast: boolean) {
  return `<div class="thinking"><span><b>${esc(s.players[s.actor].name)}</b> 正在思考<i>…</i></span>${btn('fast', fast ? '正常速度' : '快速进行', 'FastForward', 'light')}</div>`
}
