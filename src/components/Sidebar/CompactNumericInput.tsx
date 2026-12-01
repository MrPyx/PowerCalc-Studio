import { useEffect, useState } from 'react';

interface CompactNumericInputProps {
  label: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  onChange: (val: number) => void;
}

export function CompactNumericInput({
  label,
  value,
  unit,
  step = 0.1,
  min = 0,
  max,
  onChange,
}: CompactNumericInputProps) {
  const formatVal = (v: number) => (Number.isFinite(v) ? String(v) : String(min));

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatVal(value));

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, min, focused]);

  const clampValue = (n: number): number => {
    let clamped = Math.max(min, n);
    if (max !== undefined) {
      clamped = Math.min(max, clamped);
    }
    return clamped;
  };

  const commitDraft = () => {
    const trimmed = draft.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) {
      const clamped = clampValue(parsed);
      onChange(clamped);
      setDraft(String(clamped));
    } else {
      setDraft(formatVal(value));
    }
  };

  return (
    <label className="block space-y-1">
      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500/30 dark:border-slate-700/80 dark:bg-slate-900">
        <input
          type="number"
          value={draft}
          min={min}
          max={max}
          step={step}
          onFocus={() => setFocused(true)}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            const trimmed = raw.trim();
            const parsed = Number(trimmed);
            if (
              trimmed !== '' &&
              Number.isFinite(parsed) &&
              parsed >= min &&
              (max === undefined || parsed <= max)
            ) {
              onChange(parsed);
            }
          }}
          onBlur={() => {
            setFocused(false);
            commitDraft();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="w-full min-w-0 bg-transparent font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none dark:text-slate-100"
        />
        {unit ? (
          <span className="ml-1 shrink-0 font-mono text-[10px] text-slate-400 dark:text-slate-500">
            {unit}
          </span>
        ) : null}
      </div>
    </label>
  );
}