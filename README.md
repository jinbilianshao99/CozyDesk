# CozyDesk（暖系手账桌面） v0.5.4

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
- **开机自启与数据备份**：集成 `tauri-plugin-autostart` 开机自动启动开关、一键导出/导入 JSON 备份恢复。
- **交互式使用教程与功能引导**：首次安装自动弹出 6 步可视化新手演示（桌面真实区域聚光灯高亮 + 印章/待办/星级/便签微演示 + 实操按钮），内置「功能速查 & 常见问题」（含穿透模式说明：开启穿透后桌面所有选项均无法选中，需在右下角状态栏右键本软件图标选择「关闭穿透模式」才可修改），可随时从顶部状态栏、设置面板或系统托盘再次打开。

## 打包发布（Windows NSIS `.exe` / WiX `.msi`）

已配置 `src-tauri/tauri.conf.json` 的 `bundle` 参数（图标、简体中文安装向导、`currentUser` 安装模式、自动引导 WebView2 Runtime）：

```powershell
# 进入项目目录
cd e:\Code\rust\cozydesk

# 安装依赖（首次）
npm install

# 一键构建 Windows 安装包（.exe + .msi）
npm run tauri build
```

打包产物位于：
- NSIS 安装包：`src-tauri/target/release/bundle/nsis/CozyDesk_0.5.4_x64-setup.exe`
- MSI 安装包：`src-tauri/target/release/bundle/msi/CozyDesk_0.5.4_x64_zh-CN.msi`
- 绿色免安装主程序：`src-tauri/target/release/cozydesk.exe`

**打包注意事项**：
1. 首次运行 `npm run tauri build` 时，Tauri CLI 会自动下载 NSIS 与 WiX 工具链到 `%LOCALAPPDATA%\tauri`（需联网）。
2. 如需单独仅构建 NSIS 安装包，可运行：`npx tauri build --bundles nsis`。
3. 如分发给没有安装 WebView2 的老旧 Windows 10 环境，当前配置的 `downloadBootstrapper` 会在安装时自动联网下载 WebView2 运行时。
4. 开发期 `tauri.conf.json` 中 `csp` 设为 `null` 以便加载 Google Fonts；如需严格离线分发，建议下载 `Fredoka`/`Quicksand` woff2 文件到本地 `public/fonts` 并配置白名单 CSP。
5. 未经代码签名证书签名的安装包首次运行时可能触发 Windows SmartScreen 提示，正式公开发布前建议配置 Authenticode 签名。

## 质量检查命令

```powershell
npx tsc --noEmit
npm run build

cd src-tauri
cargo fmt --all -- --check
cargo check --all-targets --locked
cargo clippy --all-targets --locked -- -D warnings
cargo test --locked
cargo build --release --locked
```
