import { memo, useEffect, useRef } from "react";
import { useDesktopStore } from "../stores/desktopStore";
import {
  useJournalStore,
  type ParticleStyle,
} from "../stores/journalStore";

interface Particle {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  wobble: number;
}

interface GlowOrb {
  xRatio: number;
  yRatio: number;
  radiusRatio: number;
  color: string;
  phase: number;
  speed: number;
  sprite: HTMLCanvasElement;
}

const ORB_CONFIGS: ReadonlyArray<{
  xRatio: number;
  yRatio: number;
  radiusRatio: number;
  color: string;
  phase: number;
  speed: number;
}> = [
  {
    xRatio: 0.24,
    yRatio: 0.22,
    radiusRatio: 0.26,
    color: "rgba(246, 213, 116, 0.14)",
    phase: 0,
    speed: 0.0005,
  },
  {
    xRatio: 0.72,
    yRatio: 0.18,
    radiusRatio: 0.24,
    color: "rgba(232, 152, 154, 0.13)",
    phase: 2.1,
    speed: 0.00042,
  },
  {
    xRatio: 0.52,
    yRatio: 0.78,
    radiusRatio: 0.28,
    color: "rgba(245, 214, 211, 0.14)",
    phase: 4.2,
    speed: 0.00036,
  },
];

function createOrbSprite(color: string): HTMLCanvasElement {
  const size = 128;
  const half = size / 2;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext("2d");
  if (sctx) {
    const grad = sctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "rgba(253, 246, 233, 0)");
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, size, size);
  }
  return sprite;
}

function createParticles(
  width: number,
  height: number,
  style: ParticleStyle,
): Particle[] {
  const count = style === "stardust" ? 32 : 34;
  return Array.from({ length: count }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r:
      style === "petals"
        ? 3.2 + Math.random() * 2.8
        : style === "snow"
          ? 2 + Math.random() * 3.1
          : 1.5 + Math.random() * 2.4,
    vx:
      style === "petals"
        ? 0.22 + Math.random() * 0.35
        : (Math.random() - 0.5) * 0.28,
    vy:
      style === "stardust"
        ? -0.18 - Math.random() * 0.24
        : 0.28 + Math.random() * 0.42,
    alpha: 0.28 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    wobble: 0.3 + Math.random() * 0.6,
  }));
}

export interface WallpaperCanvasViewProps {
  particlesEnabled: boolean;
  isFullscreenPaused: boolean;
  pauseOnFullscreen: boolean;
  particleStyle: ParticleStyle;
}

export const WallpaperCanvasView = memo(function WallpaperCanvasView({
  particlesEnabled,
  isFullscreenPaused,
  pauseOnFullscreen,
  particleStyle,
}: WallpaperCanvasViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const effectiveFullscreenPaused = pauseOnFullscreen && isFullscreenPaused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const shouldRun = () =>
      particlesEnabled && !effectiveFullscreenPaused && !document.hidden;

    const clearCanvas = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    };

    if (!shouldRun()) {
      clearCanvas();
      return;
    }

    let rafId = 0;
    let lastFrameTime = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    // Pre-render orb radial gradients once to avoid per-frame gradient allocations.
    const orbs: GlowOrb[] = ORB_CONFIGS.map((cfg) => ({
      ...cfg,
      sprite: createOrbSprite(cfg.color),
    }));

    // DPR capped at 1 for soft ambient bokeh/snow: identical look at lower fill-rate.
    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    resize();
    const particles = createParticles(width, height, particleStyle);

    const drawFrame = (timestamp: number) => {
      if (!shouldRun()) {
        clearCanvas();
        rafId = 0;
        return;
      }

      rafId = window.requestAnimationFrame(drawFrame);

      // Throttle to ~24fps to keep CPU/GPU usage minimal on desktop background.
      if (timestamp - lastFrameTime < 41) return;
      lastFrameTime = timestamp;

      ctx.clearRect(0, 0, width, height);

      // 1. Soft breathing warm light orbs via cached offscreen sprites
      const baseDim = Math.max(width, height);
      for (const orb of orbs) {
        const pulse = 0.76 + Math.sin(timestamp * orb.speed + orb.phase) * 0.24;
        const size = baseDim * orb.radiusRatio * 2 * pulse;
        const half = size / 2;
        ctx.globalAlpha = 0.8 + Math.sin(timestamp * orb.speed + orb.phase) * 0.2;
        ctx.drawImage(
          orb.sprite,
          width * orb.xRatio - half,
          height * orb.yRatio - half,
          size,
          size,
        );
      }
      ctx.globalAlpha = 1;

      // 2. Drifting particles
      for (const p of particles) {
        p.phase += 0.03;
        p.x += p.vx + Math.sin(p.phase) * p.wobble * 0.35;
        p.y += p.vy;

        if (p.y > height + 12) {
          p.y = -10;
          p.x = Math.random() * width;
        } else if (p.y < -12) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x > width + 12) p.x = -10;
        if (p.x < -12) p.x = width + 10;

        if (particleStyle === "snow") {
          ctx.fillStyle = `rgba(253, 246, 233, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (particleStyle === "stardust") {
          const twinkle = 0.55 + Math.sin(p.phase * 1.8) * 0.45;
          ctx.fillStyle = `rgba(246, 213, 116, ${p.alpha * twinkle})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase * 0.9);
          ctx.fillStyle = `rgba(245, 214, 211, ${p.alpha * 0.95})`;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.r, p.r * 0.62, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        clearCanvas();
      } else if (!rafId && shouldRun()) {
        lastFrameTime = 0;
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    rafId = window.requestAnimationFrame(drawFrame);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [particlesEnabled, effectiveFullscreenPaused, particleStyle]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[1] w-full h-full pointer-events-none select-none"
      aria-hidden="true"
    />
  );
});

export const WallpaperCanvas = memo(function WallpaperCanvas() {
  const particlesEnabled = useDesktopStore((state) => state.particlesEnabled);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const pauseOnFullscreen = useJournalStore(
    (state) => state.wallpaper.pauseOnFullscreen,
  );
  const particleStyle = useJournalStore(
    (state) => state.wallpaper.particleStyle,
  );

  return (
    <WallpaperCanvasView
      particlesEnabled={particlesEnabled}
      isFullscreenPaused={isFullscreenPaused}
      pauseOnFullscreen={pauseOnFullscreen}
      particleStyle={particleStyle}
    />
  );
});
