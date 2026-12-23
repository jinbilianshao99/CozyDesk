# Changelog

All notable changes to **CozyDesk（暖系手账桌面）** will be documented in this file.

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
