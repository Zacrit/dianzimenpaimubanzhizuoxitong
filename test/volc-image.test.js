import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_BASE_URL,
  DEFAULT_MODEL,
  buildBackgroundPrompt,
  generateBackground
} from '../src/volc-image.js'

const fakeImgB64 = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64')

test('buildBackgroundPrompt 强调竖版科技背景且禁止出现文字图标', () => {
  const p = buildBackgroundPrompt({ themeName: '科技蓝' })
  assert.ok(p.includes('竖版'))
  assert.ok(p.includes('科技'))
  assert.ok(p.match(/不要.*文字/))
})

test('缺少 API Key 时抛出明确错误', async () => {
  await assert.rejects(
    () => generateBackground({ apiKey: '' }, { fetchImpl: async () => {} }),
    /API Key/
  )
})

test('请求使用正确地址、鉴权头与 b64 请求体，并返回图片 Buffer', async () => {
  let captured
  const fetchImpl = async (url, opts) => {
    captured = { url, opts }
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ b64_json: fakeImgB64 }] })
    }
  }
  const buf = await generateBackground(
    { apiKey: 'sk-test', model: 'm1', baseUrl: 'https://x.test/img' },
    { fetchImpl, themeName: '科技蓝' }
  )
  assert.ok(Buffer.isBuffer(buf))
  assert.equal(captured.url, 'https://x.test/img')
  assert.equal(captured.opts.headers.Authorization, 'Bearer sk-test')
  const body = JSON.parse(captured.opts.body)
  assert.equal(body.model, 'm1')
  assert.equal(body.response_format, 'b64_json')
  assert.equal(body.watermark, false)
  assert.ok(body.prompt.includes('科技'))
})

test('未显式配置时使用默认地址与模型', async () => {
  let captured
  const fetchImpl = async (url, opts) => {
    captured = { url, opts }
    return { ok: true, status: 200, json: async () => ({ data: [{ b64_json: fakeImgB64 }] }) }
  }
  await generateBackground({ apiKey: 'k' }, { fetchImpl })
  assert.equal(captured.url, DEFAULT_BASE_URL)
  assert.equal(JSON.parse(captured.opts.body).model, DEFAULT_MODEL)
})

test('接口返回错误状态时抛出包含服务端消息', async () => {
  const fetchImpl = async () => ({
    ok: false,
    status: 400,
    json: async () => ({ error: { message: 'bad model' } })
  })
  await assert.rejects(
    () => generateBackground({ apiKey: 'k' }, { fetchImpl }),
    /bad model/
  )
})

test('返回 url 时通过二次下载得到 Buffer', async () => {
  const fetchImpl = async (url) => {
    if (url === DEFAULT_BASE_URL) {
      return { ok: true, status: 200, json: async () => ({ data: [{ url: 'https://img/x.jpg' }] }) }
    }
    return { ok: true, arrayBuffer: async () => Buffer.from([0xff, 0xd8]).buffer }
  }
  const buf = await generateBackground({ apiKey: 'k' }, { fetchImpl })
  assert.ok(Buffer.isBuffer(buf))
})
