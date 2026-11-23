// Pollinations 免费生图客户端（无需密钥，纯前端）
// 免费额度：同一 IP 每 45 秒 1 张；超额时接口返回 402/503 并提示 "Retry after Ns"
// 说明：一律走 fetch 拿 blob 再转 dataURL，避免跨域图片污染 canvas 导致导出失败

const ENDPOINT = 'https://image.pollinations.ai/prompt/'
const MIN_GAP = 45000
const STORE_KEY = 'banjin_ai_last_at'

function readLastAt() {
  try {
    const n = Number(localStorage.getItem(STORE_KEY) || 0)
    return Number.isFinite(n) ? n : 0
  } catch (e) {
    return 0
  }
}

function writeLastAt(ts) {
  lastAt = ts
  try {
    localStorage.setItem(STORE_KEY, String(ts))
  } catch (e) { /* 隐私模式下忽略 */ }
}

let lastAt = readLastAt()
let running = false

// 距离下一次可用还需等待多少毫秒
export function waitMs() {
  return Math.max(0, MIN_GAP - (Date.now() - lastAt))
}

export function isBusy() {
  return running
}

function pickSeed(seed) {
  const s = Number(seed)
  return Number.isFinite(s) && s > 0 ? Math.round(s) : Math.floor(Math.random() * 1e6) + 1
}

export function buildRequest({ prompt, width = 800, height = 1280, seed, model = 'flux' }) {
  const p = String(prompt || '').trim()
  const usedSeed = pickSeed(seed)
  const qs = []
  qs.push('width=' + Math.max(64, Math.round(width)))
  qs.push('height=' + Math.max(64, Math.round(height)))
  qs.push('seed=' + usedSeed)
  if (model) qs.push('model=' + encodeURIComponent(model))
  qs.push('nologo=true')
  qs.push('referrer=banjin-card-gen')
  return { url: ENDPOINT + encodeURIComponent(p) + '?' + qs.join('&'), seed: usedSeed }
}

export function buildUrl(o) {
  return buildRequest(o).url
}

function parseRetrySec(text) {
  const m = /retry after\s+(\d+)\s*s/i.exec(String(text || ''))
  if (m) return Number(m[1])
  const m2 = /"retryAfter"\s*:\s*(\d+)/i.exec(String(text || ''))
  return m2 ? Number(m2[1]) : 0
}

function sleep(ms, onTick) {
  const until = Date.now() + ms
  return new Promise((resolve) => {
    const tick = () => {
      const left = until - Date.now()
      if (onTick) onTick(Math.max(0, left))
      if (left <= 0) { resolve(); return }
      setTimeout(tick, Math.min(1000, left))
    }
    tick()
  })
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result || ''))
    fr.onerror = () => reject(new Error('图片读取失败'))
    fr.readAsDataURL(blob)
  })
}

/**
 * 生成一张图。
 * @param {object} o prompt / width / height / seed / model / onStatus(文字) / onCountdown(剩余ms) / signal
 * @returns {Promise<{dataUrl:string,ms:number,attempts:number,url:string}>}
 */
export async function generateImage(o = {}) {
  if (running) throw new Error('已有生成任务在进行，请等它完成')
  running = true
  const started = Date.now()
  const req = buildRequest(o)
  const url = req.url
  const seed = req.seed
  let attempts = 0
  try {
    const pre = waitMs()
    if (pre > 0) {
      o.onStatus && o.onStatus('免费额度冷却中，还需等待 ' + Math.ceil(pre / 1000) + ' 秒…')
      await sleep(pre, o.onCountdown)
    }
    for (let i = 0; i < 3; i++) {
      attempts = i + 1
      o.onStatus && o.onStatus(attempts > 1 ? '第 ' + attempts + ' 次尝试生成…' : '正在生成画面…')
      let res
      try {
        res = await fetch(url, { cache: 'no-store', signal: o.signal })
      } catch (err) {
        if (err && err.name === 'AbortError') throw err
        if (i < 2) {
          o.onStatus && o.onStatus('网络请求失败，5 秒后重试…')
          await sleep(5000, o.onCountdown)
          continue
        }
        throw new Error('网络请求失败：' + (err && err.message ? err.message : '无法连接生成服务'))
      }
      const ct = String(res.headers.get('content-type') || '')
      if (res.ok && ct.indexOf('image') >= 0) {
        const blob = await res.blob()
        writeLastAt(Date.now())
        const dataUrl = await blobToDataUrl(blob)
        o.onStatus && o.onStatus('生成完成（' + ((Date.now() - started) / 1000).toFixed(1) + ' 秒）')
        return { dataUrl, ms: Date.now() - started, attempts, url, seed }
      }
      // 失败：读取接口给的提示，按它要求的时间等待
      let body = ''
      try { body = await res.text() } catch (e) { /* ignore */ }
      let code = ''
      try { code = (JSON.parse(body).error || {}).code || '' } catch (e) { /* 非 JSON */ }
      const retry = parseRetrySec(body)
      const isQuota = res.status === 402 || code === 'FREE_LIMIT'
      const fallbackWait = isQuota ? 46 : 12
      const waitSec = retry > 0 ? retry + 2 : fallbackWait
      if (i >= 2) {
        throw new Error(isQuota
          ? '免费接口额度已用完（每 IP 每 45 秒 1 张），请等待 ' + waitSec + ' 秒后再试'
          : '生成服务暂时不可用（HTTP ' + res.status + '），请稍后再试')
      }
      o.onStatus && o.onStatus((isQuota ? '免费额度已被占用，等待 ' : '服务繁忙，等待 ') + waitSec + ' 秒后自动重试…')
      await sleep(waitSec * 1000, o.onCountdown)
    }
    throw new Error('生成失败，请稍后再试')
  } finally {
    running = false
  }
}
