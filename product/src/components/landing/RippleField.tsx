'use client';

// A pool of still water behind the closing call to action: moving the pointer (or tapping) drops ripples, the way a
// voice spreads through a room. A small wave simulation on a coarse grid, drawn as light and shade. Nothing moves
// with reduced motion.
import { useEffect, useRef } from 'react';

const CELL = 7;

export default function RippleField({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let cols = 0; let rows = 0; let current = new Float32Array(0); let previous = new Float32Array(0);
    let image: ImageData | null = null; let frame = 0; let visible = true; let idle = 0;
    const resize = () => {
      const box = element.getBoundingClientRect();
      cols = Math.max(2, Math.ceil(box.width / CELL)); rows = Math.max(2, Math.ceil(box.height / CELL));
      element.width = cols; element.height = rows;
      current = new Float32Array(cols * rows); previous = new Float32Array(cols * rows);
      image = context.createImageData(cols, rows);
    };
    const drop = (clientX: number, clientY: number, strength: number) => {
      const box = element.getBoundingClientRect();
      const x = Math.floor((clientX - box.left) / CELL); const y = Math.floor((clientY - box.top) / CELL);
      if (x < 1 || y < 1 || x >= cols - 1 || y >= rows - 1) return;
      previous[y * cols + x] = strength;
      idle = 0;
    };
    const onMove = (event: PointerEvent) => drop(event.clientX, event.clientY, 380);
    const onDown = (event: PointerEvent) => drop(event.clientX, event.clientY, 1400);
    const step = () => {
      for (let y = 1; y < rows - 1; y += 1) {
        for (let x = 1; x < cols - 1; x += 1) {
          const i = y * cols + x;
          current[i] = ((previous[i - 1] + previous[i + 1] + previous[i - cols] + previous[i + cols]) / 2 - current[i]) * 0.965;
        }
      }
      [current, previous] = [previous, current];
      if (!image) return;
      const data = image.data;
      for (let i = 0; i < cols * rows; i += 1) {
        const slope = (previous[i + 1] ?? 0) - (previous[i - 1] ?? 0);
        const light = Math.max(-1, Math.min(1, slope / 160));
        const o = i * 4;
        // Forest water: lighter where the surface faces the light, darker on the far side of each ripple.
        data[o] = 31 + light * 60; data[o + 1] = 61 + light * 70; data[o + 2] = 43 + light * 70; data[o + 3] = 255;
      }
      context.putImageData(image, 0, 0);
    };
    const loop = () => {
      idle += 1;
      // A slow rain when nobody is touching it, so the water is never dead.
      if (idle > 90 && Math.random() < 0.04) previous[(1 + Math.floor(Math.random() * (rows - 2))) * cols + 1 + Math.floor(Math.random() * (cols - 2))] = 520;
      step();
      if (visible) frame = requestAnimationFrame(loop);
    };
    resize();
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; cancelAnimationFrame(frame); if (visible) frame = requestAnimationFrame(loop); });
    seen.observe(element);
    const host = element.parentElement ?? element;
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(frame); seen.disconnect(); host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerdown', onDown); window.removeEventListener('resize', resize); };
  }, []);
  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}
