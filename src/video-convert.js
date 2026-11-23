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

// 构造 ffmpeg 参数：H.264 视频 + AAC 音频，限码率并优化网页播放
export function buildFfmpegArgs(input, output, { videoBitrate, audioBitrate = DEFAULT_AUDIO_BITRATE }) {
  const vb = Math.round(videoBitrate / 1000)
  const ab = Math.round(audioBitrate / 1000)
  return [
    '-y',
    '-i', input,
    '-c:v', 'libx264',
    '-b:v', `${vb}k`,
    '-maxrate', `${vb}k`,
    '-bufsize', `${vb * 2}k`,
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', `${ab}k`,
    '-movflags', '+faststart',
    output
  ]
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

// 转换视频为 H.264 MP4 并控制在 10MB 以内，返回输出路径
export async function convertVideo(input, output, options = {}) {
  const duration = options.duration || (await probeDuration(input))
  const maxBytes = options.maxBytes || MAX_SIZE_BYTES
  const audioBitrate = options.audioBitrate || DEFAULT_AUDIO_BITRATE
  const videoBitrate = computeVideoBitrate(duration, maxBytes, audioBitrate)
  const args = buildFfmpegArgs(input, output, { videoBitrate, audioBitrate })
  const result = await runFfmpeg(args)
  if (result.code !== 0) {
    throw new Error(`视频转换失败: ${result.stderr.split('\n').slice(-5).join(' ')}`)
  }
  return output
}
