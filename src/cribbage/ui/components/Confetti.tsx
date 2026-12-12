// Confetti for a win.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { createRng } from '../../core/rng.ts';

export function Confetti() {
  const pieces = useMemo(() => {
    const rng = createRng(Date.now() >>> 0);
    const colors = ['#f3c242', '#e0412f', '#3a7be0', '#2f8a62', '#ff5ecf', '#ffffff'];
    return Array.from({ length: 70 }, (_, i) => ({
      left: rng() * 100, delay: rng() * 0.8, duration: 2.2 + rng() * 1.8, color: colors[i % colors.length],
      dx: (rng() - 0.5) * 160, rot: 360 + rng() * 720,
    }));
  }, []);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 5000);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  return (
    <div class="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <i key={i} style={{
          left: `${p.left}%`, background: p.color, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`,
          '--dx': `${p.dx}px`, '--rot': `${p.rot}deg`,
        }} />
      ))}
    </div>
  );
}
