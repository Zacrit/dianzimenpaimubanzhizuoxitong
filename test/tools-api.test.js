import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import sharp from 'sharp'
import dpTools from '../scripts/dp-tools-api.cjs'

const { toolResize, toolWatermark, toolRender, TOOL_CATALOG } = dpTools

async function makePng (width, height, background = '#204060') {
  return sharp({ create: { width, height, channels: 3, background } }).png().toBuffer()
}

function toDataUrl (mime, buf) {
  return `data:${mime};base64,${buf.toString('base64')}`
}

test('工具目录包含 resize / watermark / video / render', () => {
  const names = TOOL_CATALOG.map((t) => t.name)
  assert.deepEqual(names, ['image/resize', 'image/watermark', 'video/convert', 'poster/render'])
})

test('image/resize：按自定义宽高输出 cover JPEG 与 contain PNG', async () => {
  const src = await makePng(300, 200)
  const cover = await toolResize({ image: toDataUrl('image/png', src), width: 800, height: 1280, fit: 'cover', format: 'jpeg' })
  assert.equal(cover.ok, true)
  assert.equal(cover.width, 800)
  assert.equal(cover.height, 1280)
  assert.equal(cover.format, 'jpeg')
  assert.equal(cover.mime, 'image/jpeg')
  assert.deepEqual(cover.source, { width: 300, height: 200, format: 'png' })
  assert.match(cover.dataUrl, /^data:image\/jpeg;base64,/)
  const coverMeta = await sharp(Buffer.from(cover.dataUrl.split(',')[1], 'base64')).metadata()
  assert.equal(coverMeta.width, 800)
  assert.equal(coverMeta.height, 1280)
  assert.equal(coverMeta.format, 'jpeg')

  const contain = await toolResize({ image: src.toString('base64'), width: 200, height: 200, fit: 'contain', format: 'png' })
  assert.equal(contain.format, 'png')
  const containBuf = Buffer.from(contain.dataUrl.split(',')[1], 'base64')
  const containMeta = await sharp(containBuf).metadata()
  assert.equal(containMeta.width, 200)
  assert.equal(containMeta.height, 200)
  assert.equal(containMeta.format, 'png')
})

test('image/resize：缺少宽高或超出范围时报错', async () => {
  const src = await makePng(100, 100)
  const dataUrl = toDataUrl('image/png', src)
  await assert.rejects(() => toolResize({ image: dataUrl, height: 100 }), /width/)
  await assert.rejects(() => toolResize({ image: dataUrl, width: 8, height: 100 }), /width/)
  await assert.rejects(() => toolResize({ image: dataUrl, width: 100, height: 99999 }), /height/)
  await assert.rejects(() => toolResize({ width: 100, height: 100 }), /图片/)
  await assert.rejects(() => toolResize({ image: 'not-an-image', width: 100, height: 100 }), /图片格式/)
})

test('image/watermark：指定矩形区域被模糊，输出尺寸不变', async () => {
  const src = await makePng(200, 200, '#102030')
  const out = await toolWatermark({
    image: toDataUrl('image/png', src),
    regions: [{ x: 40, y: 40, width: 80, height: 60 }]
  })
  assert.equal(out.ok, true)
  assert.equal(out.width, 200)
  assert.equal(out.height, 200)
  assert.equal(out.format, 'png')
  assert.equal(out.regions, 1)
  const outBuf = Buffer.from(out.dataUrl.split(',')[1], 'base64')
  const meta = await sharp(outBuf).metadata()
  assert.equal(meta.width, 200)
  assert.equal(meta.height, 200)
  await assert.rejects(() => toolWatermark({ image: toDataUrl('image/png', src), regions: [] }), /regions/)
  await assert.rejects(() => toolWatermark({ image: toDataUrl('image/png', src), regions: [{ x: 1 }] }), /regions\[0\]/)
})

test('poster/render：生成配置卡 / 背景 / 机位状态图', async () => {
  const card = await toolRender({ kind: 'card', config: { roomName: '测试包间', themeId: 'tech-blue' } })
  assert.equal(card.ok, true)
  assert.equal(card.images.length, 1)
  assert.equal(card.images[0].mime, 'image/jpeg')
  assert.equal(card.images[0].width, 800)
  assert.equal(card.images[0].height, 1280)
  assert.match(card.images[0].dataUrl, /^data:image\/jpeg;base64,/)

  const bg = await toolRender({ kind: 'background', config: { themeId: 'esports-purple', size: 'panel', items: [{ icon: 'cpu', label: 'CPU', value: '' }] } })
  assert.equal(bg.images[0].width, 800)
  assert.equal(bg.images[0].height, 880)

  const seat = await toolRender({ kind: 'seat', config: { themeId: 'tech-blue' }, seatState: 'both' })
  assert.equal(seat.images.length, 2)
  assert.deepEqual(seat.images.map((i) => i.name), ['seat-online.png', 'seat-offline.png'])
  assert.equal(seat.images[0].mime, 'image/png')
  assert.equal(seat.images[0].width, 96)
  assert.equal(seat.images[0].height, 88)

  await assert.rejects(() => toolRender({ kind: 'nope' }), /未知素材类型/)
})

test('HTTP 接口：GET /api/tools 返回目录，POST /api/tools/image/resize 正常工作，未知路径 404，非法 JSON 400', async () => {
  const server = createServer((req, res) => dpTools.handle(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  const base = `http://127.0.0.1:${port}`
  try {
    const catalog = await (await fetch(`${base}/api/tools`)).json()
    assert.equal(catalog.ok, true)
    assert.ok(catalog.tools.some((t) => t.name === 'image/resize'))

    const src = await makePng(120, 90)
    const res = await fetch(`${base}/api/tools/image/resize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: toDataUrl('image/png', src), width: 240, height: 180 })
    })
    const json = await res.json()
    assert.equal(json.ok, true)
    assert.equal(json.width, 240)

    const notFound = await fetch(`${base}/api/tools/unknown`, { method: 'POST', body: '{}' })
    assert.equal(notFound.status, 404)
    assert.equal((await notFound.json()).ok, false)

    const badJson = await fetch(`${base}/api/tools/image/resize`, { method: 'POST', body: '{oops' })
    assert.equal(badJson.status, 400)

    const badMethod = await fetch(`${base}/api/tools/image/resize`)
    assert.equal(badMethod.status, 405)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})