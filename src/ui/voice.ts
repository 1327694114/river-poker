import { Howl } from 'howler'
import { groups, packs, isPhrase, phrases, type Phrase, voiceCooldown } from '../game/voice'
import { VoiceQueue } from '../game/voice-queue'
import { icon } from './parts'
import './voice.css'

// Vite emits cacheable clips for the PWA and inlines them for the portable HTML.
const clips = import.meta.glob<string>(['../assets/voices/*.mp3', '../../voice-packs/all-in/mp3/*.mp3'], {
  eager: true,
  query: '?url',
  import: 'default',
})
const audio = new Map<Phrase, Howl>()
for (const group of groups)
  for (const id of group.ids) {
    audio.set(
      id,
      new Howl({
        src: [clips[`../assets/voices/${id}.mp3`] ?? clips[`../../voice-packs/all-in/mp3/${id}.mp3`]],
        format: ['mp3'],
        volume: 0.82,
      }),
    )
  }

const responses: Partial<Record<Phrase, Phrase>> = { inspect: 'fine', fine: 'meToo', allShove: 'noMoreShove' }

function voicePage(pack: (typeof packs)[number], index: number) {
  const sections = pack.groups.map(({ name, ids }) => {
    const buttons = ids.map(
      (id) =>
        `<button type="button" data-phrase="${id}" title="发送：${phrases[id][1]}">${phrases[id][0]}</button>`,
    )
    return `<div class="voice-set"><h3>${name}</h3><div>${buttons.join('')}</div></div>`
  })
  return `<div data-page="${index}">${sections.join('')}</div>`
}

export class TableVoice {
  private root = document.querySelector<HTMLElement>('#voice')!
  private menu: HTMLElement
  private trigger: HTMLButtonElement
  private quick: HTMLButtonElement
  private mute: HTMLButtonElement
  private id: Phrase = 'inspect'
  private muted = false
  private key = ''
  private seat = -1
  private replySeat = -1
  private queue = new VoiceQueue(
    (id) => (this.enabled() && !this.muted ? audio.get(id) : undefined),
    (line, count) => {
      const badge = this.root.querySelector<HTMLElement>('.voice-count')!
      badge.hidden = !count
      badge.textContent = '待播 ' + count
      this.setCooling(!!this.cooldown || this.queue.waiting(this.seat))
      if (!line) return this.bubble.remove()
      this.bubble.dataset.caption = phrases[line.id][0]
      this.bubble.innerHTML = icon('AudioLines') + '<span>' + phrases[line.id][1] + '</span>'
      this.anchor()
    },
  )
  private cooldown = 0
  private bubble = document.createElement('div')

  constructor(
    private enabled: () => boolean,
    private send: (id: Phrase) => void,
  ) {
    try {
      const saved = localStorage.getItem('river.phrase')
      if (isPhrase(saved)) this.id = saved
      this.muted = localStorage.getItem('river.voiceMuted') === 'true'
    } catch {}
    this.bubble.className = 'speech'
    this.bubble.setAttribute('role', 'status')
    this.root.style.setProperty('--cooldown', voiceCooldown + 'ms')
    this.root.innerHTML = `
      <small class="voice-count" hidden></small><div class="voice-bar">
        <button type="button" class="voice-quick"></button>
        <button type="button" class="voice-toggle" aria-label="选择互动语音" title="选择互动语音" aria-expanded="false" aria-controls="voice-list">${icon('ChevronUp')}</button>
      </div>
      <section id="voice-list" hidden aria-label="牌桌语音">
        <div class="voice-head">
          ${packs.map((p, i) => `<button type="button" data-pack="${i}">${p.name}</button>`).join('')}
          <button type="button" class="voice-mute"></button>
        </div>
        ${packs.map(voicePage).join('')}
        <p>点选即发送，下次可一键重发</p>
      </section>`
    this.menu = this.root.querySelector('#voice-list')!
    this.trigger = this.root.querySelector('.voice-toggle')!
    this.quick = this.root.querySelector('.voice-quick')!
    this.mute = this.root.querySelector('.voice-mute')!
    this.page(packs.findIndex((p) => p.groups.some((g) => g.ids.includes(this.id))))
    this.update()
    this.quick.onclick = () => this.choose(this.id)
    this.trigger.onclick = () => this.expand(this.menu.hidden)
    this.mute.onclick = () => {
      this.muted = !this.muted
      if (this.muted) this.queue.silence()
      this.update()
      try {
        localStorage.setItem('river.voiceMuted', String(this.muted))
      } catch {}
    }
    this.menu.addEventListener('click', (e) => {
      const data = (e.target as Element).closest('button')?.dataset
      if (data?.pack !== undefined) this.page(Number(data.pack))
      if (isPhrase(data?.phrase)) this.choose(data.phrase)
    })
    const dismiss = (e: Event) => {
      if (!this.menu.hidden && !this.root.contains(e.target as Node)) this.expand(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.menu.hidden) {
        this.expand(false)
        this.trigger.focus()
      }
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.reset()
    })
  }

  private page(index: number) {
    this.menu.querySelectorAll<HTMLElement>('[data-page]').forEach((p, i) => (p.hidden = i !== index))
    this.menu
      .querySelectorAll('[data-pack]')
      .forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
    this.menu.scrollTop = 0
  }
  private update() {
    this.quick.innerHTML = icon('AudioLines') + '<span>' + phrases[this.id][0] + '</span>'
    this.quick.title = '发送语音：' + phrases[this.id][1]
    this.quick.setAttribute('aria-label', this.quick.title)
    this.mute.disabled = !this.enabled()
    this.mute.innerHTML = this.mute.disabled
      ? icon('VolumeX') + '游戏已静音'
      : this.muted
        ? icon('VolumeX') + '语音已静音'
        : icon('Volume2') + '语音开启'
    this.mute.setAttribute('aria-pressed', String(this.muted))
    this.menu.querySelectorAll('button[data-phrase]').forEach((b) => {
      b.classList.toggle('favorite', b.getAttribute('data-phrase') === this.id)
    })
  }
  private expand(open: boolean) {
    this.menu.hidden = !open
    this.trigger.setAttribute('aria-expanded', String(open))
  }
  private choose(id: Phrase) {
    if (this.seat < 0 || this.cooldown) return
    this.id = id
    this.update()
    this.expand(false)
    try {
      localStorage.setItem('river.phrase', id)
    } catch {}
    this.setCooling(true)
    this.cooldown = window.setTimeout(() => {
      this.setCooling(this.queue.waiting(this.seat))
      this.cooldown = 0
    }, voiceCooldown)
    this.send(id)
  }
  private setCooling(value: boolean) {
    this.quick.disabled = value
    this.menu.querySelectorAll<HTMLButtonElement>('[data-phrase]').forEach((b) => (b.disabled = value))
  }

  // Keep the controls mounted while cards, bets and seats are redrawn.
  table(key: string, seat: number, replySeat = -1) {
    if (key !== this.key) this.reset()
    this.key = key
    this.seat = seat
    this.replySeat = replySeat
    this.root.hidden = seat < 0
    if (this.queue.current) this.anchor()
    if (this.mute.disabled !== !this.enabled()) this.update()
    if (!this.enabled()) this.queue.silence()
  }
  local(id: Phrase) {
    this.receive(this.seat, id)
    const reply = responses[id]
    if (reply && this.replySeat >= 0) this.receive(this.replySeat, reply)
  }
  receive(seat: number, id: Phrase) {
    if (document.hidden || !isPhrase(id)) return
    this.queue.enqueue(seat, id)
  }
  private anchor() {
    const { seat } = this.queue.current!
    document.querySelector(`[data-seat="${seat}"] .person`)?.append(this.bubble)
  }
  reset() {
    this.queue.reset()
    this.expand(false)
  }
}
