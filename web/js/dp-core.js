/* ============================================================
   dp-core.js —— 数据层：操作日志 / 账号与权限 / 门店模板库
   后台版：数据统一存在服务器 SQLite（/api/*），局域网多台电脑共用同一份数据
   - 页面启动时 GET /api/state 拉一份到内存缓存，读操作（list/all/query/session）仍走同步缓存
   - 写操作走 fetch 调后台接口，成功后更新本地缓存
   - 登录凭证（token）保存在本机浏览器 localStorage（dp_token_v1），每台电脑各自登录
   ============================================================ */
(function () {
  'use strict'

  const KEY_TOKEN = 'dp_token_v1'
  const KEY_OLD_ACC = 'dp_accounts_v1'
  const KEY_OLD_LOG = 'dp_oplog_v1'
  const KEY_OLD_TPL = 'dp_templates_v1'
  const LOG_LIMIT = 2000

  const state = {
    loaded: false,
    error: '',
    hasAccounts: false,
    accounts: [],
    logs: [],
    templates: [],
    session: null,
    settings: { logEnabled: true }
  }

  let token = ''
  try { token = localStorage.getItem(KEY_TOKEN) || '' } catch (e) { token = '' }
  function saveToken(t) {
    try { if (t) localStorage.setItem(KEY_TOKEN, t); else localStorage.removeItem(KEY_TOKEN) } catch (e) { /* 忽略 */ }
  }

  const uid = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  function pad(n) { return n < 10 ? '0' + n : '' + n }
  function fmtTime(ts) {
    const d = new Date(ts)
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
  }
  function fmtDay(ts) {
    const d = new Date(ts)
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  }

  /* ---------------- 后台接口请求 ---------------- */
  async function api(path, opts) {
    const o = opts || {}
    const init = { method: o.method || 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' }
    if (token) init.headers['X-DP-Token'] = token
    if (o.token) init.headers['X-DP-Token'] = o.token
    if (o.body !== undefined) {
      init.headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(o.body)
    }
    try {
      const res = await fetch(path, init)
      let data = null
      try { data = await res.json() } catch (e) { data = null }
      if (!data) return { ok: false, msg: '后台返回格式有误（HTTP ' + res.status + '）' }
      return data
    } catch (e) {
      return { ok: false, msg: '无法连接后台服务，请确认后台服务（serve-web）已启动' }
    }
  }

  /* ---------------- 全量同步 ---------------- */
  async function refresh() {
    const r = await api('/api/state')
    if (!r || !r.ok) {
      state.loaded = true
      state.error = (r && r.msg) || '连接后台失败'
      return { ok: false, msg: state.error }
    }
    state.error = ''
    state.loaded = true
    state.hasAccounts = !!r.hasAccounts
    state.accounts = Array.isArray(r.accounts) ? r.accounts : []
    state.logs = Array.isArray(r.logs) ? r.logs : []
    state.templates = Array.isArray(r.templates) ? r.templates : []
    state.session = r.session || null
    state.settings = Object.assign({ logEnabled: true }, r.settings || {})

    if (!state.session && token) { token = ''; saveToken('') }
    return { ok: true }
  }

  /* ---------------- 系统设置（目前只有操作日志总开关，管理员可改） ---------------- */
  const Settings = {
    logEnabled() { return !state.settings || state.settings.logEnabled !== false },
    async setLogEnabled(v) {
      const r = await api('/api/settings', { method: 'PATCH', body: { logEnabled: !!v } })
      if (r.ok && r.settings) {
        state.settings = Object.assign({ logEnabled: true }, r.settings)
        await refresh() // 拉取开关动作本身写入的那条日志
      }
      return r
    }
  }

  /* 旧版 localStorage 数据一次性导入（仅当服务器里还没有账号时） */
  function readLegacy() {
    try {
      const accs = JSON.parse(localStorage.getItem(KEY_OLD_ACC) || '[]')
      if (!Array.isArray(accs) || !accs.length) return null
      const logs = JSON.parse(localStorage.getItem(KEY_OLD_LOG) || '[]')
      const tpls = JSON.parse(localStorage.getItem(KEY_OLD_TPL) || '[]')
      return { accounts: accs, logs: Array.isArray(logs) ? logs : [], templates: Array.isArray(tpls) ? tpls : [] }
    } catch (e) { return null }
  }
  function clearLegacy() {
    try { localStorage.removeItem(KEY_OLD_ACC); localStorage.removeItem(KEY_OLD_LOG); localStorage.removeItem(KEY_OLD_TPL) } catch (e) {}
  }

  let readyPromise = null
  function ready() {
    if (!readyPromise) {
      readyPromise = (async () => {
        const r = await refresh()
        if (r.ok && !state.hasAccounts) {
          const legacy = readLegacy()
          if (legacy) {
            const imp = await api('/api/import', { method: 'POST', body: legacy })
            if (imp && imp.ok) { clearLegacy(); await refresh() }
          }
        }
        return r
      })()
    }
    return readyPromise
  }

  /* ---------------- 账号与权限 ---------------- */
  const ROLES = [
    { id: 'admin', name: '管理员', desc: '全部功能，可管理账号、查看日志、清理数据',
      can: { make: true, save: true, tools: true, account: true, log: true } },
    { id: 'designer', name: '设计员', desc: '制作、保存模板、使用素材工具，不能管理账号',
      can: { make: true, save: true, tools: true, account: false, log: true } },
    { id: 'viewer', name: '查看者', desc: '只读：可看模板与日志，不能生成、保存或改动',
      can: { make: false, save: false, tools: false, account: false, log: true } }
  ]
  const roleOf = (id) => ROLES.find((r) => r.id === id) || ROLES[2]

  const Auth = {
    ROLES,
    roleOf,
    list() { return state.accounts },
    hasAccounts() { return state.accounts.length > 0 || state.hasAccounts },
    findByUsername(u) {
      const name = String(u || '').trim().toLowerCase()
      return this.list().find((a) => a.username.toLowerCase() === name) || null
    },
    async create({ username, password, name, role }) {
      const r = await api('/api/accounts', { method: 'POST', body: { username, password, name, role } })
      if (r.ok && r.account) {
        state.accounts.push(r.account)
        state.hasAccounts = true
      }
      return r
    },
    async update(id, patch) {
      const r = await api('/api/accounts/' + encodeURIComponent(id), { method: 'PATCH', body: patch })
      if (r.ok && r.account) {
        const i = state.accounts.findIndex((a) => a.id === id)
        if (i >= 0) state.accounts[i] = r.account
      }
      return r
    },
    async remove(id) {
      const r = await api('/api/accounts/' + encodeURIComponent(id), { method: 'DELETE' })
      if (r.ok) {
        state.accounts = state.accounts.filter((a) => a.id !== id)
        state.hasAccounts = state.accounts.length > 0
      }
      return r
    },
    /* 首次使用：系统里还没有任何账号时，创建第一个管理员并自动登录 */
    async bootstrap({ username, password, name }) {
      const r = await api('/api/auth/bootstrap', { method: 'POST', body: { username, password, name } })
      if (!r.ok) return r
      token = r.token
      saveToken(token)
      await refresh()
      return { ok: true, session: r.session }
    },
    /* 连续 5 次密码错误锁 10 分钟（由后台校验并记账） */
    async login(username, password) {
      const r = await api('/api/auth/login', { method: 'POST', body: { username, password } })
      if (!r.ok) return r
      token = r.token
      saveToken(token)
      state.session = r.session
      await refresh()
      return { ok: true, session: r.session }
    },
    session() {
      const s = state.session
      if (!s) return null
      const acc = state.accounts.find((a) => a.id === s.userId)
      if (acc && acc.disabled) return null
      return s
    },
    async logout() {
      const t = token
      state.session = null
      token = ''
      saveToken('')
      if (t) {
        try {
          await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-DP-Token': t } })
        } catch (e) { /* 忽略 */ }
      }
    },
    can(perm) {
      const s = this.session()
      if (!s) return false
      return !!roleOf(s.role).can[perm]
    }
  }

  /* ---------------- 操作日志 ---------------- */
  // 日志写入队列：按顺序发到后台，避免并发乱序；调用方无需 await
  let logQueue = Promise.resolve()
  const OpLog = {
    all() { return state.logs },
    add(entry) {
      // 管理员关闭了「操作日志」开关：不再记录（不写本地缓存，也不发后台）
      if (!Settings.logEnabled()) return null
      const e = entry || {}
      const s = Auth.session()
      const row = {
        id: uid('log'),
        ts: Date.now(),
        user: e.user || (s ? s.name + '(' + s.username + ')' : '未登录'),
        module: e.module || '模板制作',
        action: e.action || '操作',
        target: e.target || '',
        result: e.result || '成功',
        note: e.note || ''
      }
      state.logs.unshift(row)
      if (state.logs.length > LOG_LIMIT) state.logs.length = LOG_LIMIT
      const payload = {
        user: row.user, module: row.module, action: row.action,
        target: row.target, result: row.result, note: row.note
      }
      logQueue = logQueue
        .then(() => api('/api/logs', { method: 'POST', body: payload }))
        .then((r) => { if (r && r.ok && r.row) row.id = r.row.id })
        .catch(() => { /* 日志写入失败不影响业务 */ })
      return row
    },
    query(f) {
      const q = f || {}
      const kw = String(q.keyword || '').trim().toLowerCase()
      return this.all().filter((r) => {
        if (q.module && q.module !== 'all' && r.module !== q.module) return false
        if (q.result && q.result !== 'all' && r.result !== q.result) return false
        if (q.user && q.user !== 'all' && r.user !== q.user) return false
        if (q.from && r.ts < q.from) return false
        if (q.to && r.ts > q.to) return false
        if (kw) {
          const hay = (r.user + ' ' + r.module + ' ' + r.action + ' ' + r.target + ' ' + r.note).toLowerCase()
          if (hay.indexOf(kw) < 0) return false
        }
        return true
      })
    },
    modules() {
      const set = []
      this.all().forEach((r) => { if (set.indexOf(r.module) < 0) set.push(r.module) })
      return set
    },
    csv(rows) {
      const head = ['时间', '操作员', '模块', '动作', '对象', '结果', '备注']
      const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'
      const lines = [head.map(esc).join(',')]
      ;(rows || this.all()).forEach((r) => {
        lines.push([fmtTime(r.ts), r.user, r.module, r.action, r.target, r.result, r.note].map(esc).join(','))
      })
      return '\ufeff' + lines.join('\r\n')
    },
    async clear() {
      await logQueue.catch(() => {})
      const r = await api('/api/logs/clear', { method: 'POST', body: {} })
      if (r.ok) { state.logs = []; return { ok: true } }
      return r
    },
    async prune(days) {
      await logQueue.catch(() => {})
      const r = await api('/api/logs/prune', { method: 'POST', body: { days: days || 90 } })
      if (r.ok) await refresh()
      return r
    }
  }

  /* ---------------- 门店模板库 ---------------- */
  const Templates = {
    all() {
      return state.templates.slice().sort((a, b) => b.updatedAt - a.updatedAt)
    },
    get(id) { return state.templates.find((t) => t.id === id) || null },
    async save(payload) {
      const r = await api('/api/templates', { method: 'POST', body: payload })
      if (!r.ok || !r.template) throw new Error((r && r.msg) || '保存模板失败')
      const t = r.template
      const i = state.templates.findIndex((x) => x.id === t.id)
      if (i >= 0) state.templates[i] = t
      else state.templates.push(t)
      return t
    },
    async remove(id) {
      const r = await api('/api/templates/' + encodeURIComponent(id), { method: 'DELETE' })
      if (r.ok) state.templates = state.templates.filter((t) => t.id !== id)
      return r
    },
    async rename(id, name) {
      const r = await api('/api/templates/' + encodeURIComponent(id), { method: 'PATCH', body: { name } })
      if (r.ok && r.template) {
        const i = state.templates.findIndex((t) => t.id === id)
        if (i >= 0) state.templates[i] = r.template
      }
      return r
    }
  }

  window.DP = {
    Auth, OpLog, Templates, Settings, ROLES, roleOf, fmtTime, fmtDay, uid,
    ready, refresh, api,
    state: () => state
  }
})()