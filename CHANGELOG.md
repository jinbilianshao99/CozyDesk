# Changelog

All notable changes to **CozyDesk（暖系手账桌面）** will be documented in this file.

## [0.5.1] - 2026-12-24

修复静态/动态壁纸遮挡桌面图标的问题，改为双窗口分层渲染并加入智能鼠标穿透。

### Added
- **独立壁纸窗口（`wallpaper`）**：专职渲染壁纸与氛围粒子，`main` 窗口保持透明，仅承载手账卡片、顶部栏、语录贴片与设置面板。
- **桌面图标下层嵌入**：兼容 Windows 10 / Win11 ≤23H2 的经典 `WorkerW` 与 Windows 11 24H2+ 的 `Progman` 子层，把壁纸窗口放到 `SHELLDLL_DefView` 下方；环境不支持时自动回退单窗口模式。
- **智能鼠标穿透**：布局锁定且未打开设置时，仅卡片、顶部栏、语录贴片等交互区域拦截点击，空白透明区域可直接操作底层桌面图标。
- **壁纸状态同步**：新增 `get_wallpaper_state` / `sync_wallpaper_state` 命令与 `wallpaper-changed` 事件，切换透明模式时隐藏壁纸窗口并刷新原生桌面。

## [0.5.0] - 2026-12-24

接入根目录 `data/` 内置静态与动态壁纸库，完善淡入淡出过渡、全屏自动休眠与持久化恢复。

### Added
- **内置壁纸自动扫描与打包资源**：
  - 配置 `tauri.conf.json` 的 `bundle.resources`（`{ "../data/*": "data/" }`）与 `app.security.assetProtocol.scope`（覆盖 `$APPDATA/CozyDesk/wallpapers/**`、`$RESOURCE/data/**`、`$RESOURCE/_up_/data/**`）。
  - 新增 Rust 命令 `list_builtin_wallpapers`，开发模式读取项目根目录 `data/`、生产模式读取资源目录 `data/`，启动时动态授权 asset protocol scope，自动按后缀分类 `.png/.jpg/.jpeg/.webp`（`static`）与 `.mp4/.webm`（`video`）。
  - 内置 `data/` 收录 4 组配对静态/动态壁纸：`凯蒂猫草莓茶`、`凯蒂猫窗边坐垫`、`少女窗边看书`、`少女窗边日落`。
- **统一壁纸渲染层升级（`WallpaperLayer`）**：
  - 静态壁纸与动态循环视频统一经 `convertFileSrc` 渲染（`object-cover w-full h-full pointer-events-none`）。
  - 切换壁纸时使用 Framer Motion `AnimatePresence` 实现 0.45s 柔和淡入淡出过渡。
  - 新增「全屏应用自动休眠」开关（`pauseOnFullscreen`，默认开启），检测到全屏游戏/视频或页面隐藏时自动暂停动态视频与粒子层，退出后自动恢复。
- **「内置壁纸库」设置面板 UI**：
  - 支持按 `全部 / 静态 / 动态` 筛选与手动重新扫描 `data/`。
  - 网格缩略图预览，同名静态图自动作为动态视频封面，右上角蜜桃粉 `LIVE` 标签，鼠标悬停即时预览播放。
  - 选中壁纸路径与类型写入 `store.json` 并兼容 v0.4.0 数据结构；重启后自动恢复上次选中的内置壁纸并校对路径；「同步系统壁纸」同时支持内置与自定义静态图。
- **手动触发的 Windows 发布工作流**：新增 `.github/workflows/release-windows.yml`（仅 `workflow_dispatch`），构建 NSIS（`.exe`）与 WiX（`.msi`）安装包并发布 GitHub Release。

## [0.4.0] - 2026-12-23

CozyDesk 首个正式发布版本（完成 Phase 1–4 全部目标）。

### Added
- **Windows 桌面置底与穿透引擎**：
  - 无边框透明主窗口（`decorations: false`、`transparent: true`、`shadow: false`、`skipTaskbar: true`），自动适配主显示器工作区（`SPI_GETWORKAREA`）。
  - 添加 `WS_EX_TOOLWINDOW` 并移除 `WS_EX_APPWINDOW`，不出现在任务栏与 `Alt+Tab`。
  - 关联桌面壳层（`Progman`/`WorkerW`）作为 owner（`GWLP_HWNDPARENT`），并通过窗口子类化拦截 `WM_WINDOWPOSCHANGING` 维持 `HWND_BOTTOM`、拦截 `SC_MINIMIZE` 抵抗 `Win + D` 最小化。
  - 支持 `set_click_through` 切换 `WS_EX_TRANSPARENT` 纯净穿透模式与常驻交互模式。
- **系统托盘**：支持动态菜单切换 `解锁/锁定排版`、`开启/关闭穿透模式`、`关闭/开启氛围粒子动效`、`壁纸与外观设置`、`重新贴合桌面底层`、`退出应用`。
- **4 大核心暖系手账组件**：
  - **月历 (`CalendarWidget`)**：农历、二十四节气（晴空蓝）、法定节假日与周末（珊瑚红）、`休/班` 角标、蜜桃粉今日圆环、5 款手绘贴纸印章打卡与简短备忘。
  - **计划进度 (`ProgressWidget`)**：5 色分类圆点、5 颗半星/整星可点击评分（奶油黄微动效）、内联新增/编辑/删除。
  - **待办清单 (`TodoWidget`)**：手账信纸细横线、今日/长期双 Tab、回车快捷新增、勾选变蜜桃粉删除线并自动沉底。
  - **便利贴备忘 (`MemoWidget`)**：和纸胶带装饰、多便签切换与并排视图、三色纸张底色（奶油白/樱花粉/薄荷绿）、失焦自动保存。
- **2 个可选治愈系拓展小组件**（默认收纳于设置面板）：
  - **热可可番茄钟 (`PomodoroWidget`)**：手绘马克杯 SVG、25/5 等预设、CSS 动画热气与动态液面、结束时发送柔和系统通知。
  - **重要倒数日 (`CountdownWidget`)**：撕页手账小卡片样式、多目标日期、自动计算剩余/已过天数。
- **壁纸接管、氛围粒子与每日治愈语录**：
  - 内置 3 套暖系预设主题（暖冬奶油粉、春日樱花米、晚安拿铁星夜）与原生透明模式。
  - 支持导入本地 PNG/JPG/WebP 图片或 MP4/WebM 静音循环视频（隔离存放于 `%APPDATA%\CozyDesk\wallpapers`），静态图可选通过 `SystemParametersInfoW` 同步替换系统壁纸。
  - 30fps 低耗 Canvas 飘雪/星尘/花瓣与暖光呼吸光晕，后台线程检测全屏前台窗口时自动暂停动效与视频。
  - 左上角安全区每日治愈语录贴片（24 条短句每日轮换，双击可编辑/隐藏）。
- **自由排版与本地持久化**：
  - `react-rnd` 16px 网格吸附拖拽缩放、单卡片透明度与显隐控制。
  - 原子读写 `%APPDATA%\CozyDesk\store.json`（500ms 防抖保存、损坏自动备份），并提供一键 JSON 备份导出/恢复。
- **开机自启与打包配置**：
  - 集成 `tauri-plugin-autostart` 开机自启开关与 `tauri-plugin-notification` 系统通知。
  - 完成 Windows NSIS（`.exe`）/ WiX（`.msi`）打包配置及 Vite `manualChunks` 分包优化。
