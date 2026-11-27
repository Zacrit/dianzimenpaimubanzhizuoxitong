import test from 'node:test'
import assert from 'node:assert/strict'
import { canvasSizeOf, isLandscapeLayout, BLANK_LAYOUTS } from '../web/js/el.js'

test('空白布局竖屏是 800×1280，横屏是 1280×800', () => {
  assert.deepEqual(canvasSizeOf('blank'), { w: 800, h: 1280 })
  assert.deepEqual(canvasSizeOf('blank-landscape'), { w: 1280, h: 800 })
})

test('横竖屏判断覆盖横屏空白布局', () => {
  assert.equal(isLandscapeLayout('landscape'), true)
  assert.equal(isLandscapeLayout('blank-landscape'), true)
  assert.equal(isLandscapeLayout('blank'), false)
  assert.equal(isLandscapeLayout('media-card'), false)
})

test('空白布局注册了两个方向', () => {
  assert.deepEqual(BLANK_LAYOUTS, ['blank', 'blank-landscape'])
})
