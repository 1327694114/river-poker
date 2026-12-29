import { networkInterfaces } from 'node:os'

export function lanAddresses() {
  const cards = Object.entries(networkInterfaces())
    .flatMap(([name, entries]) => (entries ?? []).map((entry) => ({ ...entry, name })))
    .filter(
      (e) =>
        e.family === 'IPv4' && !e.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(e.address),
    )
  return [
    ...new Set(
      cards
        .sort((a, b) => Number(/^(en|eth|wl)/.test(b.name)) - Number(/^(en|eth|wl)/.test(a.name)))
        .map((e) => e.address),
    ),
  ]
}
