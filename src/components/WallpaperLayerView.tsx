import { memo, useEffect, useRef, useState } from "react";
import { toAssetUrl } from "../lib/desktopBridge";
import type {
  WallpaperPresetId,
  WallpaperSettings,
} from "../lib/wallpaperTypes";

const PresetIllustration = memo(function PresetIllustration({
  presetId,
}: {
  presetId: WallpaperPresetId;
}) {
  if (presetId === "spring-sakura") {
    return (
      <div
        className="w-full h-full relative overflow-hidden"
        style={{
          background:
            "linear-gradient(150deg, #FDF6E9 0%, #FAE8E5 42%, #F3D9D6 74%, #E8F0E7 100%)",
        }}
      >
        {/* Warm sunlit halo */}
        <div
          className="absolute -top-24 left-1/4 w-[520px] h-[520px] rounded-full opacity-55"
          style={{
            background:
              "radial-gradient(circle, rgba(246,213,116,0.34) 0%, rgba(245,214,211,0.16) 45%, transparent 72%)",
          }}
        />
        {/* Soft rolling hills & sakura silhouettes */}
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          <path
            d="M0 680 Q320 590 660 660 T1320 620 Q1480 600 1600 635 V900 H0 Z"
            fill="#F1E1DA"
            opacity="0.72"
          />
          <path
            d="M0 740 Q280 675 610 735 T1280 705 Q1470 695 1600 735 V900 H0 Z"
            fill="#E3EDE2"
            opacity="0.82"
          />
          <path
            d="M0 800 Q380 745 810 795 T1600 770 V900 H0 Z"
            fill="#D8E5D7"
            opacity="0.7"
          />
          {/* Floating blossom clouds */}
          <circle cx="240" cy="210" r="88" fill="#F5D6D3" opacity="0.34" />
          <circle cx="310" cy="240" r="64" fill="#FDF6E9" opacity="0.48" />
          <circle cx="1310" cy="180" r="110" fill="#F5D6D3" opacity="0.28" />
          <circle cx="1225" cy="220" r="70" fill="#FDF6E9" opacity="0.44" />
        </svg>
      </div>
    );
  }

  if (presetId === "starry-latte") {
    return (
      <div
        className="w-full h-full relative overflow-hidden"
        style={{
          background:
            "linear-gradient(155deg, #6E5748 0%, #876857 38%, #B28974 72%, #D7B4A0 100%)",
        }}
      >
        <div
          className="absolute top-10 left-[22%] w-[440px] h-[440px] rounded-full opacity-45"
          style={{
            background:
              "radial-gradient(circle, rgba(246,213,116,0.32) 0%, rgba(232,152,154,0.12) 48%, transparent 72%)",
          }}
        />
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMax slice"
          className="absolute inset-0 w-full h-full"
          aria-hidden="true"
        >
          {/* Warm crescent moon */}
          <path
            d="M360 150 A62 62 0 1 0 438 228 A48 48 0 1 1 360 150 Z"
            fill="#F6D574"
            opacity="0.72"
          />
          {/* Subtle cream stars */}
          <circle cx="220" cy="190" r="2.5" fill="#FDF6E9" opacity="0.75" />
          <circle cx="510" cy="130" r="2.2" fill="#F6D574" opacity="0.75" />
          <circle cx="720" cy="180" r="2" fill="#FDF6E9" opacity="0.6" />
          <circle cx="1090" cy="140" r="2.6" fill="#F6D574" opacity="0.65" />
          <circle cx="1360" cy="210" r="2.4" fill="#FDF6E9" opacity="0.7" />
          <circle cx="940" cy="260" r="1.8" fill="#FDF6E9" opacity="0.55" />
          {/* Soft cocoa twilight ridges */}
          <path
            d="M0 700 Q340 605 700 675 T1400 635 Q1510 620 1600 650 V900 H0 Z"
            fill="#6C5345"
            opacity="0.65"
          />
          <path
            d="M0 765 Q300 695 660 755 T1360 720 Q1500 710 1600 745 V900 H0 Z"
            fill="#5C4638"
            opacity="0.82"
          />
        </svg>
      </div>
    );
  }

  // Default: "warm-winter" (暖冬奶油粉)
  return (
    <div
      className="w-full h-full relative overflow-hidden"
      style={{
        background:
          "linear-gradient(148deg, #FDF6E9 0%, #F7E8D8 34%, #F3D9D4 68%, #EBCBC4 100%)",
      }}
    >
      <div
        className="absolute -top-28 right-1/4 w-[580px] h-[580px] rounded-full opacity-55"
        style={{
          background:
            "radial-gradient(circle, rgba(253,246,233,0.92) 0%, rgba(246,213,116,0.22) 38%, transparent 72%)",
        }}
      />
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 w-full h-full"
        aria-hidden="true"
      >
        {/* Fluffy winter clouds */}
        <ellipse
          cx="290"
          cy="200"
          rx="140"
          ry="38"
          fill="#FDF6E9"
          opacity="0.52"
        />
        <ellipse
          cx="360"
          cy="178"
          rx="88"
          ry="34"
          fill="#FDF6E9"
          opacity="0.58"
        />
        <ellipse
          cx="1280"
          cy="165"
          rx="150"
          ry="36"
          fill="#FDF6E9"
          opacity="0.46"
        />
        {/* Soft snowy-cream hills */}
        <path
          d="M0 670 Q310 570 670 650 T1360 610 Q1500 595 1600 630 V900 H0 Z"
          fill="#F5E3DC"
          opacity="0.72"
        />
        <path
          d="M0 735 Q330 655 720 730 T1420 695 Q1520 685 1600 715 V900 H0 Z"
          fill="#FDF6E9"
          opacity="0.78"
        />
        <path
          d="M0 810 Q420 740 880 800 T1600 765 V900 H0 Z"
          fill="#F7EBD9"
          opacity="0.88"
        />
      </svg>
    </div>
  );
});

function WallpaperVideo({ src, paused }: { src: string; paused: boolean }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Pair resource acquisition and release so a StrictMode remount restores src.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.src = src;
    return () => {
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [src]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const syncPlayback = () => {
      if (paused || document.hidden) {
        el.pause();
      } else {
        void el.play().catch(() => {
          // Ignore autoplay rejection if media is still buffering.
        });
      }
    };

    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
    };
  }, [paused, src]);

  return (
    <video
      ref={videoRef}
      loop
      muted
      playsInline
      preload="auto"
      className="object-cover w-full h-full pointer-events-none select-none"
    />
  );
}

type LayerDescriptor =
  | { key: string; kind: "transparent" }
  | { key: string; kind: "preset"; presetId: WallpaperPresetId }
  | { key: string; kind: "image"; src: string }
  | { key: string; kind: "video"; src: string };

function resolveLayerDescriptor(wallpaper: WallpaperSettings): LayerDescriptor {
  if (wallpaper.mode === "preset") {
    return {
      key: `preset:${wallpaper.presetId}`,
      kind: "preset",
      presetId: wallpaper.presetId,
    };
  }
  if (
    wallpaper.mode === "builtin" &&
    wallpaper.builtinPath &&
    wallpaper.builtinType
  ) {
    const src = toAssetUrl(wallpaper.builtinPath);
    const key = `builtin:${wallpaper.builtinType}:${wallpaper.builtinPath}`;
    return wallpaper.builtinType === "video"
      ? { key, kind: "video", src }
      : { key, kind: "image", src };
  }
  if (
    wallpaper.mode === "custom" &&
    wallpaper.customPath &&
    wallpaper.customKind
  ) {
    const src = toAssetUrl(wallpaper.customPath);
    const key = `custom:${wallpaper.customKind}:${wallpaper.customPath}`;
    return wallpaper.customKind === "video"
      ? { key, kind: "video", src }
      : { key, kind: "image", src };
  }
  return { key: "transparent", kind: "transparent" };
}

function renderLayerContent(
  descriptor: LayerDescriptor,
  paused: boolean,
): JSX.Element | null {
  switch (descriptor.kind) {
    case "preset":
      return <PresetIllustration presetId={descriptor.presetId} />;
    case "video":
      return <WallpaperVideo src={descriptor.src} paused={paused} />;
    case "image":
      return (
        <img
          src={descriptor.src}
          alt=""
          decoding="async"
          draggable={false}
          className="object-cover w-full h-full pointer-events-none select-none"
        />
      );
    case "transparent":
      return null;
  }
}

export interface WallpaperLayerViewProps {
  wallpaper: WallpaperSettings;
  isFullscreenPaused: boolean;
}

const CROSSFADE_MS = 450;

export const WallpaperLayerView = memo(function WallpaperLayerView({
  wallpaper,
  isFullscreenPaused,
}: WallpaperLayerViewProps) {
  const shouldPauseVideo = wallpaper.pauseOnFullscreen && isFullscreenPaused;
  const descriptor = resolveLayerDescriptor(wallpaper);

  const [transition, setTransition] = useState<{
    active: LayerDescriptor;
    exiting: LayerDescriptor | null;
    entering: boolean;
  }>(() => ({
    active: descriptor,
    exiting: null,
    entering: false,
  }));

  const isKeyChanged = transition.active.key !== descriptor.key;
  const activeDescriptor = descriptor;
  const exitingDescriptor = isKeyChanged
    ? transition.active.kind === "transparent"
      ? null
      : transition.active
    : transition.exiting;
  const isEntering = isKeyChanged || transition.entering;

  const activeDescRef = useRef<LayerDescriptor>(descriptor);
  activeDescRef.current = descriptor;

  useEffect(() => {
    const next = activeDescRef.current;
    setTransition((prev) => {
      if (prev.active.key === next.key) return prev;
      return {
        active: next,
        exiting: prev.active.kind === "transparent" ? null : prev.active,
        entering: true,
      };
    });
  }, [descriptor.key]);

  useEffect(() => {
    if (!transition.entering) return;
    let rafId = window.requestAnimationFrame(() => {
      rafId = window.requestAnimationFrame(() => {
        setTransition((prev) =>
          prev.entering ? { ...prev, entering: false } : prev,
        );
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [transition.active.key, transition.entering]);

  useEffect(() => {
    if (transition.exiting === null) return;
    const timer = window.setTimeout(() => {
      setTransition((prev) =>
        prev.exiting !== null ? { ...prev, exiting: null } : prev,
      );
    }, CROSSFADE_MS);
    return () => window.clearTimeout(timer);
  }, [transition.active.key, transition.exiting]);

  const activeContent = renderLayerContent(activeDescriptor, shouldPauseVideo);
  const isFadingOut =
    exitingDescriptor !== null && exitingDescriptor.key !== activeDescriptor.key;

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      {isFadingOut && (
        <div
          key={exitingDescriptor.key}
          className={`absolute inset-0 w-full h-full transition-opacity duration-[450ms] ease-in-out ${
            isEntering ? "opacity-100" : "opacity-0"
          }`}
        >
          {renderLayerContent(exitingDescriptor, true)}
        </div>
      )}

      {activeContent && (
        <div
          key={activeDescriptor.key}
          className={`absolute inset-0 w-full h-full transition-opacity duration-[450ms] ease-in-out ${
            isEntering ? "opacity-0" : "opacity-100"
          }`}
        >
          {activeContent}
        </div>
      )}

      {/* Optional soft warm cream veil to boost text/card legibility */}
      {wallpaper.mode !== "transparent" && wallpaper.dimOverlay > 0 && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-300"
          style={{
            backgroundColor: `rgba(253, 246, 233, ${wallpaper.dimOverlay})`,
          }}
        />
      )}
    </div>
  );
});
