#!/usr/bin/env node
/**
 * 将 satori 连同全部依赖打包为浏览器可直接加载的自包含 ESM。
 * 背景：satori 自带的 dist/standalone.js 在 0.63.x 仍保留 postcss-value-parser、
 * linebreak、css-to-react-native 等 bare import，浏览器原生 ESM 无法解析，
 * 因此用 esbuild 做一次真正的浏览器打包，输出到 web/vendor/satori.bundle.js。
 *
 * 用法：node scripts/build-satori-web.cjs
 * esbuild 解析顺序：项目 node_modules -> 临时目录（缺失则自动 npm i esbuild）。
 */
const path = require('node:path')
const fs = require('node:fs')
const { spawnSync } = require('node:child_process')

const ROOT = path.resolve(__dirname, '..')
const OUT = path.join(ROOT, 'web', 'vendor', 'satori.bundle.js')
const TMP = path.join(process.env.TEMP || process.env.TMP || ROOT, 'satori-bundle')

function loadEsbuild() {
  try {
    return require('esbuild')
  } catch {
    let tmpEsbuild
    try {
      tmpEsbuild = require(path.join(TMP, 'node_modules', 'esbuild'))
    } catch {
      fs.mkdirSync(TMP, { recursive: true })
      const init = spawnSync('npm', ['init', '-y'], { cwd: TMP, shell: true })
      if (init.status !== 0) throw new Error('npm init 失败')
      const add = spawnSync('npm', ['install', 'esbuild', '--no-audit', '--no-fund'], {
        cwd: TMP, shell: true, stdio: 'inherit',
      })
      if (add.status !== 0) throw new Error('esbuild 安装失败')
      tmpEsbuild = require(path.join(TMP, 'node_modules', 'esbuild'))
    }
    return tmpEsbuild
  }
}

async function main() {
  const esbuild = loadEsbuild()
  const entry = path.join(TMP, 'entry.mjs')
  fs.writeFileSync(
    entry,
    `export { default } from ${JSON.stringify(path.join(ROOT, 'node_modules', 'satori', 'dist', 'index.js'))}\n`,
  )
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2020',
    outfile: OUT,
    logLevel: 'info',
  })
  console.log('已生成', path.relative(ROOT, OUT))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
