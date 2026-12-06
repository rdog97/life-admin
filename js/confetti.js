/**
 * Zero-dependency offline canvas confetti celebration.
 */
const COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#a855f7', '#ec4899'];

export function launchConfetti() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'confetti-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const particles = [];
  const count = 84;

  // Dual cannons from lower-left and lower-right for a lively mobile & desktop burst
  for (let i = 0; i < count; i++) {
    const fromLeft = i % 2 === 0;
    const originX = fromLeft ? width * 0.18 : width * 0.82;
    const originY = height * 0.72;
    const spreadAngle = fromLeft
      ? -Math.PI * 0.36 + (Math.random() - 0.5) * 0.65
      : -Math.PI * 0.64 + (Math.random() - 0.5) * 0.65;
    const speed = 8 + Math.random() * 10;

    particles.push({
      x: originX,
      y: originY,
      vx: Math.cos(spreadAngle) * speed,
      vy: Math.sin(spreadAngle) * speed - 3,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 4,
      color: COLORS[i % COLORS.length],
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.28,
      opacity: 1,
    });
  }

  const gravity = 0.34;
  const drag = 0.985;
  const startTime = performance.now();
  const durationMs = 1750;

  function frame(now) {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, width, height);

    let alive = false;
    for (const p of particles) {
      p.vx *= drag;
      p.vy = p.vy * drag + gravity;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.vRot;

      if (elapsed > durationMs * 0.55) {
        p.opacity = Math.max(0, 1 - (elapsed - durationMs * 0.55) / (durationMs * 0.45));
      }

      if (p.opacity > 0.01 && p.y < height + 40) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    if (alive && elapsed < durationMs) {
      requestAnimationFrame(frame);
    } else {
      canvas.remove();
    }
  }

  requestAnimationFrame(frame);
}
