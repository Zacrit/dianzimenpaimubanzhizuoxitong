import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron'
import { join, dirname } from 'node:path'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { renderCard } from '../src/render.js'
import { renderBackground } from '../src/background.js'
import { renderPoster, POSTER_STYLES } from '../src/poster.js'
import { renderSeatIcon } from '../src/seat-icon.js'
import { buildTopImage, readIconAsDataUrl } from '../src/images.js'
import { THEMES } from '../src/themes.js'
import { HARDWARE_ICONS, hardwareIconSvg } from '../src/hardware-icons.js'
import { renderAiPoster } from '../src/ai-poster.js'
import {
  DEFAULT_BASE_URL as ARK_BASE_URL,
  DEFAULT_MODEL as ARK_MODEL
} from '../src/volc-image.js'
import { resizeImage } from '../src/image-resize.js'
import { removeWatermark } from '../src/remove-watermark.js'
import { convertVideo } from '../src/video-convert.js'
import { startServer } from '../src/lan-transfer.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
let win

// 火山接口配置：保存在 userData/settings.json，不写入代码库
function settingsFile() {
  return join(app.getPath('userData'), 'settings.json')
}

async function loadSettings() {
  const fallback = { apiKey: '', model: ARK_MODEL, baseUrl: ARK_BASE_URL }
  try {
    const raw = await readFile(settingsFile(), 'utf8')
    return { ...fallback, ...JSON.parse(raw) }
  } catch {
    return fallback
  }
}

ipcMain.handle('settings:get', async () => loadSettings())

ipcMain.handle('settings:save', async (_e, patch) => {
  const next = { ...(await loadSettings()), ...patch }
  await writeFile(settingsFile(), JSON.stringify(next, null, 2), 'utf8')
  return next
})

function createWindow() {
  win = new BrowserWindow({
    width: 1180,
    height: 840,
    minWidth: 1000,
    minHeight: 720,
    title: '电子门牌模板制作系统',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.loadFile(join(__dirname, 'renderer', 'index.html'))
}

app.whenReady().then(createWindow)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

// 主题与硬件图标元数据
ipcMain.handle('meta', async () => ({
  themes: THEMES.map((t) => ({ id: t.id, name: t.name })),
  posterStyles: POSTER_STYLES.map((s) => ({ id: s.id, name: s.name })),
  hardwareIcons: HARDWARE_ICONS.map((t) => ({
    id: t.id,
    name: t.name,
    svg: hardwareIconSvg(t.id, { size: 20, color: '#334155' })
  }))
}))

ipcMain.handle('dialog:pickImage', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择顶部图片',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
  })
  return r.canceled ? null : r.filePaths[0]
})

ipcMain.handle('dialog:pickDir', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择输出目录',
    properties: ['openDirectory']
  })
  return r.canceled ? null : r.filePaths[0]
})

// 选择自定义硬件图标：返回本地路径（供渲染读取）与 dataURL（供按钮预览）
ipcMain.handle('dialog:pickIcon', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: '选择自定义图标',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
  })
  if (r.canceled) return null
  const filePath = r.filePaths[0]
  const dataUrl = await readIconAsDataUrl(filePath)
  return { path: filePath, dataUrl }
})

// 实时预览：只渲染整屏海报为 dataURL，不写文件
ipcMain.handle('generate-preview', async (_e, { config }) => {
  try {
    const buf = await renderPoster(config)
    return { ok: true, dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}` }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

ipcMain.handle('shell:showItem', async (_e, filePath) => {
  shell.showItemInFolder(filePath)
})

async function readAsDataUrl(filePath, mime) {
  const data = await readFile(filePath)
  return `data:${mime};base64,${data.toString('base64')}`
}

ipcMain.handle('generate', async (_e, { config, targets, outDir }) => {
  try {
    const target = outDir || join(app.getPath('desktop'), 'banjin-output')
    await mkdir(target, { recursive: true })

    const topDataUrl = config.topImage ? await buildTopImage(config.topImage) : null
    const jobs = []

    if (targets.card) {
      jobs.push({
        name: 'card.jpg',
        mime: 'image/jpeg',
        run: async () => {
          const buf = await renderCard(config, topDataUrl)
          const p = join(target, 'card.jpg')
          await writeFile(p, buf)
          return [p, buf]
        }
      })
    }

    if (targets.background) {
      jobs.push({
        name: 'background.jpg',
        mime: 'image/jpeg',
        run: async () => {
          const buf = await renderBackground(config, topDataUrl)
          const p = join(target, 'background.jpg')
          await writeFile(p, buf)
          return [p, buf]
        }
      })
    }

    if (targets.poster) {
      jobs.push({
        name: 'poster.jpg',
        mime: 'image/jpeg',
        run: async () => {
          const buf = await renderPoster(config)
          const p = join(target, 'poster.jpg')
          await writeFile(p, buf)
          return [p, buf]
        }
      })
    }

    if (targets.aiPoster) {
      jobs.push({
        name: 'ai-poster.jpg',
        mime: 'image/jpeg',
        run: async () => {
          const settings = await loadSettings()
          const buf = await renderAiPoster(config, settings)
          const p = join(target, 'ai-poster.jpg')
          await writeFile(p, buf)
          return [p, buf]
        }
      })
    }

    const seatOpts = (state, customColor) => ({
      state,
      themeId: config.themeId,
      themeOverrides: config.themeOverrides,
      color: customColor || undefined
    })

    if (targets.seatOnline) {
      jobs.push({
        name: 'seat-online.png',
        mime: 'image/png',
        run: async () => {
          const p = join(target, 'seat-online.png')
          await renderSeatIcon(seatOpts('online', config.seatOnlineColor), p)
          return [p, await readFile(p)]
        }
      })
    }

    if (targets.seatOffline) {
      jobs.push({
        name: 'seat-offline.png',
        mime: 'image/png',
        run: async () => {
          const p = join(target, 'seat-offline.png')
          await renderSeatIcon(seatOpts('offline', config.seatOfflineColor), p)
          return [p, await readFile(p)]
        }
      })
    }

    const files = []
    for (const job of jobs) {
      const [path, buf] = await job.run()
      files.push({
        name: job.name,
        path,
        size: buf.length,
        dataUrl: `data:${job.mime};base64,${buf.toString('base64')}`
      })
    }

    return { ok: true, outDir: target, files }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

// 通用文件选择（工具使用），extensions 限定可选择的文件类型
ipcMain.handle('dialog:pickFile', async (_e, { title, extensions } = {}) => {
  const r = await dialog.showOpenDialog(win, {
    title: title || '选择文件',
    properties: ['openFile'],
    filters: [{ name: '文件', extensions: extensions || ['*'] }]
  })
  return r.canceled ? null : r.filePaths[0]
})

ipcMain.handle('dialog:pickSaveFile', async (_e, { title, defaultPath, extensions } = {}) => {
  const r = await dialog.showSaveDialog(win, {
    title: title || '选择输出位置',
    defaultPath,
    filters: [{ name: '文件', extensions: extensions || ['*'] }]
  })
  return r.canceled ? null : r.filePath
})

// 图片尺寸调整：输出 800×1280 jpeg
ipcMain.handle('tool:resize', async (_e, { input, output }) => {
  try {
    const path = await resizeImage(input, output)
    return { ok: true, path }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

// 去水印：对指定矩形区域做模糊处理
ipcMain.handle('tool:watermark', async (_e, { input, output, regions, sigma }) => {
  try {
    const path = await removeWatermark(input, output, regions, sigma)
    return { ok: true, path }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

// 视频格式转换：H.264 MP4 且 ≤10MB
ipcMain.handle('tool:video', async (_e, { input, output }) => {
  try {
    const path = await convertVideo(input, output)
    return { ok: true, path }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

// 局域网回传服务（在主进程内保持单例）
let lanServer = null

ipcMain.handle('lan:start', async (_e, { saveDir, port } = {}) => {
  try {
    if (lanServer) {
      return { ok: true, ip: lanServer.ip, port: lanServer.port, saveDir: lanServer._saveDir }
    }
    const dir = saveDir || join(app.getPath('userData'), 'lan-inbox')
    lanServer = await startServer({ port: port || 0, saveDir: dir })
    lanServer._saveDir = dir
    return { ok: true, ip: lanServer.ip, port: lanServer.port, saveDir: dir }
  } catch (err) {
    return { ok: false, error: err.message || String(err) }
  }
})

ipcMain.handle('lan:stop', async () => {
  if (lanServer) {
    await lanServer.close()
    lanServer = null
  }
  return { ok: true }
})

ipcMain.handle('lan:info', async () => {
  return lanServer
    ? { running: true, ip: lanServer.ip, port: lanServer.port, saveDir: lanServer._saveDir }
    : { running: false }
})
