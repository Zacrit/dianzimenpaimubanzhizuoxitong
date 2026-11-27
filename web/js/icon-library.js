import {
  HARDWARE_ICONS,
  ICON_CATEGORIES,
  ICON_VARIANTS,
  hardwareIconSvg
} from './hardware-icons.js?v=20261127g'

const THUMB_BG = '#2b7de9'

function svgDataUrl(id, variant) {
  const svg = hardwareIconSvg(id, {
    size: 28,
    color: '#ffffff',
    variant,
    cutout: THUMB_BG
  })
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

// 打开图标素材库；onPick({ id, variant })
export function openIconLibrary({ currentId, currentVariant, onPick } = {}) {
  const ui = {
    variant: currentVariant || 'line',
    category: 'all',
    keyword: '',
    pickedId: currentId || null
  }

  // 遮罩与弹窗
  const overlay = document.createElement('div')
  overlay.className = 'lib-overlay'
  const dialog = document.createElement('div')
  dialog.className = 'lib-dialog'
  dialog.innerHTML = `
    <div class="lib-header">
      <h3>图标素材库</h3>
      <button type="button" class="lib-close" title="关闭">×</button>
    </div>
    <div class="lib-toolbar">
      <div class="lib-variant" role="group">
        ${ICON_VARIANTS.map((v, i) =>
          `<button type="button" class="lib-variant-btn ${i === 0 ? 'active' : ''}" data-variant="${v.id}">${v.name}</button>`
        ).join('')}
      </div>
      <input type="search" class="lib-search" placeholder="搜索图标名称…" />
    </div>
    <div class="lib-cats">
      <button type="button" class="lib-cat active" data-cat="all">全部</button>
      ${ICON_CATEGORIES.map((c) =>
        `<button type="button" class="lib-cat" data-cat="${c.id}">${c.name}</button>`
      ).join('')}
    </div>
    <div class="lib-grid"></div>
    <div class="lib-footer">
      <span class="lib-picked-name">未选择</span>
      <div>
        <button type="button" class="btn btn-ghost lib-cancel">取消</button>
        <button type="button" class="btn btn-primary lib-confirm" disabled>确定</button>
      </div>
    </div>
  `
  overlay.appendChild(dialog)
  document.body.appendChild(overlay)

  const grid = dialog.querySelector('.lib-grid')
  const search = dialog.querySelector('.lib-search')
  const confirmBtn = dialog.querySelector('.lib-confirm')
  const pickedName = dialog.querySelector('.lib-picked-name')

  function close() {
    overlay.remove()
  }

  function renderGrid() {
    const kw = ui.keyword.trim()
    const list = HARDWARE_ICONS.filter((h) => {
      if (ui.category !== 'all' && h.category !== ui.category) return false
      if (kw && !h.name.toLowerCase().includes(kw.toLowerCase())) return false
      return true
    })
    if (!list.length) {
      grid.innerHTML = '<div class="lib-empty">没有匹配的图标</div>'
      return
    }
    grid.innerHTML = list.map((h) => `
      <button type="button" class="lib-tile ${ui.pickedId === h.id ? 'selected' : ''}" data-id="${h.id}">
        <span class="lib-thumb" style="background:${THUMB_BG}">
          <img src="${svgDataUrl(h.id, ui.variant)}" alt="${h.name}" />
        </span>
        <span class="lib-tile-name">${h.name}</span>
      </button>
    `).join('')
  }

  function syncPicked() {
    const meta = HARDWARE_ICONS.find((h) => h.id === ui.pickedId)
    confirmBtn.disabled = !meta
    pickedName.textContent = meta ? `已选：${meta.name}` : '未选择'
  }

  // 风格切换
  dialog.querySelectorAll('.lib-variant-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.variant = btn.dataset.variant
      dialog.querySelectorAll('.lib-variant-btn').forEach((b) => b.classList.toggle('active', b === btn))
      renderGrid()
    })
  })

  // 分类切换
  dialog.querySelectorAll('.lib-cat').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.category = btn.dataset.cat
      dialog.querySelectorAll('.lib-cat').forEach((b) => b.classList.toggle('active', b === btn))
      renderGrid()
    })
  })

  // 搜索
  search.addEventListener('input', () => {
    ui.keyword = search.value
    renderGrid()
  })

  // 网格选择（事件委托）
  grid.addEventListener('click', (e) => {
    const tile = e.target.closest('.lib-tile')
    if (!tile) return
    ui.pickedId = tile.dataset.id
    grid.querySelectorAll('.lib-tile').forEach((t) => t.classList.toggle('selected', t === tile))
    syncPicked()
  })
  grid.addEventListener('dblclick', (e) => {
    const tile = e.target.closest('.lib-tile')
    if (!tile) return
    ui.pickedId = tile.dataset.id
    if (onPick) onPick({ id: ui.pickedId, variant: ui.variant })
    close()
  })

  confirmBtn.addEventListener('click', () => {
    if (!ui.pickedId) return
    if (onPick) onPick({ id: ui.pickedId, variant: ui.variant })
    close()
  })

  dialog.querySelector('.lib-close').addEventListener('click', close)
  dialog.querySelector('.lib-cancel').addEventListener('click', close)
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close()
  })

  // 初始选中态同步
  dialog.querySelector(`.lib-variant-btn[data-variant="${ui.variant}"]`)?.click()
  syncPicked()
  renderGrid()
  search.focus()
}
