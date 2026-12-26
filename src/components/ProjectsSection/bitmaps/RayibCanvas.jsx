/*
┌─────────────────────────────────────────────────────────────────────────┐
│                           RAYIB CANVAS                                  │
│                                                                         │
│  Product-first 1-bit halftone animation for the RAYIB card ("Drop ₹     │
│  to Launch": investor capital fuels a startup into liftoff).            │
│                                                                         │
│  Palette: Electric Cyan (#67e8f9) + Void (#020d0f) + White accents      │
│  Choreography (5.6s loop):                                              │
│  - Act 1 (0.00–2.25s): Startup rocket idles dim on launchpad while a    │
│                        floating ₹ coin performs a full 360° 3D flip     │
│  - Act 2 (2.25–2.95s): ₹ coin arcs down into the rocket core ("funded") │
│  - Act 3 (2.95–3.65s): Impact burst ticks, rocket lights up bright      │
│                        white/cyan & trembles during ignition rumble     │
│  - Act 4 (3.65–5.20s): Rocket blasts diagonally up-right with halftone  │
│                        exhaust trail particles                          │
│  - Act 5 (5.20–5.60s): Exhaust clears & scene resets cleanly            │
└─────────────────────────────────────────────────────────────────────────┘
*/

import { useEffect, useRef } from "react";
import { useCanvasEngine } from "./useCanvasEngine";
import {
  bakeVectorToHalftone,
  createParticlePool,
  drawBakedDots,
  drawBurstTicks,
  drawDot,
  getGridStep,
  snapToGrid,
} from "./halftoneEngine";
import styles from "./ProjectBitmap.module.css";

// ── COLOR TOKENS (Cyan / Void / White) ─────────────────────────────────────
const COLOR_CYAN = "rgba(103, 232, 249, 0.96)";
const COLOR_CYAN_MID = "rgba(103, 232, 249, 0.45)";
const COLOR_CYAN_DIM = "rgba(103, 232, 249, 0.22)";
const COLOR_WHITE = "#ffffff";

// ── LUCIDE FLAT 2D ROCKET PATHS (24×24 viewBox, angled 45° up-right) ────────
const ROCKET_BODY_PATH =
  "M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z";
const ROCKET_FIN_PATHS = [
  "M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0",
  "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5",
];
const ROCKET_FLAME_PATH =
  "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z";

// ── LUCIDE FLAT 2D INDIAN RUPEE PATHS (24×24 viewBox) ──────────────────────
const RUPEE_PATHS = [
  "M6 3h12",
  "M6 8h12",
  "m6 13 8.5 8",
  "M6 13h3",
  "M9 13c6.667 0 6.667-10 0-10",
];

// ── GRID & TIMING CONSTANTS ────────────────────────────────────────────────
const COIN_GRID = 21; // Odd dimension gives an exact center column for symmetric 360° flip
const ROCKET_GRID = 18;

const LOOP_DURATION = 5.6;
const ACT_COIN_SPIN_END = 2.02; // Completes 360° flip slightly early for a crisp front-face pause
const ACT_COIN_HOLD_END = 2.25;
const ACT_COIN_DROP_END = 2.95; // Contact / ignition moment
const ACT_IGNITION_END = 3.65;
const ACT_LAUNCH_END = 5.2;

const SAFE_TOP = 44; // Keeps artwork clear of [WAYBEYOND TECH] and [INTERNAL / WORK] badges
const STATIC_REDUCED_MOTION_T = 0; // Front-facing ₹ coin beside the parked rocket at alpha = 1

// Buffer values for the 360° coin projection pass (higher number wins on dot overlap)
const CELL_EMPTY = 0;
const CELL_RIM_DIM = 1;
const CELL_RIM = 2;
const CELL_GLYPH_BACK = 3;
const CELL_GLYPH_FRONT = 4;

// ── LAZY SPRITE BAKING ─────────────────────────────────────────────────────
let cachedCoin = null;
let cachedRocket = null;

/**
 * Bakes the hero 21×21 ₹ coin split into outer circular ring and inner ₹ glyph
 * so our 360° Y-axis projection can shade front, back, and metallic rim edge
 * distinctly without muddying the two parallel top bars of ₹.
 */
function getBakedCoin() {
  if (cachedCoin) return cachedCoin;

  const half = (COIN_GRID - 1) / 2;
  const ring = bakeVectorToHalftone({
    cols: COIN_GRID,
    rows: COIN_GRID,
    color: COLOR_CYAN,
    alphaThreshold: 80,
    draw: (ctx) => {
      ctx.strokeStyle = COLOR_CYAN;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.arc(half + 0.5, half + 0.5, half - 1.1, 0, Math.PI * 2);
      ctx.stroke();
    },
  });

  // Scale Lucide's 24×24 rupee paths into the central ~13×13 region with clear padding
  const glyphScale = 0.54;
  const gx = (COIN_GRID - 24 * glyphScale) / 2;
  const gy = (COIN_GRID - 24 * glyphScale) / 2;

  const glyph = bakeVectorToHalftone({
    cols: COIN_GRID,
    rows: COIN_GRID,
    color: COLOR_WHITE,
    alphaThreshold: 75,
    draw: (ctx) => {
      ctx.translate(gx, gy);
      ctx.scale(glyphScale, glyphScale);
      ctx.strokeStyle = COLOR_WHITE;
      ctx.lineWidth = 2.05;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      RUPEE_PATHS.forEach((d) => ctx.stroke(new Path2D(d)));
    },
  });

  cachedCoin = { ring, glyph };

  if (import.meta.env.DEV) {
    console.debug("[RayibCanvas] baked ₹ coin halftone layers", {
      ringDots: ring.dots.length,
      glyphDots: glyph.dots.length,
    });
  }

  return cachedCoin;
}

/**
 * Bakes the flat 2D Lucide Rocket in dim (parked), lit (fueled hull + white fins),
 * and glowing thruster flame variants once per module lifecycle.
 */
function getBakedRocket() {
  if (cachedRocket) return cachedRocket;

  const scale = ROCKET_GRID / 24;
  const strokeGroup = (paths, color, lineWidth = 1.7) =>
    bakeVectorToHalftone({
      cols: ROCKET_GRID,
      rows: ROCKET_GRID,
      color,
      alphaThreshold: 70,
      draw: (ctx) => {
        ctx.scale(scale, scale);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        paths.forEach((d) => ctx.stroke(new Path2D(d)));
      },
    });

  cachedRocket = {
    dimHull: strokeGroup([ROCKET_BODY_PATH, ...ROCKET_FIN_PATHS], COLOR_CYAN_MID, 1.65),
    litBody: strokeGroup([ROCKET_BODY_PATH], COLOR_CYAN, 1.75),
    litFins: strokeGroup(ROCKET_FIN_PATHS, COLOR_WHITE, 1.75),
    flame: strokeGroup([ROCKET_FLAME_PATH], COLOR_WHITE, 1.85),
  };

  if (import.meta.env.DEV) {
    console.debug("[RayibCanvas] baked Rocket halftone layers", {
      dimDots: cachedRocket.dimHull.dots.length,
      litBodyDots: cachedRocket.litBody.dots.length,
      flameDots: cachedRocket.flame.dots.length,
    });
  }

  return cachedRocket;
}

/**
 * Renders the 21×21 ₹ coin rotated around its vertical Y-axis by `angle` radians.
 * Uses a caller-provided reusable Uint8Array so 360° projection adds zero GC pressure.
 */
function renderSpinningCoin(
  ctx,
  bakedCoin,
  buffer,
  centerX,
  centerY,
  step,
  angle,
  scale = 1,
  alpha = 1
) {
  if (!bakedCoin || alpha <= 0) return;

  buffer.fill(CELL_EMPTY);

  const half = (COIN_GRID - 1) / 2;
  const cosA = Math.cos(angle);
  const absCos = Math.abs(cosA);
  const isFront = cosA >= 0;
  const effectiveScaleX = cosA * scale;

  // Stamp metallic edge thickness behind the face when coin tilts past ~20°
  const rimShift = absCos < 0.9 ? (isFront ? -1 : 1) : 0;

  const stampDot = (x, y, cellType) => {
    const col = Math.round(half + (x - half) * effectiveScaleX);
    const row = Math.round(half + (y - half) * scale);
    if (col < 0 || col >= COIN_GRID || row < 0 || row >= COIN_GRID) return;
    const idx = row * COIN_GRID + col;
    if (cellType > buffer[idx]) buffer[idx] = cellType;
  };

  if (absCos < 0.2) {
    // Pure edge-on profile: crisp 2-column vertical metallic edge with specular glint
    const minRow = Math.round(half - half * scale) + 1;
    const maxRow = Math.round(half + half * scale) - 1;
    const midCol = Math.floor(half);
    for (let r = minRow; r <= maxRow; r++) {
      const isSpecular = Math.abs(r - half) <= 2;
      buffer[r * COIN_GRID + midCol] = isSpecular ? CELL_GLYPH_FRONT : CELL_RIM;
      buffer[r * COIN_GRID + midCol + (isFront ? 1 : -1)] = CELL_RIM_DIM;
    }
  } else {
    // Paint trailing metallic rim slice first, then the compressed ring & ₹ glyph
    const ringDots = bakedCoin.ring.dots;
    for (let i = 0; i < ringDots.length; i++) {
      const d = ringDots[i];
      if (rimShift !== 0) {
        const rimCol = Math.round(half + (d.x - half) * effectiveScaleX) + rimShift;
        const rimRow = Math.round(half + (d.y - half) * scale);
        if (rimCol >= 0 && rimCol < COIN_GRID && rimRow >= 0 && rimRow < COIN_GRID) {
          const rIdx = rimRow * COIN_GRID + rimCol;
          if (CELL_RIM_DIM > buffer[rIdx]) buffer[rIdx] = CELL_RIM_DIM;
        }
      }
      stampDot(d.x, d.y, CELL_RIM);
    }

    const glyphDots = bakedCoin.glyph.dots;
    const glyphType = isFront ? CELL_GLYPH_FRONT : CELL_GLYPH_BACK;
    for (let i = 0; i < glyphDots.length; i++) {
      stampDot(glyphDots[i].x, glyphDots[i].y, glyphType);
    }
  }

  const originX = snapToGrid(centerX - half * step, step);
  const originY = snapToGrid(centerY - half * step, step);

  ctx.save();
  ctx.globalAlpha = alpha;

  for (let row = 0; row < COIN_GRID; row++) {
    for (let col = 0; col < COIN_GRID; col++) {
      const cell = buffer[row * COIN_GRID + col];
      if (cell === CELL_EMPTY) continue;

      let color = COLOR_CYAN;
      let radius = step * 0.37;

      if (cell === CELL_RIM_DIM) {
        color = COLOR_CYAN_MID;
        radius = step * 0.31;
      } else if (cell === CELL_GLYPH_BACK) {
        color = COLOR_CYAN;
        radius = step * 0.34;
      } else if (cell === CELL_GLYPH_FRONT) {
        color = COLOR_WHITE;
        radius = step * 0.4;
      }

      drawDot(ctx, originX + col * step, originY + row * step, radius, color);
    }
  }

  ctx.restore();
}

export default function RayibCanvas({ isHovered }) {
  const coinRef = useRef(null);
  const rocketRef = useRef(null);
  const dimsRef = useRef({ width: 0, height: 0 });
  const coinBufferRef = useRef(new Uint8Array(COIN_GRID * COIN_GRID));
  const stateRef = useRef({
    time: 0,
    exhaust: createParticlePool(32),
  });

  // Lazily bake offscreen sprites on client mount (SSR safe)
  useEffect(() => {
    coinRef.current = getBakedCoin();
    rocketRef.current = getBakedRocket();
  }, []);

  // Resets animation to frame 0 (parked rocket + front-facing ₹ coin) and clears exhaust
  const resetSimulation = () => {
    const s = stateRef.current;
    s.time = STATIC_REDUCED_MOTION_T;
    for (let i = 0; i < s.exhaust.length; i++) {
      s.exhaust[i].life = 0;
    }
  };

  // ── SIMULATION UPDATE ────────────────────────────────────────────────────
  const updateSimulation = (delta) => {
    const s = stateRef.current;

    // delta === 0 is useCanvasEngine's resting / prefers-reduced-motion snapshot
    if (delta === 0) {
      resetSimulation();
      return;
    }

    const dt = Math.min(0.05, delta * 0.001) * (isHovered ? 1.35 : 1.0);
    const prevT = s.time;
    s.time = (s.time + dt) % LOOP_DURATION;

    // Clear residual particles cleanly on loop wrap
    if (s.time < prevT) {
      for (let i = 0; i < s.exhaust.length; i++) {
        s.exhaust[i].life = 0;
      }
    }

    // Spawn cyan + white exhaust particles aligned with the rocket nozzle on any aspect ratio
    const { width: w, height: h } = dimsRef.current;
    if (w > 0 && h > 0 && s.time >= ACT_COIN_DROP_END && s.time < ACT_LAUNCH_END - 0.15) {
      const isLiftoff = s.time >= ACT_IGNITION_END;
      const spawnChance = isLiftoff ? 0.85 : 0.45;

      if (Math.random() < spawnChance) {
        const slot = s.exhaust.find((p) => p.life <= 0);
        if (slot) {
          const step = getGridStep(w);
          const centerY = SAFE_TOP + (h - SAFE_TOP) * 0.52;
          const padCenterX = snapToGrid(w * 0.3, step);
          const padCenterY = snapToGrid(centerY + step * 1.8, step);

          const launchP = isLiftoff
            ? Math.min(1, (s.time - ACT_IGNITION_END) / (ACT_LAUNCH_END - ACT_IGNITION_END))
            : 0;
          const travel = Math.max(w, h) * 1.15 * (launchP * launchP * launchP);
          const nozzleOffset = ROCKET_GRID * step * 0.34;
          const nozzleX = padCenterX + travel - nozzleOffset;
          const nozzleY = padCenterY - travel + nozzleOffset;

          slot.x = nozzleX / w + (Math.random() - 0.5) * 0.04;
          slot.y = nozzleY / h + (Math.random() - 0.5) * 0.04;
          slot.vx = -(0.16 + Math.random() * 0.12);
          slot.vy = 0.22 + Math.random() * 0.14;
          slot.life = 1.0;
          slot.size = 0.65 + Math.random() * 0.55;
        }
      }
    }

    // Drift & fade exhaust dots
    for (let i = 0; i < s.exhaust.length; i++) {
      const p = s.exhaust[i];
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.45;
    }
  };

  // ── HALFTONE RENDERER ────────────────────────────────────────────────────
  const renderScene = (ctx, dims) => {
    dimsRef.current = dims;
    const { width: w, height: h } = dims;
    ctx.clearRect(0, 0, w, h);

    const coin = coinRef.current || getBakedCoin();
    const rocket = rocketRef.current || getBakedRocket();
    if (!coin || !rocket) return;

    const s = stateRef.current;
    const t = s.time;
    const step = getGridStep(w);
    const centerY = SAFE_TOP + (h - SAFE_TOP) * 0.52;

    const rocketSize = ROCKET_GRID * step;
    const padCenterX = snapToGrid(w * 0.3, step);
    const padCenterY = snapToGrid(centerY + step * 1.8, step);

    // Smooth reset fade-in during Act 5 so wrapping back to t = 0 is seamless while t = 0 stays full alpha
    const resetFadeIn = t > ACT_LAUNCH_END ? (t - ACT_LAUNCH_END) / (LOOP_DURATION - ACT_LAUNCH_END) : 0;
    const waitingAlpha = t > ACT_LAUNCH_END ? resetFadeIn : 1;

    // ── 1. SUBTLE DOTTED LAUNCHPAD CRADLE (bottom-left) ────────────────────
    const padBottomY = padCenterY + rocketSize * 0.5 + step * 0.6;
    const padColor = t >= ACT_COIN_DROP_END && t < ACT_LAUNCH_END ? COLOR_CYAN_MID : COLOR_CYAN_DIM;
    ctx.save();
    ctx.globalAlpha = waitingAlpha;
    for (let dx = -3; dx <= 2; dx++) {
      drawDot(ctx, padCenterX + dx * step * 2, padBottomY, step * 0.22, padColor);
    }
    ctx.restore();

    // ── 2. HALFTONE EXHAUST PARTICLES (Act 3 & 4) ──────────────────────────
    for (let i = 0; i < s.exhaust.length; i++) {
      const p = s.exhaust[i];
      if (p.life <= 0) continue;
      const gx = snapToGrid(p.x * w, step);
      const gy = snapToGrid(p.y * h, step);
      if (gy < SAFE_TOP - step * 2) continue; // Respect top badge safe zone

      const isHotCore = p.life > 0.55;
      const particleColor = isHotCore
        ? `rgba(255, 255, 255, ${0.82 * p.life})`
        : `rgba(103, 232, 249, ${0.65 * p.life})`;
      drawDot(ctx, gx, gy, step * 0.32 * Math.min(1, p.life * p.size), particleColor);
    }

    // ── 3. STARTUP ROCKET (Parked -> Fueled Rumble -> Diagonal Liftoff) ────
    let rx = padCenterX;
    let ry = padCenterY;
    let rocketAlpha = waitingAlpha;

    const isFueled = t >= ACT_COIN_DROP_END && t <= ACT_LAUNCH_END;
    const isIgniting = t >= ACT_COIN_DROP_END && t < ACT_IGNITION_END;
    const isLaunching = t >= ACT_IGNITION_END && t <= ACT_LAUNCH_END;

    if (isIgniting) {
      // Engine ignition tremble before liftoff
      const vib = Math.sin(t * 72) * step * 0.32;
      rx += vib;
      ry -= Math.abs(vib) * 0.5;
    } else if (isLaunching) {
      // Accelerate cleanly along 45° up-right matching Lucide Rocket orientation
      const launchP = Math.min(1, (t - ACT_IGNITION_END) / (ACT_LAUNCH_END - ACT_IGNITION_END));
      const easeP = launchP * launchP * launchP;
      const travel = Math.max(w, h) * 1.15 * easeP;
      rx = padCenterX + travel;
      ry = padCenterY - travel;
      rocketAlpha = Math.max(0, 1 - Math.max(0, launchP - 0.65) / 0.35);
    }

    const rOriginX = snapToGrid(rx - rocketSize / 2, step);
    const rOriginY = snapToGrid(ry - rocketSize / 2, step);

    if (isFueled) {
      drawBakedDots(ctx, rocket.litBody, rOriginX, rOriginY, step, 0.38, rocketAlpha);
      drawBakedDots(ctx, rocket.litFins, rOriginX, rOriginY, step, 0.38, rocketAlpha);

      // Flickering white thruster flame during ignition & flight
      const flicker = Math.floor(t * 22) % 2 === 0 ? 1 : 0.6;
      drawBakedDots(ctx, rocket.flame, rOriginX, rOriginY, step, 0.39, rocketAlpha * flicker);
    } else {
      drawBakedDots(ctx, rocket.dimHull, rOriginX, rOriginY, step, 0.34, rocketAlpha);
    }

    // ── 4. FLOATING 360° ₹ COIN & DROP INTO ROCKET (Act 1 & Act 2) ────────
    if (t < ACT_COIN_DROP_END || t > ACT_LAUNCH_END) {
      const hoverStartX = snapToGrid(w * 0.65, step);
      const hoverStartY = snapToGrid(centerY - step * 1.2, step);

      let coinX = hoverStartX;
      let coinY = hoverStartY;
      let coinAngle = 0;
      let coinScale = 1;
      let coinAlpha = waitingAlpha;

      if (t > ACT_LAUNCH_END) {
        // Gentle levitation fade-in at the end of the loop
        coinY += Math.sin(t * 4) * step * 0.5;
      } else if (t < ACT_COIN_HOLD_END) {
        // Complete a full 360° flip, then hold face-forward briefly before diving
        const spinP = Math.min(1, t / ACT_COIN_SPIN_END);
        coinAngle = spinP * Math.PI * 2;
        coinY += Math.sin(t * 4.2) * step * 0.55;

        // Soft pulsing floor shadow dots beneath the levitating coin
        const shadowY = hoverStartY + COIN_GRID * step * 0.54;
        const shadowWidth = Math.max(1, Math.round(3 * Math.abs(Math.cos(coinAngle))));
        for (let sx = -shadowWidth; sx <= shadowWidth; sx++) {
          drawDot(ctx, hoverStartX + sx * step * 1.6, shadowY, step * 0.2, COLOR_CYAN_DIM);
        }
      } else {
        // Act 2: Coin glides cleanly from hover position down-left into rocket hull
        const dropP = (t - ACT_COIN_HOLD_END) / (ACT_COIN_DROP_END - ACT_COIN_HOLD_END);
        const easeDrop = dropP < 0.5 ? 2 * dropP * dropP : 1 - Math.pow(-2 * dropP + 2, 2) / 2;

        coinX = hoverStartX + (padCenterX - hoverStartX) * easeDrop;
        coinY = hoverStartY + (padCenterY - hoverStartY) * easeDrop - Math.sin(dropP * Math.PI) * step * 3;
        coinScale = 1 - easeDrop * 0.45;
        coinAngle = easeDrop * Math.PI * 0.35;
        coinAlpha = dropP > 0.78 ? Math.max(0, 1 - (dropP - 0.78) / 0.22) : 1;
      }

      renderSpinningCoin(
        ctx,
        coin,
        coinBufferRef.current,
        coinX,
        coinY,
        step,
        coinAngle,
        coinScale,
        coinAlpha
      );
    }

    // ── 5. IMPACT BURST TICKS ON FUNDING LOCK (t = 2.95s) ──────────────────
    if (t >= ACT_COIN_DROP_END && t < ACT_COIN_DROP_END + 0.65) {
      drawBurstTicks(
        ctx,
        padCenterX,
        padCenterY,
        step,
        (t - ACT_COIN_DROP_END) / 0.65,
        COLOR_WHITE
      );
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
      className={`${styles.canvasContainer} ${styles.bgCyan}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
