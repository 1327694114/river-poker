import { btn, esc } from '../ui/parts'
import type { Session } from '../game/session'
export type Replay = { hand: Session; index: number; playing: boolean; all: boolean; speed: number }
export function replayBar(r: Replay) {
  const max = r.hand.frames.length - 1
  return `<div class="replay">
    ${btn('exit', '退出复盘', 'ArrowLeft', 'light')}
    <div class="scrub"><span>${r.index + 1} / ${max + 1}　${esc(r.hand.frames[r.index].text)}</span>
      <input id="scrub" aria-label="复盘进度" type="range" min="0" max="${max}" value="${r.index}" style="--progress:${(100 * r.index) / Math.max(1, max)}%"></div>
    <div class="transport">
    ${btn('first', '', 'SkipBack', '', '回到开局')}${btn('back', '', 'ChevronLeft', '', '上一步')}
    ${btn('play', '', r.playing ? 'Pause' : 'Play', 'goldBtn', r.playing ? '暂停' : '播放')}
    ${btn('forward', '', 'ChevronRight', '', '下一步')}${btn('last', '', 'SkipForward', '', '跳到结算')}
    ${btn('speed', r.speed + '×')}
    ${btn('reveal', r.all ? '隐藏底牌' : '显示底牌', r.all ? 'EyeOff' : 'Eye', 'light')}</div>
  </div>`
}
