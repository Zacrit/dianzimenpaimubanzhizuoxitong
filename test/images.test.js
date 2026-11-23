import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { readIconAsDataUrl } from '../src/images.js'

test('readIconAsDataUrl 读取本地图并标准化为 64×64 png dataURL', async () => {
  const p = join(tmpdir(), 'custom-icon-test.png')
  await sharp({
    create: { width: 120, height: 80, channels: 3, background: '#ff0000' }
  })
    .png()
    .toFile(p)

  const dataUrl = await readIconAsDataUrl(p)
  assert.match(dataUrl, /^data:image\/png;base64,/)

  const b64 = dataUrl.split(',')[1]
  const meta = await sharp(Buffer.from(b64, 'base64')).metadata()
  assert.equal(meta.width, 64)
  assert.equal(meta.height, 64)
  assert.equal(meta.format, 'png')
})
