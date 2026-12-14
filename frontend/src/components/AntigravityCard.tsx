import React, { useRef, useState, useCallback } from 'react';

interface AntigravityCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  /** Offset index (1-6) for asynchronous zero-gravity levitation timing */
  floatIndex?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Disable continuous float animation (e.g. for dense tables/forms) */
  disableFloat?: boolean;
  /** Disable 3D tilt on hover */
  disableTilt?: boolean;
  /** Glow accent color variant */
  glowTone?: 'cyan' | 'violet' | 'uv' | 'emerald';
}

const GLOW_COLORS: Record<NonNullable<AntigravityCardProps['glowTone']>, string> = {
  cyan: 'rgba(56, 189, 248, 0.14)',
  violet: 'rgba(99, 102, 241, 0.12)',
  uv: 'rgba(125, 211, 252, 0.14)',
  emerald: 'rgba(16, 185, 129, 0.11)'
};

export const AntigravityCard: React.FC<AntigravityCardProps> = ({
  children,
  className = '',
  floatIndex = 1,
  disableFloat = false,
  disableTilt = false,
  glowTone = 'violet',
  onMouseMove,
  onMouseLeave,
  onMouseDown,
  onMouseUp,
  style,
  ...rest
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; hovered: boolean; pressed: boolean }>({
    rx: 0,
    ry: 0,
    hovered: false,
    pressed: false
  });
  const [glowPos, setGlowPos] = useState<{ x: string; y: string }>({ x: '50%', y: '50%' });

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const handleMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      onMouseMove?.(e);
      if (prefersReducedMotion || disableTilt || !cardRef.current) return;

      const rect = cardRef.current.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;

      const ry = (relX - 0.5) * 2.2;
      const rx = (0.5 - relY) * 2;

      setGlowPos({
        x: `${Math.round(relX * 100)}%`,
        y: `${Math.round(relY * 100)}%`
      });
      setTilt(prev => ({ ...prev, rx, ry, hovered: true }));
    },
    [disableTilt, onMouseMove, prefersReducedMotion]
  );

  const handleLeave = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      onMouseLeave?.(e);
      setTilt({ rx: 0, ry: 0, hovered: false, pressed: false });
    },
    [onMouseLeave]
  );

  const handleDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      onMouseDown?.(e);
      if (prefersReducedMotion) return;
      setTilt(prev => ({ ...prev, pressed: true }));
    },
    [onMouseDown, prefersReducedMotion]
  );

  const handleUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      onMouseUp?.(e);
      setTilt(prev => ({ ...prev, pressed: false }));
    },
    [onMouseUp]
  );

  const floatClass = !disableFloat && !prefersReducedMotion ? `antigravity-float float-delay-${floatIndex}` : '';

  const dynamicTransform =
    !prefersReducedMotion && (tilt.hovered || tilt.pressed)
      ? `perspective(1100px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translate3d(0, ${
          tilt.pressed ? '1px' : '-2px'
        }, 0) scale(${tilt.pressed ? '0.985' : '1.004'})`
      : undefined;

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      onMouseDown={handleDown}
      onMouseUp={handleUp}
      className={`glass-panel relative overflow-hidden rounded-[22px] ${floatClass} ${className}`}
      style={{
        ...style,
        transform: dynamicTransform,
        transition: tilt.hovered
          ? 'transform 0.24s cubic-bezier(0.32, 0.72, 0, 1), border-color 0.28s ease, box-shadow 0.32s ease'
          : 'transform 0.5s cubic-bezier(0.32, 0.72, 0, 1), border-color 0.28s ease, box-shadow 0.32s ease'
      }}
      {...rest}
    >
      {/* Refractive Liquid Sheen on Hover */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: tilt.hovered ? 1 : 0,
          background: `radial-gradient(340px circle at ${glowPos.x} ${glowPos.y}, ${GLOW_COLORS[glowTone]}, transparent 70%)`
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
