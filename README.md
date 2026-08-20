# DSH Desktop + Harness 一键复用包

把本机的 DeepSeek Harness (DSH) 开发环境一键复现到另一台电脑。

## 包含内容

| 路径 | 说明 |
|------|------|
| `plugins/` | 4 个自定义插件源码（matlab / model-provider-badge / opencode-go-quota / task-notify） |
| `profile/` | DSH desktop profile 配置（package.json + cordis.patch.yml，已脱敏） |
| `repatch/` | DSH Desktop 补丁工具（splash 开机界面 + Harness 更新监控） |
| `setup.ps1` | 一键安装脚本 |

## 快速开始

在新电脑上：

```powershell
# 1. 拉取本仓库（或解压本文件夹）
git clone <your-repo-url>
cd <folder>

# 2. 运行一键脚本
powershell -ExecutionPolicy Bypass -File setup.ps1
```

脚本会自动：
1. 设置 `DSH_HOME` 用户环境变量（默认 `D:\DSH\home`，可按需改）
2. 创建 `profiles\desktop` profile 并复制配置
3. 安装 4 个本地自定义插件 + 全部第三方依赖
4. 给 DSH Desktop 重打补丁（若已安装）

本机推荐目录布局（一键复用包的来源环境）：

```
D:\DSH\
├── harness\    Harness 源码仓库（更新监控目标）
├── desktop\    DSH Desktop 安装（含补丁）
├── home\       DSH_Home 数据（= $DSH_HOME）
└── plugins\    4 个自定义插件源码
```

## 完成后手动步骤

脚本无法自动完成的部分（均因涉及敏感信息，故意不随包分发）：

1. **API key**：在 DSH Desktop 设置里重新填入 `DEEPSEEK_API_KEY`、`ZAI_API_KEY`、`XIAOMI_API_KEY`、`OPENCODE_GO_API_KEY`（保存在 `%DSH_HOME%\.credentials.yaml`）
2. **opencode-go 额度徽章**：编辑 `%DSH_HOME%\profiles\desktop\cordis.patch.yml`，填入你自己的 `workspaceId` 与 `authCookie`
3. **Python LSP**：确认 `cordis.patch.yml` 中 pylsp 的 `command` 路径在本机存在（默认 `D:\ANACONDA\Scripts\pylsp.exe`）
4. **Harness 源码**：如需本地 Harness 开发环境，另行 `git clone`（本包不含 1.6GB 的 Harness 仓库）

## 前置要求

- Windows 10/11
- Node.js ≥ 18（建议含 pnpm 或 corepack）
- 网络可达 npm registry 与 GitHub

## 安全说明

- **本包不含** 任何 API key、authCookie、会话数据（`sessions/`）、本地记忆（`memory/`）
- `cordis.patch.yml` 中的敏感字段已替换为占位符 `YOUR_WORKSPACE_ID` / `YOUR_AUTH_COOKIE`
- 上传 GitHub 前请确认 `plugins/` 与 `profile/` 无敏感内容

## 更新 / 重打补丁

DSH Desktop 升级后会覆盖补丁，重新运行一次 `repatch\repatch.cjs` 即可：

```powershell
node repatch\repatch.cjs "D:\DSH\desktop\DSH Desktop\resources\app.asar.unpacked\lib\main.js"
```

详见 `repatch\README.md`。