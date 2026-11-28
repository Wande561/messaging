import { useId } from "react";

export function EngageMark({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const light = `ax-light-${uid}`;
  const mid = `ax-mid-${uid}`;
  const deep = `ax-deep-${uid}`;
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={light} x1="20" y1="10" x2="95" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f7f3ea" />
          <stop offset="0.5" stopColor="#cfe5d8" />
          <stop offset="1" stopColor="#7fbfa2" />
        </linearGradient>
        <linearGradient id={mid} x1="25" y1="30" x2="80" y2="105" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8ccbb0" />
          <stop offset="0.62" stopColor="#3f8b70" />
          <stop offset="1" stopColor="#1c4537" />
        </linearGradient>
        <linearGradient id={deep} x1="20" y1="55" x2="60" y2="110" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2f6b57" />
          <stop offset="1" stopColor="#132f25" />
        </linearGradient>
      </defs>
      <g transform="translate(64 60) scale(1.25) translate(-60 -60)">
        <path d="M64 13c13 14 19 27 16 40-3 10-10 18-20 24 6-11 4-21-4-31-8-10-6-20 8-33Z" fill={`url(#${light})`} />
        <path d="M57 30c13 15 17 28 12 40-4 10-13 18-24 23 7-12 5-23-4-34-9-11-4-21 16-29Z" fill={`url(#${mid})`} />
        <path d="M45 51c10 13 11 24 6 34-4 9-12 15-22 18 5-11 2-20-6-28-8-9-2-18 22-24Z" fill={`url(#${deep})`} />
        <path d="M64 18c4 7 6 14 4 20" stroke="rgba(255,255,255,.65)" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  );
}
