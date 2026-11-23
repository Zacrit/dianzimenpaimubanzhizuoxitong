import os from 'node:os'
import http from 'node:http'
import { writeFile, mkdir } from 'node:fs/promises'
import { join, basename } from 'node:path'

// 从 networkInterfaces 数据中挑选首个非内部 IPv4 地址，无则回退回环地址
export function pickLocalIp(interfaces) {
  for (const name of Object.keys(interfaces)) {
    for (const ni of interfaces[name]) {
      if (ni.family === 'IPv4' && !ni.internal) return ni.address
    }
  }
  return '127.0.0.1'
}

// 获取本机在局域网中的 IP（服务器地址即本机 IP）
export function getLocalIp() {
  return pickLocalIp(os.networkInterfaces())
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(body)
}

// 创建接收文件的 HTTP 请求处理器，文件统一保存到 saveDir
export function createRequestHandler(saveDir) {
  return async (req, res) => {
    try {
      if (req.method === 'GET' && req.url === '/health') {
        return sendJson(res, 200, { ok: true, ip: getLocalIp() })
      }

      if (req.method !== 'POST') {
        return sendJson(res, 405, { ok: false, error: '仅支持 POST 上传' })
      }

      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const data = Buffer.concat(chunks)

      const rawName = decodeURIComponent(req.url.replace(/^\//, ''))
      const name = basename(rawName) || `upload-${Date.now()}`

      await mkdir(saveDir, { recursive: true })
      await writeFile(join(saveDir, name), data)
      return sendJson(res, 200, { ok: true, name, size: data.length })
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || String(err) })
    }
  }
}

// 启动本地回传服务，port=0 时由系统分配端口
export function startServer({ port = 0, saveDir, host = '0.0.0.0' } = {}) {
  const server = http.createServer(createRequestHandler(saveDir))
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      const address = server.address()
      resolve({
        server,
        host,
        port: address.port,
        ip: getLocalIp(),
        close: () => new Promise((r) => server.close(r))
      })
    })
  })
}

// 客户端：把文件缓冲区 POST 回传到目标服务
export async function uploadFile(baseUrl, fileName, buffer) {
  const res = await fetch(`${baseUrl}/${encodeURIComponent(fileName)}`, {
    method: 'POST',
    body: buffer
  })
  const body = await res.json().catch(() => ({ ok: false, error: '响应解析失败' }))
  if (!res.ok || !body.ok) {
    throw new Error(body.error || `上传失败，HTTP ${res.status}`)
  }
  return body
}
