'use client';

// Scroll motion for the landing page, attached to plain markup by data attributes so the page stays a server page:
//   data-reveal        fades and lifts in when it enters the view (children with data-stagger follow one by one)
//   data-split         a heading whose words slide up from behind a mask (words are wrapped on the server)
//   data-count="N"     counts up to N when seen
//   data-scrub         sets --p from 0 to 1 while the element crosses the view (for lines that draw as you scroll)
//   data-parallax="k"  drifts by k × scroll offset
// Everything is skipped with prefers-reduced-motion: the content is simply there.
import { useEffect } from 'react';

export default function LandingMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.lp');
    if (!root) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { root.classList.add('lp-still'); return; }
    root.classList.add('lp-motion');

    const seen = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const element = entry.target as HTMLElement;
        element.classList.add('is-in');
        const target = element.dataset.count;
        if (target !== undefined) countUp(element, Number(target));
        seen.unobserve(element);
      }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    root.querySelectorAll<HTMLElement>('[data-reveal], [data-split], [data-count]').forEach(element => {
      element.querySelectorAll<HTMLElement>('[data-stagger]').forEach((child, index) => child.style.setProperty('--i', String(index)));
      seen.observe(element);
    });

    const scrubbed = [...root.querySelectorAll<HTMLElement>('[data-scrub]')];
    const drifting = [...root.querySelectorAll<HTMLElement>('[data-parallax]')];
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const height = window.innerHeight;
        for (const element of scrubbed) {
          const box = element.getBoundingClientRect();
          const progress = Math.min(1, Math.max(0, (height * 0.85 - box.top) / (box.height + height * 0.35)));
          element.style.setProperty('--p', progress.toFixed(4));
        }
        for (const element of drifting) {
          const box = element.getBoundingClientRect();
          const offset = (box.top + box.height / 2 - height / 2) * Number(element.dataset.parallax || 0.1);
          element.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
        }
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { seen.disconnect(); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, []);
  return null;
}

function countUp(element: HTMLElement, target: number) {
  const started = performance.now();
  const duration = 1200;
  const step = (now: number) => {
    const t = Math.min(1, (now - started) / duration);
    element.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 4))));
    if (t < 1) requestAnimationFrame(step);
  };
  element.textContent = '0';
  requestAnimationFrame(step);
}

/** A heading's words, each in a mask, for data-split (server-rendered, so the text is there without JavaScript). */
export function SplitWords({ text }: { text: string }) {
  // The space sits outside the masked word: inside an inline-block it would be trimmed and the words would run together.
  const words = text.split(' ');
  return <>{words.map((word, index) => <span key={index}><span className="lp-word" style={{ ['--w' as string]: index }}><span>{word}</span></span>{index < words.length - 1 ? ' ' : ''}</span>)}</>;
}
