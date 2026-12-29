import { isIP } from 'node:net'
import type { IncomingMessage } from 'node:http'

export type Internet = { origin: string; hostKey?: string; proxy?: boolean }

export function internetConfig(env: NodeJS.ProcessEnv): Internet | undefined {
  if (!env.RIVER_PUBLIC_URL) return
  const url = new URL(env.RIVER_PUBLIC_URL)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.href !== url.origin + '/' || !(url.protocol === 'https:' || (local && url.protocol === 'http:')))
    throw Error('RIVER_PUBLIC_URL 需使用 HTTPS 根地址，本机测试可用 http://127.0.0.1:4180')
  const hostKey = env.RIVER_HOST_KEY || undefined
  if (hostKey && (hostKey.length < 8 || hostKey.length > 128)) throw Error('开房密钥长度应为 8 到 128 个字符')
  return { origin: url.origin, hostKey, proxy: env.RIVER_TRUST_PROXY === '1' }
}

// Only the isolated cloud container trusts this header. Caddy overwrites it.
export function addressOf(req: IncomingMessage, config: Internet) {
  const ip = req.headers['x-real-ip']
  if (config.proxy && typeof ip === 'string' && isIP(ip)) return ip
  return req.socket.remoteAddress || 'unknown'
}

// Bound the size and lifetime of per-IP counters, including failed handshakes.
export class Limits {
  private counts = new Map<string, { until: number; count: number }>()
  take(key: string, limit: number, windowMs = 60000) {
    const now = Date.now()
    const old = this.counts.get(key)
    if (old && old.until > now) return ++old.count <= limit
    if (this.counts.size >= 4096) {
      for (const [k, v] of this.counts) if (v.until <= now) this.counts.delete(k)
      if (this.counts.size >= 4096) return false
    }
    this.counts.set(key, { until: now + windowMs, count: 1 })
    return true
  }
}
