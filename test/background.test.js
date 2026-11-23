import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PANEL_WIDTH,
  PANEL_HEIGHT,
  FULL_HEIGHT,
  buildBackgroundTree
} from '../src/background.js'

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
    if (typeof node === 'object' && node.props?.style?.width === 52) n++
  })
  return n
}

const makeItems = (n) =>
  Array.from({ length: n }, (_, i) => ({
    icon: ['cpu', 'gpu', 'ram', 'monitor', 'keyboard', 'headset', 'mouse'][i % 7],
    label: `标签${i}`,
    value: `值${i}`
  }))

test('尺寸常量：panel 为 800×880', () => {
  assert.equal(PANEL_WIDTH, 800)
  assert.equal(PANEL_HEIGHT, 880)
})

test('panel 根节点尺寸为 800×880', () => {
  const tree = buildBackgroundTree({ size: 'panel', items: makeItems(3) })
  assert.equal(tree.props.style.width, 800)
  assert.equal(tree.props.style.height, 880)
})

test('full 根节点高度为 1280', () => {
  const tree = buildBackgroundTree({ size: 'full', items: makeItems(2) })
  assert.equal(tree.props.style.height, FULL_HEIGHT)
})

test('动态行数：3 项生成 3 个图标方块', () => {
  const tree = buildBackgroundTree({ size: 'panel', items: makeItems(3) })
  assert.equal(countRows(tree), 3)
})

test('标签与值全部留空（树中不含任何文字）', () => {
  const tree = buildBackgroundTree({ size: 'panel', items: makeItems(4) })
  assert.equal(collectText(tree), '')
})

test('主题化：cyber-red 图标方块为红色', () => {
  const tree = buildBackgroundTree({
    size: 'panel',
    themeId: 'cyber-red',
    items: makeItems(1)
  })
  let found = false
  walk(tree, (node) => {
    if (typeof node === 'object' && node.props?.style?.width === 52) {
      assert.equal(node.props.style.background, '#e53935')
      found = true
    }
  })
  assert.ok(found)
})

test('无效图标 id 回退文字且不报错', () => {
  const tree = buildBackgroundTree({
    size: 'panel',
    items: [{ icon: 'nope', label: 'X', value: 'Y' }]
  })
  assert.equal(countRows(tree), 1)
  assert.equal(collectText(tree), 'X')
})
