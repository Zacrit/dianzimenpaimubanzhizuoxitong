/* ============================================================
   dp-api.cjs —— 后台数据接口（局域网多台电脑共用）
   SQLite（Node 内置 node:sqlite，单文件数据库）+ 账号权限 / 操作日志 / 门店模板库
   数据库默认位置：项目根目录 data/dp.sqlite（可用环境变量 DP_DB 覆盖）
   ============================================================ */
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')

const DB_PATH = process.env.DP_DB || path.join(__dirname, '..', 'data', 'dp.sqlite')
const LOG_LIMIT = 2000
const MAX_BODY = 25 * 1024 * 1024

const ROLES = {
  admin: { make: 1, save: 1, tools: 1, account: 1, log: 1 },
  designer: { make: 1, save: 1, tools: 1, account: 0, log: 1 },
  viewer: { make: 0, save: 0, tools: 0, account: 0, log: 1 }
}
const ROLE_NAME = { admin: '管理员', designer: '设计员', viewer: '查看者' }

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
const db = new DatabaseSync(DB_PATH)
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL COLLATE NOCASE UNIQUE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'viewer',
    salt TEXT NOT NULL,
    hash TEXT NOT NULL,
    disabled INTEGER NOT NULL DEFAULT 0,
    fails INTEGER NOT NULL DEFAULT 0,
    lock_until INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_login INTEGER
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS oplogs (
    id TEXT PRIMARY KEY,
    ts INTEGER NOT NULL,
    user TEXT NOT NULL DEFAULT '',
    module TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL DEFAULT '',
    result TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_oplogs_ts ON oplogs(ts DESC);
  CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    scene TEXT NOT NULL DEFAULT '',
    layout TEXT NOT NULL DEFAULT '',
    theme TEXT NOT NULL DEFAULT '',
    config TEXT NOT NULL,
    thumb TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    created_by TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_templates_updated ON templates(updated_at DESC);
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`)

const uid = (p) => p + '_' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex')
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')
const hashPwd = (pwd, salt) => sha256(salt + '::' + pwd)
const randHex = (n) => crypto.randomBytes(n).toString('hex')

function safeAccount(r) {
  if (!r) return null
  return {
    id: r.id,
    username: r.username,
    name: r.name,
    role: r.role,
    disabled: !!r.disabled,
    createdAt: r.created_at,
    lastLogin: r.last_login || null
  }
}

function publicTemplate(r) {
  let config = {}
  try { config = JSON.parse(r.config) } catch (e) { config = {} }
  return {
    id: r.id, name: r.name, scene: r.scene, layout: r.layout, theme: r.theme,
    config, thumb: r.thumb || '', createdAt: r.created_at, updatedAt: r.updated_at,
    createdBy: r.created_by || ''
  }
}

const stmts = {
  countAccounts: db.prepare('SELECT COUNT(*) AS n FROM accounts'),
  accById: db.prepare('SELECT * FROM accounts WHERE id = ?'),
  accByUsername: db.prepare('SELECT * FROM accounts WHERE username = ?'),
  accAll: db.prepare('SELECT * FROM accounts ORDER BY created_at ASC'),
  accInsert: db.prepare(`INSERT INTO accounts (id, username, name, role, salt, hash, disabled, fails, lock_until, created_at, last_login)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  accUpdate: db.prepare(`UPDATE accounts SET name = ?, role = ?, disabled = ?, salt = ?, hash = ?, fails = ?, lock_until = ?, last_login = ?, created_at = ? WHERE id = ?`),
  accDelete: db.prepare('DELETE FROM accounts WHERE id = ?'),
  sesInsert: db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)'),
  sesGet: db.prepare('SELECT * FROM sessions WHERE token = ?'),
  sesDel: db.prepare('DELETE FROM sessions WHERE token = ?'),
  sesDelUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
  logInsert: db.prepare(`INSERT INTO oplogs (id, ts, user, module, action, target, result, note)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  logAll: db.prepare('SELECT * FROM oplogs ORDER BY ts DESC LIMIT ?'),
  logCount: db.prepare('SELECT COUNT(*) AS n FROM oplogs'),
  logTrim: db.prepare('DELETE FROM oplogs WHERE id NOT IN (SELECT id FROM oplogs ORDER BY ts DESC LIMIT ?)'),
  logPrune: db.prepare('DELETE FROM oplogs WHERE ts < ?'),
  logClear: db.prepare('DELETE FROM oplogs'),
  tplAll: db.prepare('SELECT * FROM templates ORDER BY updated_at DESC'),
  tplById: db.prepare('SELECT * FROM templates WHERE id = ?'),
  tplInsert: db.prepare(`INSERT INTO templates (id, name, scene, layout, theme, config, thumb, created_at, updated_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
  tplUpdate: db.prepare(`UPDATE templates SET name = ?, scene = ?, layout = ?, theme = ?, config = ?, thumb = ?, updated_at = ?, created_by = ? WHERE id = ?`),
  tplRename: db.prepare('UPDATE templates SET name = ?, updated_at = ? WHERE id = ?'),
  tplDelete: db.prepare('DELETE FROM templates WHERE id = ?'),
  settingGet: db.prepare('SELECT value FROM settings WHERE key = ?'),
  settingSet: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
}

/* 系统设置（key-value）：目前只有 logEnabled —— 操作日志总开关，默认开启 */
function getSetting(key, def) {
  const r = stmts.settingGet.get(key)
  return r ? r.value : def
}
function setSetting(key, val) {
  stmts.settingSet.run(key, String(val))
}
function logEnabled() {
  return getSetting('logEnabled', '1') !== '0'
}

function tokenOf(req) {
  const h = req.headers || {}
  const raw = h['x-dp-token'] || (h.authorization && /^Bearer\s+(.+)$/i.exec(h.authorization) ? /^Bearer\s+(.+)$/i.exec(h.authorization)[1] : '')
  return String(raw || '').trim()
}

function sessionOf(req) {
  const token = tokenOf(req)
  if (!token) return null
  const ses = stmts.sesGet.get(token)
  if (!ses) return null
  const acc = stmts.accById.get(ses.user_id)
  if (!acc || acc.disabled) return null
  return {
    token,
    account: acc,
    session: { userId: acc.id, username: acc.username, name: acc.name, role: acc.role, at: ses.created_at }
  }
}

function can(sess, perm) {
  if (!sess) return false
  const role = ROLES[sess.account.role] || ROLES.viewer
  return !!role[perm]
}

function newSession(acc) {
  const token = randHex(24)
  stmts.sesInsert.run(token, acc.id, Date.now())
  return { token, session: { userId: acc.id, username: acc.username, name: acc.name, role: acc.role, at: Date.now() } }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (c) => {
      size += c.length
      if (size > MAX_BODY) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (!chunks.length) return resolve({})
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch (e) {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function addLog({ user, module, action, target, result, note, ts }) {
  const row = {
    id: uid('log'),
    ts: ts || Date.now(),
    user: user || '未登录',
    module: module || '模板制作',
    action: action || '操作',
    target: target || '',
    result: result || '成功',
    note: note || ''
  }
  stmts.logInsert.run(row.id, row.ts, row.user, row.module, row.action, row.target, row.result, row.note)
  const cnt = stmts.logCount.get().n
  if (cnt > LOG_LIMIT) stmts.logTrim.run(LOG_LIMIT)
  return row
}

function statePayload(req) {
  const ses = sessionOf(req)
  const accounts = stmts.accAll.all().map(safeAccount)
  const logs = stmts.logAll.all(LOG_LIMIT).map((r) => ({
    id: r.id, ts: r.ts, user: r.user, module: r.module, action: r.action,
    target: r.target, result: r.result, note: r.note
  }))
  const templates = stmts.tplAll.all().map(publicTemplate)
  return {
    ok: true,
    hasAccounts: accounts.length > 0,
    accounts,
    logs,
    templates,
    session: ses ? ses.session : null,
    settings: { logEnabled: logEnabled() }
  }
}

function checkAccountRules(list, target, patch) {
  // 至少保留一个启用状态的管理员
  const others = list.filter((a) => a.id !== target.id)
  const willBeAdmin = (patch.role != null ? patch.role : target.role) === 'admin'
  const willBeDisabled = patch.disabled != null ? !!patch.disabled : !!target.disabled
  if (willBeAdmin && !willBeDisabled) return ''
  const left = others.filter((a) => a.role === 'admin' && !a.disabled).length
  return left > 0 ? '' : '至少要保留一个启用状态的管理员'
}

async function handle(req, res) {
  const send = (obj, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' })
    res.end(JSON.stringify(obj))
  }
  let url
  try { url = new URL(req.url, 'http://localhost') } catch (e) { return send({ ok: false, msg: '地址不合法' }, 400) }
  const p = url.pathname
  const method = req.method || 'GET'
  let body = {}
  try {
    if (method !== 'GET' && method !== 'HEAD') body = await readBody(req)
  } catch (e) {
    return send({ ok: false, msg: e.message || '请求体有误' }, 400)
  }

  try {
    /* ---------- 健康检查 / 全量状态 ---------- */
    if (p === '/api/health' && method === 'GET') {
      return send({ ok: true, hasAccounts: stmts.countAccounts.get().n > 0 })
    }
    if (p === '/api/state' && method === 'GET') {
      return send(statePayload(req))
    }

    /* ---------- 登录 / 首启建管理员 / 退出 ---------- */
    if (p === '/api/auth/login' && method === 'POST') {
      const username = String(body.username || '').trim()
      const password = String(body.password || '')
      const acc = stmts.accByUsername.get(username)
      if (!acc) return send({ ok: false, msg: '账号或密码不正确' })
      if (acc.disabled) return send({ ok: false, msg: '账号已停用，请联系管理员' })
      const now = Date.now()
      if (acc.lock_until && acc.lock_until > now) {
        const min = Math.ceil((acc.lock_until - now) / 60000)
        return send({ ok: false, msg: `密码错误次数过多，请 ${min} 分钟后再试` })
      }
      if (hashPwd(password, acc.salt) !== acc.hash) {
        let fails = (acc.fails || 0) + 1
        let lockUntil = acc.lock_until || 0
        if (fails >= 5) { lockUntil = now + 10 * 60000; fails = 0 }
        stmts.accUpdate.run(acc.name, acc.role, acc.disabled, acc.salt, acc.hash, fails, lockUntil, acc.last_login, acc.created_at, acc.id)
        return send({ ok: false, msg: '密码不正确' })
      }
      stmts.accUpdate.run(acc.name, acc.role, acc.disabled, acc.salt, acc.hash, 0, 0, now, acc.created_at, acc.id)
      const { token, session } = newSession(acc)
      const fresh = stmts.accById.get(acc.id)
      return send({ ok: true, token, session, account: safeAccount(fresh) })
    }
    if (p === '/api/auth/bootstrap' && method === 'POST') {
      if (stmts.countAccounts.get().n > 0) return send({ ok: false, msg: '系统里已有账号，请直接登录' })
      const username = String(body.username || '').trim()
      const name = String(body.name || username).trim() || username
      const password = String(body.password || '')
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return send({ ok: false, msg: '账号需 3–20 位字母、数字或 _ . -' })
      if (password.length < 6) return send({ ok: false, msg: '密码至少 6 位' })
      const salt = randHex(8)
      const id = uid('acc')
      const now = Date.now()
      stmts.accInsert.run(id, username, name, 'admin', salt, hashPwd(password, salt), 0, 0, 0, now, null)
      const acc = stmts.accById.get(id)
      const { token, session } = newSession(acc)
      return send({ ok: true, token, session, account: safeAccount(acc) })
    }
    if (p === '/api/auth/logout' && method === 'POST') {
      const t = tokenOf(req)
      if (t) stmts.sesDel.run(t)
      return send({ ok: true })
    }

    /* ---------- 账号管理 ---------- */
    if (p === '/api/accounts' && method === 'POST') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以新建账号' })
      const username = String(body.username || '').trim()
      const name = String(body.name || username).trim() || username
      const role = ROLES[body.role] ? body.role : 'viewer'
      const password = String(body.password || '')
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) return send({ ok: false, msg: '账号需 3–20 位字母、数字或 _ . -' })
      if (password.length < 6) return send({ ok: false, msg: '密码至少 6 位' })
      if (stmts.accByUsername.get(username)) return send({ ok: false, msg: '账号已存在' })
      const salt = randHex(8)
      const id = uid('acc')
      stmts.accInsert.run(id, username, name, role, salt, hashPwd(password, salt), 0, 0, 0, Date.now(), null)
      return send({ ok: true, account: safeAccount(stmts.accById.get(id)) })
    }
    let m = /^\/api\/accounts\/([^/]+)$/.exec(p)
    if (m && method === 'PATCH') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以管理账号' })
      const acc = stmts.accById.get(decodeURIComponent(m[1]))
      if (!acc) return send({ ok: false, msg: '账号不存在' })
      const patch = {}
      if (body.name != null) patch.name = String(body.name).trim() || acc.name
      if (body.role) patch.role = ROLES[body.role] ? body.role : acc.role
      if (body.disabled != null) patch.disabled = body.disabled ? 1 : 0
      if (body.password) {
        if (String(body.password).length < 6) return send({ ok: false, msg: '密码至少 6 位' })
      }
      const ruleErr = checkAccountRules(stmts.accAll.all(), acc, patch)
      if (ruleErr) return send({ ok: false, msg: ruleErr })
      const name = patch.name != null ? patch.name : acc.name
      const role = patch.role != null ? patch.role : acc.role
      const disabled = patch.disabled != null ? patch.disabled : acc.disabled
      let salt = acc.salt
      let hash = acc.hash
      if (body.password) {
        salt = randHex(8)
        hash = hashPwd(String(body.password), salt)
      }
      stmts.accUpdate.run(name, role, disabled, salt, hash, acc.fails || 0, acc.lock_until || 0, acc.last_login, acc.created_at, acc.id)
      if (disabled) stmts.sesDelUser.run(acc.id)
      return send({ ok: true, account: safeAccount(stmts.accById.get(acc.id)) })
    }
    if (m && method === 'DELETE') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以管理账号' })
      const acc = stmts.accById.get(decodeURIComponent(m[1]))
      if (!acc) return send({ ok: false, msg: '账号不存在' })
      const others = stmts.accAll.all().filter((a) => a.id !== acc.id)
      if (acc.role === 'admin' && !others.some((a) => a.role === 'admin')) {
        return send({ ok: false, msg: '不能删除最后一个管理员' })
      }
      stmts.sesDelUser.run(acc.id)
      stmts.accDelete.run(acc.id)
      return send({ ok: true })
    }

    /* ---------- 操作日志 ---------- */
    if (p === '/api/logs' && method === 'POST') {
      // 管理员关闭了「操作日志」开关：直接忽略，不再记录
      if (!logEnabled()) return send({ ok: true, skipped: true })
      const ses = sessionOf(req)
      // 未登录也能写「登录失败」这类日志；登录后的操作强制用当前会话身份记录
      const user = ses ? `${ses.account.name}(${ses.account.username})` : String(body.user || '未登录')
      const row = addLog({
        user,
        module: body.module, action: body.action, target: body.target,
        result: body.result, note: body.note
      })
      return send({ ok: true, row })
    }
    /* ---------- 系统设置（仅管理员） ---------- */
    if (p === '/api/settings' && method === 'PATCH') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以修改系统设置' })
      if (body.logEnabled != null) {
        const want = !!body.logEnabled
        const was = logEnabled()
        setSetting('logEnabled', want ? '1' : '0')
        // 开关动作本身始终记一条日志（关闭时也留痕：是谁关的、什么时候关的）
        if (want !== was) {
          addLog({
            user: `${ses.account.name}(${ses.account.username})`,
            module: '操作日志',
            action: want ? '开启操作日志' : '关闭操作日志',
            target: '操作日志开关',
            result: '成功'
          })
        }
      }
      return send({ ok: true, settings: { logEnabled: logEnabled() } })
    }
    if (p === '/api/logs/prune' && method === 'POST') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以清理日志' })
      const days = Math.max(1, Number(body.days) || 90)
      const cut = Date.now() - days * 86400000
      const r = stmts.logPrune.run(cut)
      return send({ ok: true, deleted: Number(r.changes || 0) })
    }
    if (p === '/api/logs/clear' && method === 'POST') {
      const ses = sessionOf(req)
      if (!can(ses, 'account')) return send({ ok: false, msg: '只有管理员可以清理日志' })
      stmts.logClear.run()
      return send({ ok: true })
    }

    /* ---------- 门店模板库 ---------- */
    if (p === '/api/templates' && method === 'POST') {
      const ses = sessionOf(req)
      if (!can(ses, 'save')) return send({ ok: false, msg: '当前账号没有保存模板的权限' })
      const now = Date.now()
      const cfgText = JSON.stringify(body.config || {})
      const id = body.id && stmts.tplById.get(body.id) ? body.id : ''
      if (id) {
        const old = stmts.tplById.get(id)
        const name = String(body.name || old.name).slice(0, 24)
        const thumb = body.thumb || old.thumb || ''
        stmts.tplUpdate.run(name, body.scene || old.scene, body.layout || old.layout, body.theme || old.theme, cfgText, thumb, now, old.created_by, id)
        return send({ ok: true, template: publicTemplate(stmts.tplById.get(id)) })
      }
      const newId = uid('tpl')
      stmts.tplInsert.run(
        newId, String(body.name || '未命名模板').slice(0, 24), body.scene || '', body.layout || '', body.theme || '',
        cfgText, body.thumb || '', now, now, ses ? ses.account.name : '未知'
      )
      return send({ ok: true, template: publicTemplate(stmts.tplById.get(newId)) })
    }
    m = /^\/api\/templates\/([^/]+)$/.exec(p)
    if (m && method === 'PATCH') {
      const ses = sessionOf(req)
      if (!can(ses, 'save')) return send({ ok: false, msg: '当前账号没有修改模板的权限' })
      const t = stmts.tplById.get(decodeURIComponent(m[1]))
      if (!t) return send({ ok: false, msg: '模板不存在' })
      const name = String(body.name || t.name).trim().slice(0, 24) || t.name
      stmts.tplRename.run(name, Date.now(), t.id)
      return send({ ok: true, template: publicTemplate(stmts.tplById.get(t.id)) })
    }
    if (m && method === 'DELETE') {
      const ses = sessionOf(req)
      if (!can(ses, 'save')) return send({ ok: false, msg: '当前账号没有删除模板的权限' })
      const t = stmts.tplById.get(decodeURIComponent(m[1]))
      if (!t) return send({ ok: false, msg: '模板不存在' })
      stmts.tplDelete.run(t.id)
      return send({ ok: true })
    }

    /* ---------- 旧版本机数据导入（仅当数据库里还没有账号时允许，一次性） ---------- */
    if (p === '/api/import' && method === 'POST') {
      if (stmts.countAccounts.get().n > 0) return send({ ok: false, msg: '服务端已有数据，无需导入' })
      const accs = Array.isArray(body.accounts) ? body.accounts : []
      if (!accs.length) return send({ ok: false, msg: '没有可导入的账号' })
      let imported = 0
      accs.forEach((a) => {
        if (!a || !a.username || !a.salt || !a.hash) return
        if (stmts.accByUsername.get(String(a.username).trim())) return
        const role = ROLES[a.role] ? a.role : 'viewer'
        stmts.accInsert.run(
          a.id || uid('acc'), String(a.username).trim(), String(a.name || a.username).trim(), role,
          a.salt, a.hash, a.disabled ? 1 : 0, 0, 0, a.createdAt || Date.now(), a.lastLogin || null
        )
        imported++
      })
      const logs = Array.isArray(body.logs) ? body.logs : []
      logs.slice(0, LOG_LIMIT).forEach((l) => {
        if (!l) return
        addLog({ user: l.user, module: l.module, action: l.action, target: l.target, result: l.result, note: l.note, ts: l.ts })
      })
      const tpls = Array.isArray(body.templates) ? body.templates : []
      tpls.forEach((t) => {
        if (!t || !t.id) return
        stmts.tplInsert.run(
          t.id, String(t.name || '未命名模板').slice(0, 24), t.scene || '', t.layout || '', t.theme || '',
          JSON.stringify(t.config || {}), t.thumb || '', t.createdAt || Date.now(), t.updatedAt || Date.now(), t.createdBy || ''
        )
      })
      return send({ ok: true, imported })
    }

    return send({ ok: false, msg: '未知接口：' + p }, 404)
  } catch (err) {
    console.error('[dp-api]', p, err)
    return send({ ok: false, msg: '服务器内部错误：' + (err && err.message ? err.message : String(err)) }, 500)
  }
}

function info() {
  return { dbPath: DB_PATH }
}

module.exports = { handle, info }