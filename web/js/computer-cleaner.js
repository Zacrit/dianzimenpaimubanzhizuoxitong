// 一键删除离线机位：读取门牌后台机位列表，批量删除 status=0（离线）的机位
// 网络请求都走本地代理 /local-api/computers 与 /local-api/delete-computer，避免浏览器跨域

const PAGE_SIZE = 100

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function fmtTime(ms) {
  const n = Number(ms)
  if (!n || n <= 0) return '—'
  const d = new Date(n)
  if (Number.isNaN(d.getTime())) return '—'
  const p = (x) => String(x).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes())
}

function isOnline(row) {
  return Number(row && row.status) === 1
}

/**
 * @param {{ getSession: () => any, onGoLogin: () => void, log?: (msg: string) => void }} opts
 */
export function setupComputerCleaner(opts) {
  const getSession = opts.getSession
  const onGoLogin = opts.onGoLogin
  const log = opts.log || (() => {})

  const state = {
    rows: [],
    loaded: false,
    filter: 'all',
    q: '',
    busy: false,
    stop: false,
    armed: false,
    session: null
  }

  const $ = (sel) => document.querySelector(sel)
  const panel = $('#panel-offline')
  if (!panel) return { open() {} }

  const els = {
    platform: $('#offlinePlatform'),
    account: $('#offlineAccount'),
    sessionState: $('#offlineSessionState'),
    total: $('#offlineTotal'),
    online: $('#offlineOnline'),
    offline: $('#offlineOffline'),
    hint: $('#offlineHint'),
    tbody: $('#offlineTbody'),
    search: $('#offlineSearch'),
    filter: $('#offlineFilter'),
    refresh: $('#offlineRefresh'),
    goSettings: $('#offlineGoSettings'),
    delBtn: $('#offlineDeleteBtn'),
    stopBtn: $('#offlineStopBtn'),
    confirm: $('#offlineConfirm'),
    progress: $('#offlineProgress'),
    progressFill: $('#offlineProgressFill'),
    progressText: $('#offlineProgressText'),
    result: $('#offlineResult')
  }

  const offlineRows = () => state.rows.filter((r) => !isOnline(r))
  const onlineCount = () => state.rows.filter((r) => isOnline(r)).length

  function setHint(text, tone) {
    if (!els.hint) return
    els.hint.textContent = text
    els.hint.classList.toggle('is-err', tone === 'err')
  }

  function paintSession() {
    const s = state.session
    if (!s) {
      els.platform.textContent = '未登录'
      els.account.textContent = '-'
      els.sessionState.textContent = '未登录'
      els.sessionState.className = 'is-bad'
      els.refresh.disabled = true
      els.goSettings.hidden = false
      return
    }
    els.platform.textContent = s.baseUrl || '-'
    els.account.textContent = s.username || '-'
    els.sessionState.textContent = s.token ? '已登录（token 已保存）' : '未登录'
    els.sessionState.className = s.token ? 'is-ok' : 'is-bad'
    els.refresh.disabled = !s.token
    els.goSettings.hidden = !!s.token
  }

  function paintStats() {
    const total = state.rows.length
    els.total.textContent = total ? String(total) : '-'
    els.online.textContent = total ? String(onlineCount()) : '-'
    els.offline.textContent = total ? String(offlineRows().length) : '-'
  }

  function visibleRows() {
    let rows = state.rows
    if (state.filter === 'offline') rows = rows.filter((r) => !isOnline(r))
    else if (state.filter === 'online') rows = rows.filter((r) => isOnline(r))
    const q = state.q.trim().toLowerCase()
    if (q) {
      rows = rows.filter((r) => String(r.computerNo || '').toLowerCase().includes(q) || String(r.ipAddress || '').toLowerCase().includes(q) || String(r.id) === q)
    }
    return rows
  }

  function paintTable() {
    const rows = visibleRows()
    paintStats()
    if (!state.rows.length) {
      els.tbody.innerHTML = '<tr class="offline-row-empty"><td colspan="5">' + (state.loaded ? '没有读到机位' : '还没读取数据，点上方「读取机位列表」') + '</td></tr>'
      return
    }
    if (!rows.length) {
      els.tbody.innerHTML = '<tr class="offline-row-empty"><td colspan="5">当前筛选下没有机位</td></tr>'
      return
    }
    els.tbody.innerHTML = rows.map((r) => {
      const online = isOnline(r)
      return '<tr>' +
        '<td class="offline-mono">' + esc(r.id) + '</td>' +
        '<td>' + esc(r.computerNo || '—') + '</td>' +
        '<td class="offline-mono">' + esc(r.ipAddress || '—') + '</td>' +
        '<td><span class="offline-pill ' + (online ? 'is-online' : 'is-offline') + '">' + (online ? '在线' : '离线') + '</span></td>' +
        '<td class="offline-mono">' + esc(fmtTime(r.lastOnlineTime)) + '</td>' +
        '</tr>'
    }).join('')
  }

  function paintDeleteButton() {
    const n = offlineRows().length
    if (!els.delBtn) return
    if (state.busy) return
    if (state.armed) {
      els.delBtn.textContent = '确认删除 ' + n + ' 台离线机位（再点一次）'
      els.delBtn.classList.add('is-armed')
    } else {
      els.delBtn.textContent = n ? '一键删除离线机位（' + n + '）' : '没有可删除的离线机位'
      els.delBtn.classList.remove('is-armed')
    }
    els.delBtn.disabled = n === 0 || !els.confirm.checked
  }

  function setResult(text, tone) {
    if (!els.result) return
    els.result.hidden = !text
    if (!text) return
    els.result.className = 'offline-result ' + (tone ? 'is-' + tone : 'is-ok')
    els.result.innerHTML = text
  }

  function normalizeRow(r) {
    return {
      id: r.id,
      computerNo: r.computerNo,
      ipAddress: r.ipAddress,
      status: r.status,
      lastOnlineTime: r.lastOnlineTime,
      lastOfflineTime: r.lastOfflineTime
    }
  }

  async function call(path, payload) {
    const resp = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    })
    const json = await resp.json().catch(() => null)
    if (!json || typeof json !== 'object') throw new Error('本地代理返回异常')
    return json
  }

  async function refresh() {
    state.session = getSession && getSession()
    paintSession()
    if (!state.session || !state.session.token) {
      setHint('还没登录门牌后台：点右上「去设置登录」，登录后再回来读取。', 'err')
      paintTable()
      return
    }
    if (state.busy) return
    state.busy = true
    els.refresh.disabled = true
    els.refresh.textContent = '读取中…'
    setHint('正在从平台读取机位列表…')
    setResult('')
    try {
      const res = await call('/local-api/computers', {
        baseUrl: state.session.baseUrl,
        token: state.session.token,
        cookie: state.session.cookie,
        pageSize: PAGE_SIZE
      })
      if (!res.ok) {
        const bad = res.status === 401 || res.status === 403
        setHint((bad ? '登录状态已失效，请重新登录：' : '读取失败：') + (res.message || '未知错误'), 'err')
        if (bad) {
          els.sessionState.textContent = 'token 已失效'
          els.sessionState.className = 'is-bad'
        }
        state.loaded = false
        paintTable()
        return
      }
      state.rows = (res.rows || []).map(normalizeRow)
      state.loaded = true
      state.armed = false
      if (els.confirm) els.confirm.checked = false
      paintTable()
      paintDeleteButton()
      setHint('共 ' + state.rows.length + ' 台机位，其中离线 ' + offlineRows().length + ' 台。核对无误后再删。')
      log('读取机位列表：' + state.rows.length + ' 台，离线 ' + offlineRows().length + ' 台')
    } catch (e) {
      setHint('读取失败：' + (e && e.message ? e.message : e), 'err')
      paintTable()
    } finally {
      state.busy = false
      els.refresh.disabled = false
      els.refresh.textContent = '读取机位列表'
      paintDeleteButton()
    }
  }

  function armOrStart() {
    if (state.busy) return
    const targets = offlineRows().slice()
    if (!targets.length) return
    if (!els.confirm.checked) return
    if (!state.armed) {
      state.armed = true
      paintDeleteButton()
      setResult('待确认：将删除 <b>' + targets.length + '</b> 台离线机位，删除后不可恢复。确认请再点一次红色按钮。', 'warn')
      clearTimeout(state.armTimer)
      state.armTimer = setTimeout(() => {
        if (state.armed && !state.busy) {
          state.armed = false
          paintDeleteButton()
          setResult('')
        }
      }, 6000)
      return
    }
    clearTimeout(state.armTimer)
    startDelete(targets)
  }

  async function startDelete(targets) {
    state.armed = false
    state.busy = true
    state.stop = false
    els.confirm.checked = false
    els.delBtn.disabled = true
    els.stopBtn.hidden = false
    els.progress.hidden = false
    els.progressFill.style.width = '0%'
    els.progressText.textContent = '准备删除 0 / ' + targets.length
    setResult('')
    const failed = []
    let done = 0
    const total = targets.length
    const session = state.session
    const concurrency = 4

    const worker = async (queue) => {
      while (queue.length && !state.stop) {
        const row = queue.shift()
        try {
          const res = await call('/local-api/delete-computer', {
            baseUrl: session.baseUrl,
            token: session.token,
            cookie: session.cookie,
            id: row.id
          })
          if (res.ok) {
            done++
            state.rows = state.rows.filter((x) => String(x.id) !== String(row.id))
          } else {
            failed.push({ id: row.id, no: row.computerNo, message: res.message || '删除失败' })
            if (res.status === 401 || res.status === 403) state.stop = true
          }
        } catch (e) {
          failed.push({ id: row.id, no: row.computerNo, message: e && e.message ? e.message : String(e) })
        }
        const finished = done + failed.length
        els.progressFill.style.width = Math.round(finished / total * 100) + '%'
        els.progressText.textContent = '已处理 ' + finished + ' / ' + total + '，成功 ' + done + '，失败 ' + failed.length
      }
    }
    const queue = targets.slice()
    await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, () => worker(queue)))

    state.busy = false
    els.stopBtn.hidden = true
    paintTable()
    paintDeleteButton()
    els.delBtn.disabled = offlineRows().length === 0
    const ok = done
    const fail = failed.length
    const tone = fail === 0 ? 'ok' : (ok === 0 ? 'err' : 'warn')
    setResult(
      (state.stop ? '已停止：' : '删除完成：') + '成功删除 <b>' + ok + '</b> 台' +
      (fail ? '，失败 <b>' + fail + '</b> 台' : '') +
      (fail ? '。<br>' + failed.slice(0, 5).map((f) => '机位 ' + esc(f.no || f.id) + '：' + esc(f.message)).join('<br>') + (fail > 5 ? '<br>…其余失败略' : '') : '') +
      (state.stop ? '<br>因登录失效或手动停止，剩余机位未处理。' : ''),
      tone
    )
    log((state.stop ? '停止删除' : '删除完成') + '：成功 ' + ok + ' 台，失败 ' + fail + ' 台')
    setHint('删除后列表剩 ' + state.rows.length + ' 台机位，其中离线 ' + offlineRows().length + ' 台。')
  }

  function wire() {
    els.refresh.addEventListener('click', refresh)
    els.goSettings.addEventListener('click', () => { if (onGoLogin) onGoLogin() })
    els.search.addEventListener('input', () => { state.q = els.search.value; paintTable() })
    els.filter.addEventListener('click', (e) => {
      const btn = e.target.closest('.offline-filter-btn')
      if (!btn) return
      state.filter = btn.dataset.filter || 'all'
      els.filter.querySelectorAll('.offline-filter-btn').forEach((b) => b.classList.toggle('active', b === btn))
      paintTable()
    })
    els.confirm.addEventListener('change', () => {
      if (!els.confirm.checked) {
        state.armed = false
        clearTimeout(state.armTimer)
        setResult('')
      }
      paintDeleteButton()
    })
    els.delBtn.addEventListener('click', armOrStart)
    els.stopBtn.addEventListener('click', () => { state.stop = true; els.stopBtn.disabled = true })
  }

  wire()
  paintSession()
  paintTable()

  return {
    open() {
      state.session = getSession && getSession()
      paintSession()
      paintDeleteButton()
      if (!state.loaded && state.session && state.session.token) refresh()
      else if (!state.session || !state.session.token) setHint('还没登录门牌后台：点右上「去设置登录」，登录后再回来读取。', 'err')
    },
    refresh
  }
}
