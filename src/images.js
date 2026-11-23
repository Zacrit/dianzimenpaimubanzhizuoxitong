import sharp from 'sharp'

export const TOP_WIDTH = 800
export const TOP_HEIGHT = 520

// 读取顶部图片，cover 裁剪为 800×520 并返回 jpeg dataURL
export async function buildTopImage(filePath) {
  const buf = await sharp(filePath)
    .resize(TOP_WIDTH, TOP_HEIGHT, { fit: 'cover' })
    .jpeg({ quality: 90 })
    .toBuffer()
  return `data:image/jpeg;base64,${buf.toString('base64')}`
}

export const ICON_SIZE = 64

// 读取用户自定义硬件图标，cover 标准化为 64×64 png 并返回 dataURL（供 satori img 使用）
export async function readIconAsDataUrl(filePath) {
  const buf = await sharp(filePath)
    .resize(ICON_SIZE, ICON_SIZE, { fit: 'cover' })
    .png()
    .toBuffer()
  return `data:image/png;base64,${buf.toString('base64')}`
}

// 预处理：把每行的 customIcon 本地路径转成 dataURL 注入内部字段 _iconDataUrl
export async function hydrateCustomIcons(config) {
  const items = config.items || []
  await Promise.all(
    items.map(async (item) => {
      if (item.customIcon) {
        try {
          item._iconDataUrl = await readIconAsDataUrl(item.customIcon)
        } catch {
          item._iconDataUrl = null
        }
      } else {
        item._iconDataUrl = null
      }
    })
  )
  return config
}
