import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatTime12h, getISTParts } from '../lib/mealRules.ts';

export const ThaliLogo: React.FC<{ size?: number }> = ({ size = 32 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect width="64" height="64" rx="16" fill="#059669" />
    <circle cx="32" cy="32" r="21" fill="#FFFFFF" />
    <circle cx="32" cy="32" r="17.5" stroke="#D1FAE5" strokeWidth="2" />
    <circle cx="26" cy="26" r="4.5" fill="#059669" />
    <circle cx="38" cy="26" r="4.5" fill="#F59E0B" />
    <path d="M21 35C21 41 26 45 32 45C38 45 43 41 43 35H21Z" fill="#0F172A" />
  </svg>
);

export const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const IstLiveClockPill: React.FC = () => {
  const [ist, setIst] = useState(() => getISTParts());

  useEffect(() => {
    const id = window.setInterval(() => setIst(getISTParts()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const hhmm = `${String(ist.hours).padStart(2, '0')}:${String(ist.minutes).padStart(2, '0')}`;
  return (
    <span
      className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-mono font-semibold text-slate-600 tabular-nums"
      title="Current Kitchen Time (Asia/Kolkata IST)"
    >
      <Clock className="h-3 w-3 text-emerald-600" />
      <span>IST {formatTime12h(hhmm)}</span>
    </span>
  );
};
