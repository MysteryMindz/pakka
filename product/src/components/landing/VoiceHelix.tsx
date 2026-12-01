'use client';

// The hero's moving picture: two strands of dots twisting around each other like a voice waveform turned into a
// helix, drawn on a canvas in 3D (simple perspective). It turns slowly, faster while the page scrolls, leans toward
// the pointer, and "speaks": the radius swells like a voice level. Still (one frame) with reduced motion.
import { useEffect, useRef } from 'react';

export default function VoiceHelix({ className, centerX = 0.5 }: { className?: string; centerX?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0; let height = 0; let ratio = 1;
    let angle = 0; let spin = 0.004; let lastScroll = window.scrollY;
    let tiltX = 0; let tiltY = 0; let aimX = 0; let aimY = 0;
    let frame = 0; let visible = true;

    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      const box = element.getBoundingClientRect();
      width = box.width; height = box.height;
      element.width = Math.round(width * ratio); element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const onPointer = (event: PointerEvent) => {
      const box = element.getBoundingClientRect();
      aimX = ((event.clientX - box.left) / box.width - 0.5) * 0.9;
      aimY = ((event.clientY - box.top) / box.height - 0.5) * 0.6;
    };
    const onScroll = () => { spin += Math.min(0.05, Math.abs(window.scrollY - lastScroll) * 0.0004); lastScroll = window.scrollY; };

    const draw = (now: number) => {
      context.clearRect(0, 0, width, height);
      tiltX += (aimX - tiltX) * 0.05; tiltY += (aimY - tiltY) * 0.05;
      const points: { x: number; y: number; z: number; strand: number; rung: number }[] = [];
      const turns = 2.6; const count = 64;
      const span = height * 0.86;
      for (let index = 0; index < count; index += 1) {
        const t = index / (count - 1);
        // A voice level along the strand: two slow waves, so it breathes like speech.
        const level = 0.55 + 0.45 * Math.abs(Math.sin(t * 9 + now / 600) * Math.cos(t * 3.3 - now / 900));
        const radius = Math.min(width, height) * 0.2 * level + 14;
        for (const strand of [0, 1]) {
          const theta = t * Math.PI * 2 * turns + angle + strand * Math.PI;
          let x = Math.cos(theta) * radius; let z = Math.sin(theta) * radius;
          let y = (t - 0.5) * span;
          // Lean toward the pointer (rotate about the y and x axes).
          const cosY = Math.cos(tiltX); const sinY = Math.sin(tiltX);
          [x, z] = [x * cosY - z * sinY, x * sinY + z * cosY];
          const cosX = Math.cos(tiltY); const sinX = Math.sin(tiltY);
          [y, z] = [y * cosX - z * sinX, y * sinX + z * cosX];
          points.push({ x, y, z, strand, rung: index });
        }
      }
      const focal = 420;
      const project = (point: { x: number; y: number; z: number }) => { const scale = focal / (focal + point.z); return { x: width * centerX + point.x * scale, y: height / 2 + point.y * scale, scale }; };
      // Rungs first (behind the dots): every fourth pair is joined, like a ladder of sound.
      context.lineWidth = 1;
      for (let index = 0; index < count; index += 4) {
        const a = project(points[index * 2]); const b = project(points[index * 2 + 1]);
        context.strokeStyle = 'rgba(232, 220, 196, 0.22)';
        context.beginPath(); context.moveTo(a.x, a.y); context.lineTo(b.x, b.y); context.stroke();
      }
      points.sort((a, b) => b.z - a.z);
      for (const point of points) {
        const p = project(point);
        const depth = Math.max(0, Math.min(1, (p.scale - 0.7) / 0.6));
        context.fillStyle = point.strand === 0 ? `rgba(246, 241, 231, ${0.35 + depth * 0.65})` : `rgba(167, 139, 250, ${0.3 + depth * 0.7})`;
        context.beginPath(); context.arc(p.x, p.y, 1.6 + depth * 3.2, 0, Math.PI * 2); context.fill();
      }
      angle += spin; spin += (0.004 - spin) * 0.03;
      if (!still && visible) frame = requestAnimationFrame(draw);
    };

    resize();
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(frame);
      if (visible && !still) frame = requestAnimationFrame(draw);
    });
    seen.observe(element);
    draw(performance.now());
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); seen.disconnect(); window.removeEventListener('resize', resize); window.removeEventListener('pointermove', onPointer); window.removeEventListener('scroll', onScroll); };
  }, [centerX]);
  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}
