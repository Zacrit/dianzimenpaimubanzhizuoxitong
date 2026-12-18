// 零依赖静态服务器：用于本地预览 web 版（ES Module 需 HTTP 环境）
// 同时提供 /local-api/* 代理：解决浏览器跨域，并在 Node 端完成门牌后台登录的 RSA 加密
const http = require('node:http')
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const dpApi = require('./dp-api.cjs')
const dpTools = require('./dp-tools-api.cjs')

const root = path.resolve(__dirname, '..', 'web')
const port = Number(process.env.PORT) || 8088

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
}

// 门牌后台登录用的 RSA 公钥（与 login/登陆接口.py 中一致，PKCS#1 v1.5）
const ESL_PUBLIC_KEY_B64 = 'MFwwDQYJKoZIhvcNAQEBBQADSwAwSAJBAKoR8mX0rGKLqzcWmOzbfj64K8ZIgOdHnzkXSOVOZbFu/TJhZ7rFAN+eaGkl3C4buccQd/EjEsj9ir7ijT7h96MCAwEAAQ=='

function eslEncrypt(plain) {
  const key = crypto.createPublicKey({
    key: Buffer.from(ESL_PUBLIC_KEY_B64, 'base64'),
    format: 'der',
    type: 'spki'
  })
  const buf = crypto.publicEncrypt({ key, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(plain, 'utf8'))
  return buf.toString('base64')
}

function normalizeBase(url) {
  let base = String(url || '').trim()
  if (!base) return ''
  if (!/^http(s)?:\/\//i.test(base)) base = 'http://' + base
  return base.replace(/\/+$/, '')
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => { data += chunk })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

// 转发请求到门牌后台；忽略自签证书
function requestJson(targetUrl, options, body) {
  return new Promise((resolve, reject) => {
    let u
    try { u = new URL(targetUrl) } catch (e) { return reject(new Error('平台地址不合法：' + targetUrl)) }
    const lib = u.protocol === 'https:' ? https : http
    const req = lib.request(
      u,
      { ...options, rejectUnauthorized: false, timeout: 20000 },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => { data += chunk })
        res.on('end', () => {
          let json = null
          try { json = JSON.parse(data) } catch (e) { /* 非 JSON 响应 */ }
          resolve({ status: res.statusCode, headers: res.headers, body: data, json })
        })
      }
    )
    req.on('error', reject)
    req.setTimeout(20000, () => req.destroy(new Error('请求门牌后台超时')))
    if (body) req.write(body)
    req.end()
  })
}

function jsonOk(json) {
  if (!json) return false
  const code = json.code
  return code === undefined || code === null || code === 200 || code === 0 || code === '200' || code === '0'
}

function pickToken(json, headers) {
  let token = ''
  if (json) {
    const d = json.data
    token = (d && (d.token || d.access_token || (d.data && d.data.token))) || json.token || json.accessToken || ''
  }
  // 服务端也可能通过 Set-Cookie 下发 Admin-Token
  let adminCookieToken = ''
  const sc = headers && headers['set-cookie']
  if (sc) {
    ;(Array.isArray(sc) ? sc : [sc]).forEach((line) => {
      const m = /Admin-Token=([^;]+)/.exec(line)
      if (m) adminCookieToken = m[1]
    })
  }
  return token || adminCookieToken
}

async function handleLogin(payload) {
  const baseUrl = normalizeBase(payload.baseUrl)
  const username = String(payload.username || '').trim()
  const password = String(payload.password || '')
  if (!baseUrl) throw new Error('请填写平台地址')
  if (!username) throw new Error('请填写账号')
  if (!password) throw new Error('请填写密码')

  const enc = eslEncrypt(password)
  // 与原始接口一致：cookie 里放密文，body 里放明文
  const cookie = 'username=' + encodeURIComponent(username) + '; rememberMe=true; password=' + enc
  const body = JSON.stringify({ username, password, code: '', uuid: '' })
  const resp = await requestJson(
    baseUrl + '/api/login',
    {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
        'Content-Type': 'application/json;charset=UTF-8',
        'isToken': 'false',
        'repeatSubmit': 'false',
        Cookie: cookie,
        Origin: baseUrl,
        Referer: baseUrl + '/login'
      }
    },
    body
  )

  const json = resp.json || {}
  const token = pickToken(json, resp.headers)
  const ok = resp.status >= 200 && resp.status < 300 && jsonOk(json) && !!token
  return {
    ok,
    status: resp.status,
    token,
    cookie: cookie + (token ? '; Admin-Token=' + token : ''),
    message: ok ? (json.msg || '登录成功') : (json.msg || json.message || ('登录失败（HTTP ' + resp.status + '）')),
    raw: json
  }
}

async function handleUploadTemplate(p) {
  const baseUrl = normalizeBase(p.baseUrl)
  const token = String(p.token || '')
  const cookie = String(p.cookie || '')
  const payload = p.payload
  if (!baseUrl) throw new Error('缺少平台地址')
  if (!token) throw new Error('缺少登录 token，请先登录')
  if (!payload || !Array.isArray(payload.child_list)) throw new Error('模板数据不完整')

  const resp = await requestJson(
    baseUrl + '/api/esl/template',
    {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json;charset=UTF-8',
        Authorization: 'Bearer ' + token,
        Cookie: cookie + (token ? (cookie ? '; Admin-Token=' + token : 'Admin-Token=' + token) : ''),
        Origin: baseUrl,
        Referer: baseUrl + '/esl/template-editor/index?businessType=' + (payload.businessType || 'internet_bar')
      }
    },
    JSON.stringify(payload)
  )
  const json = resp.json || {}
  const ok = resp.status >= 200 && resp.status < 300 && jsonOk(json)
  return {
    ok,
    status: resp.status,
    message: ok ? (json.msg || '上传成功') : (json.msg || json.message || ('上传失败（HTTP ' + resp.status + '）')),
    data: json.data !== undefined ? json.data : null,
    raw: json
  }
}

// dataURL → Buffer
function parseDataUrl(dataUrl) {
  const m = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i.exec(String(dataUrl || ''))
  if (!m) throw new Error('图片数据格式不正确（需要 data:image/...;base64,...）')
  return { contentType: m[1], buffer: Buffer.from(m[2], 'base64') }
}

// 从素材上传响应里取出可访问的图片地址
function pickImageUrl(json) {
  if (!json) return ''
  const d = json.data
  const candidates = []
  if (typeof d === 'string') candidates.push(d)
  if (d && typeof d === 'object') {
    candidates.push(d.url, d.src, d.path, d.imageUrl, d.image, d.fileName, d.name)
  }
  candidates.push(json.url, json.src, json.fileName)
  for (const c of candidates) {
    if (typeof c === 'string' && c) return c
  }
  return ''
}

// 上传一张图片到门牌后台素材库（multipart/form-data，字段 file）
async function handleUploadImage(p) {
  const baseUrl = normalizeBase(p.baseUrl)
  const token = String(p.token || '')
  const cookie = String(p.cookie || '')
  if (!baseUrl) throw new Error('缺少平台地址')
  if (!token) throw new Error('缺少登录 token，请先登录')
  const { contentType, buffer } = parseDataUrl(p.dataUrl)
  const ext = contentType.indexOf('jpeg') >= 0 || contentType.indexOf('jpg') >= 0 ? 'jpg' : 'png'
  const filename = String(p.filename || ('template_' + Date.now() + '.' + ext))
  const boundary = '----WebKitFormBoundary' + crypto.randomBytes(8).toString('hex')
  const body = Buffer.concat([
    Buffer.from(
      '--' + boundary + '\r\n' +
      'Content-Disposition: form-data; name="file"; filename="' + filename + '"\r\n' +
      'Content-Type: ' + contentType + '\r\n\r\n',
      'utf8'
    ),
    buffer,
    Buffer.from('\r\n--' + boundary + '--\r\n', 'utf8')
  ])

  const resp = await requestJson(
    baseUrl + '/api/esl/resource/upload',
    {
      method: 'POST',
      headers: {
        Accept: '*/*',
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
        Authorization: 'Bearer ' + token,
        Cookie: cookie + (token ? (cookie ? '; Admin-Token=' + token : 'Admin-Token=' + token) : ''),
        Origin: baseUrl,
        Referer: baseUrl + '/esl/template-editor/index'
      }
    },
    body
  )
  const json = resp.json || {}
  const imgUrl = pickImageUrl(json)
  const ok = resp.status >= 200 && resp.status < 300 && jsonOk(json) && !!imgUrl
  return {
    ok,
    status: resp.status,
    url: imgUrl,
    message: ok ? (json.msg || '上传成功') : (json.msg || json.message || ('图片上传失败（HTTP ' + resp.status + '）')),
    raw: json
  }
}

// 读取门牌后台机位列表（RuoYi 分页接口），把所有页拼成一份数组
async function handleListComputers(p) {
  const baseUrl = normalizeBase(p.baseUrl)
  const token = String(p.token || '')
  const cookie = String(p.cookie || '')
  if (!baseUrl) throw new Error('缺少平台地址')
  if (!token) throw new Error('缺少登录 token，请先登录')
  const rows = []
  let total = 0
  const pageSize = Math.max(1, Math.min(200, Number(p.pageSize) || 100))
  for (let pageNum = 1; pageNum <= 20; pageNum++) {
    const resp = await requestJson(
      baseUrl + '/api/iot/internetBarComputer/list?pageNum=' + pageNum + '&pageSize=' + pageSize,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json, text/plain, */*',
          Authorization: 'Bearer ' + token,
          Cookie: cookie + (token ? (cookie ? '; Admin-Token=' + token : 'Admin-Token=' + token) : ''),
          Origin: baseUrl,
          Referer: baseUrl + '/computer'
        }
      }
    )
    const json = resp.json || {}
    if (!(resp.status >= 200 && resp.status < 300) || !jsonOk(json)) {
      return {
        ok: false,
        status: resp.status,
        message: json.msg || json.message || ('读取机位列表失败（HTTP ' + resp.status + '）'),
        rows: [], total: 0
      }
    }
    const list = Array.isArray(json.rows) ? json.rows : (Array.isArray(json.data) ? json.data : [])
    total = Number(json.total) || total
    list.forEach((r) => rows.push(r))
    if (list.length === 0 || rows.length >= total) break
  }
  return {
    ok: true,
    total: total || rows.length,
    rows,
    message: '读取成功'
  }
}

// 删除单个机位：DELETE /api/iot/internetBarComputer/{id}
async function handleDeleteComputer(p) {
  const baseUrl = normalizeBase(p.baseUrl)
  const token = String(p.token || '')
  const cookie = String(p.cookie || '')
  const id = String(p.id == null ? '' : p.id).trim()
  if (!baseUrl) throw new Error('缺少平台地址')
  if (!token) throw new Error('缺少登录 token，请先登录')
  if (!/^\d+$/.test(id)) throw new Error('机位 id 不合法：' + id)
  const resp = await requestJson(
    baseUrl + '/api/iot/internetBarComputer/' + id,
    {
      method: 'DELETE',
      headers: {
        Accept: 'application/json, text/plain, */*',
        Authorization: 'Bearer ' + token,
        Cookie: cookie + (token ? (cookie ? '; Admin-Token=' + token : 'Admin-Token=' + token) : ''),
        Origin: baseUrl,
        Referer: baseUrl + '/computer'
      }
    }
  )
  const json = resp.json || {}
  const ok = resp.status >= 200 && resp.status < 300 && jsonOk(json)
  return {
    ok,
    status: resp.status,
    id,
    message: ok ? (json.msg || '删除成功') : (json.msg || json.message || ('删除失败（HTTP ' + resp.status + '）')),
    raw: json
  }
}

async function handleApi(req, res) {
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(JSON.stringify(obj))
  }
  try {
    const body = await readBody(req)
    let payload = {}
    try { payload = body ? JSON.parse(body) : {} } catch (e) { return send(400, { ok: false, message: '请求体不是合法 JSON' }) }

    if (req.url === '/local-api/login' && req.method === 'POST') {
      const result = await handleLogin(payload)
      return send(200, result)
    }
    if (req.url === '/local-api/upload-template' && req.method === 'POST') {
      const result = await handleUploadTemplate(payload)
      return send(200, result)
    }
    if (req.url === '/local-api/upload-image' && req.method === 'POST') {
      const result = await handleUploadImage(payload)
      return send(200, result)
    }
    if (req.url === '/local-api/computers' && req.method === 'POST') {
      const result = await handleListComputers(payload)
      return send(200, result)
    }
    if (req.url === '/local-api/delete-computer' && req.method === 'POST') {
      const result = await handleDeleteComputer(payload)
      return send(200, result)
    }
    if (req.url === '/local-api/info' && req.method === 'GET') {
      const lanUrls = []
      Object.values(require('node:os').networkInterfaces()).forEach((list) => {
        (list || []).forEach((n) => {
          if (n && n.family === 'IPv4' && !n.internal) lanUrls.push(n.address)
        })
      })
      return send(200, { ok: true, port, lanUrls })
    }
    return send(404, { ok: false, message: '未知接口：' + req.url })
  } catch (err) {
    return send(200, { ok: false, message: err && err.message ? err.message : String(err) })
  }
}

const server = http.createServer((req, res) => {
  // 素材工具 API（/api/tools/*）要在 /api/* 之前匹配
  if (req.url && (req.url === '/api/tools' || req.url.startsWith('/api/tools/') || req.url.startsWith('/api/tools?'))) {
    dpTools.handle(req, res)
    return
  }
  if (req.url && (req.url.startsWith('/api/') || req.url.startsWith('/api?'))) {
    dpApi.handle(req, res)
    return
  }
  if (req.url && req.url.startsWith('/local-api/')) {
    handleApi(req, res)
    return
  }

  const urlObj = new URL(req.url, 'http://localhost')
  let urlPath = decodeURIComponent(urlObj.pathname)
  if (urlPath === '/') urlPath = '/index.html'
  const filePath = path.join(root, urlPath)
  if (!filePath.startsWith(root)) {
    res.writeHead(403)
    return res.end('Forbidden')
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('404 Not Found: ' + urlPath)
    }
    const ext = path.extname(filePath).toLowerCase()
    const etag = 'W/"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"'
    // 缓存策略：库文件/字体（vendor）和版本化的 js/css 允许浏览器缓存，其余（含 index.html）每次用 ETag 校验（没改就 304，不重传）
    let cache = 'no-cache'
    if (urlPath.startsWith('/vendor/')) cache = 'public, max-age=86400'
    else if (urlPath.startsWith('/assets/')) cache = 'public, max-age=3600'
    else if (urlObj.searchParams.has('v') && (ext === '.js' || ext === '.mjs' || ext === '.css')) cache = 'public, max-age=3600'
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache, 'ETag': etag }
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, headers)
      return res.end()
    }
    fs.readFile(filePath, (err2, data) => {
      if (err2) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        return res.end('404 Not Found: ' + urlPath)
      }
      res.writeHead(200, headers)
      res.end(data)
    })
  })
})

server.listen(port, '0.0.0.0', () => {
  console.log('电子门牌模板制作系统已启动: http://127.0.0.1:' + port)
  const nets = require('node:os').networkInterfaces()
  Object.values(nets).forEach((list) => {
    (list || []).forEach((n) => {
      if (n && n.family === 'IPv4' && !n.internal) console.log('局域网访问地址: http://' + n.address + ':' + port)
    })
  })
  console.log('门牌后台接口代理: POST /local-api/login、POST /local-api/upload-image、POST /local-api/upload-template、POST /local-api/computers、POST /local-api/delete-computer')
  console.log('数据后台: /api/*（账号 / 操作日志 / 门店模板库，局域网多台电脑共用同一份数据）')
  console.log('SQLite 数据库: ' + dpApi.info().dbPath)
})
