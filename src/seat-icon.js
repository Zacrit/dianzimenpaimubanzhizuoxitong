import satori from 'satori'
import sharp from 'sharp'
import { el, loadFonts, SEAT_ICON_WIDTH, SEAT_ICON_HEIGHT } from './shared.js'
import { resolveTheme } from './themes.js'

export const SEAT_STATES = ['online', 'offline']

function resolveColor(state, options) {
  if (options.color) return options.color
  const theme = resolveTheme(options.themeId, options.themeOverrides)
  return state === 'online' ? theme.seatOnline : theme.seatOffline
}

export function buildSeatTree(state, options = {}) {
  if (!SEAT_STATES.includes(state)) {
    throw new Error(`非法机位状态: ${state}（仅支持 ${SEAT_STATES.join('/')}）`)
  }
  const color = resolveColor(state, options)

  return el(
    'div',
    {
      style: {
        width: SEAT_ICON_WIDTH,
        height: SEAT_ICON_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center'
      }
    },
    // 显示器外框
    el(
      'div',
      {
        style: {
          width: 70,
          height: 48,
          borderRadius: 8,
          border: `4px solid ${color}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center'
        }
      },
      el('div', { style: { width: 10, height: 10, borderRadius: 2, background: color } })
    ),
    // 支架
    el('div', { style: { width: 6, height: 9, background: color } }),
    // 底座
    el('div', { style: { width: 32, height: 5, borderRadius: 3, background: color } })
  )
}

export async function renderSeatIcon(options, outPath) {
  const tree = buildSeatTree(options.state, options)
  const svg = await satori(tree, {
    width: SEAT_ICON_WIDTH,
    height: SEAT_ICON_HEIGHT,
    fonts: await loadFonts()
  })
  await sharp(Buffer.from(svg)).png({ density: 72 }).toFile(outPath)
  return outPath
}
