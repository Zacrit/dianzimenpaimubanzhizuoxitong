import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { compositePoster } from '../src/ai-poster.js'
import { DEFAULT_CONFIG } from '../src/render.js'

// 模拟 AI 生成的深色科技背景（真实环境由火山接口返回）
const bg = await sharp({
  create: {
    width: 1024,
    height: 1792,
    channels: 3,
    background: { r: 12, g: 22, b: 44 }
  }
})
  .jpeg()
  .toBuffer()

const out = await compositePoster(bg, { ...DEFAULT_CONFIG, roomName: '银河竞技者', machineNo: 'A08' })
await writeFile('output/ai-poster-preview.jpg', out)
console.log('written', out.length)
