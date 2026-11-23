import { writeFile } from 'node:fs/promises'
import { renderPoster } from '../src/poster.js'
import { DEFAULT_CONFIG } from '../src/render.js'

const buf = await renderPoster({ ...DEFAULT_CONFIG, roomName: '银河竞技者', machineNo: 'A08' })
await writeFile('output/poster-preview.jpg', buf)
console.log('written', buf.length)
