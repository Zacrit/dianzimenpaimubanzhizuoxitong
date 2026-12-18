// 背景图素材库：按场景分类（scene 字段）。网吧/电竞一堆，餐饮包厢三张整幅底图。
// 内置 + 用户上传（localStorage 持久化），支持删除。纯前端无后端。
// file：内置为相对 web 根路径；用户上传为 dataURL。dark 标记背景深浅，决定正文文字明暗。
const BUILTIN = [
  { id: 'cyber-hall', name: '电竞馆', file: 'assets/backgrounds/cyber-hall.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'neon-frame', name: '霓虹边框', file: 'assets/backgrounds/neon-frame.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'neon-cyan', name: '青蓝光轨', file: 'assets/backgrounds/neon-cyan.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'neon-pink', name: '紫粉霓虹', file: 'assets/backgrounds/neon-pink.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'neon-gold', name: '蓝金光轨', file: 'assets/backgrounds/neon-gold.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'yellow', name: '明黄休闲', file: 'assets/backgrounds/yellow.jpg', dark: false, builtin: true, scene: 'esports' },
  { id: 'blue-cafe', name: '蓝色网吧', file: 'assets/backgrounds/blue-cafe.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'cyan-trail', name: '青色光轨', file: 'assets/backgrounds/cyan-trail.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'grid-gold', name: '黑金战士', file: 'assets/backgrounds/grid-gold.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'grid-cyan', name: '青蓝战士', file: 'assets/backgrounds/grid-cyan.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'grid-fire', name: '赤焰战士', file: 'assets/backgrounds/grid-fire.jpg', dark: true, builtin: true, scene: 'esports' },
  { id: 'cartoon-pink-deck', name: '粉色露台', file: 'assets/backgrounds/cartoon-pink-deck.jpg', dark: false, builtin: true, scene: 'esports' },
  { id: 'cartoon-pink-blank', name: '粉色留白', file: 'assets/backgrounds/cartoon-pink-blank.jpg', dark: false, builtin: true, scene: 'esports' },
  // 餐饮包厢：三套版式的整幅底图（无文字），可直接当自定义底图用
  { id: 'dining-red-bg', name: '红金喜宴底图', file: 'assets/dining/bg-red.jpg', dark: true, builtin: true, scene: 'dining' },
  { id: 'dining-cream-bg', name: '米色茶席底图', file: 'assets/dining/bg-cream.jpg', dark: false, builtin: true, scene: 'dining' },
  { id: 'dining-ink-bg', name: '青蓝水墨底图', file: 'assets/dining/bg-ink.jpg', dark: false, builtin: true, scene: 'dining' },
  // 餐饮备选：都留空（只有纹理/边角小装饰），适合放自己的文字
  { id: 'dining-cream-plain-bg', name: '暖米暗纹底图', file: 'assets/dining/bg-cream-plain.jpg', dark: false, builtin: true, scene: 'dining' },
  { id: 'dining-red-damask-bg', name: '酒红回纹底图', file: 'assets/dining/bg-red-damask.jpg', dark: true, builtin: true, scene: 'dining' },
  // 酒店客房：两套版式底图
  { id: 'hotel-jade-bg', name: '墨绿金客房底图', file: 'assets/hotel/bg-jade.jpg', dark: true, builtin: true, scene: 'hotel' },
  { id: 'hotel-slate-bg', name: '浅灰蓝客房底图', file: 'assets/hotel/bg-slate.jpg', dark: false, builtin: true, scene: 'hotel' },
  // 酒店备选：夜景 / 暖白大理石，都是大留白
  { id: 'hotel-night-bg', name: '深蓝夜景底图', file: 'assets/hotel/bg-night.jpg', dark: true, builtin: true, scene: 'hotel' },
  { id: 'hotel-marble-bg', name: '暖白大理石底图', file: 'assets/hotel/bg-marble.jpg', dark: false, builtin: true, scene: 'hotel' },
  // 固定门牌：部门科室版式底图
  { id: 'fixed-wood-bg', name: '胡桃木门牌底图', file: 'assets/fixed/bg-wood.jpg', dark: true, builtin: true, scene: 'fixed' },
  // 固定备选：水泥墙 / 黑木
  { id: 'fixed-concrete-bg', name: '浅灰水泥底图', file: 'assets/fixed/bg-concrete.jpg', dark: false, builtin: true, scene: 'fixed' },
  { id: 'fixed-wood-dark-bg', name: '黑木细金底图', file: 'assets/fixed/bg-wood-dark.jpg', dark: true, builtin: true, scene: 'fixed' }
]

const LS_CUSTOM = 'bp_custom_backgrounds'
const LS_REMOVED = 'bp_removed_backgrounds'

function readLS(key, def) {
  try {
    const v = JSON.parse(localStorage.getItem(key))
    return Array.isArray(v) ? v : def
  } catch (e) { return def }
}
function writeLS(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)) } catch (e) { console.warn('素材库存储失败（可能超出容量）', e) }
}

// 当前完整素材库 = 内置（未被删除）+ 用户上传
/**
 * 当前可用背景图 = 内置（未被删除）+ 用户上传（localStorage 持久化）。
 * @returns {Array<{id: string, name: string, file: string, dark: boolean, scene: string, builtin?: boolean}>}
 */
export function getBackgrounds() {
  const removed = readLS(LS_REMOVED, [])
  const custom = readLS(LS_CUSTOM, []).map((b) => Object.assign({ scene: 'esports' }, b))
  return [...BUILTIN.filter((b) => !removed.includes(b.id)), ...custom]
}

// 只取某个场景的背景图；历史上传图没有 scene 字段时按网吧归（老素材都是网吧做的）
// 「自由编辑」是通用空白画布，可以使用全部背景图
export function getBackgroundsFor(scene) {
  if (scene === 'free') return getBackgrounds()
  return getBackgrounds().filter((b) => (b.scene || 'esports') === scene)
}

export function findBackground(id) {
  return getBackgrounds().find((b) => b.id === id) || null
}

export function findBackgroundByFile(file) {
  return getBackgrounds().find((b) => b.file === file) || null
}

/**
 * 保存用户上传的背景图到本地库。
 * 大图会先压缩（见 processBackgroundImage），避免 localStorage 超限。
 * @param {{id: string, name: string, file: string, dark: boolean}} bg 背景图记录
 */
export function addCustomBackground(bg) {
  const custom = readLS(LS_CUSTOM, [])
  custom.push(bg)
  writeLS(LS_CUSTOM, custom)
}

// 删除：内置图记录 id 进黑名单，自定义图从列表移除
/**
 * 从素材库移除一张背景图。
 * 内置图只记「已删除」标记，用户图直接删记录，两者都立即生效。
 * @param {string} id 背景图 id
 */
export function removeBackground(id) {
  const custom = readLS(LS_CUSTOM, [])
  if (custom.some((b) => b.id === id)) {
    writeLS(LS_CUSTOM, custom.filter((b) => b.id !== id))
    return
  }
  const removed = readLS(LS_REMOVED, [])
  if (!removed.includes(id)) {
    removed.push(id)
    writeLS(LS_REMOVED, removed)
  }
}

// 恢复默认（清空上传与删除记录）
export function resetBackgrounds() {
  writeLS(LS_CUSTOM, [])
  writeLS(LS_REMOVED, [])
}

/* ============ 上传图片处理：压缩到 800×1280 + 判断深浅 ============ */
export function processBackgroundImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取文件失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('图片解析失败'))
      img.onload = () => {
        const W = 800, H = 1280
        const scale = Math.max(W / img.width, H / img.height)
        const sw = W / scale, sh = H / scale
        const sx = (img.width - sw) / 2, sy = (img.height - sh) / 2
        const cv = document.createElement('canvas')
        cv.width = W; cv.height = H
        const ctx = cv.getContext('2d')
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H)
        // 计算平均亮度判断深浅（采样缩小图）
        const thumb = document.createElement('canvas')
        thumb.width = thumb.height = 40
        const tctx = thumb.getContext('2d')
        tctx.drawImage(cv, 0, 0, 40, 40)
        const d = tctx.getImageData(0, 0, 40, 40).data
        let sum = 0
        for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
        const lum = sum / (d.length / 4)
        const dataUrl = cv.toDataURL('image/jpeg', 0.85)
        resolve({ dataUrl, dark: lum < 140 })
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  })
}
