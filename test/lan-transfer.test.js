import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import {
  pickLocalIp,
  getLocalIp,
  startServer,
  uploadFile
} from '../src/lan-transfer.js'

const fakeInterfaces = {
  'Loopback': [
    { family: 'IPv4', address: '127.0.0.1', internal: true },
    { family: 'IPv6', address: '::1', internal: true }
  ],
  'Ethernet': [
    { family: 'IPv6', address: 'fe80::1', internal: false },
    { family: 'IPv4', address: '192.168.1.88', internal: false }
  ]
}

test('pickLocalIp 选出非内部 IPv4 地址', () => {
  assert.equal(pickLocalIp(fakeInterfaces), '192.168.1.88')
})

test('pickLocalIp 无可用外部地址时回退 127.0.0.1', () => {
  const onlyLoopback = { 'Loopback': [{ family: 'IPv4', address: '127.0.0.1', internal: true }] }
  assert.equal(pickLocalIp(onlyLoopback), '127.0.0.1')
})

test('getLocalIp 返回合法 IPv4 字符串', () => {
  const ip = getLocalIp()
  assert.match(ip, /^(\d{1,3}\.){3}\d{1,3}$/)
})

test('健康检查返回 ok', async () => {
  const saveDir = join(tmpdir(), 'lan-save-health')
  const { port, close } = await startServer({ saveDir })
  const res = await fetch(`http://127.0.0.1:${port}/health`)
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.ok, true)
  await close()
})

test('uploadFile 经本地服务回传并保存到目标目录', async () => {
  const saveDir = join(tmpdir(), 'lan-save-upload')
  const { port, close } = await startServer({ saveDir })
  const baseUrl = `http://127.0.0.1:${port}`

  const payload = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8])
  const result = await uploadFile(baseUrl, 'card.jpg', payload)
  assert.equal(result.ok, true)
  assert.equal(result.size, payload.length)

  const saved = await readFile(join(saveDir, 'card.jpg'))
  assert.deepEqual(Buffer.from(saved), payload)
  await close()
})
