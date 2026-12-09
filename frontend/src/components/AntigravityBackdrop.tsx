import React, { useEffect, useRef } from 'react';
import { useTheme } from '../utils/theme';

/**
 * Theme-aware iOS liquid-glass water backdrop with organic morphing shapes,
 * calm SVG water waves, and interactive cursor ripples.
 */
export const AntigravityBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { theme } = useTheme();
  const isLight = theme === 'light';

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const pointer = { x: -9999, y: -9999, active: false };
    const ripples: Array<{ x: number; y: number; radius: number; maxRadius: number; alpha: number }> = [];
    let lastRippleAt = 0;

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;

      const now = performance.now();
      if (now - lastRippleAt > 200) {
        lastRippleAt = now;
        ripples.push({
          x: e.clientX,
          y: e.clientY,
          radius: 8,
          maxRadius: 72,
          alpha: isLight ? 0.16 : 0.2
        });
        if (ripples.length > 7) ripples.shift();
      }
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    const count = width < 768 ? 18 : 30;
    const palette = isLight
      ? ['56, 189, 248', '125, 211, 252', '79, 70, 229']     // Sky Blue, Light Sky, Indigo
      : ['56, 189, 248', '125, 211, 252', '168, 85, 247'];   // Sky Blue, Light Sky, Purple

    const orbs = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.1 - Math.random() * 0.2,
      r: Math.random() * 2.2 + 1,
      color: palette[i % palette.length],
      alpha: isLight ? 0.14 + Math.random() * 0.2 : 0.16 + Math.random() * 0.28,
      phase: Math.random() * Math.PI * 2
    }));

    let time = 0;

    const render = () => {
      if (document.hidden) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      time += 0.012;
      ctx.clearRect(0, 0, width, height);

      const rippleColor = isLight ? '79, 70, 229' : '168, 85, 247';

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i];
        rip.radius += 1.05;
        rip.alpha *= 0.955;

        if (rip.alpha <= 0.01 || rip.radius >= rip.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${rippleColor}, ${rip.alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (let i = 0; i < orbs.length; i++) {
        const p = orbs[i];
        p.x += p.vx + Math.sin(time + p.phase) * 0.12;
        p.y += p.vy;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0 && dist < 110) {
            const force = (1 - dist / 110) * 0.5;
            p.x += (dx / dist) * force;
            p.y += (dy / dist) * force;
          }
        }

        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;
        if (p.y < -12) p.y = height + 12;
        if (p.y > height + 12) p.y = -12;

        const pulse = Math.sin(time * 1.5 + p.phase) * 0.08;
        const a = Math.max(0.05, Math.min(0.5, p.alpha + pulse));

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.color}, ${a})`;
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [isLight]);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none overflow-hidden select-none transition-opacity duration-500"
    >
      {/* Morphing Liquid Glass Orbs */}
      <div
        className={`absolute -top-32 -left-24 w-[44vw] max-w-[540px] aspect-square blur-[95px] ${
          isLight ? 'opacity-35' : 'opacity-30'
        }`}
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(125, 211, 252, 0.52) 0%, rgba(186, 230, 253, 0.28) 55%, transparent 76%)'
            : 'radial-gradient(circle, rgba(56, 189, 248, 0.36) 0%, rgba(125, 211, 252, 0.16) 55%, transparent 76%)',
          animation: 'blobMorph 22s ease-in-out infinite'
        }}
      />
      <div
        className={`absolute top-[16%] -right-28 w-[40vw] max-w-[500px] aspect-square blur-[100px] ${
          isLight ? 'opacity-30' : 'opacity-28'
        }`}
        style={{
          background: isLight
            ? 'radial-gradient(circle, rgba(56, 189, 248, 0.48) 0%, rgba(186, 230, 253, 0.24) 55%, transparent 75%)'
            : 'radial-gradient(circle, rgba(125, 211, 252, 0.28) 0%, rgba(99, 102, 241, 0.16) 55%, transparent 75%)',
          animation: 'blobMorph 26s ease-in-out -8s infinite'
        }}
      />

      {/* Calm Organic Water Waves */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className={`absolute bottom-0 left-0 w-[112%] h-48 sm:h-64 ${isLight ? 'opacity-35' : 'opacity-25'}`}
        style={{ animation: 'waveDriftSlow 20s ease-in-out infinite' }}
      >
        <defs>
          <linearGradient id="agWave1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={isLight ? '#7DD3FC' : '#38BDF8'} stopOpacity="0.34" />
            <stop offset="50%" stopColor={isLight ? '#BAE6FD' : '#7DD3FC'} stopOpacity="0.26" />
            <stop offset="100%" stopColor={isLight ? '#38BDF8' : '#6366F1'} stopOpacity="0.3" />
          </linearGradient>
        </defs>
        <path
          fill="url(#agWave1)"
          d="M0,192L48,181.3C96,171,192,149,288,160C384,171,480,213,576,224C672,235,768,213,864,186.7C960,160,1056,128,1152,133.3C1248,139,1344,181,1392,202.7L1440,224L1440,320L0,320Z"
        />
      </svg>

      {/* Interactive Particle & Ripple Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
