/* ============================================================
   dp-tools-api.cjs —— 素材工具 HTTP API（/api/tools/*）
   把制作系统里的素材工具暴露成 JSON 接口，供外部 Agent / 局域网调用：

     GET  /api/tools                   工具目录
     POST /api/tools/image/resize      图片尺寸调整（自定义宽高，cover / contain，jpg / png）
     POST /api/tools/image/watermark   图片去水印（对指定矩形区域做模糊）
     POST /api/tools/video/convert     视频格式转换（H.264 MP4，≤10MB）
     POST /api/tools/poster/render     生成门牌素材（配置卡 / 背景底图 / 整屏海报 / 机位状态图）

   图片/视频统一用 base64 dataURL（或纯 base64）在 JSON 里收发；返回 { ok, ... }，
   失败返回 { ok: false, msg }。挂载在 scripts/serve-web.cjs 的 /api/tools 前缀。
   ============================================================ */
const fs = require('node:fs')
const fsp = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const sharp = require('sharp')

const MAX_BODY = 84 * 1024 * 1024
const MIN_SIDE = 16
const MAX_SIDE = 8192
const MAX_VIDEO_INPUT = 60 * 1024 * 1024

const TOOL_CATALOG = [
  {
    name: 'image/resize',
    method: 'POST',
    path: '/api/tools/image/resize',
    description: '图片尺寸调整：把图片改成指定宽高（16–8192），cover 裁剪填满 / contain 完整留边补黑，输出 jpeg 或 png',
    params: { image: 'base64 或 dataURL', width: '目标宽', height: '目标高', fit: 'cover|contain（默认 cover）', format: 'jpeg|png（默认 jpeg）', quality: 'jpeg 质量 1-100（默认 90）' }
  },
  {
    name: 'image/watermark',
    method: 'POST',
    path: '/api/tools/image/watermark',
    description: '图片去水印：对给定矩形区域做高斯模糊（可多个区域）',
    params: { image: 'base64 或 dataURL', regions: '[{x,y,width,height}] 原图像素坐标', sigma: '模糊强度（默认 20）', format: 'png|jpeg（默认 png）' }
  },
  {
    name: 'video/convert',
    method: 'POST',
    path: '/api/tools/video/convert',
    description: '视频格式转换：用 ffmpeg 转成 H.264 MP4 并压到 maxBytes 以内（默认 10MB），可指定输出宽高与填充方式；指定宽高时会自动去除源画面自带黑边',
    params: { video: 'base64 或 dataURL', fileName: '原文件名（用于判断容器扩展名，默认 input.mp4）', width: '可选：目标宽 16-4096', height: '可选：目标高 16-4096', fit: 'cover|contain（默认 cover）', maxBytes: '大小上限（默认 10MB，最大 10MB）' }
  },
  {
    name: 'poster/render',
    method: 'POST',
    path: '/api/tools/poster/render',
    description: '生成门牌素材：card 配置卡(800×1280) / background 背景底图(panel 800×880 或 full 800×1280) / poster 整屏海报(800×1280) / seat 机位状态图(96×88 PNG)',
    params: { kind: 'card|background|poster|seat', config: '门牌配置（字段同 DEFAULT_CONFIG：roomName/subtitle/machineNo/themeId/posterStyle/size/items...）', topImage: '可选：顶部图片 base64/dataURL（会裁成 800×520）', seatState: 'kind=seat 时 online|offline|both（默认 both）', seatColor: 'kind=seat 时可自定义颜色 #rrggbb' }
  }
]

function send (res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
  return obj
}

function readJson (req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (e) {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

// 解析 base64 / dataURL 输入，返回 Buffer
function decodeInput (input, label = '图片') {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error(`缺少${label}数据`)
  }
  const s = input.trim()
  const m = /^data:([^;,]*)(;base64)?,/s.exec(s)
  if (m) {
    if (!m[2]) throw new Error(`${label} dataURL 必须是 base64 编码`)
    const b64 = s.slice(m[0].length)
    const buf = Buffer.from(b64, 'base64')
    if (!buf.length) throw new Error(`${label}数据为空`)
    return buf
  }
  const buf = Buffer.from(s, 'base64')
  if (!buf.length) throw new Error(`${label}数据为空`)
  return buf
}

function toDataUrl (mime, buffer) {
  return `data:${mime};base64,${buffer.toString('base64')}`
}

function clampSide (value, name) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n <= 0) throw new Error(`缺少或非法的 ${name}`)
  if (n < MIN_SIDE || n > MAX_SIDE) throw new Error(`${name} 需在 ${MIN_SIDE}–${MAX_SIDE} 之间`)
  return n
}

async function toolResize (body) {
  const input = decodeInput(body.image, '图片')
  const width = clampSide(body.width, 'width')
  const height = clampSide(body.height, 'height')
  const fit = body.fit === 'contain' ? 'contain' : 'cover'
  const format = body.format === 'png' ? 'png' : 'jpeg'
  const quality = Math.min(100, Math.max(40, Math.round(Number(body.quality) || 90)))
  let meta
  try {
    meta = await sharp(input).metadata()
  } catch (e) {
    throw new Error('无法识别的图片格式：' + (e && e.message ? e.message : String(e)))
  }
  const pipeline = sharp(input)
    .rotate()
    .resize(width, height, { fit, background: '#000000' })
  let out
  if (format === 'png') out = await pipeline.png().withMetadata({ density: 96 }).toBuffer()
  else out = await pipeline.jpeg({ quality }).withMetadata({ density: 96 }).toBuffer()
  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  return {
    ok: true,
    width,
    height,
    fit,
    format,
    bytes: out.length,
    mime,
    source: { width: meta.width || 0, height: meta.height || 0, format: meta.format || '' },
    dataUrl: toDataUrl(mime, out)
  }
}

function normalizeRegions (raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('缺少 regions（要去水印的矩形区域数组）')
  return raw.map((r, i) => {
    if (!r || typeof r !== 'object') throw new Error(`regions[${i}] 不是对象`)
    const left = r.left != null ? r.left : r.x
    const top = r.top != null ? r.top : r.y
    const width = r.width != null ? r.width : r.w
    const height = r.height != null ? r.height : r.h
    const reg = { left: Number(left), top: Number(top), width: Number(width), height: Number(height) }
    if (Object.values(reg).some((n) => !Number.isFinite(n))) {
      throw new Error(`regions[${i}] 需要数字字段 x/y/width/height`)
    }
    return reg
  })
}

async function toolWatermark (body) {
  const input = decodeInput(body.image, '图片')
  const regions = normalizeRegions(body.regions)
  const { blurRegionBuffer, DEFAULT_BLUR_SIGMA } = await import('../src/remove-watermark.js')
  const sigma = Number(body.sigma) > 0 ? Number(body.sigma) : DEFAULT_BLUR_SIGMA
  const meta = await sharp(input).metadata().catch(() => {
    throw new Error('无法识别的图片格式')
  })
  const blurred = await blurRegionBuffer(input, regions, sigma)
  const format = body.format === 'jpeg' || body.format === 'jpg' ? 'jpeg' : 'png'
  const out = format === 'jpeg' ? await sharp(blurred).jpeg({ quality: 92 }).toBuffer() : await sharp(blurred).png().toBuffer()
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png'
  return {
    ok: true,
    width: meta.width,
    height: meta.height,
    format,
    bytes: out.length,
    mime,
    regions: regions.length,
    dataUrl: toDataUrl(mime, out)
  }
}

async function toolVideo (body) {
  const input = decodeInput(body.video || body.image, '视频')
  if (input.length > MAX_VIDEO_INPUT) {
    throw new Error(`视频过大（${(input.length / 1024 / 1024).toFixed(1)}MB，上限 ${MAX_VIDEO_INPUT / 1024 / 1024}MB）`)
  }
  const { convertVideo, MAX_SIZE_BYTES, normalizeTargetSide } = await import('../src/video-convert.js')
  const reqMax = Number(body.maxBytes)
  const maxBytes = Number.isFinite(reqMax) && reqMax > 0 ? Math.min(MAX_SIZE_BYTES, Math.max(200 * 1024, Math.round(reqMax))) : MAX_SIZE_BYTES
  const width = normalizeTargetSide(body.width)
  const height = normalizeTargetSide(body.height)
  if ((width > 0) !== (height > 0)) throw new Error('width 和 height 需同时提供')
  const fit = body.fit === 'contain' ? 'contain' : 'cover'
  const rawExt = path.extname(String(body.fileName || '')).toLowerCase()
  const ext = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : '.mp4'
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'dp-video-'))
  const inPath = path.join(dir, `input${ext}`)
  const outPath = path.join(dir, 'output.mp4')
  try {
    await fsp.writeFile(inPath, input)
    const duration = await (async () => {
      const mod = await import('../src/video-convert.js')
      return mod.probeDuration(inPath).catch(() => 0)
    })()
    await convertVideo(inPath, outPath, {
      maxBytes,
      duration: duration || undefined,
      width: width || undefined,
      height: height || undefined,
      fit
    })
    const out = await fsp.readFile(outPath)
    return {
      ok: true,
      mime: 'video/mp4',
      bytes: out.length,
      width: width || 0,
      height: height || 0,
      fit,
      duration: Math.round(duration * 10) / 10,
      dataUrl: toDataUrl('video/mp4', out)
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

async function toolRender (body) {
  const kind = String(body.kind || 'card').trim().toLowerCase()
  if (!['card', 'background', 'poster', 'seat'].includes(kind)) {
    throw new Error(`未知素材类型：${kind}（支持 card / background / poster / seat）`)
  }
  const { DEFAULT_CONFIG, renderCard } = await import('../src/render.js')
  const rawConfig = body.config && typeof body.config === 'object' ? body.config : {}
  const config = { ...structuredClone(DEFAULT_CONFIG), ...structuredClone(rawConfig) }
  if (Array.isArray(rawConfig.items)) config.items = structuredClone(rawConfig.items)

  let topDataUrl = null
  if (body.topImage) {
    const { buildTopImage } = await import('../src/images.js')
    const tmp = path.join(os.tmpdir(), `dp-top-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.png`)
    await fsp.writeFile(tmp, decodeInput(body.topImage, '顶部图片'))
    try {
      topDataUrl = await buildTopImage(tmp)
    } finally {
      await fsp.rm(tmp, { force: true }).catch(() => {})
    }
  }

  const images = []
  if (kind === 'card') {
    const buf = await renderCard(structuredClone(config), topDataUrl)
    images.push({ name: 'card.jpg', mime: 'image/jpeg', width: 800, height: 1280, buffer: buf })
  } else if (kind === 'background') {
    const { renderBackground } = await import('../src/background.js')
    config.size = config.size === 'full' ? 'full' : 'panel'
    const buf = await renderBackground(config, topDataUrl)
    const width = 800
    const height = config.size === 'full' ? 1280 : 880
    images.push({ name: `background-${config.size}.jpg`, mime: 'image/jpeg', width, height, buffer: buf })
  } else if (kind === 'poster') {
    const { renderPoster } = await import('../src/poster.js')
    const buf = await renderPoster(config)
    images.push({ name: 'poster.jpg', mime: 'image/jpeg', width: 800, height: 1280, buffer: buf })
  } else if (kind === 'seat') {
    const { renderSeatIcon } = await import('../src/seat-icon.js')
    const state = ['online', 'offline', 'both'].includes(body.seatState) ? body.seatState : 'both'
    const states = state === 'both' ? ['online', 'offline'] : [state]
    for (const s of states) {
      const tmp = path.join(os.tmpdir(), `dp-seat-${s}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.png`)
      await renderSeatIcon(
        { themeId: config.themeId, themeOverrides: config.themeOverrides || {}, state: s, color: body.seatColor || undefined },
        tmp
      )
      const buf = await fsp.readFile(tmp)
      await fsp.rm(tmp, { force: true }).catch(() => {})
      images.push({ name: `seat-${s}.png`, mime: 'image/png', width: 96, height: 88, buffer: buf })
    }
  }

  return {
    ok: true,
    kind,
    images: images.map((img) => ({
      name: img.name,
      mime: img.mime,
      width: img.width,
      height: img.height,
      bytes: img.buffer.length,
      dataUrl: toDataUrl(img.mime, img.buffer)
    }))
  }
}

async function handle (req, res) {
  let url
  try {
    url = new URL(req.url, 'http://localhost')
  } catch (e) {
    return send(res, { ok: false, msg: '地址不合法' }, 400)
  }
  const p = url.pathname
  const method = req.method || 'GET'
  try {
    if (p === '/api/tools' && method === 'GET') {
      return send(res, { ok: true, tools: TOOL_CATALOG })
    }
    if (method !== 'POST') {
      return send(res, { ok: false, msg: `接口 ${p} 仅支持 POST` }, 405)
    }
    let body
    try {
      body = await readJson(req)
    } catch (e) {
      return send(res, { ok: false, msg: e.message || '请求体有误' }, 400)
    }
    if (p === '/api/tools/image/resize') return send(res, await toolResize(body))
    if (p === '/api/tools/image/watermark') return send(res, await toolWatermark(body))
    if (p === '/api/tools/video/convert') return send(res, await toolVideo(body))
    if (p === '/api/tools/poster/render') return send(res, await toolRender(body))
    return send(res, { ok: false, msg: '未知接口：' + p }, 404)
  } catch (err) {
    console.error('[dp-tools]', p, err)
    return send(res, { ok: false, msg: err && err.message ? err.message : String(err) })
  }
}

module.exports = {
  handle,
  // 以下导出给测试用
  toolResize,
  toolWatermark,
  toolVideo,
  toolRender,
  decodeInput,
  TOOL_CATALOG
}