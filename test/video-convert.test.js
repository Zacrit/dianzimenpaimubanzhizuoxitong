import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { execFile as execFileCb } from 'node:child_process'
import sharp from 'sharp'

const execFile = promisify(execFileCb)
import {
  MAX_SIZE_BYTES,
  DEFAULT_AUDIO_BITRATE,
  computeVideoBitrate,
  buildFfmpegArgs,
  getFfmpegPath,
  probeDuration,
  convertVideo
} from '../src/video-convert.js'

test('大小上限为 10MB，默认音频码率为正数', () => {
  assert.equal(MAX_SIZE_BYTES, 10 * 1024 * 1024)
  assert.ok(DEFAULT_AUDIO_BITRATE > 0)
})

test('computeVideoBitrate 按 10MB 上限反算视频码率且为正', () => {
  const vb = computeVideoBitrate(10)
  assert.ok(vb > 0)
  // 10 秒视频：总码率约 8.39Mbps，扣掉余量与音频后视频码率应明显低于该值
  assert.ok(vb < MAX_SIZE_BYTES * 8 / 10)
})

test('视频越长，反算出的视频码率越低', () => {
  const short = computeVideoBitrate(5)
  const long = computeVideoBitrate(60)
  assert.ok(long < short)
})

test('buildFfmpegArgs 使用 libx264 与 aac 并输出 mp4', () => {
  const args = buildFfmpegArgs('in.mov', 'out.mp4', {
    videoBitrate: 1_000_000,
    audioBitrate: 96_000
  })
  assert.ok(args.includes('libx264'))
  assert.ok(args.includes('aac'))
  assert.equal(args[args.length - 1], 'out.mp4')
  assert.ok(args.includes('+faststart'))
})

test('getFfmpegPath 返回存在的 ffmpeg 可执行文件', () => {
  const p = getFfmpegPath()
  assert.ok(p)
  assert.match(p, /ffmpeg/)
})

test('端到端：convertVideo 输出 H.264 MP4 且不超过 10MB', async () => {
  const ffmpeg = getFfmpegPath()
  const src = join(tmpdir(), 'vc-src.mp4')
  const out = join(tmpdir(), 'vc-out.mp4')

  // 生成 5 秒、较高码率的测试视频（含音频）
  await execFile(ffmpeg, [
    '-y',
    '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100',
    '-t', '5',
    '-c:v', 'libx264', '-b:v', '4M',
    '-c:a', 'aac',
    src
  ])

  const duration = await probeDuration(src)
  assert.equal(Math.round(duration), 5)

  const resultPath = await convertVideo(src, out)
  assert.equal(resultPath, out)

  const { stat } = await import('node:fs/promises')
  const size = (await stat(out)).size
  assert.ok(size <= MAX_SIZE_BYTES, `输出 ${size} 超过 10MB`)

  // 再次探测确认输出编码为 H.264
  const info = await new Promise((resolve) => {
    execFile(ffmpeg, ['-i', out]).catch((e) => resolve(e.stderr || e.message))
  })
  assert.match(info, /Video:.*h264/)
})

// 占位：确保 sharp 已被加载（保持与其他测试一致的依赖环境）
test('sharp 可用', () => assert.ok(sharp))
