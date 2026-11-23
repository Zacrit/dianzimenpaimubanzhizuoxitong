// 临时脚本：下载 3 张分格背景图，统一裁切为 800×1280 并写入 web/assets/backgrounds
const sharp = require('sharp')
const fs = require('fs')
const path = require('path')
const https = require('https')

const outDir = 'D:/banjin-card-gen/web/assets/backgrounds'
const items = [
  { url: 'https://aka.doubaocdn.com/s/VzVUmRGJf5', out: 'grid-gold.jpg' },
  { url: 'https://aka.doubaocdn.com/s/XVuWM4lcky', out: 'grid-cyan.jpg' },
  { url: 'https://aka.doubaocdn.com/s/xU3GeuiY19', out: 'grid-fire.jpg' }
]

function download(url, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error('too many redirects'))
    https.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        return download(res.headers.location, depth + 1).then(resolve, reject)
      }
      if (res.statusCode !== 200) {
        return reject(new Error('status ' + res.statusCode))
      }
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks)))
      res.on('error', reject)
    }).on('error', reject)
  })
}

;(async () => {
  for (const it of items) {
    const buf = await download(it.url)
    const outPath = path.join(outDir, it.out)
    await sharp(buf).resize(800, 1280, { fit: 'cover', position: 'centre' }).jpeg({ quality: 88 }).toFile(outPath)
    const meta = await sharp(outPath).metadata()
    console.log(it.out, meta.width + 'x' + meta.height, Math.round(fs.statSync(outPath).size / 1024) + 'KB')
  }
})()
