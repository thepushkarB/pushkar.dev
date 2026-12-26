/*
┌─────────────────────────────────────────────────────────────────────────┐
│                          USE CANVAS ENGINE                              │
│                                                                         │
│  Reusable Loop & Lifecycle Hook for Project Bitmap Canvases             │
│                                                                         │
│  Architecture & Performance Guarantees:                                 │
│  1. Zero-teardown callback refs: updates/renders never reset the loop   │
│  2. Viewport Freezing (IntersectionObserver): 0% CPU when off-screen    │
│  3. Delta-time accumulator: Capped at 15 FPS (touch) / 30 FPS (desktop) │
│  4. Screen sleep & tab switch guard (Page Visibility API)               │
│  5. Auto-resizing coordinate sync                                       │
│  6. Optional "engaged" mode: Desktop runs only on hover; Touch on view  │
└─────────────────────────────────────────────────────────────────────────┘
*/

import { useEffect, useRef } from "react";

export function useCanvasEngine({
  onUpdate,
  onRender,
  onReset,
  playMode = "always",
  isHovered = false,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

  // Store callbacks & reactive triggers in refs so changing them never tears down observers
  const onUpdateRef = useRef(onUpdate);
  const onRenderRef = useRef(onRender);
  const onResetRef = useRef(onReset);
  const playModeRef = useRef(playMode);
  const isHoveredRef = useRef(isHovered);
  const evaluatePlaybackRef = useRef(null);

  useEffect(() => {
    onUpdateRef.current = onUpdate;
    onRenderRef.current = onRender;
    onResetRef.current = onReset;
    playModeRef.current = playMode;
    isHoveredRef.current = isHovered;
  });

  // Trigger start/stop cleanly when hover or playMode changes without resetting observers
  useEffect(() => {
    evaluatePlaybackRef.current?.();
  }, [isHovered, playMode]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // Detect touch / coarse pointer devices (smartphones & tablets)
    const touchQuery = window.matchMedia("(hover: none), (pointer: coarse)");
    let isTouchDevice = touchQuery.matches;

    // Respect OS accessibility preference: render one calm static frame with no loop
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let animationFrameId = null;
    let isVisible = false;
    let isAnimating = false;
    let lastTime = performance.now();

    // Sync physical canvas buffer dimensions with CSS client width/height
    const syncDimensions = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        if (import.meta.env.DEV) {
          console.debug("[useCanvasEngine] resized canvas buffer", { w, h });
        }
      }
      return { width: w, height: h };
    };

    const renderRestingFrame = () => {
      const dims = syncDimensions();
      if (onResetRef.current) {
        onResetRef.current();
      }
      if (onUpdateRef.current) {
        onUpdateRef.current(0, dims, isTouchDevice);
      }
      if (onRenderRef.current) {
        onRenderRef.current(ctx, dims, isTouchDevice);
      }
    };

    const shouldAnimate = () => {
      if (prefersReducedMotion || document.hidden || !isVisible) return false;
      if (playModeRef.current === "engaged" && !isTouchDevice && !isHoveredRef.current) {
        return false;
      }
      return true;
    };

    // ── LOOP ──────────────────────────────────────────────
    const loop = (currentTime) => {
      if (!isAnimating) return;

      // Frame rate budget: 15 FPS on touch (battery saving), 30 FPS on desktop fine pointer
      const targetFPS = isTouchDevice ? 15 : 30;
      const frameInterval = 1000 / targetFPS;
      const elapsed = currentTime - lastTime;

      if (elapsed >= frameInterval) {
        // Accumulator offset to prevent clock drift
        lastTime = currentTime - (elapsed % frameInterval);

        const dims = { width: canvas.width, height: canvas.height };

        if (onUpdateRef.current) {
          onUpdateRef.current(elapsed, dims, isTouchDevice);
        }
        if (onRenderRef.current) {
          onRenderRef.current(ctx, dims, isTouchDevice);
        }
      }

      animationFrameId = requestAnimationFrame(loop);
    };

    const evaluatePlayback = () => {
      const nextActive = shouldAnimate();

      if (nextActive && !isAnimating) {
        isAnimating = true;
        if (playModeRef.current === "engaged" && onResetRef.current) {
          // Ensure every hover (desktop) or viewport entry (touch) starts cleanly from frame 0
          onResetRef.current();
          if (import.meta.env.DEV) {
            console.debug("[useCanvasEngine] engaged playback started from beginning", {
              isTouchDevice,
            });
          }
        }
        lastTime = performance.now();
        animationFrameId = requestAnimationFrame(loop);
      } else if (!nextActive && isAnimating) {
        isAnimating = false;
        if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }
        // Reset engaged canvases back to their crisp idle frame when pointer leaves or card exits view
        if (playModeRef.current === "engaged") {
          renderRestingFrame();
        }
      }
    };

    evaluatePlaybackRef.current = evaluatePlayback;

    syncDimensions();

    if (prefersReducedMotion) {
      if (import.meta.env.DEV) {
        console.debug("[useCanvasEngine] prefers-reduced-motion active — rendering static frame");
      }
      renderRestingFrame();
    } else if (playModeRef.current === "engaged") {
      // Paint clean idle start pose immediately so unhovered desktop cards never look empty
      renderRestingFrame();
    }

    const handleResize = () => {
      syncDimensions();
      // Re-paint static/resting frame if paused because resizing canvas.width clears its buffer
      if (prefersReducedMotion || (!isAnimating && playModeRef.current === "engaged")) {
        renderRestingFrame();
      }
    };

    // Observe container reflows directly (handles CSS grid column changes, archive toggles, etc.)
    let resizeObserver = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);
    } else {
      window.addEventListener("resize", handleResize);
    }

    if (prefersReducedMotion) {
      return () => {
        evaluatePlaybackRef.current = null;
        if (resizeObserver) {
          resizeObserver.disconnect();
        } else {
          window.removeEventListener("resize", handleResize);
        }
      };
    }

    const handleTouchQueryChange = (e) => {
      isTouchDevice = e.matches;
      evaluatePlayback();
    };
    touchQuery.addEventListener?.("change", handleTouchQueryChange);

    // ── VIEWPORT VISIBILITY GUARD (IntersectionObserver) ───────────────
    // Completely halts requestAnimationFrame when the card is scrolled off-screen.
    // Engaged touch cards require 30% visibility so the animation doesn't start off-screen.
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        evaluatePlayback();
      },
      { threshold: playModeRef.current === "engaged" ? 0.3 : 0.1 }
    );
    observer.observe(container);

    // ── TAB VISIBILITY GUARD (Page Visibility API) ─────────────────────
    // Pauses when user switches browser tabs or locks mobile screen
    const handleVisibilityChange = () => {
      evaluatePlayback();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      evaluatePlaybackRef.current = null;
      touchQuery.removeEventListener?.("change", handleTouchQueryChange);
      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener("resize", handleResize);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      observer.disconnect();
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, []);

  return { containerRef, canvasRef };
}
