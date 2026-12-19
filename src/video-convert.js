import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { execFile as execFileCb } from 'node:child_process'

const require = createRequire(import.meta.url)
const execFile = promisify(execFileCb)

export const MAX_SIZE_BYTES = 10 * 1024 * 1024
export const DEFAULT_AUDIO_BITRATE = 96_000
const OVERHEAD_FACTOR = 0.9
const MIN_VIDEO_BITRATE = 100_000

// ffmpeg 可执行文件路径：优先环境变量，否则用 ffmpeg-static 自带二进制
export function getFfmpegPath() {
  if (process.env.FFMPEG_BIN) return process.env.FFMPEG_BIN
  return require('ffmpeg-static')
}

// 按大小上限与时长反算视频码率（bps），预留 10% 容器/码率波动余量并扣除音频码率
export function computeVideoBitrate(
  durationSeconds,
  maxBytes = MAX_SIZE_BYTES,
  audioBitrate = DEFAULT_AUDIO_BITRATE
) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('视频时长必须为正数')
  }
  const totalBitrate = (maxBytes * OVERHEAD_FACTOR * 8) / durationSeconds
  const videoBitrate = Math.floor(totalBitrate - audioBitrate)
  return Math.max(videoBitrate, MIN_VIDEO_BITRATE)
}

// 目标宽高统一成 16–4096 的偶数（H.264 要求）；未提供或 0 返回 0 表示沿用源尺寸
export function normalizeTargetSide(value) {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n <= 0) return 0
  const capped = Math.min(4096, Math.max(16, n))
  return capped % 2 === 0 ? capped : capped + 1 > 4096 ? capped - 1 : capped + 1
}

// 生成缩放/裁剪滤镜：cover 居中裁剪填满，contain 完整保留并在两侧补黑；
// sourceCrop 为自动检测出的内嵌黑边裁剪框，会先去黑边再缩放
export function buildVideoFilter({ width, height, fit = 'cover', sourceCrop } = {}) {
  const parts = []
  const sc = sourceCrop
  if (sc && sc.width > 0 && sc.height > 0) {
    const cx = Math.max(0, Math.floor(Number(sc.x) || 0) & ~1)
    const cy = Math.max(0, Math.floor(Number(sc.y) || 0) & ~1)
    const cw = Math.max(2, Math.floor(Number(sc.width) || 0) & ~1)
    const ch = Math.max(2, Math.floor(Number(sc.height) || 0) & ~1)
    parts.push(`crop=${cw}:${ch}:${cx}:${cy}`)
  }
  const w = normalizeTargetSide(width)
  const h = normalizeTargetSide(height)
  if (w && h) {
    if (fit === 'contain') {
      parts.push(`scale=${w}:${h}:force_original_aspect_ratio=decrease`, `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black`)
    } else {
      parts.push(`scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`)
    }
  }
  if (parts.length) parts.push('setsar=1')
  return parts.join(',')
}

// 构造 ffmpeg 参数：H.264 视频 + AAC 音频，限码率并优化网页播放
export function buildFfmpegArgs(input, output, { videoBitrate, audioBitrate = DEFAULT_AUDIO_BITRATE, width, height, fit = 'cover', sourceCrop }) {
  const vb = Math.round(videoBitrate / 1000)
  const ab = Math.round(audioBitrate / 1000)
  const args = ['-y', '-i', input]
  const filter = buildVideoFilter({ width, height, fit, sourceCrop })
  if (filter) args.push('-vf', filter)
  args.push(
    '-c:v', 'libx264',
    '-b:v', `${vb}k`,
    '-maxrate', `${vb}k`,
    '-bufsize', `${vb * 2}k`,
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', `${ab}k`,
    '-movflags', '+faststart',
    output
  )
  return args
}

// 执行 ffmpeg；ffmpeg 仅探测信息时也会以非零码退出，因此统一收集输出，
// 仅在进程无法启动（ENOENT 且无任何输出）时 reject
function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(getFfmpegPath(), args, { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && err.code === 'ENOENT' && !err.stdout && !err.stderr) return reject(err)
      resolve({
        code: err ? err.code ?? 1 : 0,
        stdout: stdout || err?.stdout || '',
        stderr: stderr || err?.stderr || ''
      })
    })
  })
}

// 解析视频时长（秒），无需 ffprobe，直接从 ffmpeg -i 输出中提取
export async function probeDuration(input) {
  const { stderr } = await runFfmpeg(['-i', input])
  const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
  if (!m) throw new Error('无法解析视频时长')
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

// 自动检测视频画面里本身烘焙进去的黑边（上下/左右信箱边），返回源像素裁剪框；没有明显黑边时返回 null
export async function detectBlackBars(input, options = {}) {
  const maxSec = Math.max(1, Math.min(10, Number(options.maxAnalyzeSec) || 8))
  const { stderr } = await runFfmpeg([
    '-i', input,
    '-t', String(maxSec),
    '-vf', 'cropdetect=24:2:0',
    '-f', 'null', '-'
  ])
  const dimMatch = stderr.match(/,\s*(\d{2,5})x(\d{2,5})(?:\s|,|\[)/)
  if (!dimMatch) return null
  const srcW = Number(dimMatch[1])
  const srcH = Number(dimMatch[2])
  if (!srcW || !srcH) return null
  const counts = new Map()
  let total = 0
  for (const m of stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)) {
    const w = Number(m[1])
    const h = Number(m[2])
    const x = Number(m[3])
    const y = Number(m[4])
    if (w < srcW * 0.35 || h < srcH * 0.35) continue
    if (w > srcW || h > srcH || x < 0 || y < 0 || x + w > srcW || y + h > srcH) continue
    const key = `${w}:${h}:${x}:${y}`
    counts.set(key, (counts.get(key) || 0) + 1)
    total++
  }
  if (!counts.size) return null
  let bestKey = ''
  let bestCount = 0
  for (const [k, c] of counts) {
    if (c > bestCount) { bestKey = k; bestCount = c }
  }
  // 只在多数抽样帧都稳定检测到同一裁剪框时才采用，避免被暗场景/转场误导
  if (bestCount < 2 || bestCount < total * 0.25) return null
  const [w, h, x, y] = bestKey.split(':').map(Number)
  if (srcW - w < 8 && srcH - h < 8) return null
  return { x, y, width: w, height: h }
}

// 转换视频为 H.264 MP4 并控制在 10MB 以内，返回输出路径
export async function convertVideo(input, output, options = {}) {
  const duration = options.duration || (await probeDuration(input))
  const maxBytes = options.maxBytes || MAX_SIZE_BYTES
  const audioBitrate = options.audioBitrate || DEFAULT_AUDIO_BITRATE
  const videoBitrate = computeVideoBitrate(duration, maxBytes, audioBitrate)
  let sourceCrop = null
  if (options.autoCrop !== false && options.width > 0 && options.height > 0) {
    sourceCrop = await detectBlackBars(input).catch(() => null)
  }
  const args = buildFfmpegArgs(input, output, {
    videoBitrate,
    audioBitrate,
    width: options.width,
    height: options.height,
    fit: options.fit,
    sourceCrop
  })
  const result = await runFfmpeg(args)
  if (result.code !== 0) {
    throw new Error(`视频转换失败: ${result.stderr.split('\n').slice(-5).join(' ')}`)
  }
  return output
}
