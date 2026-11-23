import { writeFile } from 'node:fs/promises'
import { renderPoster, POSTER_STYLES } from '../src/poster.js'
import { DEFAULT_CONFIG } from '../src/render.js'

const base = { ...DEFAULT_CONFIG, roomName: '银河竞技者', machineNo: 'A08' }

for (const s of POSTER_STYLES) {
  const out = await renderPoster({ ...base, posterStyle: s.id })
  await writeFile(`output/poster-${s.id}.jpg`, out)
  console.log('written', s.id, out.length)
}

// 空房间名：标题位留空占位
const empty = await renderPoster({ ...base, roomName: '', subtitle: '' })
await writeFile('output/poster-empty-title.jpg', empty)
console.log('written empty-title', empty.length)
