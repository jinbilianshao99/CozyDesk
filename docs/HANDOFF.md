# CozyDesk 1.0.0 交接

本轮在 Windows x64 验证了前端、Rust、原生启动与恢复，构建了 NSIS 和 MSI 包。测试结果、校验值与限制见 [测试报告](TEST_REPORT.md)。没有改变应用标识、手账版本或引入新依赖。

- 关爱提醒的时段计算在 `src/lib/care.ts`，调度在 `src/lib/useCareReminders.ts`，配置入口为 `src/components/CarePanel.tsx`。下一次提示仅保留在桌面状态，提醒偏好及暂停截止时间写入本地手账。
- 番茄钟以 `journalStore.ts` 中的截止时间或暂停余量为准，由 `useFocusTimer.ts` 驱动。查看统计时注意只有 1.0.0 之后完整结束的专注有日期。
- 备份涉及 `src-tauri/src/backup.rs`、`commands.rs`、`storage.rs` 与设置面板。手动备份会更新当天的恢复点。变更本机设置保留规则时需同时检查前后端。

在仓库根目录先运行 `git status -sb`，再运行 `npm ci`、`npm run build`、`node --test tests/desktop.test.mjs`。Rust 命令在 `src-tauri` 运行。根目录执行 `npm run tauri build -- --ci` 后可运行 `./tests/windows-smoke.ps1` 检查实际程序。下一阶段见 [路线](ROADMAP.md)。
