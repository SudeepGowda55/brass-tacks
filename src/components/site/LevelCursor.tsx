"use client";

import { useEffect, useRef } from "react";

/**
 * Spirit-level cursor: the bubble drifts against the pointer's horizontal speed and settles to centre when you stop;
 * the tube tilts with the direction of travel and opens into a frame over anything clickable.
 */
export function LevelCursor() {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    document.body.classList.add("has-level");
    const node = el.current!;
    const bubble = node.querySelector<HTMLElement>(".level-bubble")!;
    let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y, vx = 0, vy = 0, b = 0, tilt = 0, raf = 0;
    const move = (e: PointerEvent) => {
      tx = e.clientX; ty = e.clientY;
      const hot = (e.target as HTMLElement).closest("a, button, [role=button], input[type=range], select, [draggable=true]");
      node.classList.toggle("hot", !!hot);
    };
    const down = () => node.classList.add("down");
    const up = () => node.classList.remove("down");
    const loop = () => {
      const nx = x + (tx - x) * 0.35, ny = y + (ty - y) * 0.35;
      vx = vx * 0.8 + (nx - x) * 0.2; vy = vy * 0.8 + (ny - y) * 0.2;
      x = nx; y = ny;
      b += (Math.max(-14, Math.min(14, -vx * 1.4)) - b) * 0.12;
      tilt += (Math.max(-18, Math.min(18, vy * 1.2)) - tilt) * 0.15;
      node.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${tilt}deg)`;
      bubble.style.transform = `translateX(${b}px)`;
      raf = requestAnimationFrame(loop);
    };
    addEventListener("pointermove", move, { passive: true });
    addEventListener("pointerdown", down);
    addEventListener("pointerup", up);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move);
      removeEventListener("pointerdown", down);
      removeEventListener("pointerup", up);
      document.body.classList.remove("has-level");
    };
  }, []);

  return (
    <div ref={el} className="level" aria-hidden="true">
      <div className="level-tube"><div className="level-bubble" /></div>
      <div className="level-dot" />
    </div>
  );
}
