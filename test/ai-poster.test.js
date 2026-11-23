import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { compositePoster, renderAiPoster } from '../src/ai-poster.js'
import { DEFAULT_CONFIG } from '../src/render.js'

function makeBackground() {
  return sharp({
    create: {
      width: 800,
      height: 1280,
      channels: 3,
      background: { r: 10, g: 20, b: 40 }
    }
  }).jpeg().toBuffer()
}

async function countBrightPixels(buf) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true })
  const c = info.channels
  let n = 0
  for (let p = 0; p < data.length; p += c) {
    if (data[p] + data[p + 1] + data[p + 2] > 420) n++
  }
  return n
}

test('compositePoster 输出 800×1280 JPEG，density 72', async () => {
  const out = await compositePoster(await makeBackground(), DEFAULT_CONFIG)
  const meta = await sharp(out).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(meta.density, 72)
})

test('叠加后出现浅色图标/文字像素（与纯背景不同）', async () => {
  const bg = await makeBackground()
  const before = await countBrightPixels(bg)
  const after = await countBrightPixels(await compositePoster(bg, DEFAULT_CONFIG))
  assert.equal(before, 0)
  assert.ok(after > 200, `应叠加大量亮色内容，实际 ${after}`)
})

test('renderAiPoster 注入背景时无需调用接口即可合成', async () => {
  const out = await renderAiPoster(DEFAULT_CONFIG, {}, { backgroundBuffer: await makeBackground() })
  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
})

test('未注入背景且无 API Key 时抛出接口配置错误', async () => {
  await assert.rejects(
    () => renderAiPoster(DEFAULT_CONFIG, { apiKey: '' }),
    /API Key/
  )
})
