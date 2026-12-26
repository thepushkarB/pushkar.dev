/*
┌─────────────────────────────────────────────────────────────────────────┐
│                        COLLABORATOR CANVAS                              │
│                                                                         │
│  Product-first 1-bit halftone animation for the Collaborator card.      │
│  Communicates "car service + smooth staff/customer handoff" at a glance │
│                                                                         │
│  Palette: Crimson Red (#ff4d5a) + Void Black (#0d0405) + White accents  │
│  Choreography (5.2s loop):                                              │
│  - Act 1 (0.00–0.90s): Boxy sedan enters & idles with engine rumble     │
│  - Act 2 (0.90–2.45s): Sedan accelerates off right with white dust      │
│  - Act 3 (2.35–5.20s): Flat 2D Lucide handshake slides in, shakes twice │
│                        with comic white burst ticks, and gently fades   │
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
  drawSprite,
  getGridStep,
  snapToGrid,
} from "./halftoneEngine";
import styles from "./ProjectBitmap.module.css";

// ── COLOR TOKENS (Red / Black / White) ─────────────────────────────────────
const COLOR_RED = "rgba(255, 77, 90, 0.96)";
const COLOR_RED_MID = "rgba(255, 77, 90, 0.42)";
const COLOR_RED_DIM = "rgba(255, 77, 90, 0.22)";
const COLOR_WHITE = "#ffffff";
const COLOR_VOID = "#0d0405";

// ── SEDAN SPRITE (26×10 multi-tone matrix, alternating wheel-spoke glint) ──
const CAR_FRAME_A = [
  "......2222222222..........",
  ".....221111121112.........",
  "....22111111211112........",
  "..2222222222222222222.....",
  ".222222222222222222223....",
  ".222222222222222222222....",
  ".229999222222222999922....",
  "...9229.........9229......",
  "...9239.........9239......",
  "....99...........99.......",
];

const CAR_FRAME_B = [
  "......2222222222..........",
  ".....221111121112.........",
  "....22111111211112........",
  "..2222222222222222222.....",
  ".222222222222222222223....",
  ".222222222222222222222....",
  ".229999222222222999922....",
  "...9329.........9329......",
  "...9229.........9229......",
  "....99...........99.......",
];

const CAR_PALETTE = {
  1: COLOR_RED_MID,
  2: COLOR_RED,
  3: { color: COLOR_WHITE, radiusScale: 0.41 },
  9: { color: COLOR_VOID, radiusScale: 0.48 },
};

// ── LUCIDE FLAT 2D HANDSHAKE PATHS (split into red left & white right) ─────
const HANDSHAKE_LEFT_PATHS = [
  "M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3",
  "M3 4h8",
  "m11 17 2 2a1 1 0 1 0 3-3",
];

const HANDSHAKE_RIGHT_PATHS = [
  "m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4",
  "m21 3 1 11h-2",
];

// ── TIMING CONSTANTS ───────────────────────────────────────────────────────
const LOOP_DURATION = 5.2;
const ACT_IDLE_END = 0.9;
const ACT_DRIVE_END = 2.45;
const ACT_HAND_START = 2.35;
const HAND_SLIDE_DURATION = 0.55;
const SAFE_TOP = 44; // Keeps artwork clear of [WAYBEYOND TECH] and [INTERNAL / WORK] badges
const STATIC_REDUCED_MOTION_T = 0.5; // Cleanly parked sedan frame for idle / reduced-motion view

/**
 * Lazily bakes both halves of the 2D Lucide Handshake once per module lifecycle.
 * Using Path2D vector sampling guarantees clean, flat 2D iconography without
 * cramped fake-3D shading blobs on small 352×210 / 290×180 cards.
 */
let cachedHandshake = null;

function getBakedHandshake() {
  if (cachedHandshake) return cachedHandshake;

  const cols = 28;
  const rows = 22;
  const scale = Math.min(cols / 24, rows / 22);
  const ox = (cols - 24 * scale) / 2;
  const oy = (rows - 24 * scale) / 2 + 0.5;

  const strokePaths = (paths, strokeColor) =>
    bakeVectorToHalftone({
      cols,
      rows,
      color: strokeColor,
      draw: (ctx) => {
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 1.65;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        paths.forEach((d) => ctx.stroke(new Path2D(d)));
      },
    });

  cachedHandshake = {
    left: strokePaths(HANDSHAKE_LEFT_PATHS, COLOR_RED),
    right: strokePaths(HANDSHAKE_RIGHT_PATHS, COLOR_WHITE),
  };

  if (import.meta.env.DEV) {
    console.debug("[CollaboratorCanvas] baked 2D handshake halftone sprites", {
      leftDots: cachedHandshake.left.dots.length,
      rightDots: cachedHandshake.right.dots.length,
    });
  }

  return cachedHandshake;
}

export default function CollaboratorCanvas({ isHovered }) {
  const handshakeRef = useRef(null);
  const stateRef = useRef({
    time: 0,
    dust: createParticlePool(28),
  });

  // Lazily bake offscreen vector icons inside effect (safe for SSR)
  useEffect(() => {
    handshakeRef.current = getBakedHandshake();
  }, []);

  // Resets animation to the parked-sedan starting beat and clears residual dust
  const resetSimulation = () => {
    const s = stateRef.current;
    s.time = STATIC_REDUCED_MOTION_T;
    for (let i = 0; i < s.dust.length; i++) {
      s.dust[i].life = 0;
    }
  };

  // ── SIMULATION UPDATE ────────────────────────────────────────────────────
  const updateSimulation = (delta) => {
    const s = stateRef.current;

    // delta === 0 renders the calm parked-sedan resting/reduced-motion pose
    if (delta === 0) {
      resetSimulation();
      return;
    }

    // Clamp delta to avoid teleporting after tab resume; hover gives a snappy boost
    const dt = Math.min(0.05, delta * 0.001) * (isHovered ? 1.35 : 1.0);
    s.time = (s.time + dt) % LOOP_DURATION;

    // Spawn white dust trail behind rear tire during Act 2 drive-by
    if (s.time >= ACT_IDLE_END && s.time < 2.25 && Math.random() < 0.62) {
      const slot = s.dust.find((p) => p.life <= 0);
      if (slot) {
        const driveP = Math.min(1, (s.time - ACT_IDLE_END) / 1.45);
        slot.x = 0.22 + driveP * 0.85;
        slot.y = 0.72 + (Math.random() - 0.5) * 0.06;
        slot.vx = -(0.08 + Math.random() * 0.08);
        slot.vy = -(0.03 + Math.random() * 0.06);
        slot.life = 1.0;
        slot.size = 0.7 + Math.random() * 0.5;
      }
    }

    // Update dust particles; swirl inward before Act 3 so zero noise lingers behind handshake
    const swirlToCenter = s.time >= 2.1;
    for (let i = 0; i < s.dust.length; i++) {
      const d = s.dust[i];
      if (d.life <= 0) continue;

      if (swirlToCenter) {
        d.x += (0.5 - d.x) * 0.14;
        d.y += (0.6 - d.y) * 0.14;
        d.life -= dt * 2.0;
      } else {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.life -= dt * 1.1;
      }
    }
  };

  // ── HALFTONE RENDERER ────────────────────────────────────────────────────
  const renderScene = (ctx, dims) => {
    const { width: w, height: h } = dims;
    ctx.clearRect(0, 0, w, h);

    const s = stateRef.current;
    const t = s.time;
    const step = getGridStep(w);
    const centerY = SAFE_TOP + (h - SAFE_TOP) * 0.5;

    const carW = CAR_FRAME_A[0].length * step;
    const carH = CAR_FRAME_A.length * step;
    const roadY = centerY + carH * 0.5 + step * 1.1;

    // ── ACT 1 & 2: Boxy Sedan Idle + Drive-By + White Dust Trail ───────────
    if (t < ACT_DRIVE_END) {
      let carX = 0;
      let vibY = 0;
      let frame = CAR_FRAME_A;

      if (t < ACT_IDLE_END) {
        // Ease sedan in from left edge and rumble gently while idling
        const enter = Math.min(1, t / 0.42);
        const easeOut = 1 - Math.pow(1 - enter, 3);
        carX = -carW * 0.4 + easeOut * (w * 0.22 + carW * 0.4);
        vibY = Math.sin(t * 58) * (step * 0.2);
        frame = Math.floor(t * 8) % 2 === 0 ? CAR_FRAME_A : CAR_FRAME_B;
      } else {
        // Accelerate cleanly left -> right off the card
        const driveP = Math.min(1, (t - ACT_IDLE_END) / 1.45);
        const easeIn = driveP * driveP * (1.4 - 0.4 * driveP);
        carX = w * 0.22 + easeIn * (w + step * 3 - w * 0.22);
        vibY = Math.sin(t * 70) * (step * 0.14);
        frame = Math.floor(t * 18) % 2 === 0 ? CAR_FRAME_A : CAR_FRAME_B;
      }

      // Subtle dotted red road guide
      for (let rx = step * 3; rx < w - step * 3; rx += step * 3) {
        drawDot(ctx, rx, roadY, step * 0.2, COLOR_RED_DIM);
      }

      // White headlight beam dots (brighten slightly on hover)
      const hlX = carX + carW - step * 4;
      const hlY = centerY - carH * 0.1;
      const beamBoost = isHovered ? 1.25 : 1.0;
      for (let b = 1; b <= 4; b++) {
        const alpha = Math.min(1, (0.48 - b * 0.09) * beamBoost);
        drawDot(ctx, hlX + b * step * 1.5, hlY, step * 0.24, `rgba(255, 255, 255, ${alpha})`);
      }

      drawSprite(
        ctx,
        frame,
        snapToGrid(carX, step),
        Math.round(centerY - carH * 0.5 + vibY),
        step,
        CAR_PALETTE
      );

      // White dust puffs trail cleanly behind the red car for strong contrast on black
      for (let i = 0; i < s.dust.length; i++) {
        const d = s.dust[i];
        if (d.life <= 0) continue;
        const gx = snapToGrid(d.x * w, step);
        const gy = snapToGrid(d.y * h, step);
        drawDot(
          ctx,
          gx,
          gy,
          step * 0.32 * Math.min(1, d.life * d.size),
          `rgba(255, 255, 255, ${0.78 * d.life})`
        );
      }
    }

    // ── ACT 3: Flat 2D Line-Art Handshake (Slide-In + 2-Pump Bounce) ───────
    const handshake = handshakeRef.current || getBakedHandshake();
    if (t >= ACT_HAND_START && handshake) {
      const ht = t - ACT_HAND_START;
      const slideP = Math.min(1, ht / HAND_SLIDE_DURATION);
      const easeSlide = 1 - Math.pow(1 - slideP, 3);
      const fadeOut = t > LOOP_DURATION - 0.45 ? Math.max(0, (LOOP_DURATION - t) / 0.45) : 1;

      const gap = snapToGrid((1 - easeSlide) * step * 9, step);

      // Damped 2-pump vertical shake immediately after hands lock together
      let shakeY = 0;
      if (slideP >= 1) {
        const bt = ht - HAND_SLIDE_DURATION;
        if (bt < 1.1) {
          shakeY = Math.sin(bt * Math.PI * 3.6) * step * 0.9 * (1 - bt / 1.1);
        }
      }

      const bakedW = handshake.left.w * step;
      const bakedH = handshake.left.h * step;
      const baseX = snapToGrid(w / 2 - bakedW / 2, step);
      const baseY = snapToGrid(centerY - bakedH / 2 + shakeY, step);

      drawBakedDots(ctx, handshake.left, baseX - gap, baseY, step, 0.38, fadeOut);
      drawBakedDots(ctx, handshake.right, baseX + gap, baseY, step, 0.38, fadeOut);

      // Flat 2D white impact burst ticks above & below the clasp on lock
      if (slideP >= 1 && ht - HAND_SLIDE_DURATION < 0.75) {
        drawBurstTicks(ctx, w / 2, centerY, step, (ht - HAND_SLIDE_DURATION) / 0.75, COLOR_WHITE);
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
      className={`${styles.canvasContainer} ${styles.bgRed}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
