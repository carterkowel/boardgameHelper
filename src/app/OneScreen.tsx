// Pieces for Bubby mode's one-screen games: the game fills the screen (no tabs, no page header, no scrolling),
// and anything that wouldn't fit is shrunk until it does.
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';

/** While a one-screen game is showing, the page header and tabs are hidden and the page can't scroll (app.css). */
export function useOneScreenGame(): void {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add('one-screen-game');
    window.scrollTo(0, 0);
    return () => root.classList.remove('one-screen-game');
  }, []);
}

interface FitBoxProps {
  readonly children: ComponentChildren;
  readonly class?: string;
  /** The smallest it may shrink to. */
  readonly min?: number;
}

/**
 * Takes the space it is given (in a flex column) and shrinks what's inside until it fits, so nothing needs scrolling.
 * At full size when there's room; it never grows.
 */
export function FitBox({ children, class: cls, min = 0.45 }: FitBoxProps) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const fit = () => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    let zoom = 1;
    i.style.zoom = '1';
    // Shrinking makes things narrower too, so more fit on a row: the height falls faster than the zoom, hence the square root.
    for (let step = 0; step < 10 && o.scrollHeight > o.clientHeight + 1 && zoom > min; step++) {
      zoom = Math.max(min, zoom * Math.min(0.97, Math.max(0.8, Math.sqrt(o.clientHeight / o.scrollHeight))));
      i.style.zoom = String(zoom);
    }
  };
  useLayoutEffect(fit);
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !outer.current) return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(outer.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={outer} class={`fit-box${cls ? ` ${cls}` : ''}`}>
      <div ref={inner} class="fit-inner">{children}</div>
    </div>
  );
}
