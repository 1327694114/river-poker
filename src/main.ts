import '@fontsource/rye/latin-400.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './ui/style.css'
import { legal, maxSeats, type Action, type Config } from './core/engine'
import { observe } from './ai/observation'
import { current, nextHand, opening, record, start, type Session } from './game/session'
import { decide } from './ai/strategy'
import BotWorker from './ai/ai.worker?worker&inline'
import { save, history, resume } from './storage/db'
import { download, upload } from './storage/transfer'
import { replayBar, type Replay } from './replay/player'
import { btn, board, esc, info, portrait, result, seats } from './ui/parts'
import { controls, preset, setSize, thinking } from './ui/controls'
import * as dialog from './ui/dialogs'
import { install, prepareInstall } from './ui/install'
import { animate } from './animation/effects'
import { play } from './audio/fx'
import { Lan } from './lan/client'
import './lan/style.css'
import { TableVoice } from './ui/voice'
import './ui/seven.css'

const el = (query: string) => document.querySelector<HTMLElement>(query)!
const modal = document.querySelector('dialog')!
let hand: Session,
  rows: Session[] = [],
  draft: Config
let replay: Replay | undefined
let page = '',
  token = 0,
  timer = 0,
  toast = 0,
  unlocked = -1
let fast = false,
  sound = true,
  motion = true
try {
  const prefs = JSON.parse(localStorage.getItem('river.settings') || '{}')
  fast = !!prefs.fast
  sound = prefs.sound !== false
  motion = prefs.motion !== false
} catch {
  /* Browser storage may be unavailable. */
}
function notify(text: string) {
  const n = el('.toast')
  n.textContent = text
  n.classList.add('on')
  clearTimeout(toast)
  toast = window.setTimeout(() => n.classList.remove('on'), 3200)
}
window.addEventListener('storage-failure', () => notify('浏览器无法保存进度，本次游戏可继续。'))
function stop() {
  token++
  clearTimeout(timer)
}
function live() {
  return current(hand)
}
function multi() {
  return hand.cfg.seats.filter((p) => p.human).length > 1
}
function locked() {
  return multi() && live().actor >= 0 && live().players[live().actor].human && unlocked !== live().actor
}
const voice = new TableVoice(
  () => sound,
  (id) => {
    if (lan.active) lan.speak(id)
    else voice.local(id)
  },
)
el('#log-tool').innerHTML = btn('log', '操作记录', 'List', 'logbtn', '操作记录')
const lan = new Lan({
  voice,
  pause: () => {
    stop()
    voice.reset()
    replay = undefined
    unlocked = -1
    modal.close()
    page = ''
  },
  back: () => draw(),
  sound: () => sound,
  motion: () => motion,
  notify,
  toggle: () => {
    sound = !sound
    if (sound) play('chip')
    try {
      localStorage.setItem('river.settings', JSON.stringify({ fast, sound, motion }))
    } catch {}
  },
})

let worker: Worker | undefined
try {
  worker = new BotWorker()
  worker.onmessage = ({ data }) => {
    if (data.token === token) act(data.action)
  }
  worker.onerror = () => {
    worker?.terminate()
    worker = undefined
    if (hand) schedule()
  }
} catch {
  /* Lightweight fallback for browsers without workers. */
}
function schedule() {
  stop()
  if (lan.active || page || document.hidden) return
  if (replay) {
    if (replay.playing) timer = window.setTimeout(() => seek(replay!.index + 1, true), 1350 / replay.speed)
    return
  }
  const s = live()
  if (s.actor < 0 || s.players[s.actor].human) return
  const view = observe(hand),
    avatar = s.players[s.actor].avatar
  timer = window.setTimeout(
    () => {
      if (worker) worker.postMessage({ view, avatar, token })
      else act(decide(view, avatar, 70))
    },
    fast ? 160 : 740 + Math.random() * 430,
  )
}

function draw(scrubbing = false) {
  if (lan.active) return
  const h = replay?.hand ?? hand
  const s = replay ? h.frames[replay.index].state : live()
  const end = s.street === 4
  const mine = s.actor >= 0 && s.players[s.actor].human
  const privacy = !replay && multi()
  const viewer = privacy && mine ? s.actor : 0
  const gate = !replay && locked()
  const blind = h.cfg.blind
  el('header').innerHTML = `<div class="brand"><img src="./spade.svg" alt="">RIVER<span>POKER</span></div>
    <div class="blinds"><span>盲注</span> ${blind / 2} / ${blind}</div>
    <nav>${btn('lan', '联机游戏', 'Globe', 'nav-btn lan-btn', '联机游戏')}${btn('setup', '添加玩家', 'UserRoundPlus', 'nav-btn', '添加玩家')}${btn('history', '牌局复盘', 'History', 'nav-btn', '牌局复盘')}<i></i>
    ${btn('sound', '', sound ? 'Volume2' : 'VolumeX', 'iconbtn', sound ? '关闭音效' : '开启音效')}${btn('settings', '', 'Settings2', 'iconbtn', '游戏设置')}</nav>`
  el('#board').innerHTML = board(s)
  el('#seats').innerHTML = seats(s, viewer, !!replay?.all, privacy && (gate || !mine))
  el('#meta').innerHTML = info(s, h.no, h.practice)
  const speaker = replay || gate || (privacy && !mine) ? -1 : viewer
  const responder = privacy ? -1 : s.players[s.dealer].human ? (s.dealer + 1) % s.players.length : s.dealer
  voice.table(h.id + ':' + speaker, speaker, responder)
  if (scrubbing && replay) {
    const replacement = document.createElement('template')
    replacement.innerHTML = replayBar(replay)
    el('.scrub span').textContent = replacement.content.querySelector('.scrub span')!.textContent
    el('#scrub').style.cssText = replacement.content.querySelector<HTMLInputElement>('#scrub')!.style.cssText
    el('.transport').replaceWith(replacement.content.querySelector('.transport')!)
  } else {
    el('footer').innerHTML = replay
      ? replayBar(replay)
      : end
        ? result(hand)
        : mine
          ? controls(s)
          : thinking(s, fast)
  }
  const cover = el('.handover')
  cover.hidden = !gate
  el('#app').inert = gate
  if (gate) {
    const p = s.players[viewer]
    cover.innerHTML = `<div>${portrait(p.avatar)}<p>请将设备交给</p><h1>${esc(p.name)}</h1>
      ${btn('unlock', '查看我的底牌', 'LockKeyhole', 'goldBtn wide')}
      ${btn('setup', '管理玩家', 'UsersRound', 'wide')}${btn('lan', '联机游戏', 'Globe', 'wide')}</div>`
  } else cover.innerHTML = ''
  schedule()
}

function act(action: Action) {
  const before = live()
  if (page || replay || locked() || before.street === 4) return
  const h = record(hand, action)
  hand = h
  unlocked = -1
  void save(hand)
  draw()
  if (sound) play(action.type === 'check' ? 'knock' : action.type === 'fold' ? 'card' : 'chip')
  if (motion) animate(before, live())
}

function open(which: string) {
  stop()
  page = which
  if (replay) replay.playing = false
  const h = replay?.hand ?? hand
  const content: Record<string, () => string> = {
    setup: () => dialog.setup(draft),
    settings: () => dialog.settings(sound, fast, motion),
    rules: dialog.rules,
    history: () => dialog.list(rows),
    log: () => dialog.timeline(h, replay?.index ?? h.frames.length - 1),
    detail: () => dialog.settlement(h),
  }
  modal.innerHTML = content[page]()
  if (!modal.open) modal.showModal()
  el('.dialog-body').scrollTop = 0
}
function close() {
  page = ''
  modal.close()
  draw()
}
modal.oncancel = (e) => {
  e.preventDefault()
  close()
}
modal.addEventListener('click', (e) => {
  if (e.target !== modal) return
  const r = modal.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
})
function readConfig() {
  modal.querySelectorAll<HTMLInputElement>('.roster-row input').forEach((input, i) => {
    draft.seats[i].name = input.value.trim() || '玩家' + (i + 1)
  })
  draft.blind = Number(modal.querySelector<HTMLSelectElement>('#blind')!.value)
  draft.buyIn = Number(modal.querySelector<HTMLSelectElement>('#buy')!.value)
}
function changeHand(h: Session) {
  replay = undefined
  unlocked = -1
  hand = h
  void save(hand)
  close()
  if (sound) play('card')
  if (motion) animate(undefined, live())
}
function seek(i: number, autoplay = false) {
  if (!replay) return
  const max = replay.hand.frames.length - 1
  replay.index = Math.max(0, Math.min(max, i))
  replay.playing = autoplay && replay.index < max
  draw()
}
function replayCommand(key: string) {
  if (!replay) return
  const r = replay
  switch (key) {
    case 'exit':
      replay = undefined
      draw()
      break
    case 'reveal':
      r.all = !r.all
      draw()
      break
    case 'first':
      seek(0)
      break
    case 'last':
      seek(Infinity)
      break
    case 'speed':
      r.speed = r.speed === 4 ? 1 : r.speed * 2
      draw()
      break
    case 'forward':
      seek(r.index + 1)
      break
    case 'back':
      seek(r.index - 1)
      break
    case 'play':
      seek(r.index === r.hand.frames.length - 1 ? 0 : r.index, !r.playing)
      break
  }
}

document.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-do]')
  if (!b || b.disabled) return
  if (lan.active) return lan.click(b)
  if (b.dataset.do === 'lan') return lan.launch()
  const [key, suffix] = b.dataset.do!.split('-'),
    index = Number(suffix)
  if (key === 'close') return close()
  if (key === 'install') return install()
  if (key === 'unlock') {
    unlocked = live().actor
    draw()
    return
  }
  if (key === 'settings' || key === 'rules' || key === 'log' || key === 'detail') return open(key)
  if (key === 'setup') {
    draft = structuredClone(hand.cfg)
    return open(key)
  }
  if (key === 'history') {
    open('history')
    rows = await history()
    if (page === 'history') open('history')
    return
  }
  if (key === 'export' && rows.length) return download(rows)
  if (key === 'import') return el('#file').click()
  if (key === 'watch') {
    replay = {
      hand: !suffix ? (replay?.hand ?? hand) : rows[index],
      index: 0,
      playing: false,
      all: false,
      speed: 1,
    }
    return close()
  }
  if (key === 'fast' || key === 'sound' || key === 'motion') {
    if (key === 'fast') fast = !fast
    if (key === 'sound') {
      sound = !sound
      if (sound) play('chip')
      else voice.reset()
    }
    if (key === 'motion') motion = !motion
    try {
      localStorage.setItem('river.settings', JSON.stringify({ fast, sound, motion }))
    } catch {}
    if (page) open('settings')
    else draw()
    return
  }
  if (page === 'setup') {
    readConfig()
    const p = draft.seats[index]
    if (key === 'swap') p.human = !p.human
    if (key === 'remove') draft.seats.splice(index, 1)
    if (key === 'add' && draft.seats.length < maxSeats) {
      const avatar = Array.from({ length: maxSeats }, (_, i) => i).find(
        (i) => !draft.seats.some((p) => p.avatar === i),
      )!
      draft.seats.push({ name: '玩家' + (avatar + 1), avatar, human: true })
    }
    if (key === 'new') {
      if (new Set(draft.seats.map((p) => p.name)).size !== draft.seats.length) {
        const input = modal.querySelector<HTMLInputElement>('.roster-row input')!
        input.setCustomValidity('请为每个座位设置不同的昵称')
        input.reportValidity()
        input.setCustomValidity('')
        return
      }
      return changeHand(start(draft))
    }
    return open('setup')
  }
  if (replay) return replayCommand(key)
  const s = live()
  if (key === 'next' && s.street === 4) return changeHand(nextHand(hand))
  if (s.actor < 0 || !s.players[s.actor].human || locked()) return
  const amount = Number(document.querySelector<HTMLInputElement>('.slider [type=range]')!.value)
  if (key === 'size') {
    setSize(s, preset(s, index))
    b.classList.add('chosen')
  }
  if (key === 'less' || key === 'more') setSize(s, amount + ((key === 'less' ? -1 : 1) * s.blind) / 2)
  if (key === 'fold') act({ type: 'fold' })
  if (key === 'call') act({ type: legal(s).check ? 'check' : 'call' })
  if (key === 'raise') act({ type: 'raise', to: amount })
})

document.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement
  if (input.closest('.slider')) setSize(lan.table() ?? live(), Number(input.value), input.type === 'number')
  if (input.id === 'scrub' && replay) {
    replay.index = Number(input.value)
    replay.playing = false
    draw(true)
  }
})
document.addEventListener('change', async (e) => {
  const t = e.target as HTMLInputElement
  if (t.matches('.slider input[type=number]')) setSize(lan.table() ?? live(), Number(t.value))
  if (t.id === 'file' && t.files?.[0]) {
    let msg = ''
    try {
      const n = await upload(t.files[0])
      rows = await history()
      msg = '已导入 ' + n + ' 手，重复牌局已跳过。'
    } catch {
      msg = '无法导入，请选择有效的 River Poker 牌局文件。'
    }
    if (page === 'history') {
      open('history')
      const p = document.createElement('p')
      p.textContent = msg
      el('.history-head').after(p)
    }
  }
})
document.addEventListener('visibilitychange', () => {
  if (!hand) return
  if (document.hidden) {
    unlocked = -1
    stop()
    if (multi() && !replay) draw()
  } else draw()
})
async function init() {
  prepareInstall()
  hand = (await resume()) ?? opening()
  void save(hand)
  draw()
  if (motion) animate(undefined, live())
  lan.init()
}
void init()
