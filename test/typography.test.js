import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_TYPOGRAPHY,
  resolveTypography,
  pickColor
} from '../src/typography.js'

test('无 typography 配置时返回默认值', () => {
  const t = resolveTypography({})
  assert.deepEqual(t, DEFAULT_TYPOGRAPHY)
})

test('合法字号与颜色被保留', () => {
  const t = resolveTypography({
    typography: {
      titleSize: 52,
      labelSize: 20,
      titleColor: '#123456',
      valueColor: '#abcdef'
    }
  })
  assert.equal(t.titleSize, 52)
  assert.equal(t.labelSize, 20)
  assert.equal(t.titleColor, '#123456')
  assert.equal(t.valueColor, '#abcdef')
})

test('字号超出范围被 clamp', () => {
  const t = resolveTypography({
    typography: {
      titleSize: 999,
      labelSize: 1,
      hPadding: -50,
      vOffset: 9999,
      lineGap: 999
    }
  })
  assert.equal(t.titleSize, 90)
  assert.equal(t.labelSize, 10)
  assert.equal(t.hPadding, 0)
  assert.equal(t.vOffset, 300)
  assert.equal(t.lineGap, 60)
})

test('行间距非法或负值回退/钳制', () => {
  const t1 = resolveTypography({ typography: { lineGap: -8 } })
  assert.equal(t1.lineGap, 0)
  const t2 = resolveTypography({ typography: { lineGap: 'x' } })
  assert.equal(t2.lineGap, DEFAULT_TYPOGRAPHY.lineGap)
})

test('非法字号回退默认', () => {
  const t = resolveTypography({ typography: { titleSize: 'abc', valueSize: null } })
  assert.equal(t.titleSize, DEFAULT_TYPOGRAPHY.titleSize)
  assert.equal(t.valueSize, DEFAULT_TYPOGRAPHY.valueSize)
})

test('非法颜色归一为空字符串（回退到风格默认）', () => {
  const t = resolveTypography({
    typography: { titleColor: 'red', labelColor: '#fff', valueColor: '#12345g' }
  })
  assert.equal(t.titleColor, '')
  assert.equal(t.labelColor, '')
  assert.equal(t.valueColor, '')
})

test('pickColor：自定义优先，空值回退默认', () => {
  assert.equal(pickColor('#ff0000', '#ffffff'), '#ff0000')
  assert.equal(pickColor('', '#0f172a'), '#0f172a')
})
