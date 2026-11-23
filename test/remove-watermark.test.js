import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  normalizeRegion,
  blurRegionBuffer,
  removeWatermark,
  DEFAULT_BLUR_SIGMA
} from '../src/remove-watermark.js'

test('默认模糊强度为正数', () => {
  assert.ok(DEFAULT_BLUR_SIGMA > 0)
})

test('normalizeRegion 原样返回合法区域', () => {
  const r = normalizeRegion({ left: 10, top: 20, width: 100, height: 50 }, 800, 1280)
  assert.deepEqual(r, { left: 10, top: 20, width: 100, height: 50 })
})

test('normalizeRegion 钳制超出图片边界的区域', () => {
  const r = normalizeRegion({ left: -5, top: 700, width: 300, height: 9999 }, 800, 1280)
  assert.equal(r.left, 0)
  assert.equal(r.top, 700)
  assert.ok(r.width <= 800)
  assert.ok(r.height <= 1280 - 700)
})

test('normalizeRegion 对完全越界区域返回 null', () => {
  assert.equal(normalizeRegion({ left: 900, top: 0, width: 50, height: 50 }, 800, 1280), null)
})

test('blurRegionBuffer 保持原图尺寸且模糊区域像素发生变化', async () => {
  const src = await sharp({
    create: { width: 200, height: 200, channels: 3, background: '#102030' }
  })
    .png()
    .toBuffer()

  const out = await blurRegionBuffer(src, [{ left: 50, top: 50, width: 80, height: 80 }])
  assert.ok(Buffer.isBuffer(out))
  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 200)
  assert.equal(meta.height, 200)

  const before = await sharp(src).raw().toBuffer()
  const after = await sharp(out).raw().toBuffer()
  assert.notDeepEqual(after, before)
})

test('removeWatermark 输出文件并保持格式与尺寸', async () => {
  const src = join(tmpdir(), 'wm-src.png')
  const out = join(tmpdir(), 'wm-out.png')
  await sharp({
    create: { width: 320, height: 240, channels: 3, background: '#445566' }
  })
    .png()
    .toFile(src)

  const resultPath = await removeWatermark(src, out, [
    { left: 10, top: 10, width: 120, height: 40 }
  ])
  assert.equal(resultPath, out)
  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 320)
  assert.equal(meta.height, 240)
  assert.equal(meta.format, 'png')
})
