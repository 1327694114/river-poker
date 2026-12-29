import QRCode from 'qrcode'
export function inviteQr(link: string) {
  const q = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules
  const margin = 4
  let path = ''
  for (let y = 0; y < q.size; y++)
    for (let x = 0; x < q.size; x++) {
      if (q.get(y, x)) path += 'M' + x + ' ' + y + 'h1v1h-1z'
    }
  return `<svg class="invite-qr" role="img" aria-label="扫码加入房间" shape-rendering="crispEdges" viewBox="-${margin} -${margin} ${q.size + 2 * margin} ${q.size + 2 * margin}"><rect x="-4" y="-4" width="100%" height="100%" fill="white"/><path d="${path}" fill="#120f0c"/></svg>`
}
