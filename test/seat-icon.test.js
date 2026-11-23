import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  SEAT_STATES,
  buildSeatTree
} from '../src/seat-icon.js'

function collectStyleStrings(node, out = []) {
  if (node == null || typeof node !== 'object') return out
  const style = node.props?.style
  if (style) {
    for (const v of Object.values(style)) {
      if (typeof v === 'string') out.push(v)
    }
  }
  const ch = node.props?.children
  if (Array.isArray(ch)) ch.forEach((c) => collectStyleStrings(c, out))
  else if (ch != null) collectStyleStrings(ch, out)
  return out
}

test('SEAT_STATES 包含 online 与 offline', () => {
  assert.deepEqual(SEAT_STATES, ['online', 'offline'])
})

test('online 默认跟随主题上机色（红 #ed2633）', () => {
  const tree = buildSeatTree('online', { themeId: 'tech-blue' })
  const styles = collectStyleStrings(tree)
  assert.ok(styles.some((s) => s.includes('#ed2633')))
})

test('offline 默认跟随主题下机色（绿 #1fd655）', () => {
  const tree = buildSeatTree('offline', { themeId: 'tech-blue' })
  const styles = collectStyleStrings(tree)
  assert.ok(styles.some((s) => s.includes('#1fd655')))
})

test('自定义 color 覆盖主题颜色', () => {
  const tree = buildSeatTree('online', { themeId: 'tech-blue', color: '#00bcd4' })
  const styles = collectStyleStrings(tree)
  assert.ok(styles.some((s) => s.includes('#00bcd4')))
  assert.ok(!styles.some((s) => s.includes('#ed2633')))
})

test('非法状态抛错', () => {
  assert.throws(() => buildSeatTree('broken', {}), /非法机位状态/)
})
