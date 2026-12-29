import allIn from '../../voice-packs/all-in/manifest.json'

// Only these IDs travel over the wire. Keep audio and display strings on each device.
export const phrases = {
  inspect: ['我要验牌', '我要验牌！'],
  fine: ['牌没有问题', '牌没有问题。'],
  punk: ['小瘪三', '小瘪三！'],
  shoes: ['给我擦皮鞋', '给我擦皮鞋！'],
  skip: ['不用看了', '不用看了！'],
  meToo: ['我也没问题', '我也没问题。'],
  acting: ['演得挺贵', '你这把，演得挺贵啊！'],
  river: ['河牌救命', '河牌！救我一命啊！'],
  movie: ['买张电影票', '我跟了，就当买张电影票。'],
  saving: ['这叫省钱', '我这叫省钱，懂吗？'],
  dealer: ['咱俩有仇？', '发牌的，咱俩有仇啊？'],
  sleeve: ['袖子卷起来', '等一下，袖子卷起来！'],
  ...allIn.phrases,
} as const

export type Phrase = keyof typeof phrases
type Group = { name: string; ids: Phrase[] }
const classic: Group[] = [
  { name: '电影原声', ids: ['inspect', 'fine', 'punk', 'shoes', 'skip', 'meToo'] },
  { name: '原创逗趣', ids: ['acting', 'river', 'movie', 'saving', 'dealer', 'sleeve'] },
]
export const packs = [
  { name: '牌桌热梗', groups: classic },
  { name: '梭哈喊话', groups: allIn.groups as Group[] },
]
export const groups = packs.flatMap((pack) => pack.groups)
export function isPhrase(id: unknown): id is Phrase {
  return typeof id === 'string' && Object.hasOwn(phrases, id)
}
export const voiceCooldown = 2500
