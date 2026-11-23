import { readFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { writeFile } from 'node:fs/promises'
import { renderCard, DEFAULT_CONFIG } from './render.js'
import { renderBackground } from './background.js'
import { renderPoster } from './poster.js'
import { renderSeatIcon } from './seat-icon.js'
import { buildTopImage } from './images.js'
import { resizeImage } from './image-resize.js'
import { removeWatermark } from './remove-watermark.js'
import { convertVideo } from './video-convert.js'
import { startServer } from './lan-transfer.js'

const HELP = `
banjin-card-gen — 包间配置卡 / 平台模板素材生成器

用法:
  node src/cli.js [选项]

素材生成选项:
  --config <path>      配置 JSON 文件（默认使用内置示例）
  --mode <name>        card | background | poster | seat | all（默认 all）
  --theme <id>         主题 id，覆盖配置中的 themeId
  --poster-style <id>  海报风格 grid | neon | gold | light | ember | space（默认 grid）
  --size <name>        panel(800×880) | full(800×1280)，覆盖配置
  --seat-color <hex>   自定义座位图颜色（同时作用于上下机）
  --top <path>         顶部图片（full 尺寸 / 完整卡使用）
  --out <dir>          输出目录（默认 ./output）

素材工具选项（指定 --tool 后执行工具，不生成素材）:
  --tool <name>        resize | watermark | video | lan
  --input <path>       输入文件（resize/watermark/video）
  --output <path>      输出文件（resize/watermark/video）
  --region x,y,w,h     去水印区域，可重复指定多个（watermark）
  --port <number>      回传服务端口，默认自动分配（lan）
  --savedir <dir>      回传文件保存目录，默认 ./lan-inbox（lan）
  --help               显示帮助
`

function parseRegion(s) {
  const parts = s.split(',').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error(`区域格式错误: “${s}”，应为 x,y,w,h`)
  }
  return { left: parts[0], top: parts[1], width: parts[2], height: parts[3] }
}

async function runTool(a) {
  const input = a.input ? resolve(a.input) : null
  const output = a.output ? resolve(a.output) : null

  switch (a.tool) {
    case 'resize':
      await resizeImage(input, output)
      console.log(`✓ 已调整为 800×1280: ${output}`)
      break
    case 'watermark':
      await removeWatermark(input, output, (a.region || []).map(parseRegion))
      console.log(`✓ 去水印完成: ${output}`)
      break
    case 'video':
      await convertVideo(input, output)
      console.log(`✓ 已转换为 H.264 MP4（≤10MB）: ${output}`)
      break
    case 'lan': {
      const saveDir = resolve(a.savedir || 'lan-inbox')
      const svc = await startServer({ port: a.port ? Number(a.port) : 0, saveDir })
      console.log(`回传服务已启动: http://${svc.ip}:${svc.port}，保存目录 ${saveDir}`)
      console.log('按 Ctrl+C 停止服务')
      await new Promise(() => {})
      break
    }
    default:
      throw new Error(`未知工具: ${a.tool}`)
  }
}

async function loadConfig(configPath) {
  if (!configPath) return structuredClone(DEFAULT_CONFIG)
  const raw = await readFile(resolve(configPath), 'utf8')
  return JSON.parse(raw)
}

/**
 * CLI 入口：解析子命令与参数 → 调用对应工具模块 → 输出文件。
 * @returns {Promise<void>}
 */
async function main() {
  let parsed
  try {
    parsed = parseArgs({
      options: {
        config: { type: 'string' },
        mode: { type: 'string', default: 'all' },
        theme: { type: 'string' },
        'poster-style': { type: 'string' },
        size: { type: 'string' },
        'seat-color': { type: 'string' },
        top: { type: 'string' },
        out: { type: 'string' },
        tool: { type: 'string' },
        input: { type: 'string' },
        output: { type: 'string' },
        region: { type: 'string', multiple: true },
        port: { type: 'string' },
        savedir: { type: 'string' },
        help: { type: 'boolean' }
      }
    })
  } catch (err) {
    console.error('参数错误:', err.message)
    console.log(HELP)
    process.exit(2)
  }

  const a = parsed.values
  if (a.help) {
    console.log(HELP)
    return
  }

  if (a.tool) {
    await runTool(a)
    return
  }

  const config = await loadConfig(a.config)
  if (a.theme) config.themeId = a.theme
  if (a['poster-style']) config.posterStyle = a['poster-style']
  if (a.size) config.size = a.size
  config.themeOverrides = config.themeOverrides || {}

  const outDir = resolve(a.out || 'output')
  await mkdir(outDir, { recursive: true })

  let topDataUrl = null
  if (a.top) topDataUrl = await buildTopImage(resolve(a.top))

  const mode = a.mode
  const tasks = []

  if (mode === 'card' || mode === 'all') {
    tasks.push(async () => {
      const buf = await renderCard(config, topDataUrl)
      await writeFile(join(outDir, 'card.jpg'), buf)
      console.log('✓ card.jpg')
    })
  }

  if (mode === 'background' || mode === 'all') {
    tasks.push(async () => {
      const buf = await renderBackground(config, topDataUrl)
      await writeFile(join(outDir, 'background.jpg'), buf)
      console.log('✓ background.jpg')
    })
  }

  if (mode === 'poster' || mode === 'all') {
    tasks.push(async () => {
      const buf = await renderPoster(config)
      await writeFile(join(outDir, 'poster.jpg'), buf)
      console.log('✓ poster.jpg')
    })
  }

  if (mode === 'seat' || mode === 'all') {
    const seatBase = {
      themeId: config.themeId,
      themeOverrides: config.themeOverrides
    }
    tasks.push(async () => {
      await renderSeatIcon(
        { ...seatBase, state: 'online', color: a['seat-color'] || undefined },
        join(outDir, 'seat-online.png')
      )
      console.log('✓ seat-online.png')
      await renderSeatIcon(
        { ...seatBase, state: 'offline', color: a['seat-color'] || undefined },
        join(outDir, 'seat-offline.png')
      )
      console.log('✓ seat-offline.png')
    })
  }

  if (tasks.length === 0) {
    console.error(`未知 mode: ${mode}`)
    console.log(HELP)
    process.exit(2)
  }

  for (const t of tasks) await t()
  console.log(`完成，输出目录: ${outDir}`)
}

main().catch((err) => {
  console.error('生成失败:', err.stack || err.message)
  process.exit(1)
})
