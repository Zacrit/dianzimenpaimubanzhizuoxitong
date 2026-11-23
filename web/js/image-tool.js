// 图片尺寸调整工具（纯前端 Canvas 实现）
const BIG_W = 800
const BIG_H = 1280
const SMALL_W = 400
const SMALL_H = 640
const JPEG_QUALITY = 0.9
const DPI = 96

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('图片加载失败'))
    }
    img.src = url
  })
}

// cover：等比缩放并居中裁剪，填满目标尺寸
function drawCover(ctx, img, tw, th) {
  const scale = Math.max(tw / img.width, th / img.height)
  const dw = img.width * scale
  const dh = img.height * scale
  ctx.drawImage(img, (tw - dw) / 2, (th - dh) / 2, dw, dh)
}

function renderCanvas(img, tw, th) {
  const canvas = document.createElement('canvas')
  canvas.width = tw
  canvas.height = th
  drawCover(canvas.getContext('2d'), img, tw, th)
  return canvas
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

// 改写 JPEG 的 JFIF APP0 段，写入 DPI 密度（默认 canvas 输出为无单位 1×1）
function setJpegDpi(jpegBlob, dpi) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const bytes = new Uint8Array(reader.result)
        if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
          reject(new Error('不是有效的 JPEG 文件'))
          return
        }
        if (bytes[2] !== 0xff || bytes[3] !== 0xe0) {
          reject(new Error('缺少 JFIF APP0 段'))
          return
        }
        // 校验 "JFIF\0"：文件偏移 6..10
        const jfif = [0x4a, 0x46, 0x49, 0x46, 0x00]
        for (let i = 0; i < 5; i++) {
          if (bytes[6 + i] !== jfif[i]) {
            reject(new Error('APP0 段不是 JFIF 标识'))
            return
          }
        }
        // 偏移 13=密度单位(1=DPI)，14-15=X密度，16-17=Y密度（大端）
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
  return (name || 'image').replace(/\.[^.]+$/, '')
}

export function setupImageTool() {
  const fileInput = document.getElementById('resizeFile')
  const drop = document.getElementById('resizeDrop')
  const source = document.getElementById('resizeSource')
  const srcImg = document.getElementById('resizeSrcImg')
  const srcName = document.getElementById('resizeSrcName')
  const srcDim = document.getElementById('resizeSrcDim')
  const actions = document.getElementById('resizeActions')
  const status = document.getElementById('resizeStatus')
  const bigBtn = document.getElementById('downloadBig')
  const smallBtn = document.getElementById('downloadSmall')

  let bigBlob = null
  let smallBlob = null
  let nameStem = 'image'

  async function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      status.textContent = '请选择图片文件'
      return
    }
    try {
      status.textContent = '处理中…'
      const img = await loadImage(file)
      nameStem = baseName(file.name)

      srcImg.src = URL.createObjectURL(file)
      srcName.textContent = file.name
      srcDim.textContent = `原图 ${img.width}×${img.height} · ${(file.size / 1024).toFixed(1)} KB`
      source.hidden = false

      // 大图 800×1280 JPEG + 96dpi
      const bigCanvas = renderCanvas(img, BIG_W, BIG_H)
      const rawJpeg = await canvasToBlob(bigCanvas, 'image/jpeg', JPEG_QUALITY)
      bigBlob = await setJpegDpi(rawJpeg, DPI)

      // 小图 400×640 PNG
      const smallCanvas = renderCanvas(img, SMALL_W, SMALL_H)
      smallBlob = await canvasToBlob(smallCanvas, 'image/png')

      actions.hidden = false
      status.textContent = '已生成，可分别下载'
    } catch (err) {
      status.textContent = '处理失败：' + (err.message || String(err))
    }
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0]
    if (file) handleFile(file)
  })

  // 拖拽上传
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

  bigBtn.addEventListener('click', () => {
    if (bigBlob) downloadBlob(bigBlob, `${nameStem}-800x1280-96dpi.jpg`)
  })
  smallBtn.addEventListener('click', () => {
    if (smallBlob) downloadBlob(smallBlob, `${nameStem}-400x640.png`)
  })
}
