<#
.SYNOPSIS
把本仓库从 Gitee 迁到 GitHub，保留全部提交历史；Gitee 保留为镜像/备份。

.DESCRIPTION
1. 给仓库加（或更新）名为 github 的远端
2. 推送 main 分支与全部标签到 GitHub
3. 推送成功后，把 origin 切成 GitHub，原来的 Gitee 远端改名为 gitee
4. -DualPush 时，一次 git push 同时推 GitHub 和 Gitee

.PARAMETER RepoUrl
GitHub 仓库地址，形如 https://github.com/你的用户名/仓库名.git

.PARAMETER DualPush
开启双推：origin 同时推 GitHub 与 Gitee。

.EXAMPLE
pwsh -File .\scripts\migrate-to-github.ps1 -RepoUrl https://github.com/xxx/dianzimenpaimubanzhizuoxitong.git

.EXAMPLE
pwsh -File .\scripts\migrate-to-github.ps1 -RepoUrl https://github.com/xxx/dianzimenpaimubanzhizuoxitong.git -DualPush
#>
param(
  [Parameter(Mandatory = $true)][string]$RepoUrl,
  [switch]$DualPush
)

$ErrorActionPreference = 'Stop'
$Git = 'E:\Apps\Git\cmd\git.exe'
$Repo = 'D:\banjin-card-gen'
$GiteeUrl = 'https://gitee.com/fc321/dianzimenpaimubanzhizuoxitong.git'

if (-not (Test-Path -LiteralPath $Git)) { throw "找不到 git：$Git" }
if (-not (Test-Path -LiteralPath (Join-Path $Repo '.git'))) { throw "找不到仓库：$Repo" }
if ($RepoUrl -notmatch '^https://(www\.)?github\.com/.+\.git$') {
  throw "RepoUrl 需形如 https://github.com/<用户名>/<仓库名>.git，当前是：$RepoUrl"
}

Push-Location $Repo
try {
  # 0) 未提交改动不会迁移，先提示
  $dirty = (& $Git status --porcelain) -join "`n"
  if ($dirty.Trim()) {
    Write-Output '注意：工作区有未提交改动，这些文件不会被迁移，只有已提交的内容会上 GitHub。'
  }

  # 1) 配置 github 远端
  $names = @(& $Git remote)
  if ($names -contains 'github') {
    & $Git remote set-url github $RepoUrl
    Write-Output "已更新 github 远端：$RepoUrl"
  } else {
    & $Git remote add github $RepoUrl
    Write-Output "已添加 github 远端：$RepoUrl"
  }

  # 2) 推送（首次会弹出 GitHub 授权窗口，或要求输入 token）
  Write-Output '开始推送 main…（如弹出 GitHub 登录窗口，请在窗口里完成授权）'
  & $Git push github main
  if ($LASTEXITCODE -ne 0) {
    throw '推送失败：请确认 GitHub 上已建好空仓库（未初始化 README），且已完成授权。'
  }
  & $Git push github --tags
  if ($LASTEXITCODE -ne 0) { Write-Output '标签推送失败（无标签时会提示 up-to-date，可忽略）。' }

  # 3) 把 origin 切到 GitHub，Gitee 改名为 gitee
  $names = @(& $Git remote)
  $originUrl = ''
  if ($names -contains 'origin') { $originUrl = (& $Git remote get-url origin) }
  if ($originUrl -like '*gitee.com*') {
    if ($names -contains 'gitee') { & $Git remote remove origin }
    else { & $Git remote rename origin gitee; Write-Output '已把原 origin（Gitee）改名为 gitee。' }
  }
  if (@(& $Git remote) -contains 'origin') {
    & $Git remote set-url origin $RepoUrl
  } else {
    & $Git remote add origin $RepoUrl
  }
  # main 的 upstream 指回 origin（远端改名后原 upstream 会跟着跑到 gitee 上）
  & $Git branch --set-upstream-to origin/main main 2>$null | Out-Null

  # 4) 可选：双推
  if ($DualPush) {
    & $Git remote set-url --add --push origin $RepoUrl
    & $Git remote set-url --add --push origin $GiteeUrl
    Write-Output '已开启双推：git push origin main 会同时推 GitHub 与 Gitee。'
  }

  Write-Output ''
  Write-Output '完成。当前远端：'
  & $Git remote -v
  Write-Output ''
  Write-Output ('本地领先情况：' + (& $Git status -sb | Select-Object -First 1))
} finally {
  Pop-Location
}
