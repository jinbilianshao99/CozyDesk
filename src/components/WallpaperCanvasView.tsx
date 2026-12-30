import { memo, useEffect, useRef } from "react";
import type { ParticleStyle } from "../lib/wallpaperTypes";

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

interface ParticleSprites {
  snow: HTMLCanvasElement;
  stardust: HTMLCanvasElement;
  petals: HTMLCanvasElement;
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

const TARGET_FRAME_MS = 42; // ~24fps ambient pacing

let cachedOrbSprites: GlowOrb[] | null = null;
let cachedParticleSprites: ParticleSprites | null = null;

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

function getOrbSprites(): GlowOrb[] {
  if (!cachedOrbSprites) {
    cachedOrbSprites = ORB_CONFIGS.map((cfg) => ({
      ...cfg,
      sprite: createOrbSprite(cfg.color),
    }));
  }
  return cachedOrbSprites;
}

function createCircleSprite(
  color: string,
  size: number,
  radius: number,
): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const sctx = sprite.getContext("2d");
  if (sctx) {
    const half = size / 2;
    sctx.fillStyle = color;
    sctx.beginPath();
    sctx.arc(half, half, radius, 0, Math.PI * 2);
    sctx.fill();
  }
  return sprite;
}

function createPetalSprite(): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = 24;
  sprite.height = 16;
  const sctx = sprite.getContext("2d");
  if (sctx) {
    sctx.fillStyle = "#F5D6D3";
    sctx.beginPath();
    sctx.ellipse(12, 8, 10, 6.2, 0, 0, Math.PI * 2);
    sctx.fill();
  }
  return sprite;
}

function getParticleSprites(): ParticleSprites {
  if (!cachedParticleSprites) {
    cachedParticleSprites = {
      snow: createCircleSprite("#FDF6E9", 16, 7),
      stardust: createCircleSprite("#F6D574", 16, 7),
      petals: createPetalSprite(),
    };
  }
  return cachedParticleSprites;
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

    const releaseCanvasBacking = () => {
      if (canvas.width !== 0 || canvas.height !== 0) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    // A wallpaper WebView can start hidden. Keep the visibility listener alive
    // until it becomes visible, without allocating a full-screen backing store.
    if (!particlesEnabled || effectiveFullscreenPaused) {
      releaseCanvasBacking();
      return;
    }

    let active = true;
    let rafId = 0;
    let timeoutId = 0;
    let resizeRafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let backingScale = 0.75;

    const orbs = getOrbSprites();
    const sprites = getParticleSprites();

    // Soft ambient bokeh/snow looks identical at <=0.75x backing resolution (capped at 1440px),
    // cutting pixel fill-rate by ~44% on 1080p and ~86% on 4K displays.
    const resize = () => {
      width = Math.max(1, Math.floor(window.innerWidth));
      height = Math.max(1, Math.floor(window.innerHeight));
      backingScale = Math.max(
        0.5,
        Math.min(0.75, 1440 / Math.max(width, height, 1)),
      );
      const backingWidth = Math.max(1, Math.round(width * backingScale));
      const backingHeight = Math.max(1, Math.round(height * backingScale));
      if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        canvas.width = backingWidth;
        canvas.height = backingHeight;
      }
      ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
    };

    const particles = createParticles(width, height, particleStyle);

    const stopTimers = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
      }
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const drawFrame = (timestamp: number) => {
      rafId = 0;
      if (!active || !shouldRun()) {
        stopTimers();
        releaseCanvasBacking();
        return;
      }

      const frameStart = performance.now();
      ctx.clearRect(0, 0, width, height);

      // 1. Soft breathing warm light orbs via cached offscreen sprites
      const baseDim = Math.max(width, height);
      for (const orb of orbs) {
        const wave = Math.sin(timestamp * orb.speed + orb.phase);
        const pulse = 0.76 + wave * 0.24;
        const size = baseDim * orb.radiusRatio * 2 * pulse;
        const half = size / 2;
        ctx.globalAlpha = 0.8 + wave * 0.2;
        ctx.drawImage(
          orb.sprite,
          width * orb.xRatio - half,
          height * orb.yRatio - half,
          size,
          size,
        );
      }

      // 2. Drifting particles via cached sprites (no per-particle CSS string parsing or save/restore)
      if (particleStyle === "snow") {
        const sprite = sprites.snow;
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

          const d = p.r * 2;
          ctx.globalAlpha = p.alpha;
          ctx.drawImage(sprite, p.x - p.r, p.y - p.r, d, d);
        }
      } else if (particleStyle === "stardust") {
        const sprite = sprites.stardust;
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

          const twinkle = 0.55 + Math.sin(p.phase * 1.8) * 0.45;
          const d = p.r * 2;
          ctx.globalAlpha = p.alpha * twinkle;
          ctx.drawImage(sprite, p.x - p.r, p.y - p.r, d, d);
        }
      } else {
        const sprite = sprites.petals;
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

          const angle = p.phase * 0.9;
          const c = Math.cos(angle) * backingScale;
          const s = Math.sin(angle) * backingScale;
          ctx.setTransform(
            c,
            s,
            -s,
            c,
            p.x * backingScale,
            p.y * backingScale,
          );
          ctx.globalAlpha = p.alpha * 0.95;
          ctx.drawImage(sprite, -p.r, -p.r * 0.62, p.r * 2, p.r * 1.24);
        }
        ctx.setTransform(backingScale, 0, 0, backingScale, 0, 0);
      }

      ctx.globalAlpha = 1;

      const elapsed = performance.now() - frameStart;
      const delay = Math.max(16, TARGET_FRAME_MS - elapsed);
      timeoutId = window.setTimeout(() => {
        timeoutId = 0;
        if (active && shouldRun()) {
          rafId = window.requestAnimationFrame(drawFrame);
        }
      }, delay);
    };

    const handleResize = () => {
      if (resizeRafId) return;
      resizeRafId = window.requestAnimationFrame(() => {
        resizeRafId = 0;
        if (!active || !shouldRun()) return;
        resize();
        for (const p of particles) {
          if (p.x > width + 12) p.x = Math.random() * width;
          if (p.y > height + 12) p.y = Math.random() * height;
        }
      });
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopTimers();
        releaseCanvasBacking();
      } else if (active && !rafId && !timeoutId && shouldRun()) {
        resize();
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    handleVisibilityChange();

    return () => {
      active = false;
      stopTimers();
      if (resizeRafId) {
        window.cancelAnimationFrame(resizeRafId);
      }
      window.removeEventListener("resize", handleResize);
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
