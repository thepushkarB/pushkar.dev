/*
┌─────────────────────────────────────────────────────────────────────────┐
│                           PROHIREY CANVAS                               │
│                                                                         │
│  Product-first 1-bit halftone animation for the Prohirey card           │
│  (Option A — VCard Scan -> Smooth Transition -> Big Circular Tick).     │
│                                                                         │
│  Palette: Prohirey Orange (#ff781f) + Purple (#8b5cf6) + White          │
│           on solid Void (#090608) for crisp background-noise-free dots. │
│  Choreography (5.8s loop, engaged hover/touch trigger):                 │
│  - Act 1 (0.00–0.75s): Candidate VCard / Profile sits cleanly above the │
│                        signature orange-to-purple curved logo swoop     │
│  - Act 2 (0.75–2.20s): Purple-white evaluation beam sweeps top-to-bottom│
│                        illuminating candidate profile rows              │
│  - Act 3 (2.28–3.15s): Mini verified stamp locks onto the card corner   │
│  - Act 4 (3.15–3.57s): Card contracts cleanly & cross-fades to center   │
│  - Act 5 (3.30–5.80s): Hero Purple + White Circular Tick pops above     │
│                        the glowing curved swoop with dual-color sparks  │
└─────────────────────────────────────────────────────────────────────────┘
*/

import { useEffect, useRef } from "react";
import { useCanvasEngine } from "./useCanvasEngine";
import {
  bakeVectorToHalftone,
  drawBakedDots,
  drawBurstTicks,
  drawDot,
  getGridStep,
  snapToGrid,
} from "./halftoneEngine";
import styles from "./ProjectBitmap.module.css";

// ── COLOR TOKENS (Prohirey Brand Orange / Purple / White) ──────────────────
const COLOR_ORANGE = "rgba(255, 120, 31, 0.96)";
const COLOR_ORANGE_MID = "rgba(255, 120, 31, 0.45)";
const COLOR_PURPLE = "rgba(139, 92, 246, 0.96)";
const COLOR_WHITE = "#ffffff";

// ── LUCIDE FLAT 2D VECTOR PATHS (24×24 viewBox) ────────────────────────────
const USER_BODY_PATH = "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2";
const CHECK_PATH = "m9 12 2 2 4-4";
const HERO_CHECK_PATH = "m8.5 12.2 2.5 2.5 4.8-5.1";

// ── TIMING CONSTANTS ───────────────────────────────────────────────────────
const LOOP_DURATION = 5.8;
const ACT_SCAN_START = 0.75;
const ACT_SCAN_END = 2.2;
const ACT_STAMP_START = 2.28;
const ACT_MORPH_START = 3.15;
const MORPH_DURATION = 0.42;

const SAFE_TOP = 44; // Keeps artwork clear of [PROVAANTECH] and [INTERNAL / WORK] badges
const STATIC_REDUCED_MOTION_T = 0; // Crisp VCard + curved swoop pose when paused/reduced

/**
 * Draws a cross-browser rounded rectangle path without relying on ctx.roundRect.
 */
function traceRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Draws the Prohirey brand orange-to-purple curved smile swoop in discrete dots.
 */
function drawBrandSwoop(ctx, cx, y, halfSpan, step, alpha = 1) {
  const count = Math.max(8, Math.round((halfSpan * 2) / (step * 1.45)));
  ctx.save();
  ctx.globalAlpha = alpha;

  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const x = snapToGrid(cx - halfSpan + u * halfSpan * 2, step);
    const sag = Math.sin(u * Math.PI) * step * 2.2;
    const dy = snapToGrid(y + sag, step);

    // Smooth RGB blend across the arc: Orange (#ff781f) -> Purple (#8b5cf6)
    const r = Math.round(255 + (139 - 255) * u);
    const g = Math.round(120 + (92 - 120) * u);
    const b = Math.round(31 + (246 - 31) * u);
    const radiusScale = 0.22 + Math.sin(u * Math.PI) * 0.16;

    drawDot(ctx, x, dy, step * radiusScale, `rgb(${r}, ${g}, ${b})`);
  }

  ctx.restore();
}

// ── LAZY SPRITE BAKING ─────────────────────────────────────────────────────
let cachedSprites = null;

function getBakedSprites() {
  if (cachedSprites) return cachedSprites;

  const bakeIcon = (size, color, drawFn, lineWidth = 2.0) => {
    const scale = size / 24;
    return bakeVectorToHalftone({
      cols: size,
      rows: size,
      color,
      alphaThreshold: 72,
      draw: (ctx) => {
        ctx.scale(scale, scale);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        drawFn(ctx);
      },
    });
  };

  const drawUser = (ctx) => {
    ctx.stroke(new Path2D(USER_BODY_PATH));
    ctx.beginPath();
    ctx.arc(12, 7, 4, 0, Math.PI * 2);
    ctx.stroke();
  };

  const drawCircle = (ctx) => {
    ctx.beginPath();
    ctx.arc(12, 12, 10, 0, Math.PI * 2);
    ctx.stroke();
  };

  const vcardFrame = bakeVectorToHalftone({
    cols: 28,
    rows: 17,
    color: COLOR_ORANGE,
    alphaThreshold: 70,
    draw: (ctx) => {
      ctx.strokeStyle = COLOR_ORANGE;
      ctx.lineWidth = 1.45;
      traceRoundedRect(ctx, 1, 1, 26, 15, 2.5);
      ctx.stroke();
    },
  });

  cachedSprites = {
    vcardFrame,
    userMiniOrange: bakeIcon(10, COLOR_ORANGE, drawUser, 2.2),
    userMiniWhite: bakeIcon(10, COLOR_WHITE, drawUser, 2.2),
    sealSmRingPurple: bakeIcon(13, COLOR_PURPLE, drawCircle, 2.1),
    sealSmCheckWhite: bakeIcon(13, COLOR_WHITE, (ctx) => ctx.stroke(new Path2D(CHECK_PATH)), 2.4),
    circleBigRingPurple: bakeIcon(23, COLOR_PURPLE, drawCircle, 1.7),
    circleBigCheckWhite: bakeIcon(
      23,
      COLOR_WHITE,
      (ctx) => ctx.stroke(new Path2D(HERO_CHECK_PATH)),
      2.25
    ),
  };

  if (import.meta.env.DEV) {
    console.debug("[ProhireyCanvas] baked halftone sprites", {
      vcardDots: cachedSprites.vcardFrame.dots.length,
      bigTickDots:
        cachedSprites.circleBigRingPurple.dots.length +
        cachedSprites.circleBigCheckWhite.dots.length,
    });
  }

  return cachedSprites;
}

/**
 * Draws the hero 23×23 Purple Circular Tick with a snappy ease-out-back pop.
 */
function drawBigCircleTick(ctx, sprites, cx, cy, step, popProgress, alpha) {
  const p = Math.min(1, popProgress);
  const back = 1 - Math.pow(1 - p, 3);
  const scale = p < 1 ? 0.55 + back * 0.52 - Math.max(0, p - 0.7) * 0.23 : 1;

  const ox = snapToGrid(cx - (sprites.circleBigRingPurple.w * step) / 2, step);
  const oy = snapToGrid(cy - (sprites.circleBigRingPurple.h * step) / 2, step);
  const center = { x: cx, y: cy };

  drawBakedDots(ctx, sprites.circleBigRingPurple, ox, oy, step, 0.39, alpha, scale, center);
  drawBakedDots(ctx, sprites.circleBigCheckWhite, ox, oy, step, 0.43, alpha, scale, center);
}

export default function ProhireyCanvas({ isHovered }) {
  const spritesRef = useRef(null);
  const stateRef = useRef({ time: STATIC_REDUCED_MOTION_T });

  // Lazily bake offscreen sprites on client mount (SSR safe)
  useEffect(() => {
    spritesRef.current = getBakedSprites();
  }, []);

  const resetSimulation = () => {
    stateRef.current.time = STATIC_REDUCED_MOTION_T;
  };

  // ── SIMULATION UPDATE ────────────────────────────────────────────────────
  const updateSimulation = (delta) => {
    const s = stateRef.current;

    // delta === 0 renders the calm resting/prefers-reduced-motion pose
    if (delta === 0) {
      resetSimulation();
      return;
    }

    const dt = Math.min(0.05, delta * 0.001) * (isHovered ? 1.25 : 1.0);
    s.time = (s.time + dt) % LOOP_DURATION;
  };

  // ── HALFTONE RENDERER ────────────────────────────────────────────────────
  const renderScene = (ctx, dims) => {
    const { width: w, height: h } = dims;
    ctx.clearRect(0, 0, w, h);

    const sprites = spritesRef.current || getBakedSprites();
    if (!sprites) return;

    const t = stateRef.current.time;
    const step = getGridStep(w);
    const cy = SAFE_TOP + (h - SAFE_TOP) * 0.46;

    const cardW = sprites.vcardFrame.w * step;
    const cardH = sprites.vcardFrame.h * step;
    const cardOx = snapToGrid(w / 2 - cardW / 2, step);
    const cardOy = snapToGrid(cy - cardH / 2 - step * 0.5, step);
    const swoopY = cardOy + cardH + step * 2.2;
    const tickCenterY = swoopY - step * 9;

    if (t < ACT_MORPH_START + MORPH_DURATION) {
      // ── ACTS 1–4: VCard Profile -> Evaluation Scan -> Mini Seal -> Contract ─
      const isMorphing = t >= ACT_MORPH_START;
      const morphP = isMorphing ? (t - ACT_MORPH_START) / MORPH_DURATION : 0;
      const easeM = morphP * morphP * (3 - 2 * morphP);
      const cardScale = 1 - easeM * 0.45;
      const cardAlpha = 1 - easeM;
      const cardCenter = { x: w / 2, y: cardOy + cardH / 2 };

      drawBakedDots(
        ctx,
        sprites.vcardFrame,
        cardOx,
        cardOy,
        step,
        0.35,
        cardAlpha,
        cardScale,
        cardCenter
      );

      const scanP =
        t >= ACT_SCAN_START && t <= ACT_SCAN_END
          ? (t - ACT_SCAN_START) / (ACT_SCAN_END - ACT_SCAN_START)
          : t > ACT_SCAN_END
            ? 1
            : 0;
      const scanY = cardOy + scanP * cardH;

      // Candidate avatar flips crisp white as evaluation scan passes
      const avatarLit = t >= 1.35;
      drawBakedDots(
        ctx,
        avatarLit ? sprites.userMiniWhite : sprites.userMiniOrange,
        cardOx + step * 3,
        cardOy + step * 3.5,
        step,
        0.36,
        cardAlpha,
        cardScale,
        cardCenter
      );

      // Portfolio / credential dot rows illuminate cleanly behind the purple beam
      const lineRows = [4, 7, 10, 12.5];
      for (let rIdx = 0; rIdx < lineRows.length; rIdx++) {
        const ly = snapToGrid(cardOy + lineRows[rIdx] * step, step);
        const passed = t >= ACT_SCAN_START && ly <= scanY;
        const rowColor = passed ? COLOR_WHITE : rIdx % 2 === 0 ? COLOR_PURPLE : COLOR_ORANGE_MID;
        const dotCount = rIdx === 3 ? 6 : 9;

        ctx.save();
        ctx.globalAlpha = cardAlpha;
        for (let k = 0; k < dotCount; k++) {
          const px = cardOx + (15 + k) * step;
          const sx = snapToGrid(cardCenter.x + (px - cardCenter.x) * cardScale, step);
          const sy = snapToGrid(cardCenter.y + (ly - cardCenter.y) * cardScale, step);
          drawDot(ctx, sx, sy, step * 0.28, rowColor);
        }
        ctx.restore();
      }

      // Purple + White evaluation scan beam
      if (t >= ACT_SCAN_START && t <= ACT_SCAN_END) {
        const snappedScanY = snapToGrid(scanY, step);
        for (let x = 1; x < sprites.vcardFrame.w - 1; x++) {
          drawDot(
            ctx,
            cardOx + x * step,
            snappedScanY,
            step * 0.33,
            x % 3 === 0 ? COLOR_WHITE : COLOR_PURPLE
          );
        }
      }

      // Mini corner verified seal stamps briefly before blooming into center hero tick
      if (t >= ACT_STAMP_START) {
        const st = t - ACT_STAMP_START;
        const sx = cardOx + cardW - step * 8;
        const sy = cardOy + cardH - step * 8;

        drawBakedDots(ctx, sprites.sealSmRingPurple, sx, sy, step, 0.4, cardAlpha, cardScale, cardCenter);
        drawBakedDots(ctx, sprites.sealSmCheckWhite, sx, sy, step, 0.42, cardAlpha, cardScale, cardCenter);

        if (st < 0.65 && !isMorphing) {
          drawBurstTicks(
            ctx,
            sx + step * 6.5,
            sy + step * 6.5,
            step * 0.85,
            st / 0.65,
            COLOR_WHITE,
            COLOR_ORANGE
          );
        }
      }

      // Cross-fade into the big circular tick during final frames of the VCard contraction
      if (isMorphing && morphP > 0.35) {
        const tickFade = (morphP - 0.35) / 0.65;
        drawBigCircleTick(ctx, sprites, w / 2, tickCenterY, step, tickFade * 0.8, tickFade);
      }

      drawBrandSwoop(ctx, w / 2, swoopY, step * 13, step, 1);
    } else {
      // ── ACT 5: Hero Big Circular Tick + Glowing Orange-Purple Curved Swoop ─
      const morphEndStart = ACT_MORPH_START + MORPH_DURATION * 0.35;
      const mt = t - morphEndStart;
      const popP = Math.min(1, mt / 0.42);
      const endFade = t > LOOP_DURATION - 0.42 ? Math.max(0, (LOOP_DURATION - t) / 0.42) : 1;

      drawBigCircleTick(ctx, sprites, w / 2, tickCenterY, step, popP, endFade);
      drawBrandSwoop(ctx, w / 2, swoopY, step * 13, step, endFade);

      if (mt < 0.78) {
        drawBurstTicks(ctx, w / 2, tickCenterY, step, mt / 0.78, COLOR_WHITE, COLOR_ORANGE);
      }
    }
  };

  const { containerRef, canvasRef } = useCanvasEngine({
    onUpdate: updateSimulation,
    onRender: renderScene,
    onReset: resetSimulation,
    playMode: "engaged",
    isHovered,
  });

  return (
    <div
      ref={containerRef}
      className={`${styles.canvasContainer} ${styles.bgOrange}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
