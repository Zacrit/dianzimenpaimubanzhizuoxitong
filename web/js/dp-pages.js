/* ============================================================
   dp-pages.js —— 顶部导航、模板库、素材工具、操作日志、账号管理、登录门
   依赖：dp-core.js（window.DP）、app.js（window.DP_APP）
   ============================================================ */
const DP = window.DP
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const $ = (s) => document.querySelector(s)
const $$ = (s) => Array.from(document.querySelectorAll(s))
const DAY = 86400000

/* ---------------- 导航 ---------------- */
const navItems = $$('#appNav .appnav-item')

let curPage = 'template'

async function goPage(page) {
  const fromRefresh = page === 'templates' || page === 'logs' || page === 'accounts' || page === 'tools'
  if (fromRefresh && DP.Auth.session()) {
    try { await DP.refresh() } catch (e) { /* 拉取失败就用缓存渲染 */ }
  }
  curPage = page
  navItems.forEach((b) => b.classList.toggle('active', b.dataset.page === page))
  if (window.DP_APP) window.DP_APP.switchView(page)
  if (page === 'templates') renderTemplates()
  if (page === 'logs') renderLogs()
  if (page === 'accounts') renderAccounts()
  if (page === 'tools') { buildTools(); renderToolHistory() }
}

navItems.forEach((btn) => {
  btn.addEventListener('click', () => goPage(btn.dataset.page))
})

/* ---------------- 登录页 / 首启建管理员 / 连不上后台 ---------------- */
function maskEl(inner, cls) {
  const mask = document.createElement('div')
  mask.className = 'modal-mask ' + (cls || '')
  mask.innerHTML = inner
  document.body.appendChild(mask)
  return mask
}

const KEY_LAST_USER = 'dp_last_user_v1'

/* 整页登录界面外壳：左侧品牌介绍 + 右侧表单面板 */
function authScreen(panelHtml) {
  document.querySelectorAll('.login-page').forEach((el) => el.remove())
  const page = document.createElement('div')
  page.className = 'login-page'
  page.id = 'loginPage'
  page.innerHTML = `
    <div class="login-shell">
      <aside class="login-brand">
        <div class="login-brand-top">
          <span class="brand-logo lg">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>
          </span>
          <div class="login-brand-name"><b>电子门牌模板制作系统</b><small>V2.0.0 · 局域网后台版</small></div>
        </div>
        <div class="login-brand-main">
          <h1>门店门牌模板<br/>一个人做，多人共用</h1>
          <p>从选版式到导出成品，五步完成；网吧电竞、餐饮包厢、酒店客房、办公室会议门牌和自由编辑都适用。</p>
          <ul class="login-feats">
            <li><i>1</i><div><b>五步向导制作</b><span>选版式 → 配色背景 → 填内容 → 微调排版 → 生成素材</span></div></li>
            <li><i>2</i><div><b>四项素材工具</b><span>图片尺寸调整、图片去水印、视频格式转换、AI 生成图片</span></div></li>
            <li><i>3</i><div><b>数据统一管理</b><span>门店模板库、操作日志、账号权限，局域网多台电脑共用一份</span></div></li>
          </ul>
        </div>
        <div class="login-brand-foot">数据保存在后台服务器 · 局域网内多台电脑共用</div>
      </aside>
      <section class="login-panel">${panelHtml}</section>
    </div>`
  document.body.appendChild(page)
  document.body.classList.add('auth-mode')
  page.querySelectorAll('[data-eye]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = page.querySelector('#' + btn.dataset.eye)
      if (!inp) return
      const show = inp.type === 'password'
      inp.type = show ? 'text' : 'password'
      btn.textContent = show ? '隐藏' : '显示'
      btn.classList.toggle('on', show)
      inp.focus()
    })
  })
  return page
}

function closeAuthScreen() {
  document.querySelectorAll('.login-page').forEach((el) => el.remove())
  document.body.classList.remove('auth-mode')
  document.body.classList.remove('auth-pending')
}

/* 等编辑器初始化完成（首屏渲染、画布就绪）再撤掉遮罩显示主界面 */
let editorReadyPromise = null
function ensureEditorReady() {
  if (!editorReadyPromise) {
    editorReadyPromise = (async () => {
      if (window.DP_APP && window.DP_APP.ready) {
        try { await window.DP_APP.ready } catch (e) { /* 初始化失败也继续，页面要有反馈 */ }
      }
      document.body.classList.remove('auth-pending')
    })()
  }
  return editorReadyPromise
}

function loginOverlay() {
  let lastUser = ''
  try { lastUser = localStorage.getItem(KEY_LAST_USER) || '' } catch (e) { lastUser = '' }
  const page = authScreen(`
    <form class="login-form-full" id="loginForm" autocomplete="off">
      <div class="login-panel-head">
        <h2>登录</h2>
        <p>使用管理员分配的账号登录，每台电脑各自登录一次</p>
      </div>
      <div class="login-field">
        <label for="loginUser">账号</label>
        <div class="login-input-wrap">
          <input type="text" id="loginUser" autocomplete="username" placeholder="请输入账号" value="${esc(lastUser)}" required />
        </div>
      </div>
      <div class="login-field">
        <label for="loginPwd">密码</label>
        <div class="login-input-wrap">
          <input type="password" id="loginPwd" autocomplete="current-password" placeholder="请输入密码" required />
          <button type="button" class="pwd-eye" data-eye="loginPwd" tabindex="-1">显示</button>
        </div>
      </div>
      <div class="login-row">
        <label class="login-check"><input type="checkbox" id="loginRemember" checked /><span>记住账号</span></label>
        <span class="login-lock-hint">连续 5 次密码错误锁定 10 分钟</span>
      </div>
      <div class="login-error" id="loginErr"></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit" id="loginSubmit">登 录</button>
      <div class="login-panel-foot">忘记密码？请联系管理员在「账号管理」中重置</div>
    </form>`)
  const form = page.querySelector('#loginForm')
  const err = page.querySelector('#loginErr')
  const submit = page.querySelector('#loginSubmit')
  const userEl = page.querySelector('#loginUser')
  const pwdEl = page.querySelector('#loginPwd')
  const rememberEl = page.querySelector('#loginRemember')
  const panel = page.querySelector('.login-panel')
  setTimeout(() => { (lastUser ? pwdEl : userEl).focus() }, 60)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    err.textContent = ''
    const uname = userEl.value.trim()
    const pwd = pwdEl.value
    if (!uname) { err.textContent = '请输入账号'; userEl.focus(); return }
    if (!pwd) { err.textContent = '请输入密码'; pwdEl.focus(); return }
    submit.disabled = true
    submit.textContent = '正在登录…'
    const r = await DP.Auth.login(uname, pwd)
    if (!r.ok) {
      submit.disabled = false
      submit.textContent = '登 录'
      err.textContent = r.msg || '登录失败'
      panel.classList.remove('shake'); void panel.offsetWidth; panel.classList.add('shake')
      try { pwdEl.focus(); pwdEl.select() } catch (e2) { /* 忽略 */ }
      DP.OpLog.add({ user: uname || '未知', module: '账号管理', action: '登录', result: '失败', note: r.msg })
      return
    }
    submit.textContent = '正在进入系统…'
    try {
      if (rememberEl.checked) localStorage.setItem(KEY_LAST_USER, uname)
      else localStorage.removeItem(KEY_LAST_USER)
    } catch (e2) { /* 忽略 */ }
    DP.OpLog.add({ module: '账号管理', action: '登录', target: r.session.name + '(' + r.session.username + ')', result: '成功' })
    await ensureEditorReady()
    closeAuthScreen()
    applySession()
    goPage('template')
  })
}

function firstRunOverlay() {
  const page = authScreen(`
    <form class="login-form-full" id="setupForm" autocomplete="off">
      <div class="login-panel-head">
        <span class="login-step-tag">首次使用</span>
        <h2>创建管理员账号</h2>
        <p>系统里还没有任何账号。先建一个管理员，后续账号由他在「账号管理」里添加。</p>
      </div>
      <div class="login-field">
        <label for="suUser">管理员账号</label>
        <div class="login-input-wrap">
          <input type="text" id="suUser" autocomplete="username" placeholder="3–20 位字母 / 数字，如 admin" required />
        </div>
      </div>
      <div class="login-field">
        <label for="suName">姓名</label>
        <div class="login-input-wrap">
          <input type="text" id="suName" placeholder="显示在操作日志里的名字，如 刘店长" required />
        </div>
      </div>
      <div class="login-field">
        <label for="suPwd">密码</label>
        <div class="login-input-wrap">
          <input type="password" id="suPwd" autocomplete="new-password" placeholder="至少 6 位" required />
          <button type="button" class="pwd-eye" data-eye="suPwd" tabindex="-1">显示</button>
        </div>
      </div>
      <div class="login-field">
        <label for="suPwd2">确认密码</label>
        <div class="login-input-wrap">
          <input type="password" id="suPwd2" autocomplete="new-password" placeholder="再输入一次密码" required />
          <button type="button" class="pwd-eye" data-eye="suPwd2" tabindex="-1">显示</button>
        </div>
      </div>
      <div class="login-error" id="suErr"></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit" id="suSubmit">创建并登录</button>
      <div class="login-panel-foot">账号与数据保存在后台服务器，局域网内多台电脑共用</div>
    </form>`)
  const form = page.querySelector('#setupForm')
  const err = page.querySelector('#suErr')
  const submit = page.querySelector('#suSubmit')
  setTimeout(() => page.querySelector('#suUser').focus(), 60)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    err.textContent = ''
    const u = form.querySelector('#suUser').value.trim()
    const n = form.querySelector('#suName').value.trim()
    const p = form.querySelector('#suPwd').value
    const p2 = form.querySelector('#suPwd2').value
    if (!/^[A-Za-z0-9_.-]{3,20}$/.test(u)) { err.textContent = '账号需 3–20 位字母、数字或 _ . -'; form.querySelector('#suUser').focus(); return }
    if (!n) { err.textContent = '请填写姓名'; form.querySelector('#suName').focus(); return }
    if (p.length < 6) { err.textContent = '密码至少 6 位'; form.querySelector('#suPwd').focus(); return }
    if (p !== p2) { err.textContent = '两次密码不一致'; form.querySelector('#suPwd2').focus(); return }
    submit.disabled = true
    submit.textContent = '正在创建…'
    const r = await DP.Auth.bootstrap({ username: u, name: n, password: p })
    if (!r.ok) { submit.disabled = false; submit.textContent = '创建并登录'; err.textContent = r.msg || '创建失败'; return }
    submit.textContent = '正在进入系统…'
    DP.OpLog.add({ module: '账号管理', action: '创建管理员', target: n + '(' + u + ')', result: '成功' })
    await ensureEditorReady()
    closeAuthScreen()
    applySession()
    goPage('template')
  })
}

/* 登录后：用户信息 + 角色可见性 */
function applySession() {
  const s = DP.Auth.session()
  const nameEl = $('#userName')
  const roleEl = $('#userRole')
  const avatar = $('#userAvatar')
  if (!s) {
    if (nameEl) nameEl.textContent = '未登录'
    if (roleEl) roleEl.textContent = '—'
    return
  }
  if (nameEl) nameEl.textContent = s.name
  if (roleEl) roleEl.textContent = DP.roleOf(s.role).name
  if (avatar) avatar.textContent = String(s.name || s.username).slice(0, 1)
  applyPermissions()
}

function applyPermissions() {
  const canMake = DP.Auth.can('make')
  const canSave = DP.Auth.can('save')
  const canTools = DP.Auth.can('tools')
  const canAcc = DP.Auth.can('account')
  const set = (sel, ok) => $$(sel).forEach((el) => {
    if (!el) return
    el.classList.toggle('is-locked', !ok)
    el.title = ok ? '' : '当前角色只读，没有这项权限'
  })
  const s = $('#saveTplBtn'); if (s) s.disabled = !canSave
  set('#wizNext,#wizDone,#wizPrev', canMake)
  $$('#toolHost button').forEach((b) => { b.disabled = !canTools })
  $$('#toolTabs button').forEach((b) => { b.disabled = !canTools })
  const add = $('#addAccountBtn'); if (add) add.disabled = !canAcc
  const tplSave = $('#tplSaveCurrent'); if (tplSave) tplSave.disabled = !canSave
  const roleTag = $('#userRole')
  if (roleTag && !canAcc) roleTag.title = '当前角色不能管理账号'
}

/* ---------------- 模板库 ---------------- */
const SCENE_LIST = [['all', '全部场景'], ['esports', '网吧电竞'], ['dining', '餐饮包厢'], ['hotel', '酒店客房'], ['fixed', '办公室会议门牌'], ['free', '自由编辑']]
let tplScene = 'all'

function sceneName(id) {
  const map = { esports: '网吧电竞', dining: '餐饮包厢', hotel: '酒店客房', fixed: '办公室会议门牌', free: '自由编辑' }
  return map[id] || id || '未分类'
}

function initTplFilters() {
  const search = $('#tplSearch')
  if (!search || search.dataset.ready) return
  search.dataset.ready = '1'
  search.addEventListener('input', renderTemplates)
  $('#tplSaveCurrent').addEventListener('click', () => {
    goPage('template')
    setTimeout(() => { const b = $('#saveTplBtn'); if (b) b.click() }, 120)
  })
}

function renderTplRail() {
  const rail = $('#tplRail')
  if (!rail) return
  const all = DP.Templates.all()
  rail.innerHTML = SCENE_LIST.map(([id, name]) => {
    const n = id === 'all' ? all.length : all.filter((t) => t.scene === id).length
    return `<button type="button" class="rail-item ${tplScene === id ? 'active' : ''}" data-scene="${id}">
      <span>${name}</span><b>${n}</b></button>`
  }).join('')
  rail.querySelectorAll('[data-scene]').forEach((b) => {
    b.addEventListener('click', () => { tplScene = b.dataset.scene; renderTemplates() })
  })
}

function renderTemplates() {
  initTplFilters()
  renderTplRail()
  const grid = $('#tplGrid')
  if (!grid) return
  const kw = ($('#tplSearch').value || '').trim().toLowerCase()
  const scene = tplScene || 'all'
  const list = DP.Templates.all().filter((t) => {
    if (scene !== 'all' && t.scene !== scene) return false
    if (kw && (t.name + ' ' + sceneName(t.scene)).toLowerCase().indexOf(kw) < 0) return false
    return true
  })
  grid.innerHTML = ''
  $('#tplEmpty').hidden = list.length > 0
  if (!list.length) return
  list.forEach((t) => {
    const card = document.createElement('div')
    card.className = 'tpl-card'
    card.innerHTML = `
      <div class="tpl-thumb">${t.thumb ? `<img src="${t.thumb}" alt="">` : '<span>无预览</span>'}</div>
      <div class="tpl-body">
        <b title="${esc(t.name)}">${esc(t.name)}</b>
        <div class="tpl-meta">
          <span class="tag">${esc(sceneName(t.scene))}</span>
          <span class="tpl-time">${DP.fmtDay(t.updatedAt)}</span>
        </div>
        <div class="tpl-actions">
          <button type="button" class="btn btn-primary btn-sm" data-act="use">使用</button>
          <button type="button" class="btn btn-outline btn-sm" data-act="copy">复制</button>
          <button type="button" class="btn btn-ghost btn-sm" data-act="rename">改名</button>
          <button type="button" class="btn btn-ghost btn-sm danger" data-act="del">删除</button>
        </div>
      </div>`
    const act = async (a) => {
      if (a === 'use') {
        if (!DP.Auth.can('make')) return alert('当前角色只读，不能套用模板')
        window.DP_APP.applyConfig(t.config)
        DP.OpLog.add({ module: '模板库', action: '套用模板', target: t.name, result: '成功' })
        goPage('template')
        window.DP_APP.goStep(0)
        return
      }
      if (a === 'copy') {
        if (!DP.Auth.can('save')) return alert('当前角色不能保存模板')
        const n = window.prompt('新模板名称', t.name + ' 副本')
        if (n === null) return
        try {
          await DP.Templates.save({ name: n, scene: t.scene, layout: t.layout, theme: t.theme, config: structuredClone(t.config), thumb: t.thumb })
          DP.OpLog.add({ module: '模板库', action: '复制模板', target: t.name + ' → ' + n, result: '成功' })
          renderTemplates()
        } catch (err) { alert('复制失败：' + (err.message || String(err))) }
        return
      }
      if (a === 'rename') {
        if (!DP.Auth.can('save')) return alert('当前角色不能修改模板')
        const n = window.prompt('新的模板名称', t.name)
        if (n === null || !n.trim()) return
        const r = await DP.Templates.rename(t.id, n.trim())
        if (!r.ok) return alert(r.msg || '重命名失败')
        DP.OpLog.add({ module: '模板库', action: '重命名模板', target: t.name + ' → ' + n.trim(), result: '成功' })
        renderTemplates()
        return
      }
      if (a === 'del') {
        if (!DP.Auth.can('save')) return alert('当前角色不能删除模板')
        if (!window.confirm('删除模板「' + t.name + '」？删掉后不可恢复。')) return
        const r = await DP.Templates.remove(t.id)
        if (!r.ok) return alert(r.msg || '删除失败')
        DP.OpLog.add({ module: '模板库', action: '删除模板', target: t.name, result: '成功' })
        renderTemplates()
      }
    }
    card.querySelectorAll('[data-act]').forEach((b) => {
      b.addEventListener('click', () => act(b.dataset.act))
    })
    grid.appendChild(card)
  })
}

/* ---------------- 素材工具 ---------------- */
let toolsBuilt = false
function buildTools() {
  if (toolsBuilt) return
  const host = $('#toolHost')
  if (!host) return
  const map = { resize: '#panel-resize', watermark: '#panel-watermark', video: '#panel-video' }
  Object.keys(map).forEach((key) => {
    const panel = document.querySelector(map[key])
    if (!panel) return
    Array.from(panel.querySelectorAll(':scope > .card')).forEach((card) => {
      card.dataset.tool = key
      card.classList.add('tool-page-card')
      host.appendChild(card)
    })
    panel.remove()
  })
  $$('#toolTabs button').forEach((btn) => {
    btn.addEventListener('click', () => activateTool(btn.dataset.tool))
  })
  toolsBuilt = true
  activateTool('resize')
  renderToolHistory()
  hookToolLogging()
  applyPermissions()
}

function activateTool(key) {
  $$('#toolTabs button').forEach((b) => {
    const on = b.dataset.tool === key
    b.classList.toggle('active', on)
    b.setAttribute('aria-pressed', on ? 'true' : 'false')
  })
  $$('#toolHost .tool-page-card').forEach((c) => { c.hidden = c.dataset.tool !== key })
}

function hookToolLogging() {
  const sizeSuffix = (tool) => {
    const sel = tool === '图片尺寸调整' ? ['#resizeW', '#resizeH'] : tool === '视频格式转换' ? ['#videoW', '#videoH'] : null
    if (!sel) return ''
    const w = document.querySelector(sel[0])
    const h = document.querySelector(sel[1])
    if (!w || !h || !Number(w.value) || !Number(h.value)) return ''
    return ` → ${w.value}×${h.value}`
  }
  const pairs = [
    ['#resizeDownload', '图片尺寸调整', '#resizeSrcName'],
    ['#wmRun', '图片去水印', '#wmName'],
    ['#wmDownload', '图片去水印', '#wmName']
  ]
  pairs.forEach(([sel, tool, nameSel]) => {
    const btn = document.querySelector(sel)
    if (!btn) return
    btn.addEventListener('click', () => {
      const el = document.querySelector(nameSel)
      const file = el ? el.textContent.trim() : ''
      DP.OpLog.add({ module: '素材工具', action: tool, target: (file || '未命名文件') + sizeSuffix(tool), result: '成功' })
      renderToolHistory()
    })
  })
  // 视频转码耗时长，转换完成就记一条，不必等下载
  window.addEventListener('dp:video-converted', (e) => {
    const d = (e && e.detail) || {}
    DP.OpLog.add({
      module: '素材工具',
      action: '视频格式转换',
      target: `${d.file || '未命名文件'} → ${d.size || '-'}`,
      result: `成功 ${d.mb || '?'}MB`
    })
    renderToolHistory()
  })
}

function renderToolHistory() {
  const tbody = $('#toolHistoryRows')
  if (!tbody) return
  const rows = DP.OpLog.all().filter((r) => r.module === '素材工具').slice(0, 20)
  tbody.innerHTML = rows.map((r) => `<tr><td>${DP.fmtTime(r.ts)}</td><td>${esc(r.action)}</td><td title="${esc(r.target)}">${esc(r.target)}</td><td>${esc(r.result)}</td></tr>`).join('')
  $('#toolHistoryEmpty').hidden = rows.length > 0
}

/* ---------------- 操作日志 ---------------- */
function initLogFilters() {
  if ($('#logModule').dataset.ready) return
  $('#logModule').dataset.ready = '1'
  ;['logModule', 'logResult', 'logFrom', 'logTo'].forEach((id) => {
    const el = document.getElementById(id)
    if (el) el.addEventListener('change', renderLogs)
  })
  $('#logKeyword').addEventListener('input', renderLogs)
  $('#logReset').addEventListener('click', () => {
    $('#logModule').value = 'all'
    $('#logResult').value = 'all'
    $('#logFrom').value = ''
    $('#logTo').value = ''
    $('#logKeyword').value = ''
    renderLogs()
  })
  $('#logExport').addEventListener('click', () => {
    if (!DP.Auth.can('log')) return alert('当前账号没有查看日志的权限')
    const rows = DP.OpLog.query(currentLogFilter())
    const csv = DP.OpLog.csv(rows)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = '操作日志-' + DP.fmtDay(Date.now()) + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1500)
    DP.OpLog.add({ module: '操作日志', action: '导出日志', target: rows.length + ' 条', result: '成功' })
  })
  $('#logPrune').addEventListener('click', async () => {
    if (!DP.Auth.can('account')) return alert('只有管理员可以清理日志')
    if (!window.confirm('清理 90 天以前的日志？此操作不可撤销。')) return
    const r = await DP.OpLog.prune(90)
    if (!r.ok) return alert(r.msg || '清理失败')
    renderLogs()
  })
  // 操作日志总开关：只有管理员能拨动
  const sw = $('#logSwitch')
  if (sw) {
    sw.addEventListener('change', async () => {
      if (!DP.Auth.can('account')) {
        sw.checked = DP.Settings.logEnabled()
        return alert('只有管理员可以操作日志开关')
      }
      const want = sw.checked
      sw.disabled = true
      const r = await DP.Settings.setLogEnabled(want)
      sw.disabled = false
      if (!r.ok) {
        sw.checked = DP.Settings.logEnabled()
        return alert(r.msg || '设置失败')
      }
      renderLogs()
    })
  }
}

function currentLogFilter() {
  const from = $('#logFrom').value ? new Date($('#logFrom').value + 'T00:00:00').getTime() : 0
  const to = $('#logTo').value ? new Date($('#logTo').value + 'T23:59:59').getTime() : 0
  return {
    module: $('#logModule').value, result: $('#logResult').value,
    from, to, keyword: $('#logKeyword').value
  }
}

function renderLogs() {
  initLogFilters()
  const sel = $('#logModule')
  const cur = sel.value
  const mods = ['模板制作', '模板库', '素材库', '素材工具', '操作日志', '账号管理'].concat(DP.OpLog.modules())
  const uniq = mods.filter((m, i) => mods.indexOf(m) === i)
  sel.innerHTML = '<option value="all">全部模块</option>' + uniq.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')
  sel.value = uniq.indexOf(cur) >= 0 || cur === 'all' ? cur : 'all'
  const rows = DP.OpLog.query(currentLogFilter())
  const tbody = $('#logRows')
  tbody.innerHTML = rows.slice(0, 500).map((r) => `
    <tr>
      <td class="mono">${DP.fmtTime(r.ts)}</td>
      <td>${esc(r.user)}</td>
      <td><span class="tag">${esc(r.module)}</span></td>
      <td>${esc(r.action)}</td>
      <td title="${esc(r.target)}">${esc(r.target)}</td>
      <td class="${r.result === '失败' ? 'is-fail' : 'is-ok'}">${esc(r.result)}</td>
      <td title="${esc(r.note)}">${esc(r.note)}</td>
    </tr>`).join('')
  $('#logEmpty').hidden = rows.length > 0
  $('#logCount').textContent = `共 ${rows.length} 条` + (rows.length > 500 ? '（显示前 500 条）' : '')
  $('#logPrune').hidden = !DP.Auth.can('account')
  // 日志开关状态（仅管理员可拨动；其他角色只读显示）
  const logOn = DP.Settings.logEnabled()
  const sw = $('#logSwitch')
  const swWrap = $('#logSwitchWrap')
  const swState = $('#logSwitchState')
  const canAcc = DP.Auth.can('account')
  if (sw) {
    sw.checked = logOn
    sw.disabled = !canAcc
  }
  if (swWrap) {
    swWrap.classList.toggle('is-off', !logOn)
    swWrap.classList.toggle('is-readonly', !canAcc)
    swWrap.title = canAcc ? '操作日志总开关：关闭后不再记录任何操作' : '只有管理员可以操作日志开关'
  }
  if (swState) swState.textContent = logOn ? '已开启' : '已关闭'
  const banner = $('#logOffBanner')
  if (banner) banner.hidden = logOn
  applyPermissions()
}

/* ---------------- 账号管理 ---------------- */
function renderAccounts() {
  const tbody = $('#accRows')
  if (!tbody) return
  const list = DP.Auth.list()
  const me = DP.Auth.session()
  const canAcc = DP.Auth.can('account')
  $('#accCount').textContent = `共 ${list.length} 个账号` + (canAcc ? '' : '（当前角色只读）')
  tbody.innerHTML = list.map((a) => {
    const role = DP.roleOf(a.role)
    const isMe = me && me.userId === a.id
    return `<tr class="${a.disabled ? 'row-off' : ''}">
      <td><b>${esc(a.username)}</b>${isMe ? ' <span class="tag tag-blue">我</span>' : ''}</td>
      <td>${esc(a.name)}</td>
      <td><span class="tag">${esc(role.name)}</span></td>
      <td>${a.lastLogin ? DP.fmtTime(a.lastLogin) : '—'}</td>
      <td>${a.disabled ? '<span class="is-fail">已停用</span>' : '<span class="is-ok">正常</span>'}</td>
      <td class="row-actions">
        <button type="button" class="btn btn-ghost btn-sm" data-a="edit" data-id="${a.id}" ${canAcc ? '' : 'disabled'}>改角色</button>
        <button type="button" class="btn btn-ghost btn-sm" data-a="pwd" data-id="${a.id}" ${canAcc ? '' : 'disabled'}>改密码</button>
        <button type="button" class="btn btn-ghost btn-sm" data-a="toggle" data-id="${a.id}" ${canAcc ? '' : 'disabled'}>${a.disabled ? '启用' : '停用'}</button>
        <button type="button" class="btn btn-ghost btn-sm danger" data-a="del" data-id="${a.id}" ${canAcc ? '' : 'disabled'}>删除</button>
      </td>
    </tr>`
  }).join('')
  tbody.querySelectorAll('[data-a]').forEach((b) => {
    b.addEventListener('click', () => accountAction(b.dataset.a, b.dataset.id))
  })
  renderPerms()
  applyPermissions()
}

function renderPerms() {
  const tbody = $('#permRows')
  if (!tbody) return
  const mark = (v) => v ? '<span class="is-ok">✓</span>' : '<span class="perm-no">—</span>'
  tbody.innerHTML = DP.ROLES.map((r) => `<tr>
    <td><b>${esc(r.name)}</b><div class="hint">${esc(r.desc)}</div></td>
    <td>${mark(r.can.make)}</td><td>${mark(r.can.save)}</td><td>${mark(r.can.tools)}</td><td>${mark(r.can.account)}</td><td>${mark(r.can.log)}</td>
  </tr>`).join('')
}

function accountModal(title, fields, onSubmit) {
  const mask = maskEl(`
    <div class="modal form-modal">
      <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="modal-close" data-close>×</button></div>
      <form class="form-body">${fields.map((f) => `
        <label class="form-row"><span>${esc(f.label)}</span>
          ${f.type === 'select'
            ? `<select name="${f.name}">${f.options.map((o) => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select>`
            : `<input type="${f.type || 'text'}" name="${f.name}" placeholder="${esc(f.placeholder || '')}" ${f.required ? 'required' : ''} />`}
        </label>`).join('')}
        <div class="login-error" data-err></div>
        <div class="form-foot"><button type="button" class="btn btn-ghost" data-close>取消</button><button class="btn btn-primary" type="submit">确定</button></div>
      </form>
    </div>`)
  mask.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => mask.remove()))
  const form = mask.querySelector('form')
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const data = {}
    fields.forEach((f) => { data[f.name] = form.querySelector(`[name="${f.name}"]`).value })
    const err = await onSubmit(data)
    if (err) { mask.querySelector('[data-err]').textContent = err; return }
    mask.remove()
    renderAccounts()
  })
}

async function accountAction(a, id) {
  const list = DP.Auth.list()
  const acc = list.find((x) => x.id === id)
  if (!acc) return
  if (!DP.Auth.can('account')) return alert('只有管理员可以管理账号')
  if (a === 'edit') {
    accountModal('修改角色 · ' + acc.username, [
      { name: 'role', label: '角色', type: 'select', options: DP.ROLES.map((r) => [r.id, r.name + '（' + r.desc + '）']) }
    ], async (d) => {
      const r = await DP.Auth.update(id, { role: d.role })
      if (!r.ok) return r.msg
      DP.OpLog.add({ module: '账号管理', action: '修改角色', target: acc.username + ' → ' + DP.roleOf(d.role).name, result: '成功' })
      return ''
    })
    return
  }
  if (a === 'pwd') {
    accountModal('重置密码 · ' + acc.username, [
      { name: 'pwd', label: '新密码', type: 'password', required: true, placeholder: '至少 6 位' },
      { name: 'pwd2', label: '确认密码', type: 'password', required: true }
    ], async (d) => {
      if (d.pwd !== d.pwd2) return '两次密码不一致'
      const r = await DP.Auth.update(id, { password: d.pwd })
      if (!r.ok) return r.msg
      DP.OpLog.add({ module: '账号管理', action: '重置密码', target: acc.username, result: '成功' })
      return ''
    })
    return
  }
  if (a === 'toggle') {
    const r = await DP.Auth.update(id, { disabled: !acc.disabled })
    if (!r.ok) return alert(r.msg)
    DP.OpLog.add({ module: '账号管理', action: acc.disabled ? '启用账号' : '停用账号', target: acc.username, result: '成功' })
    renderAccounts()
    return
  }
  if (a === 'del') {
    if (!window.confirm('删除账号「' + acc.username + '」？')) return
    const r = await DP.Auth.remove(id)
    if (!r.ok) return alert(r.msg)
    DP.OpLog.add({ module: '账号管理', action: '删除账号', target: acc.username, result: '成功' })
    renderAccounts()
  }
}

function initAccountsPage() {
  const add = $('#addAccountBtn')
  if (!add) return
  add.addEventListener('click', () => {
    if (!DP.Auth.can('account')) return alert('只有管理员可以新建账号')
    accountModal('新建账号', [
      { name: 'username', label: '账号', required: true, placeholder: '3–20 位字母 / 数字' },
      { name: 'name', label: '姓名', required: true },
      { name: 'role', label: '角色', type: 'select', options: DP.ROLES.map((r) => [r.id, r.name]) },
      { name: 'pwd', label: '初始密码', type: 'password', required: true, placeholder: '至少 6 位' }
    ], async (d) => {
      const r = await DP.Auth.create({ username: d.username, password: d.pwd, name: d.name, role: d.role })
      if (!r.ok) return r.msg
      DP.OpLog.add({ module: '账号管理', action: '新建账号', target: d.name + '(' + d.username + ')' + ' · ' + DP.roleOf(d.role).name, result: '成功' })
      return ''
    })
  })
}

/* 连不上后台服务时的提示（后台没启动 / 网络不通） */
function serverDownOverlay(msg) {
  const page = authScreen(`
    <div class="login-form-full">
      <div class="login-panel-head">
        <span class="login-step-tag down">连接失败</span>
        <h2>连不上后台服务</h2>
        <p>${esc(msg || '请确认后台服务已启动，并且这台电脑能访问服务器地址。')}</p>
      </div>
      <div class="login-down-tips">
        <b>排查一下：</b>
        <span>1. 服务器电脑是否已运行 <code>npm run serve</code>（或 <code>node scripts/serve-web.cjs</code>）；</span>
        <span>2. 这台电脑打开的地址是否和服务器控制台打印的「局域网访问地址」一致；</span>
        <span>3. 两台电脑是否在同一个局域网、服务器防火墙是否放行 8088 端口。</span>
      </div>
      <button class="btn btn-primary btn-lg btn-block" type="button" id="retryServerBtn">重试连接</button>
    </div>`)
  page.querySelector('#retryServerBtn').addEventListener('click', async () => {
    const btn = page.querySelector('#retryServerBtn')
    btn.disabled = true; btn.textContent = '正在连接…'
    const r = await DP.refresh()
    if (r.ok) { location.reload(); return }
    btn.disabled = false; btn.textContent = '重试连接'
  })
}

/* 局域网多台电脑共用：定时拉一次最新数据，让当前页看到别人刚做的改动 */
function startPolling() {
  let polling = false
  setInterval(async () => {
    if (polling || document.hidden || !DP.Auth.session()) return
    if (document.querySelector('.modal-mask') || document.querySelector('.login-page')) return
    polling = true
    try {
      const r = await DP.refresh()
      if (!r.ok) return
      if (!DP.Auth.session()) { applySession(); loginOverlay(); return }
      if (curPage === 'logs' && document.querySelector('#panel-logs:not([hidden])')) renderLogs()
      else if (curPage === 'templates' && document.querySelector('#panel-templates:not([hidden])')) renderTemplates()
      else if (curPage === 'accounts' && document.querySelector('#panel-accounts:not([hidden])')) renderAccounts()
      else if (curPage === 'tools' && toolsBuilt) renderToolHistory()
    } catch (e) { /* 忽略轮询失败 */ }
    polling = false
  }, 15000)
}

/* ---------------- 使用教程 ---------------- */
// 点击示意图 → 全屏放大查看，点任意处或按 Esc 关闭
function closeTutLightbox() {
  document.querySelectorAll('.tut-lightbox').forEach((el) => el.remove())
  document.removeEventListener('keydown', onTutLightboxKey)
}
function onTutLightboxKey(e) { if (e.key === 'Escape') closeTutLightbox() }
function openTutLightbox(src, alt) {
  closeTutLightbox()
  const box = document.createElement('div')
  box.className = 'tut-lightbox'
  box.title = '点击关闭'
  box.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '" /><span class="tut-lightbox-tip">点击任意处或按 Esc 关闭</span>'
  box.addEventListener('click', closeTutLightbox)
  document.body.appendChild(box)
  document.addEventListener('keydown', onTutLightboxKey)
}

// 目录按钮：平滑滚到对应小节并高亮；滚动容器是 #panel-tutorial 本身（.config-panel 可滚动）
function initTutorial() {
  const panel = document.getElementById('panel-tutorial')
  if (!panel || panel.dataset.tutReady === '1') return
  panel.dataset.tutReady = '1'
  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tut-jump]')
    if (btn) {
      const target = panel.querySelector('#tut-' + btn.dataset.tutJump)
      if (!target) return
      // 目录按钮在页面最上方而面板是滚动容器：直接 scrollIntoView 会自动滚到容器里
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      panel.querySelectorAll('[data-tut-jump]').forEach((b) => b.classList.toggle('active', b === btn))
      return
    }
    // 示意图点击放大
    const img = e.target.closest('.tut-fig img, .tut-fig-pair img, .tut-step img, .tut-wide-pair img')
    if (img) openTutLightbox(img.getAttribute('src'), img.getAttribute('alt'))
  })
}

/* ---------------- 启动 ---------------- */
async function boot() {
  // 1) 先只等后台数据（/api/state，很快），尽早把登录页 / 首启页 / 报错页显示出来；
  //    编辑器初始化（画布渲染、素材加载等重活）留在后台继续跑，不再挡在登录页前面
  try { await DP.ready() } catch (e) { /* 后台连接失败在下方提示 */ }
  initAccountsPage()
  $('#logoutBtn').addEventListener('click', async () => {
    const s = DP.Auth.session()
    await DP.Auth.logout()
    DP.OpLog.add({ user: s ? s.name + '(' + s.username + ')' : '未登录', module: '账号管理', action: '退出登录', result: '成功' })
    applySession()
    loginOverlay()
  })
  $('#userChip').addEventListener('click', () => {
    const s = DP.Auth.session()
    if (!s) { loginOverlay(); return }
    goPage('accounts')
  })
  document.addEventListener('dp:page', (e) => {
    if (e.detail.page === 'templates') renderTemplates()
    if (e.detail.page === 'logs') renderLogs()
    if (e.detail.page === 'accounts') renderAccounts()
    if (e.detail.page === 'tools') { buildTools(); renderToolHistory() }
    if (e.detail.page === 'tutorial') initTutorial()
  })
  startPolling()
  if (DP.state().error) {
    serverDownOverlay(DP.state().error)
    return
  }
  if (!DP.Auth.hasAccounts()) {
    firstRunOverlay()
    return
  }
  if (!DP.Auth.session()) {
    loginOverlay()
    return
  }
  // 2) 本机登录凭证还有效：等编辑器初始化完再撤掉遮罩、露出主界面（init 已把视图切到模板制作页）
  await ensureEditorReady()
  applySession()
}

window.DP_PAGES = { refreshTemplates: () => renderTemplates(), goPage }

boot()
