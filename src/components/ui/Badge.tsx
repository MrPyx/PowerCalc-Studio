import type { ReactNode } from 'react';

export type BadgeTone =
  | 'neutral'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'indigo'
  | 'violet';

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral:
    'border-slate-200 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  cyan: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  emerald:
    'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  amber: 'border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-400',
  orange:
    'border-orange-500/40 bg-orange-500/20 text-orange-600 dark:text-orange-400',
  rose: 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400',
  indigo:
    'border-indigo-500/30 bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  violet:
    'border-violet-500/30 bg-violet-500/15 text-violet-700 dark:text-violet-300',
};

interface BadgeProps {
  tone?: BadgeTone;
  mono?: boolean;
  className?: string;
  children: ReactNode;
}

export function Badge({
  tone = 'neutral',
  mono = false,
  className = '',
  children,
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-semibold ${
        mono ? 'font-mono font-bold tabular-nums' : ''
      } ${TONE_CLASS[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
