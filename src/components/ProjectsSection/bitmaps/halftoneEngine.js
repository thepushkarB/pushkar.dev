/*
┌─────────────────────────────────────────────────────────────────────────┐
│                         HALFTONE ENGINE                                 │
│                                                                         │
│  Shared, zero-dependency 1-bit halftone rendering utility for project   │
│  card canvases (Collaborator now; RAYIB & Catalogue next).              │
│                                                                         │
│  Why this exists:                                                       │
│  - Keeps every card aligned to the same discrete whole-dot aesthetic    │
│    (no clipped partial SVG edges, no duplicated canvas boilerplate).    │
│  - Lets cards turn crisp flat 2D vector icons (e.g. Lucide Path2D)      │
│    into cached dot matrices once, avoiding fragile hand-typed blobs.    │
│  - Provides fixed-size particle pooling to prevent GC spikes in loops.  │
└─────────────────────────────────────────────────────────────────────────┘
*/

/**
 * Returns a responsive halftone grid pitch (in CSS px) based on card width.
 * Narrow mobile cards step down from 5px -> 4px so icons stay crisp and clear
 * of top header badges without awkward stretching.
 */
export function getGridStep(width, { breakpoint = 310, compact = 4, regular = 5 } = {}) {
  return width <= breakpoint ? compact : regular;
}

/**
 * Snaps a floating-point coordinate onto the nearest discrete halftone lattice point.
 */
export function snapToGrid(value, step) {
  return Math.round(value / step) * step;
}

/**
 * Draws a single whole-circle halftone dot.
 */
export function drawDot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Renders a multi-tone ASCII sprite matrix snapped to the halftone grid.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {string[]} sprite - Equal-width row strings where '.' = transparent
 * @param {number} originX - Top-left X coordinate on canvas
 * @param {number} originY - Top-left Y coordinate on canvas
 * @param {number} step - Grid cell pitch in px
 * @param {Record<string, { color: string, radiusScale?: number } | string>} palette
 *   Maps sprite characters to either a color string or `{ color, radiusScale }`.
 * @param {number} [baseScale=0.36] - Default dot radius multiplier relative to `step`
 */
export function drawSprite(ctx, sprite, originX, originY, step, palette, baseScale = 0.36) {
  const baseRadius = step * baseScale;

  for (let row = 0; row < sprite.length; row++) {
    const line = sprite[row];
    for (let col = 0; col < line.length; col++) {
      const token = line[col];
      if (token === ".") continue;

      const entry = palette[token];
      if (!entry) continue;

      const color = typeof entry === "string" ? entry : entry.color;
      const radius =
        typeof entry === "string"
          ? baseRadius
          : step * (entry.radiusScale ?? baseScale);

      drawDot(ctx, originX + col * step, originY + row * step, radius, color);
    }
  }
}

/**
 * Bakes any flat 2D Canvas/Path2D drawing callback into a discrete halftone dot list.
 *
 * How it works:
 * 1. Creates a tiny offscreen canvas (`cols × rows`) once.
 * 2. Executes `draw(offscreenCtx, cols, rows)` using crisp vector strokes/fills.
 * 3. Samples alpha values and stores only visible pixels as `{ x, y, color }`.
 *
 * Guarded for non-DOM environments so importing this module never throws during SSR.
 */
export function bakeVectorToHalftone({
  cols,
  rows,
  draw,
  color,
  alphaThreshold = 70,
}) {
  if (typeof document === "undefined") {
    return { w: cols, h: rows, dots: [] };
  }

  const offscreen = document.createElement("canvas");
  offscreen.width = cols;
  offscreen.height = rows;

  const offCtx = offscreen.getContext("2d");
  if (!offCtx) {
    return { w: cols, h: rows, dots: [] };
  }

  draw(offCtx, cols, rows);

  const pixels = offCtx.getImageData(0, 0, cols, rows).data;
  const dots = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 4;
      const alpha = pixels[idx + 3];
      if (alpha > alphaThreshold) {
        dots.push({
          x,
          y,
          color:
            typeof color === "function"
              ? color(pixels[idx], pixels[idx + 1], pixels[idx + 2], alpha)
              : color || `rgba(${pixels[idx]}, ${pixels[idx + 1]}, ${pixels[idx + 2]}, ${alpha / 255})`,
        });
      }
    }
  }

  return { w: cols, h: rows, dots };
}

/**
 * Draws a pre-baked halftone dot list snapped to `step` with optional opacity and uniform scale.
 */
export function drawBakedDots(
  ctx,
  baked,
  originX,
  originY,
  step,
  dotScale = 0.38,
  alpha = 1,
  scale = 1,
  centerPx = null
) {
  if (!baked || !baked.dots.length || alpha <= 0 || scale <= 0) return;

  const radius = step * dotScale * (scale < 0.8 ? 0.85 : 1);
  const cx = centerPx ? centerPx.x : originX + (baked.w * step) / 2;
  const cy = centerPx ? centerPx.y : originY + (baked.h * step) / 2;

  ctx.save();
  ctx.globalAlpha = alpha;

  for (let i = 0; i < baked.dots.length; i++) {
    const d = baked.dots[i];
    const px = originX + d.x * step;
    const py = originY + d.y * step;
    const sx = scale === 1 ? px : snapToGrid(cx + (px - cx) * scale, step);
    const sy = scale === 1 ? py : snapToGrid(cy + (py - cy) * scale, step);
    drawDot(ctx, sx, sy, radius, d.color);
  }

  ctx.restore();
}

/**
 * Draws flat 2D comic impact burst ticks radiating above and below a center point.
 * Useful for lock, clasp, stamp, or completion moments across project cards.
 */
export function drawBurstTicks(
  ctx,
  cx,
  cy,
  step,
  progress,
  color = "#ffffff",
  secondaryColor = null
) {
  if (progress <= 0 || progress >= 1) return;

  const dist = step * (5 + progress * 7);
  const len = step * (1.2 - progress * 0.7);
  const alpha = (1 - progress) * 0.9;

  // Symmetric top and bottom fan angles for clean 2D balance
  const angles = [
    -Math.PI / 2,
    -Math.PI / 2 - 0.55,
    -Math.PI / 2 + 0.55,
    Math.PI / 2,
    Math.PI / 2 - 0.5,
    Math.PI / 2 + 0.5,
  ];

  ctx.save();
  ctx.globalAlpha = alpha;

  for (let i = 0; i < angles.length; i++) {
    const a = angles[i];
    const tickColor = secondaryColor && i % 2 === 1 ? secondaryColor : color;
    const x1 = cx + Math.cos(a) * dist;
    const y1 = cy + Math.sin(a) * dist * 0.85;
    drawDot(ctx, snapToGrid(x1, step), snapToGrid(y1, step), step * 0.3, tickColor);

    if (progress < 0.65) {
      const x2 = cx + Math.cos(a) * (dist + len);
      const y2 = cy + Math.sin(a) * (dist + len) * 0.85;
      drawDot(ctx, snapToGrid(x2, step), snapToGrid(y2, step), step * 0.22, tickColor);
    }
  }

  ctx.restore();
}

/**
 * Allocates a fixed-size reusable particle pool so animation loops never
 * allocate/discard particle objects every frame (prevents GC stutter).
 */
export function createParticlePool(size) {
  return Array.from({ length: size }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    size: 1,
  }));
}
