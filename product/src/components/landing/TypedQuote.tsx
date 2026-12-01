'use client';

// The hero's voice card "hears" the doctor: after the hero has built itself, the transcript types out word by word with
// a live caret, the way Pakka's live captions show speech. The full sentence is in the page for screen readers and
// with reduced motion; only sighted motion users see it typed.
import { useEffect, useState } from 'react';

export default function TypedQuote({ text, delayMs = 1300 }: { text: string; delayMs?: number }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const words = text.split(' ');
    let count = 0;
    let timer = window.setTimeout(function next() {
      count += 1;
      setShown(words.slice(0, count).join(' '));
      if (count < words.length) timer = window.setTimeout(next, 150 + Math.random() * 140);
    }, delayMs);
    setShown('');
    return () => window.clearTimeout(timer);
  }, [text, delayMs]);
  const typing = shown !== null && shown !== text;
  return <strong className="lp-typed" aria-label={text}>
    <span aria-hidden="true">{shown ?? text}</span>
    {typing && <span className="lp-caret" aria-hidden="true" />}
  </strong>;
}
