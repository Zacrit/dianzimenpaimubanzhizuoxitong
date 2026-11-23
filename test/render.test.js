import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { buildTree, renderCard, DEFAULT_CONFIG } from '../src/render.js'

function collectText(node, out = []) {
  if (node == null) return out
  if (typeof node === 'string') out.push(node)
  if (typeof node === 'object') {
    const ch = node.props?.children
    if (Array.isArray(ch)) ch.forEach((c) => collectText(c, out))
    else if (ch != null) collectText(ch, out)
  }
  return out
}

test('buildTree 包含房间名、标签与值文字', () => {
  const tree = buildTree(DEFAULT_CONFIG)
  const texts = collectText(tree).join('')
  assert.ok(texts.includes(DEFAULT_CONFIG.roomName))
  assert.ok(texts.includes(DEFAULT_CONFIG.items[0].label))
  assert.ok(texts.includes(DEFAULT_CONFIG.items[0].value))
})

test('renderCard 输出 800×1280 JPEG', async () => {
  const buf = await renderCard(DEFAULT_CONFIG)
  const meta = await sharp(buf).metadata()
  assert.equal(meta.format, 'jpeg')
  assert.equal(meta.width, 800)
  assert.equal(meta.height, 1280)
  assert.equal(meta.density, 72)
})

test('长标签单行不换行，标签宽度自适应', () => {
  const cfg = { ...DEFAULT_CONFIG, items: [{ icon: 'monitor', label: '显示器', value: '2K 400Hz' }] }
  const tree = buildTree(cfg)
  const found = []
  const walk = (n) => {
    if (typeof n === 'object' && n) {
      if (n.props?.children === '显示器') found.push(n)
      const ch = n.props?.children
      if (Array.isArray(ch)) ch.forEach(walk)
      else if (ch != null && typeof ch === 'object') walk(ch)
    }
  }
  walk(tree)
  assert.equal(found.length, 1)
  assert.equal(found[0].props.style.whiteSpace, 'nowrap')
  assert.equal(found[0].props.style.width, undefined)
})
