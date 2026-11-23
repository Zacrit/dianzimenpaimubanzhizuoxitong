import sharp from 'sharp'

export const DEFAULT_BLUR_SIGMA = 20

// 把矩形区域规范化并限制在图片范围内；完全越界或面积为 0 时返回 null
export function normalizeRegion(region, imageWidth, imageHeight) {
  const rawLeft = Math.round(region.left)
  const rawTop = Math.round(region.top)
  if (rawLeft >= imageWidth || rawTop >= imageHeight) return null

  const left = Math.max(0, rawLeft)
  const top = Math.max(0, rawTop)
  const width = Math.min(Math.round(region.width), imageWidth - left)
  const height = Math.min(Math.round(region.height), imageHeight - top)
  if (width <= 0 || height <= 0) return null

  return { left, top, width, height }
}

// 对图片缓冲区中的一个或多个矩形区域做高斯模糊，返回处理后的缓冲区
export async function blurRegionBuffer(inputBuffer, regions, sigma = DEFAULT_BLUR_SIGMA) {
  const meta = await sharp(inputBuffer).metadata()
  const valid = (regions || [])
    .map((r) => normalizeRegion(r, meta.width, meta.height))
    .filter(Boolean)

  if (valid.length === 0) return inputBuffer

  const layers = await Promise.all(
    valid.map(async (region) => {
      const patch = await sharp(inputBuffer).extract(region).blur(sigma).toBuffer()
      return { input: patch, left: region.left, top: region.top }
    })
  )

  return sharp(inputBuffer).composite(layers).toBuffer()
}

// 读取本地图片，对指定区域去水印后输出到 outputPath，返回输出路径
export async function removeWatermark(inputPath, outputPath, regions, sigma) {
  const inputBuffer = await sharp(inputPath).toBuffer()
  const out = await blurRegionBuffer(inputBuffer, regions, sigma)
  await sharp(out).toFile(outputPath)
  return outputPath
}
