import gsap from 'gsap'
import type { TableView } from '../core/engine'

export function animate(before: TableView | undefined, s: TableView) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  if (!before) {
    gsap.from('.pocket > div', {
      y: -22,
      autoAlpha: 0,
      stagger: 0.035,
      duration: 0.35,
      clearProps: 'transform,opacity,visibility',
    })
  }
  const dealt = document.querySelectorAll('.community .card')
  const newCards = Array.from(dealt).slice(before?.board.length ?? 0)
  if (newCards.length)
    gsap.from(newCards, { rotationY: 90, y: -8, autoAlpha: 0, duration: 0.36, stagger: 0.12 })
  const seat = document.querySelector('[data-seat="' + before?.actor + '"] .bet')
  if (seat) gsap.from(seat, { duration: 0.25, scale: 0.5, opacity: 0.2, clearProps: 'transform,opacity' })
  if (s.street === 4 && before) {
    const el = document.querySelector('.winner .portrait')
    if (el) burst(el)
  }
}

function burst(el: Element) {
  const rect = el.getBoundingClientRect()
  const canvas = document.querySelector('canvas')!,
    area = canvas.getBoundingClientRect()
  const ctx = canvas.getContext('2d')!
  canvas.width = area.width
  canvas.height = area.height
  const x = rect.left - area.left + rect.width / 2,
    y = rect.top - area.top + rect.height / 2
  const bits = Array.from({ length: 48 }, () => ({
    dx: Math.random() * 330 - 165,
    dy: -60 - Math.random() * 240,
    c: Math.random() > 0.4 ? '#fac465' : '#fff3bd',
  }))
  const clock = { t: 0 }
  gsap.to(clock, {
    t: 1,
    duration: 1.15,
    ease: 'none',
    onUpdate() {
      const t = clock.t
      ctx.clearRect(0, 0, area.width, area.height)
      ctx.globalAlpha = 1 - t
      for (const b of bits) {
        ctx.fillStyle = b.c
        ctx.fillRect(x + b.dx * t, y + b.dy * t + 220 * t * t, 4, 5 * Math.cos(t * 25))
      }
    },
  })
}
