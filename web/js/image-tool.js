// 图片尺寸调整工具（纯前端 Canvas 实现）：宽高自填 / 快捷尺寸 / 裁剪填满 or 完整留边
import { loadImage, downloadBlob, baseName } from './utils.js?v=20261127h'

const JPEG_QUALITY = 0.9
const DPI = 96
const MIN_SIDE = 16
const MAX_SIDE = 8192
const PAD_COLOR = '#000000'

function clampSide(v, fallback) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(MAX_SIDE, Math.max(MIN_SIDE, n))
}

function drawFitted(ctx, img, tw, th, fit) {
  const cover = fit !== 'contain'
  const scale = cover
    ? Math.max(tw / img.width, th / img.height)
    : Math.min(tw / img.width, th / img.height)
  const dw = Math.round(img.width * scale)
  const dh = Math.round(img.height * scale)
  if (!cover) {
    ctx.fillStyle = PAD_COLOR
    ctx.fillRect(0, 0, tw, th)
  }
  ctx.drawImage(img, Math.round((tw - dw) / 2), Math.round((th - dh) / 2), dw, dh)
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图片编码失败'))),
      type,
      quality
    )
  })
}

// 改写 JPEG 的 JFIF APP0 段，写入 DPI 密度（canvas 默认输出为无单位 1×1）
function setJpegDpi(jpegBlob, dpi) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const bytes = new Uint8Array(reader.result)
        if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff || bytes[3] !== 0xe0) {
          resolve(jpegBlob)
          return
        }
        const jfif = [0x4a, 0x46, 0x49, 0x46, 0x00]
        for (let i = 0; i < 5; i++) {
          if (bytes[6 + i] !== jfif[i]) {
            resolve(jpegBlob)
            return
          }
        }
        // 13=密度单位(1=DPI)，14-17=X/Y 密度（大端）
        bytes[13] = 1
        bytes[14] = (dpi >> 8) & 0xff
        bytes[15] = dpi & 0xff
        bytes[16] = (dpi >> 8) & 0xff
        bytes[17] = dpi & 0xff
        resolve(new Blob([bytes], { type: 'image/jpeg' }))
      } catch (err) {
        reject(err)
      }
    }
    reader.onerror = () => reject(new Error('读取 JPEG 失败'))
    reader.readAsArrayBuffer(jpegBlob)
  })
}

export function setupImageTool() {
  const fileInput = document.getElementById('resizeFile')
  const drop = document.getElementById('resizeDrop')
  const source = document.getElementById('resizeSource')
  const srcImg = document.getElementById('resizeSrcImg')
  const srcName = document.getElementById('resizeSrcName')
  const srcDim = document.getElementById('resizeSrcDim')
  const wInput = document.getElementById('resizeW')
  const hInput = document.getElementById('resizeH')
  const lockRatio = document.getElementById('resizeLockRatio')
  const presets = document.getElementById('resizePresets')
  const formatSel = document.getElementById('resizeFormat')
  const outWrap = document.getElementById('resizeOutWrap')
  const outImg = document.getElementById('resizeOutImg')
  const outInfo = document.getElementById('resizeOutInfo')
  const actions = document.getElementById('resizeActions')
  const status = document.getElementById('resizeStatus')
  const dlBtn = document.getElementById('resizeDownload')
  if (!fileInput || !wInput) return

  let img = null
  let nameStem = 'image'
  let outBlob = null
  let outUrl = null
  let timer = 0

  const fitMode = () => {
    const r = document.querySelector('input[name="resizeFit"]:checked')
    return r ? r.value : 'cover'
  }
  const format = () => (formatSel ? formatSel.value : 'jpg')

  function setActivePreset() {
    if (!presets) return
    const w = Number(wInput.value)
    const h = Number(hInput.value)
    Array.from(presets.querySelectorAll('button')).forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.w) === w && Number(b.dataset.h) === h)
    })
  }

  async function render() {
    if (!img) return
    const tw = clampSide(wInput.value, 800)
    const th = clampSide(hInput.value, 1280)
    const canvas = document.createElement('canvas')
    canvas.width = tw
    canvas.height = th
    drawFitted(canvas.getContext('2d'), img, tw, th, fitMode())
    const fmt = format()
    let blob
    if (fmt === 'png') {
      blob = await canvasToBlob(canvas, 'image/png')
    } else {
      blob = await setJpegDpi(await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY), DPI)
    }
    outBlob = blob
    if (outUrl) URL.revokeObjectURL(outUrl)
    outUrl = URL.createObjectURL(blob)
    if (outImg) outImg.src = outUrl
    if (outWrap) outWrap.hidden = false
    if (outInfo) {
      outInfo.textContent = `输出 ${tw}×${th} · ${(blob.size / 1024).toFixed(1)} KB · ${fmt === 'png' ? 'PNG' : 'JPG 96dpi'}`
    }
    if (actions) actions.hidden = false
    if (status) status.textContent = '已按当前尺寸生成，可直接下载'
    setActivePreset()
  }

  function scheduleRender() {
    clearTimeout(timer)
    timer = setTimeout(() => {
      render().catch((err) => {
        if (status) status.textContent = '处理失败：' + (err.message || String(err))
      })
    }, 220)
  }

  async function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      if (status) status.textContent = '请选择图片文件'
      return
    }
    try {
      if (status) status.textContent = '处理中…'
      img = await loadImage(file)
      nameStem = baseName(file.name)
      srcImg.src = URL.createObjectURL(file)
      srcName.textContent = file.name
      srcDim.textContent = `原图 ${img.width}×${img.height} · ${(file.size / 1024).toFixed(1)} KB`
      source.hidden = false
      // 默认沿用原图比例，宽度兜到 800 左右，避免默认固定成竖版把横图裁掉
      if (!lockRatio || !lockRatio.checked) {
        const w = Math.min(1920, Math.max(200, img.width))
        wInput.value = w
        hInput.value = Math.round((w * img.height) / img.width)
      }
      await render()
    } catch (err) {
      if (status) status.textContent = '处理失败：' + (err.message || String(err))
    }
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

  // 宽高手动输入 / 锁定比例联动
  wInput.addEventListener('input', () => {
    if (lockRatio && lockRatio.checked && img && img.width) {
      const w = clampSide(wInput.value, 800)
      hInput.value = clampSide((w * img.height) / img.width, 800)
    }
    scheduleRender()
  })
  hInput.addEventListener('input', () => {
    if (lockRatio && lockRatio.checked && img && img.height) {
      const h = clampSide(hInput.value, 800)
      wInput.value = clampSide((h * img.width) / img.height, 800)
    }
    scheduleRender()
  })

  if (presets) {
    Array.from(presets.querySelectorAll('button')).forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.w)
        const h = Number(btn.dataset.h)
        if (lockRatio) lockRatio.checked = false
        wInput.value = w
        hInput.value = h
        setActivePreset()
        render().catch(() => {})
      })
    })
  }

  document.querySelectorAll('input[name="resizeFit"]').forEach((r) => r.addEventListener('change', scheduleRender))
  if (formatSel) formatSel.addEventListener('change', scheduleRender)

  dlBtn.addEventListener('click', () => {
    if (!outBlob) return
    const w = Number(wInput.value)
    const h = Number(hInput.value)
    const ext = format() === 'png' ? 'png' : 'jpg'
    const suffix = format() === 'png' ? '' : '-96dpi'
    downloadBlob(outBlob, `${nameStem}-${w}x${h}${suffix}.${ext}`)
  })
}