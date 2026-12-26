# CozyDesk 架构决策记录（DECISIONS）

## 1.0.0 关爱提醒、专注计时与备份

- 关爱提醒由用户自选。复用桌面端现有全屏事件和通知通道，不申请键鼠监控权限。区间按本地日期计算，跨夜以开始日为准。三个提醒共用一个定时器，下一次唤醒取最近截止点、卡片消失时间或窗口边界。超过预定唤醒时间两分钟时重新计时。暂停截止时间落盘，普通提醒的时间表只在当前进程有效。
- 番茄钟只在操作和阶段结束时更新手账。全局监听截止时间，卡片只负责渲染和操作。完成时清除截止时间，避免重复记账。不保存逐条专注活动日志，按本地结束日期累计分钟，保留最近 365 个有记录的日期。
- 延用版本 1 的 JSON 格式，新字段可缺省。恢复不继承外来计时、提醒偏好、热键或外部路径。主写入失败仍阻止正常退出，备份失败单独警示。当天已有恢复点时不自动反复覆盖，通过手动重试更新快照及镜像。

## 0.9.0 本地搜索与周览

- 搜索和周览共用按需加载的窗口，只在打开时读取六类数据。搜索词和索引不落盘，筛选结果每页最多 40 条。文本采用 NFKC 规范化后转小写，空白分词并要求每个词都出现。避免把用户输入当作正则表达式。
- 周一作为周首，日期按本地日历推进。已完成待办按完成时间归档。没有完成时间的旧记录可按截止日查看，但不推测完成时间。未完成事项按截止日期归档。周报只摘录选定整周的待办与日程，用户确认复制后才调用剪贴板。
- 改期操作沿用原有的撤销和保存流程。原始周几和每月几号在移动之前记录，批量顺延也使用同一逻辑。没有新增数据文件或依赖。
- 快捷键仅在应用内生效。进入隐私、穿透、设置、引导、速记或退出流程时关闭搜索窗口，避免遮挡和泄露记录。

## 0.8.0 壁纸与个性化

- 自动切换只在主窗口调度。收藏和昼夜计划使用资源编号，在当前机器的图库中查找实际路径。「自定义」代表当前导入的媒体。使用一次性定时器，在唤醒、恢复可见性和焦点改变后重新计算。自动切换不调用 Windows 系统壁纸设置。
- 亮度采样仅在启用时执行。预设使用已知色调，图片使用 16 × 16 采样，视频优先取同名封面，否则加载首帧后释放。采样失败保留手动颜色。配色结果不写回字体配置。
- 沿用现有壁纸窗口与桌面宿主，跨屏模式按宿主矩形布局。未新增原生窗口或依赖。支持范围取决于宿主覆盖的物理屏幕。
- 重复任务保留原始月日和是否已生成下期的标记。同时到期的提醒通过一次列表更新登记，按批合并系统通知。回收站保留原条目，若其编号已被使用则以新编号恢复。
- 继续采用版本 1 JSON 数据结构。新字段可选，旧版本回写时可能会忽略新设置。

## 0.7.0 智能待办、本地自然语言解析、定时提醒与今日日程

- **纯本地规则解析（零外部依赖与离线优先）**：在 `src/lib/smartTodoParser.ts` 实现确定性中文/ISO 规则解析器，支持相对日期（今天/明天/后天/下周X）、中文与数字时间（下午3点半、晚上八点15、15:00）、重复周期（每天/工作日/每周X/每月）、优先级与 `#分类`；不接入任何付费或在线 AI 接口，并在输入框下方提供实时解析预览。
- **兼容虚拟化长清单的任务详情抽屉**：待办行继续保持 `34px` 固定单行高度以维持 2000+ 条目下的滚动虚拟化性能；编辑截止时间、重复、优先级与子任务通过卡片内轻量化详情浮层完成，拖拽排序仅在短清单未完成项上启用。
- **事件驱动的定时提醒调度**：`useTodoReminders` 仅在存在未完成且开启提醒的任务时计算距最近一次提醒的延时（上限 60s 兼容休眠唤醒），无提醒时 0 唤醒；通过 `lastRemindedKey` 去重避免重复打扰。
- **可选组件与版本 1 兼容**：`ScheduleWidget`（今日日程）默认隐藏收纳于设置面板；所有新增字段（待办扩展属性、`todoSettings`、`scheduleItems`）在 `store.json` 中均为可选字段，Rust `backup::validate` 与前端规范化层完全兼容 v0.4–v0.6 旧备份。

## 0.6.0 数据安全中心、撤销重做、全局快捷键与隐私模式

- **每日历史备份与外部镜像**：在 `%APPDATA%\CozyDesk\history\` 下按本地日期保存 `store-YYYY-MM-DD.json`（保留最近 30 份），仅在当天首次保存或用户手动「立即备份」时写入；恢复旧备份前先以非强制模式为当前手账补录当日历史快照（不覆盖已有当日快照），且前后端双层保留本机 `backupConfig`/`shortcuts`（导出时置空 `customDir`，镜像仅接受绝对路径），避免外部备份劫持写入目录或覆盖当日快照。读取历史备份前通过 `parse_history_file_date` 严格校验文件名格式，杜绝路径穿越。
- **向后兼容的软删除回收站**：在版本 1 `store.json` 中以可选字段 `trash`、`shortcuts`、`backupConfig` 扩展数据结构，不破坏旧版备份兼容性。删除待办/便签/计划/倒数日时先进入回收站，启动及规范化时自动清理超过 30 天的条目。
- **有界撤销/重做栈**：前端内存维护 40 步 `undoStack` / `redoStack`，对同一便签编辑（`memo:<id>`）与组件布局拖动（`layout:<id>`）做 1200ms 合并以防单次操作塞满历史；仅在焦点不在原生输入框/文本域/可编辑元素时响应全局 `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y`，不干扰系统文本编辑撤销。
- **全局快捷键冲突处理**：选用 `tauri-plugin-global-shortcut` v2.4；配置变更时先做内部重复与语法校验，再逐项向系统注册。某组热键（如 `Alt+Space`）若已被系统或输入法占用，仅记录冲突列表返回给前端展示，不阻断其余热键注册。
- **隐私隐藏状态**：在 Rust `DesktopModeState` 中新增 `widgets_hidden`，由系统托盘、`Ctrl+Alt+H` 与顶栏按钮共用同一状态源，隐藏时卸载桌面卡片并仅展示右上角最小化「显示手账组件」按钮，确保投屏或共享桌面时可快速隐藏个人信息且不会迷路。

## 0.5.6 保存、恢复与跨天

- 保持版本 1 的 JSON 结构。外部备份应具有早期版本已有的待办、计划、便签、当前便签编号和月历集合。检查各集合的记录及唯一编号，兼容没有新手引导或字体配置的旧备份。外观设置沿用前端规范化。预览不落盘，用户确认后在存储互斥锁内保留原数据再替换。
- 每个数据目录使用独立 `instance.lock`，通过标准库文件锁控制进程互斥。进程消失后由操作系统释放，不依赖删除锁文件。在新旧版本同时运行的情况下，无法约束未实现该锁的旧版。
- 托盘和主窗口共用退出流程。主窗口先注册退出通知再读取手账。收到退出请求后暂停交互，等待活动导入和所有未完成写入。写入失败时由用户决定下一步。正常退出时尝试刷新最近一次有效快照，次要快照故障会记录日志。每类恢复点各保留 1 份，避免每次编辑重复写盘。
- 月历、语录和倒数日订阅同一个本地日期。按下一个本地午夜计算延时，兼容 23 或 25 小时的自然日。通过页面可见性、焦点及页面恢复事件补偿长时间休眠。

## 0.5.5 性能与数据保护补充

- 继续使用版本 1 的 JSON 结构和 10 MiB 上限。桌面保存与导出采用紧凑 JSON，避免重复写入缩进。临时文件从固定名称改为同目录独占创建，重命名前关闭文件。仅当文件缺失或已成功隔离损坏数据时才创建默认手账。此处更新 ADR-005 的相关实现细节。
- 等待已保存布局后再加载月历，避免隐藏组件提前请求农历库。保留显示月历时的完整节假日功能。默认显示月历时脚本略增，数据见 [审查报告](TEST_REPORT.md)。
- 待办沿用信纸的 34 px 固定行高。单标签超过 100 项时以视口加上下各 6 行确定渲染范围，避免为整份清单创建动画节点。两项阈值是兼顾小清单体验与长清单滚动的初始取值。今后引入多行待办时需同步调整可见范围计算。
- 增加仅用于测试的 `playwright-core`，复用本机 Edge 或 Chrome。自动化不安装浏览器，不修改系统壁纸或用户数据。

## ADR-001：采用 `GWLP_HWNDPARENT` + 窗口子类化实现桌面置底与 `Win + D` 保活
- **背景**：Windows 桌面组件常见方案有两种：（A）`SetParent` 嵌入 `WorkerW` 壁纸层（位于桌面图标下方）；（B）将桌面壳层窗口（`Progman` 或承载 `SHELLDLL_DefView` 的 `WorkerW`）设置为 top-level window 的 owner（`GWLP_HWNDPARENT`），并拦截 `WM_WINDOWPOSCHANGING` 维持 `HWND_BOTTOM`、拦截 `SC_MINIMIZE` 防止被最小化。
- **决策**：采用方案 B。
- **原因**：
  1. CozyDesk 的核心要求是按 `Win + D` 返回桌面后卡片依然**可见且可点击交互**；若 `SetParent` 到跨进程 `WorkerW` 下，WebView2 子窗口通常被桌面图标层拦截鼠标输入且易出现焦点/渲染异常。
  2. `GWLP_HWNDPARENT` 仅建立窗口所有权而非父子裁剪，既让窗口跟随桌面层不被 `Win + D` 收起，又完整保留 Chromium WebView2 的透明渲染、点击与键盘输入能力。
- **风险与缓解**：部分 Explorer 重启或分辨率切换场景可能改变工作区或桌面窗口句柄；因此提供 `WM_DISPLAYCHANGE` / `WM_SETTINGCHANGE(SPI_SETWORKAREA)` 自动重定位，以及托盘菜单“重新贴合桌面底层”入口。

## ADR-002：切换 `WS_EX_TRANSPARENT` 时谨慎处理 `WS_EX_LAYERED`
- **背景**：WebView2 在 Tauri v2 透明窗口下通常依赖 DirectComposition (`WS_EX_NOREDIRECTIONBITMAP`)。盲目叠加 `WS_EX_LAYERED` 可能导致透明区域发黑或渲染异常。
- **决策**：在 `compute_click_through_ex_style` 中，仅在 `WS_EX_NOREDIRECTIONBITMAP` 未置位时补加 `WS_EX_LAYERED`，启用/关闭穿透仅切换 `WS_EX_TRANSPARENT` 位。
- **风险与缓解**：如在特定 Windows 10/11 驱动环境下穿透点击未生效，可在 Phase 2 结合 `SetWindowRgn` 或 `WM_NCHITTEST` 进行补充验证。

## ADR-003：前端技术栈与样式版本锁定
- **决策**：采用 React 18.3.1 + TailwindCSS 3.4.19 + Framer Motion 11.18.2 + Zustand 5.1.1 + `lunar-javascript` 1.7.9 + Vite 6.4.6。
- **原因**：满足用户指定 React 18 与 Tailwind 配置要求；Tailwind v3 对显式 `tailwind.config.ts` token 映射最直观稳定；Framer Motion 11 对 React 18 兼容性成熟。

## ADR-004：Phase 1 CSP 配置设为 `null`
- **决策**：`tauri.conf.json` 中暂时设置 `"csp": null` 以便开发期顺利加载 Google Fonts（`Fredoka`/`Quicksand`）与内联 SVG 纸张噪点。
- **后续计划**：在发布前（Phase 3/打包阶段）改为显式白名单 CSP 或将字体文件内置离线打包，消除外部 CDN 依赖。

## ADR-005：本地 JSON 原子持久化（`%APPDATA%\CozyDesk\store.json`）
- **背景**：Phase 2 需要可靠地保存月历打卡、计划进度、待办与多张备忘录，并在重启后完整恢复。
- **决策**：在 Rust 层 `src-tauri/src/storage.rs` 中直接读写 `%APPDATA%\CozyDesk\store.json`（`APPDATA` 缺失时回退至 Tauri `app_data_dir()`），使用 `store.json.tmp` 写入后再 `rename` 的原子替换策略，并限制单文件最大 10 MiB；遇到损坏 JSON 自动重命名为 `.corrupt.<timestamp>.bak` 备份后恢复空状态。
- **前端配合**：Zustand store 在状态变更后做 500ms 防抖保存，并在便签 `onBlur` 与 `beforeunload` 时立即 `flushSave()`，减少频繁磁盘 I/O 且避免关闭瞬间丢数据。
- **替代方案**：SQLite 对于当前轻量个人手账数据规模较重，JSON 更便于用户备份、查看与迁移；如后续数据量增大可无痛升级。

## ADR-006：壁纸导入隔离、全屏自动暂停与 `react-rnd` 排版存储
- **背景**：Phase 3 引入本地图片/视频壁纸、全屏节能暂停、系统静态壁纸同步及自由拖拽排版。
- **决策**：
  1. 启用 Tauri v2 `protocol-asset` 并将 `assetProtocol.scope` 严格限定为 `["$APPDATA/CozyDesk/wallpapers/**"]`。通过 Win32 `GetOpenFileNameW` 导入的媒体先校验扩展名与大小，再以安全文件名复制进托管目录；`sync_system_wallpaper` 仅允许同步该托管目录内的文件（`canonicalize` 前缀校验），并自动剥离 `\\?\` 前缀后调用 `SystemParametersInfoW(SPI_SETDESKWALLPAPER)`。
  2. 新增独立后台线程每 1500ms 检测 `GetForegroundWindow()` 是否覆盖所属显示器（排除自身窗口与 `Progman`/`WorkerW`/`Shell_TrayWnd` 等壳层窗口），状态变更时推送 `"fullscreen-state-changed"` 事件，前端同步暂停 Canvas `requestAnimationFrame` 与循环视频播放。
  3. 使用 `react-rnd` 实现 16px 网格吸附的自由拖拽与缩放，拖拽把手限定在编辑态顶栏 `.cozy-rnd-drag-handle` 以免干扰卡片内文字编辑与星级点击；`(x, y, w, h, opacity, visible)` 写入同一份 `store.json` 并与 Phase 2 旧数据完全向后兼容。

## ADR-007：开机自启、柔和系统通知、备份恢复与分包打包
- **插件选型**：
  - 引入 `tauri-plugin-autostart = "2.7"`，通过受控 Rust command（`get_autostart_enabled` / `set_autostart_enabled`）暴露给设置面板。
  - 引入 `tauri-plugin-notification = "2.8"`，用于番茄钟专注/休息结束时弹出柔和系统通知。
- **备份导入安全策略**：用户通过 `GetOpenFileNameW` 选择的 JSON 备份由 `load_backup_from_path` 严格校验（文件存在、≤10 MiB、合法 JSON 对象），**不会修改或删除用户源文件**；校验通过后再原子写入 `%APPDATA%\CozyDesk\store.json` 并通知前端经 `normalizeLoadedData` 刷新。
- **性能优化**：
  - Vite `manualChunks` 将 `react`/`react-dom`/`react-rnd`/`zustand`、`framer-motion`、`lunar-javascript` 拆分为独立 vendor chunk，消除单文件超 500kB 告警。
  - `PomodoroWidget` 仅在运行态挂载 CSS 热气动画与 `250ms` 计时器；`CountdownWidget` 无后台定时器；`WallpaperCanvas` 在关闭或全屏时完全停止 `requestAnimationFrame`。

## ADR-008：Tauri v2 双窗口分离架构与 `WorkerW` / `Progman` 图标下层渲染
- **背景**：单窗口方案中，`main` 通过 `GWLP_HWNDPARENT` 贴附在桌面壳层之上并维持 `HWND_BOTTOM`，但仍位于 `SHELLDLL_DefView`（桌面图标层）上方；非「原生透明」模式下渲染的静态图片/动态视频壁纸会直接遮挡桌面图标，仅靠 `WS_EX_TRANSPARENT` 无法解决视觉遮挡。
- **决策**：
  1. 拆分为两个 Tauri 窗口：`wallpaper`（`index.html?window=wallpaper`，`transparent: false`，`visible: false`，`focus: false`，`skipTaskbar: true`）专职渲染 `WallpaperLayerView` 与 `WallpaperCanvasView`；`main` 始终保持 `transparent: true`，仅渲染手账卡片、顶部栏、每日语录贴片与设置面板。
  2. `src-tauri/src/win_desktop.rs` 新增 `attach_to_workerw`，向 `Progman` 发送 `0x052C` 并同时兼容 **Windows 10 / Win11 ≤23H2**（经典兄弟 `WorkerW`）与 **Windows 11 24H2+**（`Raised Desktop`：`Progman` 子窗口 + `WS_EX_LAYERED` + `SetWindowPos` 插在 `SHELLDLL_DefView` 正下方），将 `wallpaper` 嵌入桌面图标下方。启动与「重新贴合桌面底层」时均严格先挂载 `wallpaper`、再贴合 `main`。
  3. 同步机制：通过 `sync_wallpaper_state` → `emit_to("wallpaper", "wallpaper-changed", ...)` 实时推送壁纸配置；`wallpaper` 启动时读取 `get_wallpaper_state` / `load_store` 恢复上次配置；切换至 `"transparent"` 模式时隐藏 `wallpaper` 窗口并 `InvalidateRect` 刷新原生壁纸。
  4. 智能鼠标穿透：在 `main` 窗口锁定且未打开设置面板时，前端采集 `[data-cozy-interactive="true"]` 交互区域矩形上报给 Rust；Windows 后台线程轮询光标位置并仅在跨越边界时通过 `run_on_main_thread` 动态切换 `WS_EX_TRANSPARENT`，使空白透明区域可直接点击底层桌面图标，同时卡片区域保持完整交互。
  5. 若环境未生成 `WorkerW`（例如关闭了系统窗口动画），自动回退至单窗口并在开启穿透时隐藏兜底壁纸层。
