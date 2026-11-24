# 电子门牌模板制作系统（banjin-card-gen）

本地运行的电子门牌 / 网吧包间配置卡模板制作系统，提供三种用法：网页版（浏览器里的画布编辑器，功能最全）、命令行（CLI，Node.js + satori + sharp）与 Electron 桌面界面。除「AI 生成背景」会调用在线文生图外，其余素材均在本地渲染、数据不联网。另内置四项素材工具：图片尺寸调整（800×1280）、区域模糊去水印、基于 ffmpeg 的视频格式转换（H.264 MP4，≤10MB）、局域网素材回传（本机 IP 起 HTTP 服务）。

## 生成的素材

| 素材 | 尺寸 | 格式 | 说明 |
|---|---|---|---|
| 完整配置卡 | 800×1280 | JPG | 含房间名、副标题、真实标签值、底部机号 |
| 背景底图 | 800×880（panel）或 800×1280（full） | JPG | 标签位 / 值位 / 包间名全部留空，行数随配置项数量动态生成 |
| 科技风整屏图 | 800×1280 | JPG | 成品海报，提供 6 种自包含配色风格（含亮白/红橙/霓虹/黑金等），标题徽章、图标+标签+值完整呈现，图标逐行可选；房间名留空时标题位保留固定占位 |
| AI 整屏图 | 800×1280 | JPG | 调用火山方舟文生图模型生成科技风背景底图，再由代码在其上精确叠加可选图标、标签、值 |
| 机位状态图 | 96×88 | PNG（透明底） | 上机（online）、下机（offline）两态，颜色可自定义 |

所有图片 72 DPI，JPG/PNG 体积均小于 2MB，满足平台硬规格。

## 多风格主题

内置 7 套主题，每套含主色、强调色、背景、边框、上下机默认色等：

| 主题 id | 名称 | 主色 | 备注 |
|---|---|---|---|
| `tech-blue` | 科技蓝 | #2b7de9 | 默认，浅色 |
| `cyber-red` | 赛博红 | #e53935 | 浅色 |
| `esports-purple` | 电竞紫 | #7c3aed | 浅色 |
| `vivid-orange` | 活力橙 | #f97316 | 浅色 |
| `emerald` | 翡翠绿 | #10b981 | 浅色 |
| `space-dark` | 深空黑 | #38bdf8 | 深色 |
| `black-gold` | 黑金 | #d4af37 | 深色 |

硬件图标共 8 种：`cpu`、`gpu`、`ram`、`monitor`、`keyboard`、`headset`、`mouse`、`disk`。

## 海报风格（整屏图）

每个海报风格自包含一套完整配色与材质（背景、卡片、图标形状、文字颜色），风格之间在主色调、明暗、图标形状上拉开差异，一眼可辨。共 6 种：

| 风格 id | 名称 | 视觉特征 |
|---|---|---|
| `grid` | 网格科技（蓝） | 深蓝底 + 正交网格 + 光晕、圆角方块图标（默认） |
| `neon` | 霓虹赛博（品红青） | 紫黑底 + 品红描边 + 青色图标、小圆角 |
| `gold` | 黑金奢华（金） | 纯黑底 + 金色细边 + 金色图标方块、硬角 |
| `light` | 极简亮白（亮色） | 亮白/浅灰底 + 深色文字 + 蓝色圆形图标，明暗反转 |
| `ember` | 赤焰电竞（红橙） | 深红黑底 + 红橙渐变图标 + 暖色光晕 |
| `space` | 深空星空（青） | 深蓝黑底 + 散布星点 + 星云、圆形图标 |

通过配置字段 `posterStyle` 选择；填未知 id 自动回退 `grid`。`roomName` 为空时，标题节点保留固定高度（56px），整体版式不塌陷。

## 排版调整（字号 / 颜色 / 位置）

所有素材的文字排版均可通过配置字段 `typography` 统一调整，覆盖四类文字：

| 字段 | 含义 | 默认 | 范围 |
|---|---|---|---|
| `titleSize` | 房间名标题字号 | 46 | 12–90 |
| `subtitleSize` | 副标题字号 | 17 | 10–40 |
| `labelSize` | 配置行标签字号 | 16 | 10–40 |
| `valueSize` | 配置行值字号 | 17 | 10–40 |
| `titleColor` / `subtitleColor` / `labelColor` / `valueColor` | 四类文字颜色（6 位十六进制，如 `#ff0000`） | 空 | 留空时回退当前风格默认色 |
| `hPadding` | 水平边距（左右留白），调大即向中间收拢 | 36 | 0–120 |
| `vOffset` | 垂直偏移，正值下移、负值上移 | 0 | −300–300 |
| `lineGap` | 配置行之间的垂直行距（行与行的间隔） | 16 | 0–60 |

非法字号会被钳制到范围内，非法颜色（非 6 位十六进制）归一为空、回退风格默认。配置行的标签与值均强制**单行显示不换行**（`whiteSpace: nowrap`），标签列宽度随文字自适应，因此「显示器」等长标签即使字号调大也不会折成两行。桌面版在「排版调整」区提供对应滑块与勾选启用的取色器。

## 自定义硬件图标

每行除了从 8 种内置图标中选择，还可通过图标下拉菜单里的「上传自定义图标…」选择本地图片（jpg / jpeg / png / webp）。图片会被 cover 标准化为 64×64，渲染时填满该行图标方块并跟随风格圆角；配置字段为 `customIcon`（本地图片路径），留空时回退到内置 `icon`。菜单中可随时「清除自定义图标」恢复内置图标。

## 素材工具

桌面版「素材工具」区与 CLI 的 `--tool` 分支提供四项工具，均在本地执行：

| 工具 | 作用 | 关键约定 |
|---|---|---|
| 图片尺寸调整 `resize` | 把不合规图片统一输出为 800×1280 | sharp `cover` 裁剪，输出 JPEG（质量 90）、sRGB |
| 去水印 `watermark` | 对用户指定的矩形区域做高斯模糊 | 可指定多个区域；先裁剪区域→模糊→回贴，非全自动智能识别 |
| 视频转换 `video` | 转为 H.264 编码 MP4 且不超过 10MB | libx264 + yuv420p + AAC，`+faststart`；按时长反算视频码率（扣音频、留 10% 余量），无需 ffprobe |
| 局域网回传 `lan` | 在本机起 HTTP 服务，接收局域网设备回传的素材 | 服务地址即本机 IP；`GET /health`、`POST /<文件名>`，按 basename 保存以防路径穿越 |

CLI 示例：

```bash
# 图片调整为 800×1280
node src/cli.js --tool resize --input in.jpg --output out.jpg

# 去水印（区域格式 x,y,w,h，可重复 --region 指定多个）
node src/cli.js --tool watermark --input in.jpg --output out.jpg --region 100,200,400,150

# 视频转 H.264 MP4（≤10MB）
node src/cli.js --tool video --input in.mov --output out.mp4

# 启动回传服务（端口默认自动分配，保存目录默认 ./lan-inbox）
node src/cli.js --tool lan --port 8787 --savedir lan-inbox
```

ffmpeg 随 `ffmpeg-static` 依赖提供，无需系统安装；也可用环境变量 `FFMPEG_BIN` 指定自定义可执行文件。

## 环境要求

- Node.js（开发机使用 v22）
- pnpm（`npm i -g pnpm`）
- Windows 字体 `C:\Windows\Fonts\simhei.ttf`（黑体，已随 Windows 提供）

## 安装

```bash
pnpm install
```

## 命令行用法

```bash
# 生成全部素材（使用内置示例配置，输出到 ./output）
pnpm start

# 等价的直接调用
node src/cli.js --out output

# 仅生成背景底图，指定主题与尺寸
node src/cli.js --mode background --theme cyber-red --size panel --out output

# 仅生成科技风整屏成品图
node src/cli.js --mode poster --out output

# 指定海报风格（grid | neon | gold | light | ember | space）
node src/cli.js --mode poster --poster-style neon --out output

# 自定义座位图颜色（同时作用于上下机）
node src/cli.js --mode seat --seat-color "#2b7de9" --out output

# 使用自定义配置文件
node src/cli.js --config examples/card.json --out output

# 查看全部参数
node src/cli.js --help
```

参数：`--config`、`--mode`（card | background | poster | seat | all）、`--theme`、`--poster-style`（grid | neon | gold | light | ember | space）、`--size`（panel | full）、`--seat-color`、`--top`、`--out`、`--help`。

### 配置文件结构

参考 `examples/card.json`（7 项）与 `examples/three.json`（3 项）。核心字段：

```json
{
  "themeId": "tech-blue",
  "size": "panel",
  "themeOverrides": {},
  "roomName": "包间名称",
  "subtitle": "副标题",
  "machineNo": "01",
  "typography": {
    "titleSize": 46,
    "subtitleSize": 17,
    "labelSize": 16,
    "valueSize": 17,
    "titleColor": "",
    "subtitleColor": "",
    "labelColor": "",
    "valueColor": "",
    "hPadding": 36,
    "vOffset": 0,
    "lineGap": 16
  },
  "items": [
    { "icon": "cpu", "label": "CPU", "value": "AMD 7800X" },
    { "icon": "keyboard", "label": "键盘", "value": "机械键盘", "customIcon": "D:/icons/my-keyboard.png" }
  ]
}
```

`items` 有几项，背景底图就生成几行；背景图中 `label`、`value`、房间名位置一律留空，交由平台动态变量填充。

## 网页版用法（推荐）

纯前端单页应用，画布基于 Fabric.js 实时编辑，尺寸固定 800×1280。用本地 Node 起一个静态服务即可在浏览器打开：

```bash
node scripts/serve-web.cjs
# 默认端口 8088，局域网内可用 http://<本机IP>:8088 访问
```

左侧是编辑面板，中间是画布预览，右侧是素材库。主要分区：

| 分区 | 作用 |
|---|---|
| 模板 | 布局模板、风格与配色、背景设置、基础信息、配置行管理、输出设置 |
| 素材 | 6 个素材库分类（见下） |
| 调整 | 排版调整：字号、颜色、水平边距、垂直偏移、行距，以及图标/标签/值的逐项位置滑杆 |
| 去水印 / 视频 | 图片区域模糊去水印、视频转 H.264 MP4（≤10MB） |
| 设置 | 门牌后台登录、AI 生图引擎等 |

画布上的元素可直接拖动、双击改文字；「排版调整」里的位置滑杆对每一行的图标、标签、值都独立生效。注意：当前配置只存在内存中，刷新页面会回到默认状态。

### 素材库（6 类）

配置图标 / 背景图片 / 线条素材 / 纹理素材 / 机位素材 / 框框素材。前四类点选即替换对应元素，机位素材用于放座位状态图。

### 框框素材

把「配置行框」做成可选素材，共 4 种样式：

| 样式 id | 名称 | 视觉特征 |
|---|---|---|
| `none` | 不套框 | 默认，纯文字行 |
| `tab` | 斜切标签框 | 行首窄色块（斜切边）只包住图标，图标白色线稿；标签用框色粗体落在白底上，紧跟一条竖分隔条；值列右移到 60% 位置；整行四角切角的细描边 |
| `tabRound` | 圆角标签框 | 同上结构，色块与描边改为圆角 |
| `outline` | 细描边框 | 只有切角描边，不加色块，图标保留原主题渐变底 |

两种用法：

1. **点选卡片** → 7 行配置整行套用该样式，再点其他卡片即切换样式；切回「不套框」恢复原版式。
2. **把卡片拖到画布** → 插入一个独立空框，可拖动、四角等比缩放，选中后按 Delete / Backspace 删除，用来当装饰底板或分组框。

「框颜色跟随主题」开关：勾选后框线与色块用当前主题主色；不勾则固定使用样图红 `#c62828`。套框后仍可通过「排版调整」的位置滑杆微调图标与标签、值的落点，位移只在基准位置上叠加一次，来回切换样式不会漂移。

### 输出设置

只保留两种输出形态：

- **完整门牌卡**（默认勾选）：含背景、标题、7 行配置与机位的成品
- **整屏海报**：按整屏海报风格输出

点「下载图片」导出当前画布的 800×1280 PNG，文件名为 `<房间名>-800x1280.png`。「插入官方模板」会把当前模板上传到门牌后台「官方模板库」，需先在「设置」里登录。

## 桌面版（Electron）用法

```bash
pnpm desktop
```

在界面中选择主题、整屏海报风格、尺寸，勾选自定义主色 / 上下机颜色；在「排版调整」区通过滑块调整四类文字字号、水平边距、垂直偏移与配置行间距，勾选后用取色器自定义四类文字颜色；每行的图标通过带图形预览的下拉框在 8 种硬件图标中逐行选择，也可在菜单中「上传自定义图标」用本地图片替换；通过「+ 添加一行」和每行右侧的删除按钮调整配置项数量。右侧「实时预览」区在任何调整后（防抖约 250ms）自动重渲染整屏图，无需点击生成即可看到效果且不写文件；选择输出目录后点击「生成素材」才正式写文件，并在下方预览、可一键打开所在目录。输出素材可在「生成素材」中按需勾选（完整卡 / 背景底图 / 科技风整屏图 / AI 整屏图 / 上下机图）。

### 火山接口设置（AI 整屏图）

在「火山接口设置」区填写并保存：

- **API Key**：火山方舟控制台「API Key 管理」中创建的长效 Key，仅保存在本机 `%APPDATA%\banjin-card-gen\settings.json`，不写入代码库、不上传。
- **模型 ID**：默认 `doubao-seedream-4-0-250828`，可改为其他已开通的 Seedream 模型。
- **接口地址**：默认 `https://ark.cn-beijing.volces.com/api/v3/images/generations`。

AI 只负责生成无文字的科技风背景底图；图标、标签、值仍由代码精确叠加，保证图标可选、文字准确、尺寸精确。未填写 Key 或接口报错时，界面会直接显示服务端返回的错误信息。

## 打包 Windows 可执行文件

打包配置已在 `package.json` 的 `build` 字段中，产物输出到 `dist/`：

- NSIS 安装包（可选择安装目录）
- portable 单文件免安装版

```bash
# 如遇二进制下载慢，先设置镜像环境变量
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"

# 同时生成 nsis 安装包与 portable 单文件
pnpm dist
```

说明：

- `sharp`、`@img` 原生模块与 `ffmpeg-static` 可执行文件已通过 `asarUnpack` 配置解包到 `app.asar.unpacked`。Electron 调用 asar 内路径时会自动重定向到解包位置，视频转换可直接运行，无需额外处理。
- 仅验证打包链路、不跑高压缩时，可使用 `pnpm exec electron-builder --win --x64 --dir`，产物在 `dist/win-unpacked/`，可直接运行其中的 exe 免安装使用。
- 未配置代码签名，打包时会跳过签名步骤，属正常现象。

## 测试

```bash
pnpm test
```

覆盖主题、硬件图标、排版调整（字号 / 颜色 / 边距 / 偏移 / 行距）、背景图（动态行 / 尺寸 / 留空）、科技风整屏图（多风格 / 空标题占位 / 排版覆盖 / 单行不换行 / 自定义图标）、自定义图标读取、AI 整屏图合成、火山生图客户端、座位图、完整卡渲染，以及四项素材工具（图片尺寸调整、区域模糊去水印、视频转换、局域网回传），共 84 个用例。
