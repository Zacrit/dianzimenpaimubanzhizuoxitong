// 截取界面示意各屏
const fs = require('fs')
const path = require('path')
const PORT = 9360
const PAGE_URL = 'file:///D:/banjin-card-gen/docs/ui-mockup/mockup.html'
const OUT = 'D:\\banjin-card-gen\\docs\\ui-mockup'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
  const t = list.find((x) => x.type === 'page')
  const ws = new WebSocket(t.webSocketDebuggerUrl)
  let id = 0
  const pend = new Map()
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) }
  }
  await new Promise((r) => { ws.onopen = r })
  const send = (method, params = {}) => new Promise((res) => { const mid = ++id; pend.set(mid, res); ws.send(JSON.stringify({ id: mid, method, params })) })
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
    if (r.result && r.result.exceptionDetails) console.log('JS ERR', JSON.stringify(r.result.exceptionDetails).slice(0, 300))
    return r.result && r.result.result ? r.result.result.value : null
  }

  await send('Page.enable')
  await send('Runtime.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 1620, height: 1040, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url: PAGE_URL + '?t=' + Date.now() })
  await sleep(2500)

  const ids = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 's12', 's13']
  for (const key of ids) {
    const rect = await ev(`(() => { const el = document.getElementById('${key}'); if (!el) return null; el.scrollIntoView({block:'start'}); const r = el.getBoundingClientRect(); return { x: r.x + window.scrollX, y: r.y + window.scrollY, w: r.width, h: r.height } })()`)
    if (!rect) { console.log('missing', key); continue }
    await sleep(250)
    const s = await send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.w), height: Math.round(rect.h), scale: 1 },
      captureBeyondViewport: true
    })
    const file = path.join(OUT, key + '.png')
    fs.writeFileSync(file, Buffer.from(s.result.data, 'base64'))
    console.log('shot', file, rect.w + 'x' + rect.h)
  }
  ws.close()
  setTimeout(() => process.exit(0), 200)
})().catch((e) => { console.log('fatal ' + (e.stack || e)); process.exit(1) })
