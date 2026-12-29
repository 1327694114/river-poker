import { readFileSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { groups, isPhrase, phrases } from '../src/game/voice'

it('gives every allowed phrase one button and one local audio file', () => {
  const ids = groups.flatMap((g) => g.ids).sort()
  expect(ids).toEqual(Object.keys(phrases).sort())
  expect(ids.map((id) => phrases[id][0])).toEqual(
    expect.arrayContaining(['小瘪三', '我要验牌', '牌没有问题', '给我擦皮鞋']),
  )
  expect(isPhrase('__proto__')).toBe(false)
  expect(isPhrase(['inspect'])).toBe(false)
  const files = ['src/assets/voices/', 'voice-packs/all-in/mp3/'].flatMap((path) =>
    readdirSync(path)
      .filter((f) => f.endsWith('.mp3'))
      .map((f) => path + f),
  )
  expect(files.map((f) => f.split('/').at(-1)).sort()).toEqual(ids.map((id) => id + '.mp3'))
  for (const f of files) expect(readFileSync(f).length).toBeGreaterThan(5000)
})
