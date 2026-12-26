# CozyDesk 研发进度（PROGRESS）

- **当前版本** `0.5.6`，保留基于 `be64198`（0.5.4）的 0.5.5 本地优化。
- **当前阶段** 稳定性和数据保护。已实现退出保存、备份校验与预览、撤销最近导入、退出快照与损坏恢复、单实例锁及跨日刷新。
- **本机验证** 44 项 Rust 常规测试、1 项单独运行的保存基准和 12 项 Edge 回归测试通过。已生成 NSIS 和 MSI 安装包，打包后的程序通过 Windows 正常退出及损坏恢复两项原生测试。详见 [验证报告](TEST_REPORT.md)。
- **后续验证** 使用独立 Windows 会话检查安装与升级、托盘菜单操作、全屏切换、多显示器及 Win+D 下的原生窗口行为。
- **下一阶段** 规划 0.6.0 历史备份、回收站、撤销重做和快捷记录。本次只保留退出快照及导入恢复点各一份。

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
