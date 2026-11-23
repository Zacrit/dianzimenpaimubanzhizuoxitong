import sharp from 'sharp'

const W = 1000
const H = 1400
// 用 SVG 生成彩色几何块（无文字），模拟一张照片
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0ea5e9"/>
      <stop offset="0.5" stop-color="#2563eb"/>
      <stop offset="1" stop-color="#1e3a8a"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <circle cx="${W * 0.75}" cy="${H * 0.25}" r="180" fill="#f59e0b" opacity="0.85"/>
  <circle cx="${W * 0.25}" cy="${H * 0.7}" r="240" fill="#22c55e" opacity="0.7"/>
  <rect x="${W * 0.15}" y="${H * 0.45}" width="300" height="300" rx="40" fill="#ec4899" opacity="0.75"/>
</svg>`

await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toFile('D:/banjin-card-gen/output/test-media.jpg')
console.log('生成 test-media.jpg')
