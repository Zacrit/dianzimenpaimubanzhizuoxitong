import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  THEMES,
  DEFAULT_THEME_ID,
  getTheme,
  resolveTheme
} from '../src/themes.js'

const REQUIRED = [
  'id', 'name', 'primary', 'primaryDark', 'accent',
  'background', 'panel', 'border', 'seatOnline', 'seatOffline', 'dark'
]

test('共有 7 套主题且字段完整', () => {
  assert.equal(THEMES.length, 7)
  for (const t of THEMES) {
    for (const k of REQUIRED) {
      assert.ok(t[k] !== undefined && t[k] !== null, `${t.id} 缺少字段 ${k}`)
    }
    assert.equal(typeof t.dark, 'boolean')
  }
})

test('getTheme 已知 id 返回对应主题', () => {
  const t = getTheme('cyber-red')
  assert.equal(t.id, 'cyber-red')
  assert.equal(t.primary, '#e53935')
})

test('getTheme 未知 id 回退到默认主题', () => {
  const t = getTheme('not-exist')
  assert.equal(t.id, DEFAULT_THEME_ID)
})

test('resolveTheme 接受 id 并返回主题副本', () => {
  const t = resolveTheme('emerald')
  assert.equal(t.id, 'emerald')
  assert.notEqual(t, getTheme('emerald'))
})

test('resolveTheme 合并 overrides 且忽略空值', () => {
  const t = resolveTheme('tech-blue', { primary: '#123456', accent: '', panel: null })
  assert.equal(t.primary, '#123456')
  assert.equal(t.accent, getTheme('tech-blue').accent)
  assert.equal(t.panel, getTheme('tech-blue').panel)
})
