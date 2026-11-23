import satori from 'satori'
import sharp from 'sharp'
import { el, loadFonts } from './shared.js'
import { resolveTheme } from './themes.js'
import {
  buildPosterContent,
  resolvePosterStyle,
  POSTER_WIDTH,
  POSTER_HEIGHT
} from './poster.js'
import { resolveTypography } from './typography.js'
import { generateBackground } from './volc-image.js'
import { hydrateCustomIcons } from './images.js'

// 透明前景层：只含标题、图标、标签、值，背景透明以便叠到 AI 底图上
function buildOverlayTree(config) {
  const sp = resolvePosterStyle(config.posterStyle)
  const typo = resolveTypography(config)
  return el(
    'div',
    {
      style: {
        width: POSTER_WIDTH,
        height: POSTER_HEIGHT,
        display: 'flex',
        flexDirection: 'column',
        paddingLeft: typo.hPadding,
        paddingRight: typo.hPadding,
        paddingTop: 36,
        paddingBottom: 36,
        boxSizing: 'border-box',
        background: 'transparent'
      }
    },
    el(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          marginTop: typo.vOffset
        }
      },
      ...buildPosterContent(config, null, sp, typo)
    )
  )
}

// 把内容层叠加到给定背景上，返回 JPEG Buffer
export async function compositePoster(bgBuffer, config) {
  await hydrateCustomIcons(config)
  const bg = await sharp(bgBuffer)
    .resize(POSTER_WIDTH, POSTER_HEIGHT, { fit: 'cover' })
    .toBuffer()

  const overlaySvg = await satori(buildOverlayTree(config), {
    width: POSTER_WIDTH,
    height: POSTER_HEIGHT,
    fonts: await loadFonts()
  })
  const overlayPng = await sharp(Buffer.from(overlaySvg)).png().toBuffer()

  return sharp(bg)
    .composite([{ input: overlayPng, left: 0, top: 0 }])
    .jpeg({ quality: 92, density: 72 })
    .toBuffer()
}

// 完整流程：调用火山接口生成背景，再叠加可选图标/标签/值
export async function renderAiPoster(config, settings, options = {}) {
  let bgBuffer = options.backgroundBuffer
  if (!bgBuffer) {
    const theme = resolveTheme(config.themeId, config.themeOverrides)
    bgBuffer = await generateBackground(settings, {
      themeName: theme.name,
      fetchImpl: options.fetchImpl
    })
  }
  return compositePoster(bgBuffer, config)
}
