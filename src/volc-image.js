// 火山方舟（Ark）文生图客户端，OpenAI 兼容协议
export const DEFAULT_BASE_URL =
  'https://ark.cn-beijing.volces.com/api/v3/images/generations'
export const DEFAULT_MODEL = 'doubao-seedream-4-0-250828'
const DEFAULT_SIZE = '1024x1792' // 竖版，接近 800:1280，落在各模型支持范围内

// 构造“纯背景底图”提示词：科技感、竖版、无文字无图标，留出叠加区域
export function buildBackgroundPrompt({ themeName = '科技蓝', extra = '' } = {}) {
  const parts = [
    `竖版电竞网吧包间配置界面的背景底图，${themeName}风格，深色科技感`,
    '未来感抽象背景：发光网格、光晕、渐变、几何线条、电路纹理、赛博氛围',
    '画面左侧和中部留出干净的暗色区域用于后期叠加文字与图标，右侧可有光影装饰',
    '高质感、细腻、层次丰富、电影级光影、高清',
    '不要出现任何文字、字母、数字、logo、图标、人物',
    extra
  ]
  return parts.filter(Boolean).join('，')
}

// 调用接口生成背景，返回图片 Buffer
export async function generateBackground(settings, options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch
  if (!settings?.apiKey) {
    throw new Error('未配置火山 API Key，请先在接口设置中填写')
  }

  const url = settings.baseUrl || DEFAULT_BASE_URL
  const body = {
    model: settings.model || DEFAULT_MODEL,
    prompt: buildBackgroundPrompt({
      themeName: options.themeName,
      extra: settings.promptExtra
    }),
    size: settings.size || DEFAULT_SIZE,
    response_format: 'b64_json',
    watermark: false
  }

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey}`
    },
    body: JSON.stringify(body)
  })

  const json = await res.json()
  if (!res.ok) {
    const msg = json?.error?.message || json?.message || res.statusText
    throw new Error(`火山接口错误(${res.status}): ${msg}`)
  }

  const item = json?.data?.[0]
  if (!item) throw new Error('火山接口未返回图片数据')

  if (item.b64_json) return Buffer.from(item.b64_json, 'base64')
  if (item.url) {
    const dl = await fetchImpl(item.url)
    return Buffer.from(await dl.arrayBuffer())
  }
  throw new Error('火山返回中既无 b64_json 也无 url')
}
