import React, { useEffect, useRef } from 'react';

/**
 * Ambient deep space-water backdrop with morphing liquid nebulae,
 * SVG water-wave currents, and interactive bioluminescent particles.
 */
export const AntigravityBackdrop: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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
      if (now - lastRippleAt > 180) {
        lastRippleAt = now;
        ripples.push({
          x: e.clientX,
          y: e.clientY,
          radius: 6,
          maxRadius: 68,
          alpha: 0.22
        });
        if (ripples.length > 8) ripples.shift();
      }
    };

    const handlePointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);

    const count = width < 768 ? 22 : 42;
    const palette = [
      '0, 240, 255',   // Cyan #00F0FF
      '138, 43, 226',  // Neon Violet #8A2BE2
      '77, 0, 255'     // Deep Ultraviolet #4D00FF
    ];

    const orbs = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.12 - Math.random() * 0.24,
      r: Math.random() * 2.1 + 0.9,
      color: palette[i % palette.length],
      alpha: 0.16 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2
    }));

    let time = 0;

    const render = () => {
      if (document.hidden) {
        animationFrameId = requestAnimationFrame(render);
        return;
      }

      time += 0.014;
      ctx.clearRect(0, 0, width, height);

      // Update & draw gentle water ripples on cursor movement
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rip = ripples[i];
        rip.radius += 1.15;
        rip.alpha *= 0.955;

        if (rip.alpha <= 0.01 || rip.radius >= rip.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(rip.x, rip.y, rip.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(0, 240, 255, ${rip.alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Update & draw floating bioluminescent particles
      for (let i = 0; i < orbs.length; i++) {
        const p = orbs[i];

        // Gentle aquatic buoyancy + horizontal sway
        p.x += p.vx + Math.sin(time + p.phase) * 0.14;
        p.y += p.vy;

        // Soft zero-gravity repulsion near cursor
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0 && dist < 110) {
            const force = (1 - dist / 110) * 0.65;
            p.x += (dx / dist) * force;
            p.y += (dy / dist) * force;
          }
        }

        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;
        if (p.y < -12) p.y = height + 12;
        if (p.y > height + 12) p.y = -12;

        const pulse = Math.sin(time * 1.8 + p.phase) * 0.1;
        const a = Math.max(0.06, Math.min(0.65, p.alpha + pulse));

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
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none overflow-hidden select-none"
    >
      {/* Morphing Liquid Nebulae Orbs */}
      <div
        className="absolute -top-32 -left-24 w-[44vw] max-w-[540px] aspect-square opacity-35 blur-[95px]"
        style={{
          background: 'radial-gradient(circle, rgba(77, 0, 255, 0.72) 0%, rgba(138, 43, 226, 0.32) 50%, transparent 75%)',
          animation: 'blobMorph 20s ease-in-out infinite'
        }}
      />
      <div
        className="absolute top-[18%] -right-28 w-[40vw] max-w-[500px] aspect-square opacity-30 blur-[100px]"
        style={{
          background: 'radial-gradient(circle, rgba(0, 240, 255, 0.62) 0%, rgba(77, 0, 255, 0.22) 55%, transparent 75%)',
          animation: 'blobMorph 24s ease-in-out -7s infinite'
        }}
      />
      <div
        className="absolute -bottom-36 left-[28%] w-[48vw] max-w-[600px] aspect-square opacity-25 blur-[110px]"
        style={{
          background: 'radial-gradient(circle, rgba(138, 43, 226, 0.65) 0%, rgba(0, 240, 255, 0.2) 55%, transparent 75%)',
          animation: 'blobMorph 28s ease-in-out -12s infinite'
        }}
      />

      {/* Organic Aquatic Wave Layers */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-[112%] h-52 sm:h-72 opacity-25"
        style={{ animation: 'waveDriftSlow 18s ease-in-out infinite' }}
      >
        <defs>
          <linearGradient id="agWave1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#4D00FF" stopOpacity="0.4" />
            <stop offset="50%" stopColor="#8A2BE2" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        <path
          fill="url(#agWave1)"
          d="M0,192L48,181.3C96,171,192,149,288,160C384,171,480,213,576,224C672,235,768,213,864,186.7C960,160,1056,128,1152,133.3C1248,139,1344,181,1392,202.7L1440,224L1440,320L0,320Z"
        />
      </svg>

      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 w-[115%] h-40 sm:h-56 opacity-20"
        style={{ animation: 'waveDriftSlow 24s ease-in-out -9s infinite reverse' }}
      >
        <defs>
          <linearGradient id="agWave2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.35" />
            <stop offset="55%" stopColor="#4D00FF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#8A2BE2" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <path
          fill="url(#agWave2)"
          d="M0,256L60,240C120,224,240,192,360,186.7C480,181,600,203,720,218.7C840,235,960,245,1080,229.3C1200,213,1320,171,1380,149.3L1440,128L1440,320L0,320Z"
        />
      </svg>

      {/* Interactive Bioluminescent Particle & Ripple Canvas */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
    </div>
  );
};
