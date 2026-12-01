'use client';

// The landing page's menu: a bar of links on wide screens, a ☰ button with a drop-down below 1040px (where the bar used
// to vanish with nothing in its place). The link for the section on screen is highlighted as you scroll.
import { useEffect, useState } from 'react';

export default function LandingMenu({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const sections = links.map(link => document.querySelector<HTMLElement>(link.href)).filter((item): item is HTMLElement => Boolean(item));
    const seen = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActive(`#${visible.target.id}`);
    }, { rootMargin: '-35% 0px -55% 0px' });
    sections.forEach(section => seen.observe(section));
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { seen.disconnect(); window.removeEventListener('keydown', onKey); };
  }, [links]);

  const items = links.map(link => <a key={link.href} href={link.href} className={active === link.href ? 'is-active' : undefined}
    aria-current={active === link.href ? 'location' : undefined} onClick={() => setOpen(false)}>{link.label}</a>);

  return <>
    <div className="lp-nav-links">{items}</div>
    <button type="button" className="lp-menu-toggle" aria-expanded={open} aria-controls="lp-menu-panel" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(value => !value)}>
      <span aria-hidden="true" className={open ? 'is-open' : undefined}><i /><i /><i /></span>
    </button>
    {open && <div id="lp-menu-panel" className="lp-menu-panel">{items}</div>}
  </>;
}
