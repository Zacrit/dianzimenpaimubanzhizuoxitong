import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  POSTER_WIDTH,
  POSTER_HEIGHT,
  POSTER_STYLES,
  resolvePosterStyle,
  buildPosterTree,
  renderPoster
} from '../src/poster.js'

function walk(node, visit) {
  if (node == null) return
  if (typeof node === 'string' || typeof node === 'number') {
    visit(node)
    return
  }
  if (typeof node === 'object') {
    visit(node)
    const ch = node.props?.children
    if (Array.isArray(ch)) ch.forEach((c) => walk(c, visit))
    else if (ch != null) walk(ch, visit)
  }
}

const collectText = (root) => {
  const out = []
  walk(root, (n) => { if (typeof n === 'string') out.push(n) })
  return out.join('')
}

const countRows = (root) => {
  let n = 0
  walk(root, (node) => {
    if (typeof node === 'object' && node.props?.style?.width === 46) n++
  })
  return n
}

const ICONS = ['cpu', 'gpu', 'ram', 'monitor', 'keyboard', 'headset', 'mouse', 'disk']

function makeCfg(n) {
  return {
    roomName: '银河竞技者',
    subtitle: '专业配置 · 畅快竞技',
    machineNo: 'A08',
    themeId: 'tech-blue',
    themeOverrides: {},
    items: Array.from({ length: n }, (_, i) => ({
      icon: ICONS[i % ICONS.length],
      label: `标签${i}`,
      value: `值${i}`
    }))
  }
}

test('尺寸常量为 800×1280', () => {
  assert.equal(POSTER_WIDTH, 800)
  assert.equal(POSTER_HEIGHT, 1280)
})

test('根节点尺寸 800×1280', () => {
  const tree = buildPosterTree(makeCfg(3))
  assert.equal(tree.props.style.width, 800)
  assert.equal(tree.props.style.height, 1280)
})

test('内容完整：树中含房间名、标签与值（非留空）', () => {
  const cfg = makeCfg(3)
  const texts = collectText(buildPosterTree(cfg))
  assert.ok(texts.includes(cfg.roomName))
  assert.ok(texts.includes(cfg.items[0].label))
  assert.ok(texts.includes(cfg.items[0].value))
  assert.ok(texts.includes(cfg.machineNo))
})

test('动态行数：N 项生成 N 个图标方块', () => {
  assert.equal(countRows(buildPosterTree(makeCfg(5))), 5)
})

test('renderPoster 输出 800×1280 JPEG，density 72', async () => {
  const meta = await sharp(await renderPoster(makeCfg(4))).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(meta.density, 72)
})

test('背景为深色科技风：四角像素亮度低', async () => {
  const img = sharp(await renderPoster(makeCfg(3)))
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true })
  const c = info.channels
  const idx = (x, y) => (y * info.width + x) * c
  for (const p of [idx(2, 2), idx(info.width - 3, 2), idx(2, info.height - 3)]) {
    const lum = data[p] + data[p + 1] + data[p + 2]
    assert.ok(lum < 240, `角落应为深色，实际亮度和 ${lum}`)
  }
})

test('无效图标 id 回退文字且不报错', () => {
  const cfg = makeCfg(1)
  cfg.items[0].icon = 'nope'
  const tree = buildPosterTree(cfg)
  assert.equal(countRows(tree), 1)
  assert.ok(collectText(tree).includes(cfg.items[0].label))
})

test('POSTER_STYLES 至少提供 4 种风格且默认 grid 存在', () => {
  assert.ok(POSTER_STYLES.length >= 4)
  assert.ok(POSTER_STYLES.some((s) => s.id === 'grid'))
  POSTER_STYLES.forEach((s) => {
    assert.ok(s.id)
    assert.ok(s.name)
  })
})

test('每种风格都能构建且根背景互不相同', () => {
  const bgs = POSTER_STYLES.map((s) => {
    const cfg = makeCfg(2)
    cfg.posterStyle = s.id
    return buildPosterTree(cfg).props.style.background
  })
  assert.equal(new Set(bgs).size, POSTER_STYLES.length)
})

test('扩展风格包含深空星空 space 与黑金奢华 gold', () => {
  const ids = POSTER_STYLES.map((s) => s.id)
  assert.ok(ids.includes('space'))
  assert.ok(ids.includes('gold'))
})

test('各风格自带独立配色：标题色/图标色有明显差异并含亮色风格', () => {
  const sps = POSTER_STYLES.map((s) => resolvePosterStyle(s.id))
  const titleColors = new Set(sps.map((s) => s.titleColor))
  const iconBgs = new Set(sps.map((s) => s.iconBg))
  assert.ok(titleColors.size >= 2)
  assert.equal(iconBgs.size, POSTER_STYLES.length)
  // 亮色风格：标题为深色，且图标不是白色
  assert.ok(sps.some((s) => s.titleColor === '#0f172a'))
  assert.ok(sps.some((s) => s.iconColor !== '#ffffff'))
})

test('排版覆盖：自定义字号/颜色/边距应用到海报树', () => {
  const cfg = makeCfg(3)
  cfg.typography = {
    titleSize: 60,
    titleColor: '#ff0000',
    labelSize: 22,
    labelColor: '#00ff00',
    valueSize: 25,
    valueColor: '#0000ff',
    hPadding: 80,
    vOffset: 40
  }
  const tree = buildPosterTree(cfg)
  const styles = []
  walk(tree, (n) => {
    if (typeof n === 'object' && n.props?.style) styles.push(n.props.style)
  })
  assert.ok(styles.some((s) => s.fontSize === 60 && s.color === '#ff0000'))
  assert.ok(styles.some((s) => s.fontSize === 22 && s.color === '#00ff00'))
  assert.ok(styles.some((s) => s.fontSize === 25 && s.color === '#0000ff'))
  assert.equal(tree.props.style.paddingLeft, 80)
  assert.ok(styles.some((s) => s.marginTop === 40))
})

test('长标签（显示器）单行不换行，标签宽度自适应', () => {
  const cfg = makeCfg(1)
  cfg.items = [{ icon: 'monitor', label: '显示器', value: '2K 400Hz' }]
  const tree = buildPosterTree(cfg)
  const labelNodes = []
  walk(tree, (n) => {
    if (typeof n === 'object' && n.props?.children === '显示器') labelNodes.push(n)
  })
  assert.equal(labelNodes.length, 1)
  assert.equal(labelNodes[0].props.style.whiteSpace, 'nowrap')
  assert.equal(labelNodes[0].props.style.width, undefined)
})

test('未知风格回退默认 grid，不报错', () => {
  const cfg = makeCfg(2)
  cfg.posterStyle = 'nope'
  const tree = buildPosterTree(cfg)
  assert.equal(tree.props.style.width, 800)
})

test('房间名为空时标题节点保留固定高度占位', () => {
  const cfg = makeCfg(2)
  cfg.roomName = ''
  const titleNodes = []
  walk(buildPosterTree(cfg), (n) => {
    if (typeof n === 'object' && n.props?.style?.fontSize === 46) titleNodes.push(n)
  })
  assert.equal(titleNodes.length, 1)
  const titleStyle = titleNodes[0].props.style
  assert.ok((titleStyle.height ?? titleStyle.minHeight) >= 46)
})

test('空房间名渲染成功且尺寸仍为 800×1280', async () => {
  const cfg = makeCfg(3)
  cfg.roomName = ''
  const meta = await sharp(await renderPoster(cfg)).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
})

test('自定义图标（customIcon）实际渲染为 img 并成功出图', async () => {
  const iconPath = join(tmpdir(), 'custom-row-icon.png')
  await sharp({
    create: { width: 100, height: 100, channels: 3, background: '#00e5ff' }
  })
    .png()
    .toFile(iconPath)

  const cfg = makeCfg(1)
  cfg.items = [{ icon: 'keyboard', label: '键盘', value: '机械键盘', customIcon: iconPath }]
  const buf = await renderPoster(cfg)
  const meta = await sharp(buf).metadata()
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(cfg.items[0]._iconDataUrl.startsWith('data:image/png;base64,'), true)
})
