import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  resizeImage,
  resizeImageBuffer,
  TARGET_WIDTH,
  TARGET_HEIGHT
} from '../src/image-resize.js'

test('目标尺寸常量为 800×1280', () => {
  assert.equal(TARGET_WIDTH, 800)
  assert.equal(TARGET_HEIGHT, 1280)
})

test('resizeImage 把任意尺寸图片输出为 800×1280 jpeg 文件', async () => {
  const src = join(tmpdir(), 'resize-src.png')
  const out = join(tmpdir(), 'resize-out.jpg')
  await sharp({
    create: { width: 1024, height: 768, channels: 3, background: '#2266aa' }
  })
    .png()
    .toFile(src)

  const resultPath = await resizeImage(src, out)
  assert.equal(resultPath, out)

  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(meta.format, 'jpeg')
})

test('resizeImageBuffer 把缓冲区图片标准化为 800×1280 jpeg', async () => {
  const buf = await sharp({
    create: { width: 600, height: 600, channels: 3, background: '#aa3322' }
  })
    .png()
    .toBuffer()

  const out = await resizeImageBuffer(buf)
  assert.ok(Buffer.isBuffer(out))
  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(meta.format, 'jpeg')
})

test('已经是 800×1280 的图片处理后尺寸保持不变', async () => {
  const src = join(tmpdir(), 'resize-already.jpg')
  await sharp({
    create: { width: 800, height: 1280, channels: 3, background: '#333333' }
  })
    .jpeg()
    .toFile(src)

  const out = await resizeImageBuffer(await sharp(src).toBuffer())
  const meta = await sharp(out).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
})
