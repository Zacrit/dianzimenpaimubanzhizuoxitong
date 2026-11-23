import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const require = createRequire(import.meta.url)
const ffmpeg = require('ffmpeg-static')
const run = promisify(execFile)

const out = 'D:/banjin-card-gen/output/test-video.mp4'
await run(ffmpeg, [
  '-y',
  '-f', 'lavfi', '-i', 'testsrc=duration=6:size=640x360:rate=30',
  '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '96k',
  '-shortest',
  out
])
console.log('生成 test-video.mp4')
