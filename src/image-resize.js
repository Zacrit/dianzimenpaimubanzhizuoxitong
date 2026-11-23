import sharp from 'sharp'

export const TARGET_WIDTH = 800
export const TARGET_HEIGHT = 1280
const JPEG_QUALITY = 90

// 把图片缓冲区标准化为 800×1280 jpeg（居中 cover 裁剪，填满目标尺寸）
export async function resizeImageBuffer(inputBuffer) {
  return sharp(inputBuffer)
    .resize(TARGET_WIDTH, TARGET_HEIGHT, { fit: 'cover' })
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer()
}

// 读取本地图片并输出为 800×1280 jpeg 文件，返回输出路径
export async function resizeImage(inputPath, outputPath) {
  await sharp(inputPath)
    .resize(TARGET_WIDTH, TARGET_HEIGHT, { fit: 'cover' })
    .jpeg({ quality: JPEG_QUALITY })
    .toFile(outputPath)
  return outputPath
}
