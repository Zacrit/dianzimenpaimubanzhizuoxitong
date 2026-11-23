import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  HARDWARE_ICONS,
  hasHardwareIcon,
  hardwareIcon,
  hardwareIconSvg
} from '../src/hardware-icons.js'

test('有 8 个硬件图标且 hasHardwareIcon 判断正确', () => {
  assert.equal(HARDWARE_ICONS.length, 8)
  for (const { id } of HARDWARE_ICONS) {
    assert.equal(hasHardwareIcon(id), true)
  }
  assert.equal(hasHardwareIcon('unknown'), false)
})

test('hardwareIcon 返回带 viewBox 与子形状的 svg 节点', () => {
  const node = hardwareIcon('cpu')
  assert.equal(node.type, 'svg')
  assert.equal(node.props.viewBox, '0 0 24 24')
  assert.ok(Array.isArray(node.props.children))
  assert.ok(node.props.children.length > 0)
})

test('hardwareIcon 支持自定义尺寸颜色，未知 id 返回 null', () => {
  const node = hardwareIcon('gpu', { size: 40, color: '#abcdef' })
  assert.equal(node.props.width, 40)
  assert.equal(node.props.height, 40)
  assert.equal(node.props.stroke, '#abcdef')
  assert.equal(hardwareIcon('nope'), null)
})

test('hardwareIconSvg 返回完整 svg 字符串并应用尺寸颜色', () => {
  const svg = hardwareIconSvg('cpu', { size: 32, color: '#2b7de9' })
  assert.equal(typeof svg, 'string')
  assert.ok(svg.startsWith('<svg'))
  assert.ok(svg.trim().endsWith('</svg>'))
  assert.ok(svg.includes('width="32"'))
  assert.ok(svg.includes('height="32"'))
  assert.ok(svg.includes('stroke="#2b7de9"'))
  assert.ok(svg.includes('viewBox="0 0 24 24"'))
})

test('hardwareIconSvg 含 xmlns 命名空间以便作为独立文档加载', () => {
  const svg = hardwareIconSvg('cpu')
  assert.ok(svg.includes('xmlns="http://www.w3.org/2000/svg"'))
})

test('hardwareIconSvg 驼峰属性转 kebab 且含子形状标签', () => {
  const svg = hardwareIconSvg('gpu')
  assert.ok(svg.includes('stroke-width="2"'))
  assert.ok(svg.includes('stroke-linecap="round"'))
  assert.ok(svg.includes('<rect'))
  assert.ok(svg.includes('<circle'))
  // 不应残留驼峰属性
  assert.ok(!svg.includes('strokeWidth'))
  assert.ok(!svg.includes('strokeLinecap'))
})

test('hardwareIconSvg 未知 id 返回 null', () => {
  assert.equal(hardwareIconSvg('nope'), null)
})
