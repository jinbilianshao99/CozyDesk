# CozyDesk（暖系手账桌面） v0.6.0

常驻 Windows 桌面底层的“奶油粉棕手绘手账风”桌面效率与动态壁纸应用（基于 Tauri v2 + Rust Win32 API + React 18）。

- 左侧 35% 默认留白，保护用户原有桌面快捷方式图标。
- 右侧 65% 呈现奶油纸张质感的核心手账组件，并附带 2 个默认收纳在设置面板中的治愈系拓展小组件。

## 完整功能一览

### 核心手账组件
- **月历 (`CalendarWidget`)**：农历、二十四节气（晴空蓝）、法定节假日与周末（珊瑚红）、`休/班` 角标、蜜桃粉今日圆环、贴纸印章（爱心/星星/蛋糕/雪花/小花）打卡与简短备忘。
- **计划进度 (`ProgressWidget`)**：5 色分类圆点 + 任务名 + 5 颗可点击半星/整星评分，支持新增、编辑与删除。
- **待办清单 (`TodoWidget`)**：手账信纸横线、今日/长期双 Tab、回车快捷添加、勾选变蜜桃粉删除线并自动沉底。
- **便利贴备忘 (`MemoWidget`)**：和纸胶带装饰、多便签切换/并排、三色纸张底色（奶油白/樱花粉/薄荷绿）、失焦自动保存。

### 治愈拓展小组件（默认收纳于“壁纸与设置”中按需开启）
- **热可可番茄钟 (`PomodoroWidget`)**：手绘马克杯 SVG 造型，支持 25/5、15/3、45/10 预设；计时中杯口飘出 CSS 动画热气、液面缓缓下降（休息时回升），结束时发送柔和系统通知。
- **重要倒数日 (`CountdownWidget`)**：撕页手账小卡片样式，支持添加多个目标日期并自动计算剩余/已过天数。

### 桌面系统与外观
- **Win32 桌面置底**：`WS_EX_TOOLWINDOW` 隐藏任务栏与 `Alt+Tab`，绑定桌面壳层 owner 并在 `Win + D` 时保持可见且可交互。
- **壁纸接管与内置壁纸库**：3 套预设暖系主题（暖冬奶油粉 / 春日樱花米 / 晚安拿铁星夜）、原生透明模式、自动扫描根目录 `data/` 的静态/动态壁纸库（含 4 组配对素材，支持全部/静态/动态筛选、悬停预览播放、重新扫描与持久化恢复）、本地 PNG/JPG/WebP 图片或 MP4/WebM 静音循环视频导入、柔和淡入淡出过渡，以及可选 `SystemParametersInfoW` 同步替换系统静态壁纸。
- **轻量氛围粒子与全屏自动休眠**：低耗 Canvas 飘雪/星尘/花瓣与暖光呼吸光晕；开启「全屏应用自动休眠」后，检测到全屏游戏/视频时自动暂停动态视频壁纸与粒子动效，退出全屏自动恢复。
- **每日治愈语录**：左上角安全区无框手写风贴片，每日轮换，双击可编辑或隐藏。
- **自由拖拽排版**：`react-rnd` 16px 网格吸附拖拽/缩放、单卡片背景透明度（0%–100%，仅淡化纸张背景而文字保持 100% 清晰）、快捷字色入口与显隐控制，全部状态原子持久化至 `%APPDATA%\CozyDesk\store.json`。
- **自定义字体颜色与月历高亮**：内置 6 套一键场景配色与 3 档文字柔光描边；支持全局及 7 个模块独立设置主/次/强调字色，并支持单独自定义月历的法定节假日/「休」、周末、节气、「今日」文字与圆环及调休「班」角标颜色；设置面板内置模拟浅/深/彩底的实时预览卡。
- **开机自启与数据安全中心**：集成 `tauri-plugin-autostart` 开机自动启动开关；新增「数据安全」面板，提供每日自动历史备份（默认保留最近 30 天）、手动创建恢复点、预览并恢复、自定义本地镜像目录（如 OneDrive）、一键导出/导入 JSON 备份与导入前恢复点、30 天自动清理的回收站（待办/便签/计划/倒数日软删除与恢复）。
- **撤销/重做、快速记录、全局快捷键与隐私模式**：支持 40 步有界撤销/重做（`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` 及顶栏按钮，输入/拖动 1200ms 合并）；新增快速记录弹窗（`速记` / 默认 `Alt+Space`）快捷添加待办与便签；支持 6 组可自定义全局快捷键及冲突检测（快速记录、新建便签、添加待办、番茄钟启停、隐私隐藏/显示、穿透切换）；支持一键隐私模式隐藏全部组件（仅保留角落「显示手账组件」悬浮按钮）。
- **交互式使用教程与功能引导**：首次安装自动弹出 6 步可视化新手演示（桌面真实区域聚光灯高亮 + 印章/待办/星级/便签微演示 + 实操按钮），内置「功能速查 & 常见问题」（含穿透模式说明：开启穿透后桌面所有选项均无法选中，需在右下角状态栏右键本软件图标选择「关闭穿透模式」才可修改），可随时从顶部状态栏、设置面板或系统托盘再次打开。

## 运行与恢复

Windows x64 需要 WebView2。源码开发需要 Node.js 20 或更高版本、Rust stable（MSVC，项目声明最低 1.92）以及 Visual Studio C++ 构建工具和 Windows SDK。在仓库根目录执行 `npm ci`，然后执行 `npm run tauri dev`。仅预览前端可用 `npm run dev`，浏览器预览数据与桌面版分开保存。

隐藏月历后，下次启动会跳过农历库。单个标签页超过 100 条待办时，列表按滚动位置加载附近的行，保留完成项沉底排序。内置壁纸模式会在启动时检查文件路径，其他模式在打开壁纸设置时扫描图库。

月历、每日语录和倒数日共用本地日期，在午夜、窗口重新可见或获得焦点时更新。手动查看其他月份会保留当前位置，点击“回到今天”可恢复跟随。跨天不会删除待办或覆盖自定义语录。

### 保存与退出

同一数据目录只允许一个 0.6.0 实例运行。请先退出旧版再升级。正常退出请使用托盘“退出应用”或关闭主窗口，程序会等待手账写入完成。若写入失败，可“重试并退出”，或“继续编辑”后在设置中导出当前内容。选择“放弃更改并退出”会丢失未保存的内容。强制结束进程、断电和系统强制关机无法保证完成最后一次保存。

### 恢复备份

打开“壁纸与设置 → 数据安全”，可查看最近 30 天每日自动备份（`history/store-YYYY-MM-DD.json`）、手动创建今日恢复点、设置外部镜像目录，或点击“导入 JSON 恢复”选中外部备份。恢复前会核对待办、便签和计划数量并等待确认，导入不包含图片和视频文件。选择“恢复导入前的数据”可撤销最近一次导入。误删的待办、便签、计划和倒数日会先进入回收站（30 天后自动清理），支持一键恢复或彻底删除。桌面版继续支持旧版带缩进的版本 1 手账，写入和导出采用紧凑 JSON。

桌面版数据位于 `%APPDATA%\CozyDesk\`，请妥善保管以下包含个人信息的本地文件。

| 文件 | 用途 |
| --- | --- |
| `store.json` | 当前手账，上限 10 MiB。读取失败时暂停编辑，排除大小或权限问题后点击“重新读取”。 |
| `store.before-import.json` | 上一次确认替换之前的手账。无法保存恢复点时取消导入。 |
| `store.last-good.json` | 正常退出后保存的最近一份通过校验的快照，写入失败时可能仍为较早版本。 |
| `history/store-YYYY-MM-DD.json` | 每日自动或手动创建的历史恢复点，默认保留最近 30 份。 |
| `store.json.corrupt.*.bak` | 损坏的 JSON 原文。解析失败或根节点并非对象时，先保留原文，再从可用退出快照恢复。没有可用快照时使用初始状态并提示手动导入。 |

这些快照与手账保存在同一个目录中。请另行导出重要数据，以防设备或磁盘损坏。

## 打包发布（Windows NSIS `.exe` / WiX `.msi`）

已配置 `src-tauri/tauri.conf.json` 的 `bundle` 参数（图标、简体中文安装向导、`currentUser` 安装模式、自动引导 WebView2 Runtime）：

```powershell
# 在项目根目录安装锁定的依赖
npm ci

# 一键构建 Windows 安装包（.exe + .msi）
npm run tauri build
```

打包产物位于：
- NSIS 安装包 `src-tauri/target/release/bundle/nsis/CozyDesk_0.6.0_x64-setup.exe`
- MSI 安装包 `src-tauri/target/release/bundle/msi/CozyDesk_0.6.0_x64_zh-CN.msi`
- 主程序 `src-tauri/target/release/cozydesk.exe`。单独分发时需将仓库的 `data/` 目录与主程序放在一起以使用内置壁纸。

**打包注意事项**：
1. 首次运行 `npm run tauri build` 时，Tauri CLI 会自动下载 NSIS 与 WiX 工具链到 `%LOCALAPPDATA%\tauri`（需联网）。
2. 如需单独仅构建 NSIS 安装包，可运行：`npx tauri build --bundles nsis`。
3. 如分发给没有安装 WebView2 的老旧 Windows 10 环境，当前配置的 `downloadBootstrapper` 会在安装时自动联网下载 WebView2 运行时。
4. 开发期 `tauri.conf.json` 中 `csp` 设为 `null` 以便加载 Google Fonts；如需严格离线分发，建议下载 `Fredoka`/`Quicksand` woff2 文件到本地 `public/fonts` 并配置白名单 CSP。
5. 未经代码签名证书签名的安装包首次运行时可能触发 Windows SmartScreen 提示，正式公开发布前建议配置 Authenticode 签名。

## 质量检查命令

浏览器回归测试使用本机 Microsoft Edge，已安装 Chrome 时也可以通过 PowerShell 设置 `$env:BROWSER_CHANNEL = "chrome"`。性能对比与验证范围见 [审查报告](docs/TEST_REPORT.md)。

```powershell
npm test

cd src-tauri
cargo fmt --all -- --check
cargo check --all-targets --locked
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
cargo test --release --locked --lib benchmark_store_save -- --ignored --nocapture
cargo build --release --locked
```

在 Windows 上关闭日常使用的 CozyDesk 后，从项目根目录用 PowerShell 7.4 或更高版本运行以下命令。测试会用独立目录启动打包后的程序，检查重复启动、正常退出和损坏恢复。测试数据保留在 `src-tauri/target/smoke-*`，不会覆盖个人手账。

```powershell
npm run tauri build -- --ci
./tests/windows-smoke.ps1
```
