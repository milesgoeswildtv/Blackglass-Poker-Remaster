import { useCallback, useLayoutEffect, useRef, useState } from 'react';

const visitKey = 'poker.cinema.intro-seen';
const reduced = '(prefers-reduced-motion: reduce)';
let seen = false;

function visitSeen() {
  try { return seen || sessionStorage.getItem(visitKey) === '1'; }
  catch { return seen; }
}

export function skipIntroForVisit() {
  seen = true;
  try { sessionStorage.setItem(visitKey, '1'); } catch { /* Keep the in-memory visit. */ }
}

export function useIntro(mark, enabled) {
  const [playing, setPlaying] = useState(() => enabled && !visitSeen() && !matchMedia(reduced).matches);
  const motion = useRef(null);
  const finish = useCallback(() => {
    motion.current?.cancel();
    setPlaying(false);
  }, []);

  useLayoutEffect(() => {
    skipIntroForVisit();
    const logo = mark.current;
    if (!playing || !logo) return;
    if (!enabled || !logo.animate || document.hidden) { finish(); return; }
    const pos = logo.getBoundingClientRect();
    const x = (innerWidth - pos.width) / 2 - pos.left;
    const y = (innerHeight - pos.height) / 2 - pos.top;
    const size = Math.min(4, innerWidth * .72 / pos.width);
    const origin = `translate(${x}px,${y}px) scale(${size})`;
    const animation = logo.animate([
      { transform: origin, opacity: 0, offset: 0 },
      { transform: origin, opacity: 1, offset: .26 },
      { transform: origin, opacity: 1, offset: .46, easing: 'cubic-bezier(.6,0,.2,1)' },
      { transform: 'none', opacity: 1, offset: .80 },
      { transform: 'none', opacity: 1, offset: 1 }
    ], { duration: 3500, fill: 'both' });
    motion.current = animation;
    animation.onfinish = finish;
    const keyboard = event => { if (event.key === 'Escape') finish(); };
    const focus = event => { if (!event.target.closest?.('.cinemaSkip')) finish(); };
    const device = matchMedia(reduced);
    window.addEventListener('keydown', keyboard);
    window.addEventListener('resize', finish);
    document.addEventListener('visibilitychange', finish);
    document.addEventListener('focusin', focus);
    device.addEventListener('change', finish);
    return () => {
      animation.cancel();
      window.removeEventListener('keydown', keyboard);
      window.removeEventListener('resize', finish);
      document.removeEventListener('visibilitychange', finish);
      document.removeEventListener('focusin', focus);
      device.removeEventListener('change', finish);
    };
  }, [enabled, playing, mark, finish]);

  return { playing, finish };
}
