'use client';

// "One voice agent, every role": Pakka in the middle, the people around it, and voice travelling between them as
// pulses along the lines. Each person is a real button (select any one) and the panel below says what they can do
// by voice. The canvas is decoration; the buttons and the panel carry the content.
import { useEffect, useRef, useState } from 'react';

export interface RoleNode { id: string; label: string; native: string; x: number; y: number; says: string; can: string[] }

export default function RoleNetwork({ nodes }: { nodes: RoleNode[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(nodes[0]?.id ?? '');
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let width = 0; let height = 0; let frame = 0; let visible = true;
    const pulses = nodes.map((_, index) => ({ t: index / nodes.length, out: index % 2 === 0, speed: 0.0035 + (index % 3) * 0.0012 }));
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const box = element.getBoundingClientRect();
      width = box.width; height = box.height;
      element.width = Math.round(width * ratio); element.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const draw = (now: number) => {
      context.clearRect(0, 0, width, height);
      const cx = width / 2; const cy = height / 2;
      nodes.forEach((node, index) => {
        // Same as the CSS clamp on .lp-vertex, so each line meets its button on any screen width.
        const x = Math.min(Math.max(node.x * width, 90), width - 90); const y = node.y * height;
        const on = node.id === activeRef.current;
        context.strokeStyle = on ? 'rgba(124, 58, 237, 0.75)' : 'rgba(31, 61, 43, 0.18)';
        context.lineWidth = on ? 2 : 1;
        context.setLineDash(on ? [] : [4, 6]);
        context.beginPath(); context.moveTo(cx, cy); context.lineTo(x, y); context.stroke();
        context.setLineDash([]);
        // A pulse of voice travelling along the line, out from Pakka or in to it.
        const pulse = pulses[index];
        pulse.t = (pulse.t + pulse.speed * (on ? 2.2 : 1)) % 1;
        const t = pulse.out ? pulse.t : 1 - pulse.t;
        const px = cx + (x - cx) * t; const py = cy + (y - cy) * t;
        context.fillStyle = on ? 'rgba(124, 58, 237, 0.95)' : 'rgba(31, 61, 43, 0.45)';
        context.beginPath(); context.arc(px, py, on ? 4.5 : 3, 0, Math.PI * 2); context.fill();
      });
      // Pakka breathes in the middle.
      const breath = 1 + 0.06 * Math.sin(now / 500);
      for (let ring = 3; ring >= 1; ring -= 1) {
        context.fillStyle = `rgba(124, 58, 237, ${0.05 * ring})`;
        context.beginPath(); context.arc(cx, cy, (26 + ring * 14 + Math.sin(now / 700 + ring) * 4) * breath, 0, Math.PI * 2); context.fill();
      }
      if (!still && visible) frame = requestAnimationFrame(draw);
    };
    resize();
    const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; cancelAnimationFrame(frame); if (visible && !still) frame = requestAnimationFrame(draw); });
    seen.observe(element);
    draw(performance.now());
    window.addEventListener('resize', resize);
    return () => { cancelAnimationFrame(frame); seen.disconnect(); window.removeEventListener('resize', resize); };
  }, [nodes]);

  const current = nodes.find(node => node.id === active) ?? nodes[0];
  return <div className="lp-network">
    <div className="lp-network-field">
      <canvas ref={canvas} aria-hidden="true" />
      <span className="lp-network-core" aria-hidden="true">✦<small>Pakka</small></span>
      {nodes.map(node => <button key={node.id} type="button" className={`lp-vertex${node.id === active ? ' is-on' : ''}`} style={{ ['--x' as string]: node.x, ['--y' as string]: node.y }}
        aria-pressed={node.id === active} onClick={() => setActive(node.id)} onMouseEnter={() => setActive(node.id)}>
        <strong>{node.label}</strong><span>{node.native}</span>
      </button>)}
    </div>
    <div className="lp-network-dock" aria-live="polite">
      <p className="lp-kicker">Select anyone · {current.label}</p>
      <p className="lp-network-says">“{current.says}”</p>
      <ul>{current.can.map(item => <li key={item}>{item}</li>)}</ul>
    </div>
  </div>;
}
