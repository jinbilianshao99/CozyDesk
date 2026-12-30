import { memo, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  ExternalLink,
  EyeOff,
  Loader2,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { openExternalRepoUrl } from "../lib/desktopBridge";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

const DEFAULT_RELEASES_URL =
  "https://github.com/jinbilianshao99/CozyDesk/releases";

function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "未知大小";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatSpeed(bps: number): string {
  if (!Number.isFinite(bps) || bps <= 0) return "计算中...";
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

function formatPublishedDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function formatCheckedTime(ts: number | null): string | null {
  if (!ts) return null;
  return new Date(ts).toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatSourceLabel(source: string): string {
  if (source === "manifest" || source === "latest.json") {
    return "GitHub Release CDN";
  }
  if (source === "github-api") return "GitHub Releases API";
  if (source === "browser-preview") return "浏览器预览模式";
  return source;
}

export const UpdateSettingsCard = memo(function UpdateSettingsCard() {
  const appVersion = useDesktopStore((state) => state.appVersion);
  const isTauri = useDesktopStore((state) => state.isTauri);
  const updateStatus = useDesktopStore((state) => state.updateStatus);
  const updateInfo = useDesktopStore((state) => state.updateInfo);
  const updateProgress = useDesktopStore((state) => state.updateProgress);
  const downloadedUpdate = useDesktopStore((state) => state.downloadedUpdate);
  const updateError = useDesktopStore((state) => state.updateError);
  const lastUpdateCheckAt = useDesktopStore((state) => state.lastUpdateCheckAt);
  const checkForUpdates = useDesktopStore((state) => state.checkForUpdates);
  const startUpdateDownload = useDesktopStore(
    (state) => state.startUpdateDownload,
  );
  const cancelUpdateDownload = useDesktopStore(
    (state) => state.cancelUpdateDownload,
  );
  const installUpdateNow = useDesktopStore((state) => state.installUpdateNow);
  const dismissUpdateError = useDesktopStore(
    (state) => state.dismissUpdateError,
  );

  const updater = useJournalStore((state) => state.updater);
  const updateUpdaterSettings = useJournalStore(
    (state) => state.updateUpdaterSettings,
  );

  const [mirrorOpen, setMirrorOpen] = useState(
    () => updater.mirrorPrefix.length > 0,
  );
  const [mirrorDraft, setMirrorDraft] = useState(updater.mirrorPrefix);
  const [mirrorHint, setMirrorHint] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    setMirrorDraft(updater.mirrorPrefix);
  }, [updater.mirrorPrefix]);

  const isBusy =
    updateStatus === "checking" ||
    updateStatus === "downloading" ||
    updateStatus === "verifying";

  const isSkipped = Boolean(
    updateInfo?.hasUpdate &&
      updater.skippedVersion === updateInfo.latestVersion,
  );

  const publishedDate = formatPublishedDate(updateInfo?.publishedAt ?? null);
  const checkedTime = formatCheckedTime(lastUpdateCheckAt);

  const handleSaveMirror = () => {
    const trimmed = mirrorDraft.trim();
    if (trimmed && !trimmed.startsWith("https://")) {
      setMirrorHint({
        kind: "err",
        text: "为保证下载安全，镜像前缀必须以 https:// 开头",
      });
      return;
    }
    const normalized = trimmed
      ? trimmed.endsWith("/")
        ? trimmed
        : `${trimmed}/`
      : "";
    updateUpdaterSettings({ mirrorPrefix: normalized });
    setMirrorDraft(normalized);
    setMirrorHint({
      kind: "ok",
      text: normalized
        ? "已保存 HTTPS 加速镜像前缀"
        : "已恢复 GitHub 官方直连",
    });
  };

  const handleClearMirror = () => {
    updateUpdaterSettings({ mirrorPrefix: "" });
    setMirrorDraft("");
    setMirrorHint({ kind: "ok", text: "已恢复 GitHub 官方直连" });
  };

  const handleOpenReleases = () => {
    void openExternalRepoUrl(updateInfo?.releaseUrl || DEFAULT_RELEASES_URL);
  };

  const renderStatusBadge = () => {
    switch (updateStatus) {
      case "checking":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-star/30 border border-cozy-star-stroke/45 text-cozy-cocoa">
            <Loader2 className="w-3 h-3 animate-spin text-cozy-star-stroke" />
            检查中
          </span>
        );
      case "available":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cozy-sakura/75 border border-cozy-peach/65 text-cozy-coral">
            <Sparkles className="w-3 h-3" />
            发现 v{updateInfo?.latestVersion}
          </span>
        );
      case "up-to-date":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-mint border border-cozy-mint-border text-cozy-cocoa">
            <CheckCircle2 className="w-3 h-3 text-cozy-sage" />
            已是最新
          </span>
        );
      case "downloading":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-sky/15 border border-cozy-sky/40 text-cozy-sky">
            <Loader2 className="w-3 h-3 animate-spin" />
            下载中
          </span>
        );
      case "verifying":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-star/30 border border-cozy-star-stroke/45 text-cozy-cocoa">
            <ShieldCheck className="w-3 h-3 text-cozy-star-stroke" />
            SHA-256 校验中
          </span>
        );
      case "ready":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cozy-mint border border-cozy-sage/60 text-cozy-cocoa">
            <Rocket className="w-3 h-3 text-cozy-sage" />
            已就绪
          </span>
        );
      case "error":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-coral/12 border border-cozy-coral/40 text-cozy-coral">
            <AlertCircle className="w-3 h-3" />
            检查异常
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-cozy-paper border border-cozy-border text-cozy-latte">
            GitHub 官方源
          </span>
        );
    }
  };

  const progressPercent =
    updateProgress?.percent != null
      ? Math.max(0, Math.min(100, updateProgress.percent))
      : null;

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
            <CloudDownload className="w-3.5 h-3.5 text-cozy-peach" />
            版本与在线更新
          </h3>
          <span className="text-[10px] font-display font-semibold px-1.5 py-0.5 rounded-full bg-cozy-beige border border-cozy-border text-cozy-cocoa">
            v{appVersion}
          </span>
          {renderStatusBadge()}
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void checkForUpdates()}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/55 border border-cozy-border text-[11px] font-semibold text-cozy-cocoa transition-all active:scale-[0.97] disabled:opacity-55"
        >
          <RefreshCw
            className={`w-3 h-3 text-cozy-peach ${updateStatus === "checking" ? "animate-spin" : ""}`}
          />
          检查更新
        </button>
      </div>

      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2.5">
        {/* Status meta line */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px] text-cozy-latte">
          <span>
            直接通过 GitHub Releases 拉取新版本，无需自建服务器
            {updateInfo?.source ? ` · ${formatSourceLabel(updateInfo.source)}` : ""}
          </span>
          <div className="flex items-center gap-2">
            {checkedTime && <span>上次检查 {checkedTime}</span>}
            <button
              type="button"
              onClick={handleOpenReleases}
              className="inline-flex items-center gap-0.5 text-cozy-sky hover:underline font-medium"
            >
              历史版本
              <ExternalLink className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>

        {/* Error banner */}
        {updateError && (
          <div className="rounded-xl bg-cozy-coral/12 border border-cozy-coral/35 px-2.5 py-2 text-[11px] text-cozy-coral flex items-start justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <p className="leading-snug break-words">{updateError}</p>
              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <button
                  type="button"
                  onClick={handleOpenReleases}
                  className="inline-flex items-center gap-0.5 underline font-semibold"
                >
                  浏览器打开下载页
                  <ExternalLink className="w-2.5 h-2.5" />
                </button>
                <span className="text-cozy-latte">
                  若国内访问较慢，可在下方填入 HTTPS 加速镜像前缀
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissUpdateError}
              aria-label="关闭更新错误提示"
              className="w-5 h-5 rounded-md hover:bg-cozy-coral/15 flex items-center justify-center shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* New version panel */}
        {updateInfo?.hasUpdate && (
          <div className="cozy-pop-enter rounded-xl bg-cozy-paper border border-cozy-peach/55 p-3 space-y-2.5 shadow-journal-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-display text-xs font-semibold text-cozy-cocoa">
                    {updateInfo.releaseTitle}
                  </span>
                  <span className="text-[10px] font-display px-1.5 py-0.5 rounded-full bg-cozy-sakura/60 border border-cozy-peach/45 text-cozy-coral">
                    v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
                  </span>
                  {publishedDate && (
                    <span className="text-[10px] text-cozy-latte">
                      {publishedDate}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-cozy-latte mt-0.5 flex flex-wrap items-center gap-2">
                  <span>
                    安装包：
                    {updateInfo.assetName ?? "未附带自动安装包，请通过浏览器下载"}
                  </span>
                  {updateInfo.assetSize != null && (
                    <span>· {formatBytes(updateInfo.assetSize)}</span>
                  )}
                  {updateInfo.assetSha256 && (
                    <span className="inline-flex items-center gap-0.5 text-cozy-sage font-medium">
                      <ShieldCheck className="w-3 h-3" />
                      SHA-256 校验
                    </span>
                  )}
                </div>
              </div>

              {isSkipped && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cozy-beige border border-cozy-border text-cozy-latte">
                  已忽略提醒
                </span>
              )}
            </div>

            {updateInfo.releaseNotes && (
              <div className="max-h-28 overflow-y-auto rounded-lg bg-cozy-beige/45 border border-cozy-border/75 px-2.5 py-2 text-[11px] text-cozy-cocoa/90 whitespace-pre-wrap leading-relaxed select-text">
                {updateInfo.releaseNotes}
              </div>
            )}

            {/* Download / Verify Progress */}
            {(updateStatus === "downloading" ||
              updateStatus === "verifying") && (
              <div className="space-y-1.5 rounded-lg bg-cozy-beige/55 border border-cozy-border px-2.5 py-2">
                <div className="flex items-center justify-between text-[10px] text-cozy-cocoa">
                  <span className="font-medium">
                    {updateStatus === "verifying"
                      ? "正在校验安装包 SHA-256 完整性..."
                      : `正在下载 ${formatBytes(updateProgress?.downloadedBytes ?? 0)}${
                          updateProgress?.totalBytes
                            ? ` / ${formatBytes(updateProgress.totalBytes)}`
                            : ""
                        }`}
                  </span>
                  <span className="font-display text-cozy-latte">
                    {updateStatus === "verifying"
                      ? "100%"
                      : `${progressPercent != null ? `${Math.round(progressPercent)}%` : "下载中"} · ${formatSpeed(updateProgress?.speedBytesPerSec ?? 0)}`}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-cozy-paper border border-cozy-border/80 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cozy-peach to-cozy-coral transition-[width] duration-150 ease-out"
                    style={{
                      width: `${
                        updateStatus === "verifying"
                          ? 100
                          : progressPercent != null
                            ? progressPercent
                            : 38
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Ready to install confirmation */}
            {updateStatus === "ready" && downloadedUpdate && (
              <div className="rounded-lg bg-cozy-mint border border-cozy-mint-border px-2.5 py-2 text-[11px] text-cozy-cocoa space-y-0.5">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-cozy-sage shrink-0" />
                  <span>
                    {downloadedUpdate.fileName}（{formatBytes(downloadedUpdate.size)}）已下载
                    {downloadedUpdate.verified ? "并通过 SHA-256 校验" : "完成"}
                  </span>
                </div>
                <p className="text-[10px] text-cozy-latte">
                  SHA-256 前缀：{downloadedUpdate.sha256.slice(0, 16)}… · 覆盖升级将自动关闭当前桌面层并保留{" "}
                  <code>%APPDATA%\CozyDesk\store.json</code> 中的全部手账数据。
                </p>
              </div>
            )}

            {/* Update Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {updateStatus === "ready" && downloadedUpdate ? (
                  <button
                    type="button"
                    disabled={!isTauri}
                    onClick={() => void installUpdateNow()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cozy-sage hover:opacity-95 text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-all active:scale-[0.97] disabled:opacity-55"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    立即安装并重启
                  </button>
                ) : updateStatus === "downloading" ||
                  updateStatus === "verifying" ? (
                  <button
                    type="button"
                    onClick={() => void cancelUpdateDownload()}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-coral/12 border border-cozy-coral/40 text-[11px] font-semibold text-cozy-coral transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    取消下载
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!isTauri || !updateInfo.assetUrl}
                    onClick={() => void startUpdateDownload()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-all active:scale-[0.97] disabled:bg-cozy-beige disabled:text-cozy-latte disabled:border disabled:border-cozy-border disabled:shadow-none"
                  >
                    <CloudDownload className="w-3.5 h-3.5" />
                    一键下载更新
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleOpenReleases}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-beige hover:bg-cozy-sakura/55 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
                >
                  <ExternalLink className="w-3 h-3 text-cozy-sky" />
                  浏览器打开下载页
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  updateUpdaterSettings({
                    skippedVersion: isSkipped ? null : updateInfo.latestVersion,
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] text-cozy-latte hover:text-cozy-cocoa hover:bg-cozy-beige/70 transition-colors"
              >
                <EyeOff className="w-3 h-3" />
                {isSkipped ? "恢复此版本提醒" : "忽略此版本"}
              </button>
            </div>
          </div>
        )}

        {/* Up-to-date message */}
        {updateStatus === "up-to-date" && updateInfo && !updateInfo.hasUpdate && (
          <div className="rounded-lg bg-cozy-mint/70 border border-cozy-mint-border px-2.5 py-1.5 text-[11px] text-cozy-cocoa flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-cozy-sage shrink-0" />
              当前 v{updateInfo.currentVersion} 已是 GitHub Releases 最新版本
            </span>
            {publishedDate && (
              <span className="text-[10px] text-cozy-latte shrink-0">
                发布于 {publishedDate}
              </span>
            )}
          </div>
        )}

        {/* Auto-check & Optional Mirror Settings */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-cozy-border/60">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-cozy-cocoa cursor-pointer">
            <input
              type="checkbox"
              checked={updater.autoCheck}
              onChange={(e) =>
                updateUpdaterSettings({ autoCheck: e.target.checked })
              }
              className="accent-[#E8989A]"
            />
            启动时自动静默检查新版本
          </label>

          <button
            type="button"
            onClick={() => setMirrorOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-cozy-latte hover:text-cozy-cocoa transition-colors"
          >
            <span>
              下载加速镜像（可选
              {updater.mirrorPrefix ? " · 已配置" : ""}）
            </span>
            {mirrorOpen ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        </div>

        {mirrorOpen && (
          <div className="cozy-pop-enter rounded-lg bg-cozy-paper/80 border border-cozy-border/80 p-2.5 space-y-1.5">
            <div className="text-[10px] text-cozy-latte leading-relaxed">
              国内网络下载 GitHub 安装包较慢时，可填入任意可信 HTTPS 反代前缀（例如{" "}
              <code className="px-1 rounded bg-cozy-beige text-cozy-cocoa">
                https://gh-proxy.com/
              </code>
              ）。无论是否启用镜像，客户端都会严格校验官方 SHA-256 哈希。
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="url"
                value={mirrorDraft}
                onChange={(e) => {
                  setMirrorDraft(e.target.value);
                  setMirrorHint(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSaveMirror();
                }}
                placeholder="留空则直连 GitHub 官方源，例如 https://gh-proxy.com/"
                className="flex-1 min-w-0 rounded-lg bg-cozy-beige/55 border border-cozy-border px-2.5 py-1 text-[11px] text-cozy-cocoa placeholder:text-cozy-latte/75 focus:outline-none focus:border-cozy-peach select-text"
              />
              <button
                type="button"
                onClick={handleSaveMirror}
                className="px-2.5 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shrink-0 transition-colors"
              >
                保存
              </button>
              {updater.mirrorPrefix && (
                <button
                  type="button"
                  onClick={handleClearMirror}
                  className="px-2 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/50 border border-cozy-border text-[11px] text-cozy-cocoa shrink-0 transition-colors"
                >
                  直连
                </button>
              )}
            </div>
            {mirrorHint && (
              <p
                className={`text-[10px] ${
                  mirrorHint.kind === "ok"
                    ? "text-cozy-sage"
                    : "text-cozy-coral"
                }`}
              >
                {mirrorHint.text}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
});
