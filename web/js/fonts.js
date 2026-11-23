// 可选字体清单（均为纯 TTF；satori 不支持 ttc 集合字体）
export const FONT_OPTIONS = [
  { family: 'SimHei', label: '黑体', file: 'simhei.ttf' },
  { family: 'KaiTi', label: '楷体', file: 'simkai.ttf' },
  { family: 'FangSong', label: '仿宋', file: 'simfang.ttf' },
  { family: 'LiSu', label: '隶书', file: 'simli.ttf' },
  { family: 'STSong', label: '华文宋体', file: 'stsong.ttf' }
]

const cache = new Map() // family -> ArrayBuffer

async function loadOne(family) {
  if (cache.has(family)) return cache.get(family)
  const opt = FONT_OPTIONS.find((f) => f.family === family)
  if (!opt) throw new Error('未知字体：' + family)
  const url = new URL('../vendor/fonts/' + opt.file, import.meta.url)
  const res = await fetch(url)
  if (!res.ok) throw new Error('字体加载失败：' + opt.file)
  const data = await res.arrayBuffer()
  cache.set(family, data)
  return data
}

// 加载一个或多个字体，返回 satori 需要的 fonts 数组（按需加载、自动缓存）
export async function loadFonts(families) {
  const list = Array.isArray(families) ? families : [families]
  const uniq = [...new Set(list.filter(Boolean))]
  const out = []
  for (const family of uniq) {
    const data = await loadOne(family)
    out.push({ name: family, data, weight: 400, style: 'normal' })
  }
  return out
}
