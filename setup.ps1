<#
=====================================================================
 DSH Desktop + Harness 一键复用包 · 安装脚本
=====================================================================
 这个脚本在新电脑上复现你现有的 DSH 环境：
   - 设置 DSH_HOME 环境变量
   - 初始化 desktop profile
   - 安装全部插件（4 个本地自定义插件 + 第三方依赖）
   - 应用 cordis.patch.yml 配置
   - 给 DSH Desktop 重打补丁（splash + Harness 更新监控）
   - 提示需要手动填写的敏感信息（API key / authCookie）

 用法：
   powershell -ExecutionPolicy Bypass -File setup.ps1

 注意：
   - 需已安装 Node.js（含 pnpm 或 corepack）
   - 需要能访问 npm registry 和 GitHub（装第三方插件）
=====================================================================
#>
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

function Write-Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    OK: $msg" -ForegroundColor Green }
function Write-Warn($msg){ Write-Host "    !  $msg" -ForegroundColor Yellow }

Write-Host "=====================================================================" -ForegroundColor Magenta
Write-Host " DSH Desktop + Harness 一键复用包" -ForegroundColor Magenta
Write-Host "=====================================================================" -ForegroundColor Magenta

# ---------- 0. 前置检查 ----------
Write-Step "检查前置依赖"
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Write-Warn "未找到 Node.js，请先安装 https://nodejs.org"; Read-Host "按回车退出"; exit 1 }
$nodeVer = node --version
$corepack = Get-Command corepack -ErrorAction SilentlyContinue
$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
Write-Ok "Node.js $nodeVer"
if ($pnpm) { Write-Ok "pnpm $(pnpm --version)" }
elseif ($corepack) { Write-Ok "corepack 可用（将用它启用 pnpm）" }
else { Write-Warn "未找到 pnpm 或 corepack，脚本将尝试使用 corepack；若失败请手动安装 pnpm" }

# ---------- 1. DSH_HOME ----------
Write-Step "设置 DSH_HOME"
$defaultHome = Join-Path $env:USERPROFILE ".dsh"
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { $defaultHome }
Write-Host "    DSH_HOME = $dshHome"
if (-not $env:DSH_HOME) {
    [Environment]::SetEnvironmentVariable("DSH_HOME", $dshHome, "User")
    $env:DSH_HOME = $dshHome
    Write-Ok "已写入用户环境变量 DSH_HOME=$dshHome（需重启终端/桌面应用生效）"
}

# ---------- 2. 创建 desktop profile ----------
Write-Step "初始化 desktop profile"
$profileDir = Join-Path $dshHome "profiles\desktop"
if (-not (Test-Path $profileDir)) {
    New-Item -ItemType Directory -Path $profileDir -Force | Out-Null
    Write-Ok "创建目录 $profileDir"
}
Copy-Item (Join-Path $root "profile\package.json")  (Join-Path $profileDir "package.json") -Force
Copy-Item (Join-Path $root "profile\cordis.patch.yml") (Join-Path $profileDir "cordis.patch.yml") -Force
Write-Ok "已复制 package.json 与 cordis.patch.yml"

# ---------- 3. 安装本地自定义插件 ----------
Write-Step "安装 4 个本地自定义插件"
$localPlugins = @("dsh-matlab", "dsh-model-provider-badge", "dsh-opencode-go-quota", "dsh-task-notify")
foreach ($pl in $localPlugins) {
    $src = Join-Path $root "plugins\$pl"
    $dst = Join-Path $profileDir "node_modules\$pl"
    if (Test-Path $src) {
        if (-not (Test-Path $dst)) { New-Item -ItemType Directory -Path $dst -Force | Out-Null }
        robocopy $src $dst /E /XD ".git" "node_modules" /NFL /NDL /NJH /NJS | Out-Null
        Write-Ok "已复制 $pl"
    } else {
        Write-Warn "缺少 $pl 源码，跳过（请从 GitHub 拉取）"
    }
}

# ---------- 4. 安装第三方依赖 ----------
Write-Step "安装第三方依赖（需联网，可能较慢）"
$packageJson = Join-Path $profileDir "package.json"
$thirdParty = @("@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@linxin666/dsh-web-ui-all",
                "dsh-vision-router", "@pinkbanana/dsh-balance", "@a9i5k4/dsh-auto-memory",
                "@huiliyi37/dsh-office", "dsh-lsp-actions", "dsh-doctor",
                "dsh-usage-stats", "@deepseek-ai/dsh-tool-fs-search")
$want = @()
foreach ($t in $thirdParty) {
    if (-not (Test-Path (Join-Path $profileDir "node_modules\$($t.Replace('@','').Replace('/','_'))")) -and
        -not (Test-Path (Join-Path $profileDir "node_modules\$t"))) { $want += $t }
}
if ($want.Count -gt 0) {
    Write-Host "    需要安装: $($want -join ', ')"
    Push-Location $profileDir
    try {
        $npmCmd = "npm"
        if ($pnpm) { $npmCmd = "pnpm" }
        elseif ($corepack) {
            corepack enable
            & corepack prepare pnpm@latest --activate
            $npmCmd = "pnpm"
        }
        Write-Host "    使用: $npmCmd"
        if ($npmCmd -eq "npm") { & npm install "--no-save" $want }
        else { & pnpm add $want }
        if ($LASTEXITCODE -ne 0) { throw "依赖安装失败 (exit=$LASTEXITCODE)" }
        Write-Ok "第三方依赖安装完成"
    } catch {
        Write-Warn "依赖安装失败: $($_.Exception.Message)"
        Write-Warn "可稍后在 $profileDir 下手动执行: pnpm install"
    } finally { Pop-Location }
} else {
    Write-Ok "第三方依赖已存在，跳过"
}

# ---------- 5. 应用 cordis.patch.yml ----------
Write-Step "应用 profile 配置"
# 配置由 DSH Desktop 启动时自动读取，无需额外动作。
Write-Ok "cordis.patch.yml 已就位，将在 DSH Desktop 下次启动时生效"

# ---------- 6. 重打 Desktop 补丁 ----------
Write-Step "给 DSH Desktop 重打补丁"
$repatch = Join-Path $root "repatch\repatch.cjs"
if (-not (Test-Path $repatch)) { Write-Warn "缺少 repatch.cjs，跳过补丁" }
else {
    $desktopPaths = @(
        "D:\DSH\desktop\DSH Desktop\resources\app.asar.unpacked\lib\main.js",
        "D:\Program Files\DSH_Desktop\DSH Desktop\resources\app.asar.unpacked\lib\main.js",
        "$env:ProgramFiles\DSH_Desktop\DSH Desktop\resources\app.asar.unpacked\lib\main.js",
        "${env:ProgramFiles(x86)}\DSH_Desktop\DSH Desktop\resources\app.asar.unpacked\lib\main.js"
    )
    $found = $desktopPaths | Where-Object { Test-Path $_ } | Select-Object -First 1
    if ($found) {
        Push-Location (Join-Path $root "repatch")
        try {
            & node repatch.cjs $found
            if ($LASTEXITCODE -eq 0) { Write-Ok "补丁应用成功: $found" }
            else { Write-Warn "补丁应用返回非零退出码，请手动查看输出" }
        } catch {
            Write-Warn "补丁失败: $($_.Exception.Message)"
        } finally { Pop-Location }
    } else {
        Write-Warn "未找到 DSH Desktop 安装目录，跳过补丁（若未安装请先安装）"
    }
}

# ---------- 7. 提示手动步骤 ----------
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host " 安装完成！还需手动完成以下步骤：" -ForegroundColor Green
Write-Host "=====================================================================" -ForegroundColor Green
Write-Host " 1. 重启终端（使 DSH_HOME 环境变量生效）"
Write-Host " 2. 打开 DSH Desktop，进入 设置 -> 模型提供商，填入你的 API key："
Write-Host "      - DeepSeek   : DEEPSEEK_API_KEY"
Write-Host "      - 智谱       : ZAI_API_KEY  (GLM-4.6V-Flash)"
Write-Host "      - 小米       : XIAOMI_API_KEY"
Write-Host "    （这些 key 存在 $dshHome\.credentials.yaml，未随包分发）"
Write-Host " 3. 如使用 opencode-go 额度徽章，到"
Write-Host "      $dshHome\profiles\desktop\cordis.patch.yml"
Write-Host "    填入你自己的 workspaceId 与 authCookie"
Write-Host " 4. 如需 Python LSP，检查 cordis.patch.yml 中 pylsp 路径是否为"
Write-Host "    本机实际路径（默认 D:\ANACONDA\Scripts\pylsp.exe）"
Write-Host "=====================================================================" -ForegroundColor Green
Read-Host "按回车退出"