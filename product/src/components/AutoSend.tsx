'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Hands-free sending: the recognised words stay on screen with a visible countdown, then send by themselves. Stop (or
 * typing in the box) cancels it, so the patient can still catch a mishearing. Nothing is ever sent without showing it.
 */
export default function AutoSend({ armed, seconds = 3, onSend, onStop, sendingIn, stopLabel }: {
  /** Changes to a new value for each new set of words; null when nothing is waiting to be sent. */
  armed: number | null;
  seconds?: number;
  onSend: () => void;
  onStop: () => void;
  /** Text with `{seconds}`. */
  sendingIn: string;
  stopLabel: string;
}) {
  const [left, setLeft] = useState(seconds);
  const send = useRef(onSend);
  useEffect(() => { send.current = onSend; }, [onSend]);

  useEffect(() => {
    if (armed === null) return;
    setLeft(seconds);
    let remaining = seconds;
    const timer = window.setInterval(() => {
      remaining -= 1;
      setLeft(remaining);
      if (remaining <= 0) { window.clearInterval(timer); send.current(); }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [armed, seconds]);

  if (armed === null) return null;
  return <p className="auto-send" role="status" data-testid="auto-send">
    <span>{sendingIn.replace('{seconds}', String(Math.max(left, 0)))}</span>
    <button type="button" className="ghost-button" onClick={onStop}>{stopLabel}</button>
  </p>;
}
