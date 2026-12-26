# CozyDesk 研发进度（PROGRESS）

- **当前版本** `0.7.0`，基于 `c1c49ac`（0.6.0）继续迭代。
- **当前阶段** 智能效率桌面。已实现本地自然语言待办解析（日期/时间/提醒/重复/优先级/`#分类`实时预览）、智能待办全面升级（截止时间、定时提醒、重复任务自动生成下一期、紧急/重要/普通优先级、自定义分类筛选、子任务、逾期提示与一键/自动顺延、已完成记录、短清单拖拽排序）、低耗事件驱动定时提醒（系统通知 + 暖纸风应用内提醒条）与默认收纳的可选「今日日程」时间轴组件（`ScheduleWidget`）。
- **本机验证** 52 项 Rust 单元测试通过（1 项手动基准保持 `ignored`）、23 项 Edge 端到端回归测试通过、纯黑颜色审计 0 匹配、`tsc --noEmit` / `vite build` / `cargo fmt --check` / `cargo clippy --all-targets --locked -- -D warnings` / `cargo build --release --locked` 均通过（0 告警）。
- **后续验证** 在真实 Windows 桌面环境中手动抽检定时提醒的原生系统通知弹窗、短清单拖拽手感及「今日日程」组件在不同分辨率下的自由排版体验。
- **下一阶段** 规划 `0.8.0` 壁纸与个性化（壁纸自动轮换、昼夜自动切换、壁纸资源管理器增强、根据壁纸自动匹配文字颜色与多显示器适配）。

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
