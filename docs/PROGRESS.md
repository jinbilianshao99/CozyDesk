# CozyDesk 研发进度（PROGRESS）

- **当前版本** `0.6.0`，基于 `1258887`（0.5.6）继续迭代。
- **当前阶段** 基础体验升级与数据安全中心。已实现每日自动历史备份（保留最近 30 天、外部镜像目录、预览恢复）、30 天回收站（软删除与恢复）、40 步撤销/重做（`Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` 及顶栏按钮）、快速记录弹窗（待办/便签）、6 组可自定义全局快捷键及冲突检测，以及隐私模式（一键隐藏全部组件）。
- **本机验证** 51 项 Rust 单元测试通过（1 项手动基准保持 `ignored`）、19 项 Edge 端到端回归测试通过、纯黑颜色审计 0 匹配、`tsc --noEmit` / `vite build` / `cargo fmt --check` / `cargo clippy --all-targets --locked -- -D warnings` / `cargo build --release --locked` 均通过（0 告警）。
- **后续验证** 在真实 Windows 桌面环境中手动检查全局快捷键注册（尤其是 `Alt+Space` 是否与系统/输入法冲突）、`SHBrowseForFolderW` 外部备份文件夹选择弹窗、托盘菜单隐私隐藏/显示、以及 `Win+D` / 多显示器原生行为。
- **下一阶段** 规划 `0.7.0` 智能效率桌面（截止时间、重复任务、定时提醒、优先级、子任务、本地自然语言快速添加与今日日程）。

## 历史里程碑
- **Phase 1（已完成）**：骨架搭建、Win32 桌面置底、防 `Win + D` 最小化、系统托盘。
- **Phase 2（已完成）**：4 大高保真手账核心组件、手绘 SVG 贴纸、`%APPDATA%\CozyDesk\store.json` 原子持久化。
- **Phase 3（已完成）**：壁纸接管、预设主题、氛围粒子层与全屏暂停、每日语录贴片、`react-rnd` 自由排版。

## Phase 4 历史任务状态（0.4.0）
- [x] `PomodoroWidget`（手绘热可可马克杯 SVG、CSS 热气动画、动态液面、系统通知）
- [x] `CountdownWidget`（撕页手账风多目标倒数日、自动算天、置顶/新增/删除）
- [x] 集成 `tauri-plugin-autostart`（开机自动启动开关）
- [x] 集成 `tauri-plugin-notification`（柔和番茄钟通知）
- [x] 数据一键导出 / 导入（Win32 原生 JSON 备份恢复与安全校验）
- [x] Vite `manualChunks` 分包优化 & `tauri.conf.json` Windows NSIS/WiX 打包配置
- [x] 版本号同步升级至 `0.4.0`（`package.json` / `Cargo.toml` / `tauri.conf.json`）
- [x] TypeScript / Vite / Cargo / Clippy / Test / Release / 空闲资源实测
  - 前端纯黑颜色审计：通过（0 处匹配）
  - `npx tsc --noEmit`：通过（0 错误）
  - `npm run build`：通过（2.64s，无大包告警，主包 `117.26 kB`）
  - `cargo fmt --all -- --check`：通过
  - `cargo check --all-targets --locked`：通过
  - `cargo clippy --all-targets --locked -- -D warnings`：通过（0 告警）
  - `cargo test --locked`：通过（21/21 单元测试通过，0 失败）
  - `cargo build --release --locked`：通过（1m 34s，可执行文件 `11.38 MB`）
  - 空闲资源实测（`npm run tauri dev` 主进程 `cozydesk.exe`）：工作集内存 `37.53 MB`，3.01s 空闲窗口 CPU 增量 `0s`（`0.000%` 系统 CPU，12 核），`store.json` 完整兼容
- [ ] 执行 `npm run tauri build` 生成 `.exe`/`.msi` 安装包（由用户联网执行或按需触发）
