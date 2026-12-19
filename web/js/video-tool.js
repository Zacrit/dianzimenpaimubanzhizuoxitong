// 视频格式转换：mp4box 解封装 + WebCodecs 重编码 H.264/AAC + mp4-muxer 封装（纯前端）
import { downloadBlob, baseName, sleep } from './utils.js?v=20261127h'

// 动画/视频库体积较大（约 230KB），用到视频转换时再按需加载，不拖慢首页
let mp4 = null
async function getMp4() {
  if (!mp4) mp4 = await import('../vendor/mp4lib.bundle.js')
  return mp4
}

const MAX_BYTES = 10 * 1024 * 1024
const AUDIO_BITRATE = 96_000
const OVERHEAD = 0.9
const MIN_VIDEO_BITRATE = 100_000


// 解封装：收集视频/音频轨道的 samples
async function demux(file) {
  const { createFile } = await getMp4()
  const fileObj = createFile()
  const tracks = {}
  let info = null
  const ready = new Promise((resolve, reject) => {
    fileObj.onError = (e) => {
      reject(new Error('视频解析失败：' + (e && e.message ? e.message : String(e))))
    }
    fileObj.onReady = (i) => {
      info = i
      if (!i.videoTracks.length) {
        reject(new Error('文件中未找到视频轨道'))
        return
      }
      ;[...i.videoTracks, ...i.audioTracks].forEach((t) => {
        tracks[t.id] = { info: t, samples: [] }
        fileObj.setExtractionOptions(t.id, { id: t.id }, { nbSamples: 2000 })
      })
      fileObj.start()
      resolve()
    }
    fileObj.onSamples = (trackId, user, samples) => {
      if (tracks[trackId]) tracks[trackId].samples.push(...samples)
    }
  })

  const ab = await file.arrayBuffer()
  ab.fileStart = 0
  fileObj.appendBuffer(ab)
  await ready
  await fileObj.flush()
  return { info, tracks }
}

// 视频解码 description：从 avcC/hvcC box 取 decoder configuration record（去掉 box 头 8 字节）
function videoDescription(sample) {
  const box = sample.description.avcC || sample.description.hvcC
  if (!box) return undefined
  const { DataStream } = mp4
  const stream = new DataStream(0, 0, DataStream.BIG_ENDIAN)
  box.write(stream)
  return new Uint8Array(stream.buffer).slice(8)
}

// 音频解码 description：AudioSpecificConfig
function audioDescription(sample) {
  const dsi = sample.description?.esds?.esd?.decConfig?.dsi
  return dsi ? new Uint8Array(dsi) : undefined
}

async function pickEncoderCodec(width, height) {
  const candidates = ['avc1.4D4028', 'avc1.640028', 'avc1.42E01F', 'avc1.42E01E']
  for (const codec of candidates) {
    const res = await VideoEncoder.isConfigSupported({ codec, width, height })
    if (res.supported) return codec
  }
  return 'avc1.42E01F'
}

function computeVideoBitrate(durationSec) {
  const total = (MAX_BYTES * OVERHEAD * 8) / durationSec
  return Math.max(Math.floor(total - AUDIO_BITRATE), MIN_VIDEO_BITRATE)
}

// H.264 要求宽高为偶数，这里统一兜到偶数并限制范围
function evenSide(v, fallback) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n) || n < 16) return fallback
  const capped = Math.min(4096, n)
  return capped % 2 === 0 ? capped : capped + 1
}

// 分析单帧画面四条边上的纯黑条带宽度（返回采样画布像素的行列数）
function scanFrameBars(data, w, h) {
  const lum = (i) => 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
  const TH = 24
  const rowMax = new Float32Array(h)
  const colMax = new Float32Array(w)
  for (let y = 0; y < h; y++) {
    let rm = 0
    const base = y * w * 4
    for (let x = 0; x < w; x++) {
      const l = lum(base + x * 4)
      if (l > rm) rm = l
      if (l > colMax[x]) colMax[x] = l
    }
    rowMax[y] = rm
  }
  let top = 0
  while (top < h && rowMax[top] <= TH) top++
  let bottom = 0
  while (bottom < h && rowMax[h - 1 - bottom] <= TH) bottom++
  let left = 0
  while (left < w && colMax[left] <= TH) left++
  let right = 0
  while (right < w && colMax[w - 1 - right] <= TH) right++
  if (top + bottom >= h || left + right >= w) return null
  return { top, bottom, left, right }
}

// 用隐藏的 <video> 抽样几帧，检测源画面里本身烘焙进去的黑边（上下/左右信箱边）
// 返回源像素裁剪框 { x, y, width, height }；没有明显黑边或检测失败时返回 null
async function detectBakedBars(file, srcW, srcH) {
  if (typeof document === 'undefined') return null
  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('读取视频画面超时')), 5000)
      video.onloadedmetadata = () => { clearTimeout(timer); resolve() }
      video.onerror = () => { clearTimeout(timer); reject(new Error('无法预览视频画面')) }
    })
    const vw = video.videoWidth || srcW
    const vh = video.videoHeight || srcH
    if (!vw || !vh) return null
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
    const cw = Math.min(320, Math.max(64, vw))
    const ch = Math.max(36, Math.round(cw * vh / vw))
    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    const ratios = [0.15, 0.4, 0.65, 0.85]
    const samples = []
    for (const r of ratios) {
      const target = Math.min(Math.max(0.05, r * duration), Math.max(0.05, duration - 0.05))
      const ok = await new Promise((resolve) => {
        let done = false
        const finish = (v) => {
          if (done) return
          done = true
          clearTimeout(timer)
          video.removeEventListener('seeked', onSeeked)
          resolve(v)
        }
        const onSeeked = () => finish(true)
        const timer = setTimeout(() => finish(false), 1800)
        video.addEventListener('seeked', onSeeked)
        try { video.currentTime = target } catch (e) { finish(false) }
      })
      if (!ok) continue
      try {
        ctx.drawImage(video, 0, 0, cw, ch)
        const data = ctx.getImageData(0, 0, cw, ch).data
        const box = scanFrameBars(data, cw, ch)
        if (box) samples.push(box)
      } catch (e) { /* 忽略单帧分析失败 */ }
    }
    if (samples.length < 2) return null
    const med = (arr) => {
      const s = [...arr].sort((a, b) => a - b)
      return s[Math.floor(s.length / 2)]
    }
    const top = med(samples.map((s) => s.top))
    const bottom = med(samples.map((s) => s.bottom))
    const left = med(samples.map((s) => s.left))
    const right = med(samples.map((s) => s.right))
    const sx = Math.min(vw - 16, Math.ceil((left * vw / cw) / 2) * 2)
    const sy = Math.min(vh - 16, Math.ceil((top * vh / ch) / 2) * 2)
    const ex = Math.max(sx + 16, Math.floor(((cw - right) * vw / cw) / 2) * 2)
    const ey = Math.max(sy + 16, Math.floor(((ch - bottom) * vh / ch) / 2) * 2)
    const width = ex - sx
    const height = ey - sy
    if (width < vw * 0.4 || height < vh * 0.4) return null
    if (vw - width < 8 && vh - height < 8) return null
    return { x: sx, y: sy, width, height }
  } finally {
    video.removeAttribute('src')
    try { video.load() } catch (e) { /* ignore */ }
    URL.revokeObjectURL(url)
  }
}

// 主转换流程：优先浏览器本地 WebCodecs 转码，遇到 HEVC/H.265 等浏览器不支持的编码
// 或非 MP4/MOV 容器时，自动改由后台本地 ffmpeg 转码服务（/api/tools/video/convert）处理。
async function convertVideoNative(file, onProgress = () => {}, opts = {}) {
  onProgress(0.02, '读取并解封装…')
  await getMp4()
  const { tracks } = await demux(file)

  const videoTrack = Object.values(tracks).find((t) => t.info.type === 'video')
  const audioTrack = Object.values(tracks).find((t) => t.info.type === 'audio')
  const vInfo = videoTrack.info
  const srcWidth = vInfo.track_width
  const srcHeight = vInfo.track_height
  const outWidth = opts.width > 0 ? evenSide(opts.width, srcWidth) : srcWidth
  const outHeight = opts.height > 0 ? evenSide(opts.height, srcHeight) : srcHeight
  const fit = opts.fit === 'contain' ? 'contain' : 'cover'
  const timescale = vInfo.timescale
  const durationSec = vInfo.duration / timescale
  const targetVideoBitrate = computeVideoBitrate(durationSec)
  const frameRate = vInfo.nb_samples / durationSec

  // 先确认浏览器能解码该编码（HEVC 等不支持的格式尽早抛错，交给后台 ffmpeg）
  const decoderConfig = {
    codec: vInfo.codec,
    codedWidth: srcWidth,
    codedHeight: srcHeight,
    description: videoDescription(videoTrack.samples[0])
  }
  if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') {
    throw new Error('当前浏览器不支持 WebCodecs 视频转码')
  }
  const decoderOk = await isDecoderSupported(decoderConfig)
  if (!decoderOk) {
    const err = new Error(`当前浏览器不支持解码 ${codecLabel(vInfo.codec)}`)
    err.code = 'CODEC_UNSUPPORTED'
    throw err
  }

  // 目标尺寸与源尺寸不同时，抽样检测画面本身是否带着黑边（如 16:9 画布里嵌 2.46:1 画面）
  const targetDiffers = outWidth !== srcWidth || outHeight !== srcHeight
  let srcCrop = null
  if (targetDiffers && opts.autoCrop !== false) {
    onProgress(0.04, '检测画面是否自带黑边…')
    srcCrop = await detectBakedBars(file, srcWidth, srcHeight).catch(() => null)
  }
  const needsScale = targetDiffers || !!srcCrop

  onProgress(
    0.06,
    needsScale
      ? `时长 ${durationSec.toFixed(1)}s，输出 ${outWidth}×${outHeight}（${fit === 'cover' ? '裁剪填满' : '完整留边'}${srcCrop ? '，已自动去除内嵌黑边' : ''}）`
      : `时长 ${durationSec.toFixed(1)}s，保持原始尺寸 ${outWidth}×${outHeight}`
  )

  const outCodec = await pickEncoderCodec(outWidth, outHeight)
  let muxer

  // 需要改尺寸或去除内嵌黑边时，先把解码帧画到目标尺寸的画布，再编码
  let scaleCanvas = null
  let scaleCtx = null
  if (needsScale) {
    scaleCanvas = typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(outWidth, outHeight)
      : Object.assign(document.createElement('canvas'), { width: outWidth, height: outHeight })
    scaleCtx = scaleCanvas.getContext('2d', { alpha: false })
    if (!scaleCtx) throw new Error('当前浏览器不支持画布缩放')
    scaleCtx.imageSmoothingEnabled = true
    scaleCtx.imageSmoothingQuality = 'high'
  }

  // 视频解码 -> 重编码
  const videoChunks = []
  const decoder = new VideoDecoder({
    output: (frame) => {
      try {
        if (!scaleCanvas) {
          encoder.encode(frame)
          return
        }
        const fw = frame.displayWidth || frame.codedWidth
        const fh = frame.displayHeight || frame.codedHeight
        const sx = srcCrop ? Math.min(srcCrop.x, Math.max(0, fw - 2)) : 0
        const sy = srcCrop ? Math.min(srcCrop.y, Math.max(0, fh - 2)) : 0
        const sw = srcCrop ? Math.min(srcCrop.width, fw - sx) : fw
        const sh = srcCrop ? Math.min(srcCrop.height, fh - sy) : fh
        const cover = fit === 'cover'
        const scale = cover
          ? Math.max(outWidth / sw, outHeight / sh)
          : Math.min(outWidth / sw, outHeight / sh)
        const dw = Math.round(sw * scale)
        const dh = Math.round(sh * scale)
        if (!cover) {
          scaleCtx.fillStyle = '#000000'
          scaleCtx.fillRect(0, 0, outWidth, outHeight)
        }
        scaleCtx.drawImage(
          frame,
          sx, sy, sw, sh,
          Math.round((outWidth - dw) / 2), Math.round((outHeight - dh) / 2), dw, dh
        )
        const scaled = new VideoFrame(scaleCanvas, {
          timestamp: frame.timestamp,
          duration: frame.duration || undefined
        })
        encoder.encode(scaled)
        scaled.close()
      } finally {
        frame.close()
      }
    },
    error: (e) => {
      throw e
    }
  })
  decoder.configure(decoderConfig)

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      videoChunks.push({ chunk, meta })
    },
    error: (e) => {
      throw e
    }
  })
  const encoderConfig = {
    codec: outCodec,
    width: outWidth,
    height: outHeight,
    bitrate: targetVideoBitrate,
    framerate: frameRate,
    avc: { format: 'avc' }
  }
  if (!(await isEncoderSupported(encoderConfig))) {
    throw new Error('当前浏览器不支持 H.264 视频编码')
  }
  encoder.configure(encoderConfig)

  // 先创建 muxer（moov 前置，网页边下边播）
  muxer = new mp4.Muxer({
    target: new mp4.ArrayBufferTarget(),
    video: { codec: 'avc', width: outWidth, height: outHeight },
    audio: audioTrack ? {
      codec: 'aac',
      sampleRate: audioTrack.info.audio.sample_rate,
      numberOfChannels: audioTrack.info.audio.channel_count
    } : undefined,
    fastStart: 'in-memory',
    // 自动把每个轨道首个非零时间戳偏移到 0，避免封装报错
    firstTimestampBehavior: 'offset'
  })

  const total = videoTrack.samples.length
  for (let i = 0; i < total; i++) {
    const s = videoTrack.samples[i]
    while (decoder.decodeQueueSize > 6) await sleep(8)
    decoder.decode(
      new EncodedVideoChunk({
        type: s.is_sync ? 'key' : 'delta',
        timestamp: (1e6 * s.cts) / timescale,
        duration: (1e6 * s.duration) / timescale,
        data: s.data
      })
    )
    if (i % 20 === 0) onProgress(0.1 + 0.6 * (i / total), `转码视频 ${i}/${total}`)
  }
  await decoder.flush()
  await encoder.flush()
  videoChunks.forEach(({ chunk, meta }) => muxer.addVideoChunk(chunk, meta))
  onProgress(0.72, '视频轨道完成')

  // 音频：解码 -> AAC 重编码
  if (audioTrack && audioTrack.samples.length) {
    const aInfo = audioTrack.info
    const aTimescale = aInfo.timescale
    const aDesc = audioDescription(audioTrack.samples[0])

    const audioDecoder = new AudioDecoder({
      output: (data) => audioEncoder.encode(data),
      error: (e) => {
        throw e
      }
    })
    audioDecoder.configure({
      codec: aInfo.codec,
      sampleRate: aInfo.audio.sample_rate,
      numberOfChannels: aInfo.audio.channel_count,
      description: aDesc
    })

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        throw e
      }
    })
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: aInfo.audio.sample_rate,
      numberOfChannels: aInfo.audio.channel_count,
      bitrate: AUDIO_BITRATE
    })

    for (const s of audioTrack.samples) {
      while (audioDecoder.decodeQueueSize > 8) await sleep(8)
      audioDecoder.decode(
        new EncodedAudioChunk({
          type: s.is_sync ? 'key' : 'delta',
          timestamp: (1e6 * s.cts) / aTimescale,
          duration: (1e6 * s.duration) / aTimescale,
          data: s.data
        })
      )
    }
    await audioDecoder.flush()
    await audioEncoder.flush()
    onProgress(0.9, '音频轨道完成')
  }

  muxer.finalize()
  const buffer = muxer.target.buffer
  onProgress(1, '封装完成')
  return new Blob([buffer], { type: 'video/mp4' })
}

async function isDecoderSupported(config) {
  try {
    if (typeof VideoDecoder === 'undefined' || !VideoDecoder.isConfigSupported) return false
    const res = await VideoDecoder.isConfigSupported(config)
    return !!(res && res.supported)
  } catch (e) {
    return false
  }
}

async function isEncoderSupported(config) {
  try {
    if (typeof VideoEncoder === 'undefined' || !VideoEncoder.isConfigSupported) return false
    const res = await VideoEncoder.isConfigSupported(config)
    return !!(res && res.supported)
  } catch (e) {
    return false
  }
}

function codecLabel(codec) {
  const c = String(codec || '').toLowerCase()
  if (c.startsWith('hvc1') || c.startsWith('hev1') || c.includes('hevc') || c.includes('h265')) return 'HEVC/H.265'
  if (c.startsWith('avc1') || c.includes('avc')) return 'H.264'
  if (c.startsWith('vp09') || c.includes('vp9')) return 'VP9'
  if (c.startsWith('av01') || c.includes('av1')) return 'AV1'
  return codec || '未知编码'
}

function fileToDataUrl(file, onRatio = () => {}) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onRatio(e.loaded / e.total)
    }
    fr.onload = () => resolve(String(fr.result || ''))
    fr.onerror = () => reject(new Error('读取视频文件失败'))
    fr.onabort = () => reject(new Error('读取视频已取消'))
    fr.readAsDataURL(file)
  })
}

// 判断是否为 MP4/MOV 等 ISO BMFF 容器（只有这类文件浏览器本地 mp4box 才能解封装）
async function isIsoBmffFile(file) {
  try {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    if (head.length < 8) return false
    const box = String.fromCharCode(head[4], head[5], head[6], head[7])
    return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(box)
  } catch (e) {
    return false
  }
}

// 后台本地 ffmpeg 转码（兼容 HEVC/H.265、WebM 等浏览器 WebCodecs 不支持的格式）
async function convertViaServer(file, opts = {}, onProgress = () => {}, startText) {
  onProgress(0.08, startText || '浏览器无法直接解码该视频，切换本地转码服务…')
  const dataUrl = await fileToDataUrl(file, (ratio) => {
    onProgress(0.08 + 0.18 * ratio, `读取视频文件 ${Math.round(ratio * 100)}%`)
  })
  const width = Number(opts.width) || 0
  const height = Number(opts.height) || 0
  const fit = opts.fit === 'contain' ? 'contain' : 'cover'
  onProgress(0.28, '本地转码服务正在转换（H.264 / AAC）…')
  let tick = 0.28
  const timer = setInterval(() => {
    tick = Math.min(0.9, tick + 0.02)
    onProgress(tick, '本地转码服务正在转换（H.264 / AAC）…')
  }, 700)
  let resp
  try {
    resp = await fetch('/api/tools/video/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        video: dataUrl,
        fileName: file.name || 'input.mp4',
        width,
        height,
        fit
      })
    })
  } catch (e) {
    clearInterval(timer)
    throw new Error('无法连接本地转码服务，请确认后台服务（serve-web）已启动')
  }
  clearInterval(timer)
  let data = null
  try { data = await resp.json() } catch (e) { data = null }
  if (!resp.ok || !data || !data.ok) {
    throw new Error((data && data.msg) || `本地转码服务转换失败（HTTP ${resp.status}）`)
  }
  onProgress(0.95, '正在接收转换结果…')
  const blob = await (await fetch(data.dataUrl)).blob()
  onProgress(1, '封装完成')
  return blob
}

// 主转换流程，onProgress(ratio, text)
// opts: { width, height, fit } —— width/height 为 0 时沿用源尺寸；fit = 'cover' | 'contain'
export async function convertVideo(file, onProgress = () => {}, opts = {}) {
  if (!(await isIsoBmffFile(file))) {
    try {
      return await convertViaServer(file, opts, onProgress, '正在使用本地转码服务处理该视频格式…')
    } catch (srvErr) {
      throw new Error(srvErr && srvErr.message ? srvErr.message : String(srvErr))
    }
  }
  try {
    return await convertVideoNative(file, onProgress, opts)
  } catch (err) {
    console.warn('浏览器本地转码不可用，改用本地转码服务：', err)
    try {
      return await convertViaServer(file, opts, onProgress)
    } catch (srvErr) {
      const msg = srvErr && srvErr.message ? srvErr.message : String(srvErr)
      throw new Error(msg)
    }
  }
}

export function setupVideoTool() {
  const fileInput = document.getElementById('videoFile')
  const drop = document.getElementById('videoDrop')
  const source = document.getElementById('videoSource')
  const srcEl = document.getElementById('videoSrcEl')
  const srcName = document.getElementById('videoSrcName')
  const srcDim = document.getElementById('videoSrcDim')
  const runBtn = document.getElementById('videoRun')
  const downloadBtn = document.getElementById('videoDownload')
  const progressWrap = document.getElementById('videoProgressWrap')
  const progressFill = document.getElementById('videoProgressFill')
  const progressText = document.getElementById('videoProgressText')
  const status = document.getElementById('videoStatus')
  const wInput = document.getElementById('videoW')
  const hInput = document.getElementById('videoH')
  const lockRatio = document.getElementById('videoLockRatio')
  const presets = document.getElementById('videoPresets')
  const mediaPresetBtn = document.getElementById('videoPresetMedia')
  const outInfo = document.getElementById('videoOutInfo')
  if (!fileInput || !runBtn) return

  let currentFile = null
  let outputBlob = null
  let objectUrl = null
  let srcW = 0
  let srcH = 0

  // 「竖屏视频媒体区」预设（默认 800×438）跟随竖屏模板当前媒体区宽高：
  // 如果用户把媒体区高度调成了别的值，转换时也要输出同样的尺寸，否则
  // contain 显示会在媒体区上下补黑边。横屏模板不覆盖这个预设，横屏直接用
  // 固定的「横屏视频媒体区 438×800」预设。
  function templateMediaBox() {
    const box = window.DP_APP && typeof window.DP_APP.getMediaBox === 'function'
      ? window.DP_APP.getMediaBox()
      : null
    if (!box || box.landscape) return null
    const bw = Math.round(Number(box.width) || 0)
    const bh = Math.round(Number(box.height) || 0)
    if (bw < 16 || bh < 16) return null
    return { w: bw % 2 ? bw + 1 : bw, h: bh % 2 ? bh + 1 : bh }
  }

  function syncMediaPreset(applyIfActive) {
    if (!mediaPresetBtn) return
    const box = templateMediaBox() || { w: 800, h: 438 }
    mediaPresetBtn.dataset.w = String(box.w)
    mediaPresetBtn.dataset.h = String(box.h)
    const small = mediaPresetBtn.querySelector('small')
    if (small) small.textContent = `${box.w} × ${box.h}`
    const shape = mediaPresetBtn.querySelector('.preset-shape')
    if (shape) shape.style.setProperty('--ar', String(box.w / box.h))
    mediaPresetBtn.title = `竖屏视频媒体区 ${box.w}×${box.h}`
    if (applyIfActive && mediaPresetBtn.classList.contains('active')) {
      wInput.value = box.w
      hInput.value = box.h
      if (lockRatio) lockRatio.checked = false
      updateOutInfo()
      setActivePreset()
    }
  }

  // 每次点进「视频转换」标签时同步一次当前模板媒体区
  const videoTabBtn = document.querySelector('#toolTabs [data-tool="video"]')
  if (videoTabBtn) videoTabBtn.addEventListener('click', () => syncMediaPreset(true))
  syncMediaPreset(false)

  const fitMode = () => {
    const r = document.querySelector('input[name="videoFit"]:checked')
    return r ? r.value : 'cover'
  }

  function targetSize() {
    // 输入为 0 表示沿用源尺寸
    const w = Number(wInput.value) || 0
    const h = Number(hInput.value) || 0
    return { w, h }
  }

  function updateOutInfo() {
    if (!outInfo) return
    const { w, h } = targetSize()
    if (!srcW) {
      outInfo.textContent = '选择视频后显示'
      return
    }
    if (!w || !h) {
      outInfo.textContent = `保持源尺寸 ${srcW}×${srcH}`
      return
    }
    const same = w === srcW && h === srcH
    const ratioNote = same
      ? '与源尺寸一致'
      : fitMode() === 'cover'
        ? '居中裁剪填满，无黑边'
        : '完整保留，补黑边'
    outInfo.textContent = `输出 ${w}×${h} · ${ratioNote}`
  }

  function setActivePreset() {
    if (!presets) return
    const w = Number(wInput.value) || 0
    const h = Number(hInput.value) || 0
    Array.from(presets.querySelectorAll('button')).forEach((b) => {
      const pw = Number(b.dataset.w)
      const ph = Number(b.dataset.h)
      const hit = pw === 0 ? (!w || !h) : pw === w && ph === h
      b.classList.toggle('active', hit)
    })
  }

  function onSrcMeta() {
    srcW = srcEl.videoWidth || 0
    srcH = srcEl.videoHeight || 0
    if (srcW && srcH) {
      srcDim.textContent = `${srcW}×${srcH} · ${(currentFile.size / 1024 / 1024).toFixed(2)} MB`
    }
    updateOutInfo()
  }

  function handleFile(file) {
    if (!file || !file.type.startsWith('video/')) {
      status.textContent = '请选择视频文件'
      return
    }
    currentFile = file
    delete downloadBtn.dataset.size
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = URL.createObjectURL(file)
    srcEl.src = objectUrl
    srcName.textContent = file.name
    srcDim.textContent = (file.size / 1024 / 1024).toFixed(2) + ' MB'
    source.hidden = false
    runBtn.disabled = false
    downloadBtn.hidden = true
    progressWrap.hidden = true
    status.textContent = '就绪，可开始转换'
    srcW = 0
    srcH = 0
    srcEl.addEventListener('loadedmetadata', onSrcMeta, { once: true })
    if (srcEl.readyState >= 1) onSrcMeta()
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0]
    if (file) handleFile(file)
  })
  ;['dragover', 'dragenter'].forEach((ev) =>
    drop.addEventListener(ev, (e) => {
      e.preventDefault()
      drop.classList.add('drag-over')
    })
  )
  drop.addEventListener('dragleave', () => drop.classList.remove('drag-over'))
  drop.addEventListener('drop', (e) => {
    e.preventDefault()
    drop.classList.remove('drag-over')
    const file = e.dataTransfer.files && e.dataTransfer.files[0]
    if (file) handleFile(file)
  })

  // 宽高输入：宽度联动高度（锁定源比例时）
  if (wInput) wInput.addEventListener('input', () => {
    if (lockRatio && lockRatio.checked && srcW && srcH) {
      const w = Number(wInput.value) || 0
      if (w) hInput.value = Math.max(2, Math.round((w * srcH) / srcW / 2) * 2)
    }
    updateOutInfo()
    setActivePreset()
  })
  if (hInput) hInput.addEventListener('input', () => {
    if (lockRatio && lockRatio.checked && srcW && srcH) {
      const h = Number(hInput.value) || 0
      if (h) wInput.value = Math.max(2, Math.round((h * srcW) / srcH / 2) * 2)
    }
    updateOutInfo()
    setActivePreset()
  })
  document.querySelectorAll('input[name="videoFit"]').forEach((r) => r.addEventListener('change', updateOutInfo))

  if (presets) {
    Array.from(presets.querySelectorAll('button')).forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.w)
        const h = Number(btn.dataset.h)
        if (!w || !h) {
          // 保持原尺寸
          if (lockRatio) lockRatio.checked = false
          wInput.value = srcW || 0
          hInput.value = srcH || 0
        } else {
          if (lockRatio) lockRatio.checked = false
          wInput.value = w
          hInput.value = h
        }
        updateOutInfo()
        setActivePreset()
      })
    })
  }

  runBtn.addEventListener('click', async () => {
    if (!currentFile) return
    const { w, h } = targetSize()
    runBtn.disabled = true
    progressWrap.hidden = false
    progressFill.style.width = '0%'
    downloadBtn.hidden = true
    try {
      outputBlob = await convertVideo(currentFile, (ratio, text) => {
        progressFill.style.width = Math.round(ratio * 100) + '%'
        progressText.textContent = text
      }, { width: w, height: h, fit: fitMode() })
      const mb = outputBlob.size / 1024 / 1024
      const sizeText = w && h ? `${w}×${h}` : `${srcW}×${srcH}`
      status.textContent = outputBlob.size <= MAX_BYTES
        ? `转换完成：${sizeText}，${mb.toFixed(2)} MB，H.264 MP4，10MB 以内`
        : `转换完成：${sizeText}，${mb.toFixed(2)} MB（源视频过长，已用最低码率）`
      downloadBtn.dataset.size = w && h ? `${w}x${h}` : ''
      downloadBtn.hidden = false
      window.dispatchEvent(new CustomEvent('dp:video-converted', {
        detail: { file: currentFile.name, size: sizeText, mb: mb.toFixed(2) }
      }))
    } catch (err) {
      status.textContent = '转换失败：' + (err.message || String(err))
      progressText.textContent = '转换失败'
    } finally {
      runBtn.disabled = false
    }
  })

  downloadBtn.addEventListener('click', () => {
    if (!outputBlob) return
    const tag = downloadBtn.dataset.size
    downloadBlob(outputBlob, baseName(currentFile.name) + (tag ? '-' + tag : '') + '-h264.mp4')
  })
}
