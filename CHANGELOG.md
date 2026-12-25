# Changelog

All notable changes to **CozyDesk（暖系手账桌面）** will be documented in this file.

## [0.5.3] - 2026-12-25

新增交互式新手使用教程与功能介绍，帮助首次安装的用户快速上手桌面排版、核心手账组件、动态壁纸、鼠标穿透与系统托盘操作。

### Added
- **交互式新手引导与功能介绍面板（`OnboardingGuideModal`）**：
  - **分步演示（6 步可视化导览）**：通过暖可可半透明 SVG 聚光灯挖孔实时高亮桌面对应区域（顶部状态栏、月历、待办清单、计划进度、便利贴备忘、每日治愈语录），支持自动避让定位与键盘快捷键（`←` / `→` / `Esc`）。
  - **组件交互微演示与实操按钮**：内置 5 款手账印章点击试玩、待办勾选演示、半星/整星评分演示与 3 色便签切换演示；支持在引导中一键「立即体验解锁排版」、一键启用「热可可番茄钟 / 重要倒数日」以及直接跳转「壁纸与外观设置」。
  - **功能速查 & 常见问题**：分 4 大模块汇总全部功能，并解答无任务栏如何退出（系统托盘）、如何取消鼠标穿透、自定义视频壁纸导入（`data/` 目录）、壁纸遮挡图标排查及 `store.json` 备份迁移等常见问题。
- **首次安装自动引导与 3 处随时重开入口**：
  - `journalStore` 新增 `onboardingCompleted` 状态（全新安装默认 `false` 自动弹出一次；已有旧版 `store.json` 升级时默认 `true` 不打扰老用户，保持配置向前兼容）。
  - 支持随时从顶部状态栏「使用教程」按钮、设置面板「系统与数据备份」卡片或 Windows 右下角系统托盘菜单「使用教程与功能介绍」打开。
- **懒加载与交互穿透联动**：
  - `OnboardingGuideModal` 按需懒加载独立分包，不影响首屏及壁纸窗口资源隔离；打开教程面板时自动解除智能穿透以确保正常交互。

### Changed
- **系统托盘体验优化**：从系统托盘点击「壁纸与外观设置」或「使用教程与功能介绍」时，若当前处于手动鼠标穿透模式，会自动关闭穿透并弹出对应面板，避免点击后无法操作窗口。

## [0.5.2] - 2026-12-25

全面优化前后端性能，降低空闲/运行期 CPU、GPU 与双 WebView 内存占用，提升启动与交互流畅度。

### Changed
- **壁纸窗口解耦与分包优化**：
  - 移除 `index.html` 阻塞首屏的 Google Fonts `<link>`，改为在主窗口挂载后异步注入，`wallpaper` 窗口零外部网络请求。
  - 抽离零依赖 `wallpaperTypes.ts`、无 Zustand / Framer Motion 的 `WallpaperLayerView.tsx`（纯 CSS 450ms 淡入淡出过渡，视频卸载时主动释放解码器）与 `WallpaperCanvasView.tsx`。
  - `main.tsx` 按窗口动态加载 `App` / `WallpaperWindowApp`，`vite.config.ts` 升级构建目标并改为函数式 `manualChunks`，确保壁纸窗口仅加载 `vendor-react`，不引入 `vendor-widgets`、`vendor-motion` 与 `vendor-lunar`。
  - `WallpaperWindowApp` 优先复用后端已同步壁纸状态避免重复读盘，透明模式下停用粒子画布。
- **Canvas 与 CSS 渲染优化**：
  - `WallpaperCanvasView` 缓存光晕与粒子离屏 sprite，花瓣改用 `setTransform` + `drawImage` 消除逐帧 `save/restore` 与 CSS 颜色解析；采用 `setTimeout` + `rAF` 约 24fps 低唤醒节拍，暂停或隐藏时将画布宽高归零释放显存。
  - `.cozy-paper-card` 用轻量 64×64 索引色暖可可 PNG 噪点替换 SVG `<feTurbulence>` 滤镜与 `mix-blend-mode: multiply`，并添加 `contain: layout style;`。
  - 移除 `DailyQuoteSticker` 常驻 `backdrop-blur-[2px]`。
- **React 渲染与状态持久化优化**：
  - `journalStore` 增加异步写入串行合并与多项 setter 相等性拦截，`desktopStore` 增加内置壁纸列表比对。
  - `App` 命令式同步壁纸状态，全交互态下跳过 Observer 注册，非全交互态采用增量 `ResizeObserver` diff 与过滤式 `MutationObserver`；懒加载 `SettingsModal`、`PomodoroWidget` 与 `CountdownWidget`。
  - `SettingsModal` 拆为轻量壳组件，有封面的动态壁纸卡片仅在悬停时挂载 `<video>` 解码器。
  - 全部 6 个小组件完成状态隔离与 memo 化：月历网格加入 24 条上限缓存，待办/计划/备忘/倒数日隔离输入与编辑态，番茄钟改为整秒对齐的 `setTimeout` 链并在全屏休眠时暂停热气动画。
- **Rust 后端与 Win32 底层优化**：
  - `Cargo.toml` Release 配置启用 `lto = "thin"`、`codegen-units = 1`、`strip = "symbols"`。
  - 启动阶段缓存 `store.json` 供首次 `load_store` 复用；`load_store`、`save_store`、`list_builtin_wallpapers`、`sync_system_wallpaper` 移至 `spawn_blocking` 并以 `store_io_lock` 串行化写入。
  - 光标穿透线程改为 `Condvar` 休眠（无需动态穿透时 0 唤醒/秒）+ 活跃 40ms / 空闲 100ms 自适应轮询，热路径零分配评估并支持退出信号；`set_click_through` 样式未变时提前返回并降低日志级别；内置壁纸扫描优先读取 `entry.file_type()` 并使用 `sort_by_cached_key`。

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
