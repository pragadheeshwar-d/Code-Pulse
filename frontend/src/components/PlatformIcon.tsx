import React from 'react';
import { PlatformType } from '../types';

export type ExtendedPlatformType = PlatformType | 'hackerrank' | 'codestudio' | 'github';

interface PlatformIconProps {
  platform: ExtendedPlatformType;
  className?: string;
}

export const PlatformIcon: React.FC<PlatformIconProps> = ({ platform, className = 'w-5 h-5' }) => {
  switch (platform) {
    case 'leetcode':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#FFA116"
            d="M13.483 0a1.374 1.374 0 0 0-.961.438L7.116 6.226l-3.854 4.126a5.266 5.266 0 0 0-1.209 2.104 5.35 5.35 0 0 0-.125.513 5.527 5.527 0 0 0 .062 2.362 5.83 5.83 0 0 0 .349 1.017 5.938 5.938 0 0 0 1.271 1.818l4.277 4.193.039.038c2.248 2.165 5.852 2.133 8.063-.074l2.396-2.392c.54-.54.54-1.414.003-1.955a1.378 1.378 0 0 0-1.951-.003l-2.396 2.392a3.021 3.021 0 0 1-4.205.038l-.02-.019-4.276-4.193c-.652-.64-.972-1.469-.948-2.263a2.68 2.68 0 0 1 .066-.523 2.545 2.545 0 0 1 .619-1.164L9.13 8.114c1.058-1.134 3.204-1.27 4.43-.278l3.501 2.831c.593.48 1.461.387 1.94-.207a1.384 1.384 0 0 0-.207-1.943l-3.5-2.831c-.8-.647-1.766-1.045-2.774-1.136z"
          />
          <path
            fill="currentColor"
            className="text-[var(--text)] opacity-80"
            d="M11.6 13.8h8.9a1.2 1.2 0 0 1 0 2.4h-8.9a1.2 1.2 0 0 1 0-2.4z"
          />
        </svg>
      );

    case 'codechef':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#D97706"
            d="M19.5 10.5C19.5 8 17.5 6 15 6c-.6 0-1.2.1-1.7.4C12.7 4.4 10.9 3 8.7 3 6.1 3 4 5.1 4 7.7c0 .5.1 1 .3 1.4C2.9 9.8 2 11.3 2 13c0 2.2 1.8 4 4 4h12c2.2 0 4-1.8 4-4 0-1.4-.9-2.6-2.5-2.5z"
          />
          <path fill="#B45309" d="M6 18.2h12v1.6a.4.4 0 0 1-.4.4H6.4a.4.4 0 0 1-.4-.4v-1.6z" />
          <path fill="#92400E" d="M7.5 21h9v1h-9z" />
        </svg>
      );

    case 'geeksforgeeks':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#16A34A"
            d="M8.5 4H5.5A1.5 1.5 0 0 0 4 5.5V9c0 .85-.45 1.6-1.15 2.05a.5.5 0 0 0 0 .9C3.55 12.4 4 13.15 4 14v3.5A1.5 1.5 0 0 0 5.5 19h3a.5.5 0 0 0 0-1H6v-3.5C6 13.12 5.38 12.3 4.5 12 5.38 11.7 6 10.88 6 9.5V5h2.5a.5.5 0 0 0 0-1z"
          />
          <path
            fill="#16A34A"
            d="M15.5 4h3A1.5 1.5 0 0 1 20 5.5V9c0 .88.62 1.7 1.5 2-.88.3-1.5 1.12-1.5 2.5v3.5a1.5 1.5 0 0 1-1.5 1.5h-3a.5.5 0 0 1 0-1H18v-3.5c0-.85.45-1.6 1.15-2.05a.5.5 0 0 0 0-.9C18.45 11.6 18 10.85 18 10V5h-2.5a.5.5 0 0 1 0-1z"
          />
          <path
            fill="#22C55E"
            d="M9.5 10.5A1.5 1.5 0 0 1 11 9h2a.5.5 0 0 1 0 1h-2a.5.5 0 0 0-.5.5v3a.5.5 0 0 0 .5.5h1.5v-1H12a.5.5 0 0 1 0-1h1.5a.5.5 0 0 1 .5.5v2.5a.5.5 0 0 1-.5.5H11a1.5 1.5 0 0 1-1.5-1.5v-3z"
          />
        </svg>
      );

    case 'codeforces':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="2.5" y="9" width="4.5" height="11" rx="1.2" fill="#FACC15" />
          <rect x="9.75" y="4" width="4.5" height="16" rx="1.2" fill="#2563EB" />
          <rect x="17" y="11" width="4.5" height="9" rx="1.2" fill="#EF4444" />
        </svg>
      );

    case 'atcoder':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="currentColor"
            className="text-[var(--accent)]"
            d="M12 2.5L3 20h3.6l1.9-4h7l1.9 4H21L12 2.5zm0 5.4L14.3 13H9.7L12 7.9z"
          />
        </svg>
      );

    case 'hackerrank':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#00EA64"
            d="M12 1.5L3 6.7v10.6l9 5.2 9-5.2V6.7L12 1.5zm3.5 15h-2v-3.6h-3v3.6h-2V7.5h2v3.4h3V7.5h2v9z"
          />
        </svg>
      );

    case 'codestudio':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="5" fill="#F97316" />
          <path
            fill="#FFFFFF"
            d="M14.8 8.7a3.8 3.8 0 1 0 0 6.6l-1.4-1.5a1.9 1.9 0 1 1 0-3.6l1.4-1.5z"
          />
        </svg>
      );

    case 'github':
      return (
        <svg viewBox="0 0 24 24" className={`${className} fill-current text-[var(--text)]`} aria-hidden="true">
          <path d="M12 1.5a10.5 10.5 0 0 0-3.32 20.46c.53.1.72-.23.72-.51v-1.8c-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.53-1.17-1.53-.96-.65.07-.64.07-.64 1.06.08 1.62 1.09 1.62 1.09.94 1.61 2.47 1.15 3.07.88.1-.68.37-1.15.67-1.41-2.33-.27-4.78-1.17-4.78-5.19 0-1.15.41-2.09 1.08-2.82-.11-.27-.47-1.34.1-2.79 0 0 .88-.28 2.89 1.08a10 10 0 0 1 5.26 0c2.01-1.36 2.89-1.08 2.89-1.08.57 1.45.21 2.52.1 2.79.67.73 1.08 1.67 1.08 2.82 0 4.03-2.45 4.92-4.79 5.18.38.33.72.97.72 1.96v2.9c0 .28.19.61.73.51A10.5 10.5 0 0 0 12 1.5z" />
        </svg>
      );

    default:
      return null;
  }
};
