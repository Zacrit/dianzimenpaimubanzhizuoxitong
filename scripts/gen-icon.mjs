import sharp from 'sharp'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'>
  <rect width='256' height='256' rx='48' fill='#2b7de9'/>
  <rect x='58' y='62' width='140' height='96' rx='10' fill='none' stroke='#fff' stroke-width='10'/>
  <rect x='118' y='162' width='20' height='26' fill='#fff'/>
  <rect x='92' y='190' width='72' height='12' rx='6' fill='#fff'/>
</svg>`

await sharp(Buffer.from(svg)).png().toFile(join(root, 'build', 'icon.png'))
console.log('icon written')
