// 门牌后台（ESL 平台）官方模板：把当前画布转成官方 child_list（底板图 + 文本），并上传
const CARD_W = 800
const CARD_H = 1280

function uuidv4() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function colorToHex(fill, fallback) {
  if (!fill) return fallback
  if (typeof fill === 'string') return fill
  // 渐变等复杂填充无法直接映射，退回兜底色
  return fallback
}

function absoluteRect(o) {
  const r = o.getBoundingRect(true)
  return {
    x: Math.round(r.left),
    y: Math.round(r.top),
    w: Math.max(1, Math.round(r.width)),
    h: Math.max(1, Math.round(r.height))
  }
}

// 导出两张图：完整成品（含文字，用作预览图）与纯底板（隐藏文字，含背景/图标/装饰）
export function exportTemplateImages(canvas) {
  if (!canvas) throw new Error('画布未初始化')
  const vpt = canvas.viewportTransform.slice()
  canvas.setViewportTransform([1, 0, 0, 1, 0, 0])
  const phs = canvas.getObjects().filter((o) => o._ph)
  const phVis = phs.map((o) => o.visible)
  phs.forEach((o) => o.set('visible', false))
  canvas.renderAll()

  const texts = canvas.getObjects().filter((o) => o.type === 'i-text' || o.type === 'text' || o.type === 'textbox')
  const textVis = texts.map((o) => o.visible)

  const full = canvas.toDataURL({ format: 'png', multiplier: 1, left: 0, top: 0, width: CARD_W, height: CARD_H })

  texts.forEach((o) => o.set('visible', false))
  canvas.renderAll()
  const bg = canvas.toDataURL({ format: 'png', multiplier: 1, left: 0, top: 0, width: CARD_W, height: CARD_H })

  texts.forEach((o, i) => o.set('visible', textVis[i]))
  phs.forEach((o, i) => o.set('visible', phVis[i]))
  canvas.renderAll()
  canvas.setViewportTransform(vpt)
  canvas.requestRenderAll()

  return { full, bg }
}

// 画布 → 官方 child_list：底板图（整屏）+ 文本元素
export function buildChildList(canvas, opts = {}) {
  if (!canvas) return []
  const list = []
  const fallbackColor = opts.textColor || '#FFFFFF'

  // 1) 底板：整屏 800×1280 图片，保留背景、图标、装饰
  const bgUrl = opts.bgUrl || ''
  if (bgUrl) {
    list.push({
      uuid: uuidv4(),
      name: '图片',
      x: 0,
      y: 0,
      w: CARD_W,
      h: CARD_H,
      angle: 0,
      type: 'image',
      operation: { lock: false, invisible: false },
      desc: { src: bgUrl, borderRadius: 0 },
      extension: {
        ex_type: 'image',
        bind: '',
        itemNo: '',
        statusRole: '',
        onlineSrc: '',
        offlineSrc: '',
        swiper_list: [],
        swiper_interval: 5,
        swiper_enabled: false,
        lin_src: bgUrl,
        src: bgUrl
      }
    })
  }

  // 2) 文本：按真实字形宽度留足余量，避免后台渲染时被裁切
  const objects = canvas.getObjects().filter((o) => o.visible !== false)
  for (const o of objects) {
    if (!o || o._ph) continue
    if (o.type !== 'i-text' && o.type !== 'text' && o.type !== 'textbox') continue
    const rawText = String(o.text == null ? '' : o.text)
    const text = rawText.replace(/\r?\n+/g, ' ').trim()
    if (!text) continue

    const box = absoluteRect(o)
    const scaleY = o.scaleY || 1
    const fontSize = Math.max(1, Math.round((o.fontSize || 16) * scaleY))
    // 给字体差异和字距差异留余量：约 1.2 倍字号宽度 + 12px，且不超出画布右边界
    const padW = Math.round(fontSize * 1.2) + 12
    const maxW = CARD_W - box.x
    const w = Math.min(Math.max(box.w + padW, box.w), Math.max(1, maxW))

    list.push({
      uuid: uuidv4(),
      name: '文本',
      x: box.x,
      y: box.y,
      w: w,
      h: Math.max(1, box.h + 6),
      angle: Math.round(o.angle || 0),
      type: 'text',
      operation: { lock: false, invisible: false },
      desc: {
        text,
        color: colorToHex(o.fill, fallbackColor),
        fontSize,
        fontWeight: o.fontWeight === 'bold' ? 'bold' : 'normal',
        textAlign: 'left',
        fontFamily: o.fontFamily || 'sans-serif',
        borderRadius: 0,
        borderWidth: 0
      },
      extension: { ex_type: 'text', bind: '', itemNo: '', statusRole: '' }
    })
  }

  return list
}

// 组装官方上传请求体（与 login/模板上传原始接口 一致）
export function buildTemplatePayload({ config, childList, name, category, businessType, previewImage }) {
  const tplName = (name || '').trim() || ((config.roomName || '门牌模板') + (config.machineNo ? '-' + config.machineNo : ''))
  const content = {
    name: tplName,
    resolution: CARD_W + '*' + CARD_H,
    templateCategory: category || '官方模板',
    type: 'cus',
    itemNum: childList.length,
    status: 0,
    thumbnail: previewImage || '',
    width: CARD_W,
    height: CARD_H,
    contextWidth: CARD_W,
    contextHeight: CARD_H,
    devicePixelRatio: 1,
    onlyRender: false,
    disableKeyboard: true,
    child_list: childList,
    cls: '20',
    unit_price: 'kg',
    video_num: 0
  }
  return {
    name: tplName,
    resolution: CARD_W + '*' + CARD_H,
    templateCategory: category || '官方模板',
    type: 'cus',
    width: CARD_W,
    height: CARD_H,
    child_list: childList,
    businessType: businessType || 'internet_bar',
    templateName: tplName,
    itemNum: childList.length,
    previewImage: previewImage || '',
    configId: null,
    templateContent: JSON.stringify(content)
  }
}

// 把 dataURL 图片上传到门牌后台素材库，返回可访问 URL
export async function uploadImage({ session, dataUrl, filename }) {
  const resp = await fetch('/local-api/upload-image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: session.baseUrl,
      token: session.token,
      cookie: session.cookie || '',
      dataUrl,
      filename
    })
  })
  let json = null
  try { json = await resp.json() } catch (e) { /* ignore */ }
  if (!resp.ok || !json || !json.ok) {
    throw new Error((json && json.message) || ('图片上传失败（HTTP ' + resp.status + '）'))
  }
  return json.url
}

// 提交模板到本地代理，由代理带 token 转发到门牌后台
export async function pushOfficialTemplate({ session, payload }) {
  const resp = await fetch('/local-api/upload-template', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: session.baseUrl,
      token: session.token,
      cookie: session.cookie || '',
      payload
    })
  })
  let json = null
  try { json = await resp.json() } catch (e) { /* ignore */ }
  if (!resp.ok || !json || !json.ok) {
    throw new Error((json && json.message) || ('上传失败（HTTP ' + resp.status + '）'))
  }
  return json
}
