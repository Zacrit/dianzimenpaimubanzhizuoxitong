// 视频格式转换：mp4box 解封装 + WebCodecs 重编码 H.264/AAC + mp4-muxer 封装（纯前端）
import { createFile, DataStream, Muxer, ArrayBufferTarget } from '../vendor/mp4lib.bundle.js'

const MAX_BYTES = 10 * 1024 * 1024
const AUDIO_BITRATE = 96_000
const OVERHEAD = 0.9
const MIN_VIDEO_BITRATE = 100_000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// 解封装：收集视频/音频轨道的 samples
async function demux(file) {
  const mp4 = createFile()
  const tracks = {}
  let info = null
  const ready = new Promise((resolve, reject) => {
    mp4.onReady = (i) => {
      info = i
      if (!i.videoTracks.length) {
        reject(new Error('文件中未找到视频轨道，仅支持 MP4/MOV 容器'))
        return
      }
      ;[...i.videoTracks, ...i.audioTracks].forEach((t) => {
        tracks[t.id] = { info: t, samples: [] }
        mp4.setExtractionOptions(t.id, { id: t.id }, { nbSamples: 2000 })
      })
      mp4.start()
      resolve()
    }
    mp4.onSamples = (trackId, user, samples) => {
      if (tracks[trackId]) tracks[trackId].samples.push(...samples)
    }
  })

  const ab = await file.arrayBuffer()
  ab.fileStart = 0
  mp4.appendBuffer(ab)
  await ready
  await mp4.flush()
  return { info, tracks }
}

// 视频解码 description：从 avcC/hvcC box 取 decoder configuration record（去掉 box 头 8 字节）
function videoDescription(sample) {
  const box = sample.description.avcC || sample.description.hvcC
  if (!box) return undefined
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

// 主转换流程，onProgress(ratio, text)
export async function convertVideo(file, onProgress = () => {}) {
  onProgress(0.02, '读取并解封装…')
  const { tracks } = await demux(file)

  const videoTrack = Object.values(tracks).find((t) => t.info.type === 'video')
  const audioTrack = Object.values(tracks).find((t) => t.info.type === 'audio')
  const vInfo = videoTrack.info
  const width = vInfo.track_width
  const height = vInfo.track_height
  const timescale = vInfo.timescale
  const durationSec = vInfo.duration / timescale
  const targetVideoBitrate = computeVideoBitrate(durationSec)
  const frameRate = vInfo.nb_samples / durationSec

  onProgress(0.08, `时长 ${durationSec.toFixed(1)}s，目标视频码率 ${(targetVideoBitrate / 1000).toFixed(0)}kbps`)

  const outCodec = await pickEncoderCodec(width, height)
  let muxer

  // 视频解码 -> 重编码
  const videoChunks = []
  const decoder = new VideoDecoder({
    output: (frame) => {
      encoder.encode(frame)
      frame.close()
    },
    error: (e) => {
      throw e
    }
  })
  const decoderConfig = {
    codec: vInfo.codec,
    codedWidth: width,
    codedHeight: height,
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
    width,
    height,
    bitrate: targetVideoBitrate,
    framerate: frameRate,
    avc: { format: 'avc' }
  })

  // 先创建 muxer（fastStart 等价 +faststart，moov 前置）
  muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width, height },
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

function downloadBlob(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}

function baseName(name) {
  return (name || 'video').replace(/\.[^.]+$/, '')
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

  let currentFile = null
  let outputBlob = null
  let objectUrl = null

  function handleFile(file) {
    if (!file || !file.type.startsWith('video/')) {
      status.textContent = '请选择视频文件'
      return
    }
    currentFile = file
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

  runBtn.addEventListener('click', async () => {
    if (!currentFile) return
    runBtn.disabled = true
    progressWrap.hidden = false
    progressFill.style.width = '0%'
    try {
      outputBlob = await convertVideo(currentFile, (ratio, text) => {
        progressFill.style.width = Math.round(ratio * 100) + '%'
        progressText.textContent = text
      })
      const mb = outputBlob.size / 1024 / 1024
      status.textContent = outputBlob.size <= MAX_BYTES
        ? `转换完成：${mb.toFixed(2)} MB，H.264 MP4，符合 10MB 以内`
        : `转换完成：${mb.toFixed(2)} MB（源视频过长，已用最低码率）`
      downloadBtn.hidden = false
    } catch (err) {
      status.textContent = '转换失败：' + (err.message || String(err))
      progressText.textContent = '转换失败'
    } finally {
      runBtn.disabled = false
    }
  })

  downloadBtn.addEventListener('click', () => {
    if (outputBlob) downloadBlob(outputBlob, baseName(currentFile.name) + '-h264.mp4')
  })
}
