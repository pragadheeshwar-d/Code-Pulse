import React from 'react';
import { PlatformType } from '../types';

export type ExtendedPlatformType = PlatformType | 'hackerrank' | 'codestudio' | 'github';

interface PlatformIconProps {
  platform: ExtendedPlatformType;
  className?: string;
  label?: string;
}

export const PlatformIcon: React.FC<PlatformIconProps> = ({ platform, className = 'w-5 h-5', label }) => {
  const ariaProps = label
    ? { role: 'img' as const, 'aria-label': label }
    : { 'aria-hidden': true as const };

  switch (platform) {
    case 'leetcode':
      return (
        <svg viewBox="0 0 24 24" className={className} {...ariaProps}>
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
          {/* CodeChef Chef Hat & Bowl Mark */}
          <path
            fill="#5B4638"
            d="M17.5 8.2a3.3 3.3 0 0 0-2.1.75A4 4 0 0 0 12 6.5a4 4 0 0 0-3.4 2.45 3.3 3.3 0 0 0-2.1-.75A3.5 3.5 0 0 0 3 11.7c0 1.4.85 2.65 2.1 3.2v1.6c0 .83.67 1.5 1.5 1.5h10.8c.83 0 1.5-.67 1.5-1.5v-1.6A3.5 3.5 0 0 0 21 11.7a3.5 3.5 0 0 0-3.5-3.5z"
          />
          <path
            fill="#F59E0B"
            d="M7.2 19.2h9.6a.8.8 0 0 1 0 1.6H7.2a.8.8 0 0 1 0-1.6z"
          />
          <circle cx="9.6" cy="12.6" r="1" fill="#FFFFFF" />
          <circle cx="14.4" cy="12.6" r="1" fill="#FFFFFF" />
        </svg>
      );

    case 'geeksforgeeks':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          {/* GeeksforGeeks Facing Double-G Mark */}
          <path
            fill="#2F8D46"
            d="M6.8 6.5A5.5 5.5 0 0 0 1.5 12a5.5 5.5 0 0 0 5.3 5.5c2.2 0 4.05-1.26 4.9-3.1H7.2v-2.1h6.8c.1-.42.15-.85.15-1.3 0-.45-.05-.88-.15-1.3H6.8V7.6h3.95A5.48 5.48 0 0 0 6.8 6.5zm10.4 0a5.48 5.48 0 0 0-3.95 1.1H17.2v2.1H10c-.1.42-.15.85-.15 1.3 0 .45.05.88.15 1.3h6.8v2.1h-4.5c.85 1.84 2.7 3.1 4.9 3.1a5.5 5.5 0 0 0 5.3-5.5 5.5 5.5 0 0 0-5.3-5.5z"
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
          {/* AtCoder Stylized A Crest */}
          <path
            fill="currentColor"
            className="text-[var(--text)]"
            d="M12 2.5L3 19.5h3.5l2.1-4.2h6.8l2.1 4.2H21L12 2.5zm0 5.6l2.3 4.8H9.7L12 8.1z"
          />
          <path fill="#38BDF8" d="M6.2 20.5h11.6l-.9-1.5H7.1l-.9 1.5z" />
        </svg>
      );

    case 'hackerrank':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          <path
            fill="#00EA64"
            d="M12 1.5L2.8 6.8v10.4L12 22.5l9.2-5.3V6.8L12 1.5z"
          />
          <path
            fill="#FFFFFF"
            d="M8.5 7.5h2.1v3.4h2.8V7.5h2.1v9h-2.1v-3.5h-2.8v3.5H8.5v-9z"
          />
        </svg>
      );

    case 'codestudio':
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
          {/* Coding Ninjas / CodeStudio Emblem */}
          <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="#F97316" />
          <path
            fill="#FFFFFF"
            d="M7.2 9.4l4.8 2.4 4.8-2.4v1.9L12 13.7 7.2 11.3V9.4zm0 3.7l4.8 2.4 4.8-2.4v1.9L12 17.4l-4.8-2.4v-1.9z"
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
