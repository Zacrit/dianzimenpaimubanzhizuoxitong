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
    fileObj.onReady = (i) => {
      info = i
      if (!i.videoTracks.length) {
        reject(new Error('文件中未找到视频轨道，仅支持 MP4/MOV 容器'))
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

// 主转换流程，onProgress(ratio, text)
// opts: { width, height, fit } —— width/height 为 0 时沿用源尺寸；fit = 'cover' | 'contain'
export async function convertVideo(file, onProgress = () => {}, opts = {}) {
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
  const needsScale = outWidth !== srcWidth || outHeight !== srcHeight
  const timescale = vInfo.timescale
  const durationSec = vInfo.duration / timescale
  const targetVideoBitrate = computeVideoBitrate(durationSec)
  const frameRate = vInfo.nb_samples / durationSec

  onProgress(
    0.06,
    needsScale
      ? `时长 ${durationSec.toFixed(1)}s，输出 ${outWidth}×${outHeight}（${fit === 'cover' ? '裁剪填满' : '完整留边'}）`
      : `时长 ${durationSec.toFixed(1)}s，保持原始尺寸 ${outWidth}×${outHeight}`
  )

  const outCodec = await pickEncoderCodec(outWidth, outHeight)
  let muxer

  // 需要改尺寸时，先把解码帧画到目标尺寸的画布，再编码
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
        const cover = fit === 'cover'
        const scale = cover
          ? Math.max(outWidth / fw, outHeight / fh)
          : Math.min(outWidth / fw, outHeight / fh)
        const dw = Math.round(fw * scale)
        const dh = Math.round(fh * scale)
        if (!cover) {
          scaleCtx.fillStyle = '#000000'
          scaleCtx.fillRect(0, 0, outWidth, outHeight)
        }
        scaleCtx.drawImage(frame, Math.round((outWidth - dw) / 2), Math.round((outHeight - dh) / 2), dw, dh)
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
  const decoderConfig = {
    codec: vInfo.codec,
    codedWidth: srcWidth,
    codedHeight: srcHeight,
    description: videoDescription(videoTrack.samples[0])
  }
  decoder.configure(decoderConfig)

  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      videoChunks.push({ chunk, meta })
    },
    error: (e) => {
      throw e
    }
  })
  encoder.configure({
    codec: outCodec,
    width: outWidth,
    height: outHeight,
    bitrate: targetVideoBitrate,
    framerate: frameRate,
    avc: { format: 'avc' }
  })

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
  const outInfo = document.getElementById('videoOutInfo')
  if (!fileInput || !runBtn) return

  let currentFile = null
  let outputBlob = null
  let objectUrl = null
  let srcW = 0
  let srcH = 0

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
