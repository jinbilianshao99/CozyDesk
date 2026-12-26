# CozyDesk 研发进度（PROGRESS）

- **当前版本** `0.8.0`，基于 `2db70f9` 的 0.7.0。
- **审查与修复** 修复了短月日期漂移、重复生成下一期、提醒残留与隐私模式下的提醒展示。回收站恢复时检查记录格式和编号冲突。
- **壁纸与个性化** 已实现预设、内置和当前自定义媒体的收藏轮换、可配置昼夜切换、搜索、自动文字配色和桌面宿主跨屏铺满。继续使用版本 1 手账数据结构。
- **验证** 55 项 Rust 常规测试、31 项 Edge 回归和 2 项 Windows 原生场景通过，已生成 NSIS 与 MSI 安装包。详见 [验证报告](TEST_REPORT.md)。
- **后续验证** 实体多屏混合缩放及热插拔、系统通知显示、安装升级和长时间动态壁纸运行。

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
