import { useEffect, useState } from 'react';
import { MoveHorizontal, RotateCcw } from 'lucide-react';
import type { SliderRange } from '../../utils/sliderRanges';

interface SliderNumberInputProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
  min: number;
  max: number;
  step?: number;
  precision?: number;
  unit?: string;
  tooltip?: string;
  disabled?: boolean;
  rangeEditable?: boolean;
  defaultRange?: SliderRange;
  onRangeChange?: (min: number, max: number) => void;
}

function formatNumber(val: number, precision?: number): string {
  if (!Number.isFinite(val)) return '0';
  if (precision !== undefined) {
    return val.toFixed(precision);
  }
  return Number(val.toFixed(4)).toString();
}

function trimBound(val: number): string {
  return Number(val.toFixed(2)).toString();
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function SliderNumberInput({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  precision,
  unit,
  tooltip,
  disabled = false,
  rangeEditable = false,
  defaultRange,
  onRangeChange,
}: SliderNumberInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatNumber(value, precision));
  const [rangeOpen, setRangeOpen] = useState(false);
  const [minDraft, setMinDraft] = useState(() => trimBound(min));
  const [maxDraft, setMaxDraft] = useState(() => trimBound(max));

  useEffect(() => {
    if (!focused) {
      setDraft(formatNumber(value, precision));
    }
  }, [value, precision, focused]);

  const clampedForSlider = Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
  const pct =
    max > min ? ((clampedForSlider - min) / (max - min)) * 100 : 0;

  const customized =
    !!defaultRange && (min !== defaultRange.min || max !== defaultRange.max);

  const commitDraft = () => {
    const trimmed = draft.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      onChange(clamped);
      setDraft(formatNumber(clamped, precision));
    } else {
      setDraft(formatNumber(value, precision));
    }
  };

  const toggleRange = () => {
    if (rangeOpen) {
      setRangeOpen(false);
    } else {
      setMinDraft(trimBound(min));
      setMaxDraft(trimBound(max));
      setRangeOpen(true);
    }
  };

  const commitMin = () => {
    const trimmed = minDraft.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed)) {
      setMinDraft(trimBound(min));
      return;
    }
    let lo = round2(parsed);
    if (lo >= max) lo = round2(max - 0.01);
    onRangeChange?.(lo, max);
    setMinDraft(trimBound(lo));
  };

  const commitMax = () => {
    const trimmed = maxDraft.trim();
    const parsed = Number(trimmed);
    if (trimmed === '' || !Number.isFinite(parsed)) {
      setMaxDraft(trimBound(max));
      return;
    }
    let hi = round2(parsed);
    if (hi <= min) hi = round2(min + 0.01);
    onRangeChange?.(min, hi);
    setMaxDraft(trimBound(hi));
  };

  const resetRange = () => {
    if (!defaultRange) return;
    onRangeChange?.(defaultRange.min, defaultRange.max);
    setMinDraft(trimBound(defaultRange.min));
    setMaxDraft(trimBound(defaultRange.max));
  };

  const boundInputClass =
    'w-full min-w-0 rounded-md border border-slate-200 bg-white px-1.5 py-1 text-right font-mono text-[11px] font-semibold tabular-nums text-slate-900 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300';

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span
          title={tooltip}
          className="text-xs font-medium text-slate-700 dark:text-slate-300"
        >
          {label}
        </span>
        <div className="flex items-center rounded-md border border-slate-200 bg-white px-2 py-0.5 focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500/30 dark:border-slate-700 dark:bg-slate-900">
          <input
            type="number"
            value={draft}
            step={step}
            disabled={disabled}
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
                parsed <= max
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
            className="w-20 bg-transparent text-right font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none dark:text-cyan-300"
          />
          {unit ? (
            <span className="ml-1.5 select-none font-mono text-[11px] text-slate-400 dark:text-slate-500">
              {unit}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          value={clampedForSlider}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next)) {
              onChange(next);
            }
          }}
          style={{
            background: `linear-gradient(to right, rgba(34, 211, 238, 0.85) 0%, rgba(34, 211, 238, 0.85) ${pct}%, rgba(148, 163, 184, 0.25) ${pct}%, rgba(148, 163, 184, 0.25) 100%)`,
          }}
          className="lab-slider min-w-0 flex-1"
        />
        {rangeEditable ? (
          <button
            type="button"
            onClick={toggleRange}
            aria-label={`设置 ${label} 滑块上下限`}
            aria-expanded={rangeOpen}
            title="设置滑块上下限"
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
              customized
                ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-600 dark:border-cyan-400/50 dark:text-cyan-300'
                : 'border-slate-200 text-slate-400 hover:border-cyan-500/40 hover:text-cyan-600 dark:border-slate-700 dark:hover:text-cyan-300'
            }`}
          >
            <MoveHorizontal className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      <div className="flex items-center justify-between font-mono text-[9px] tabular-nums text-slate-400 dark:text-slate-500">
        <span>{trimBound(min)}</span>
        <span>{trimBound(max)}</span>
      </div>

      {rangeOpen && rangeEditable ? (
        <div className="lab-rise grid grid-cols-[1fr_1fr_auto] items-end gap-1.5 rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-2 dark:border-cyan-400/20 dark:bg-cyan-500/10">
          <label className="block space-y-0.5">
            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
              下限
            </span>
            <input
              type="number"
              step={0.01}
              value={minDraft}
              aria-label={`${label} 滑块下限`}
              onChange={(e) => setMinDraft(e.target.value)}
              onBlur={commitMin}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className={boundInputClass}
            />
          </label>
          <label className="block space-y-0.5">
            <span className="block text-[10px] text-slate-500 dark:text-slate-400">
              上限
            </span>
            <input
              type="number"
              step={0.01}
              value={maxDraft}
              aria-label={`${label} 滑块上限`}
              onChange={(e) => setMaxDraft(e.target.value)}
              onBlur={commitMax}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
              className={boundInputClass}
            />
          </label>
          <button
            type="button"
            onClick={resetRange}
            disabled={!customized}
            aria-label={`恢复 ${label} 默认上下限`}
            title="恢复默认上下限"
            className="flex h-[26px] w-7 items-center justify-center rounded-md border border-slate-200 text-slate-400 transition enabled:hover:border-amber-500/50 enabled:hover:text-amber-600 disabled:opacity-35 dark:border-slate-700 dark:enabled:hover:text-amber-400"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      ) : null}
    </div>
  );
}