# DSH Desktop 补丁工具

给 DSH Desktop 添加的三项功能（开机 splash、DeepSeek Harness 更新检查、一键更新）
写在 `resources\app.asar.unpacked\lib\main.js` 里，属于安装包内部文件。
**DSH Desktop 每次更新/重装都会覆盖该文件，功能会消失。**

## 使用方法

更新 DSH Desktop 后运行一次即可恢复：

```
node "D:\CONDAT~1\opencode\dsh_desktop_lib_backup\repatch.cjs"
```

会检测目标 `main.js`：

- 已打过补丁 -> 输出 `already patched; nothing to do.`，不改动（可放心重复运行）
- 部分打补丁（异常状态）-> 拒绝处理，提示先恢复干净文件
- 未打补丁（如更新后）-> 自动套用补丁，改前自动备份为 `main.js.repatch-pre-<时间戳>.bak`，最后跑 `node --check` 验证语法

打完后重启 DSH Desktop 生效。

## 文件说明

| 文件 | 作用 |
|------|------|
| `repatch.cjs` | 重打补丁脚本（入口） |
| `region_splash.txt` | 开机 splash 代码块（浅色主题 + DSH 图标 + 跟随主窗口尺寸/主题） |
| `region_harness.txt` | Harness 更新检查 + 一键更新代码块 |
| `main.js.bak` | 本次改动前的原始 main.js（干净版） |
| `main.js.patched-light-icon` | 已打补丁的最新版 main.js（浅色主题 + DSH 图标），可手动覆盖回去 |
| `electron-runtime-BHAFNKpS.js.bak` | 原始 electron-runtime（本工具未修改它，仅存档） |

## 指定其他路径

```
node "D:\CONDAT~1\opencode\dsh_desktop_lib_backup\repatch.cjs" "其他\main.js"
```

## 原理

- `region_splash.txt` / `region_harness.txt` 是从已打补丁的 `main.js` 提取的代码块，
  自身带 `//#region ... //#endregion` 标记。
- 脚本按容错锚点定位：`import { app ... } from "electron"`、
  `/** Start one Electron process ... */`、
  `await app.whenReady();`、
  `await runtime.mountScheduled(...)`、
  `} catch (cause) {`（启动主流程的 catch）。
- 若新版本改动了这些锚点，脚本会报 `anchor not found`，此时需要手动核对新版结构。

## 注意

- 仓库目录默认 `D:\Program Files\DSH\deepseek-harness`，可用环境变量 `DSH_HARNESS_DIR` 覆盖。
- 一键更新使用 `git pull --ff-only`，只做快进合并，不会丢弃本地提交。
