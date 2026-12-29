import { btn, icon } from './parts'

interface InstallEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const web = /^https?:$/.test(location.protocol)
const macApp = navigator.userAgent.includes('RiverPokerMac/')
const ios =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const display = matchMedia('(display-mode: standalone)')
const supported = window.isSecureContext && 'serviceWorker' in navigator
let promptEvent: InstallEvent | undefined
let installed = display.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone
let ready = false
let failed = false
let updated = false
let help = false

function guide() {
  if (ios) return '用 Safari 打开游戏，轻点「分享」→「添加到主屏幕」，开启「作为网页 App 打开」后添加。'
  if (/Android/.test(navigator.userAgent)) return '打开浏览器菜单，选择「添加到主屏幕」或「安装应用」。'
  if (/Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent))
    return '选择 Safari 的「文件」→「添加到程序坞」，以后就能从程序坞打开。'
  return '在 Chrome 或 Edge 地址栏点安装图标，或从浏览器菜单选择「将网页安装为应用」。'
}

function refresh() {
  const target = document.querySelector<HTMLElement>('#install')
  if (target) target.innerHTML = installPanel()
}

export function installPanel() {
  if (macApp || !web || !import.meta.env.PROD) return ''
  const enabled = !installed && supported && !!promptEvent
  const status = !window.isSecureContext
    ? '局域网在线版'
    : !supported
      ? '当前浏览器不支持离线'
      : failed
        ? '离线准备失败，请联网刷新'
        : ready
          ? '单机离线就绪'
          : '正在准备离线资源…'
  const label = enabled ? '安装应用' : !window.isSecureContext ? '主屏幕' : '如何安装'
  const more = !window.isSecureContext
    ? (ios ? guide() : '可在浏览器菜单中查找「添加到主屏幕」。') +
      ' 此地址需保持房主电脑和网络在线。离线安装需要受信任的 HTTPS 地址。'
    : guide()
  return `<div class="install-row">
    <img src="./icons/river-192.png" alt="" width="44" height="44">
    <div><b>River Poker</b><small>${ready ? icon('Check') : ''}${status}</small></div>
    ${installed ? '' : btn('install', help ? '收起' : label, enabled ? 'Download' : '', 'light')}
  </div>${help && !installed ? `<p>${more}</p>` : ''}
    ${updated ? '<p>新版本已就绪，关闭所有牌桌窗口后重新打开即可更新。</p>' : ''}`
}

export async function install() {
  const event = promptEvent
  if (!event || help) {
    help = !help
  } else {
    promptEvent = undefined
    try {
      await event.prompt()
      installed ||= (await event.userChoice).outcome === 'accepted'
    } catch {
      help = true
    }
  }
  refresh()
}

export function prepareInstall() {
  if (!web || macApp || !import.meta.env.PROD || !supported) return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    promptEvent = event as InstallEvent
    help = false
    refresh()
  })
  window.addEventListener('appinstalled', () => {
    installed = true
    promptEvent = undefined
    refresh()
  })
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      function check() {
        ready = !!registration.active
        updated = !!registration.waiting && ready
        failed = !ready && !registration.installing && !registration.waiting
        refresh()
      }
      function watch() {
        registration.installing?.addEventListener('statechange', check)
        check()
      }
      registration.addEventListener('updatefound', watch)
      watch()
      void navigator.serviceWorker.ready.then(check)
    })
    .catch(() => {
      ready = !!navigator.serviceWorker.controller
      failed = !ready
      refresh()
    })
}
