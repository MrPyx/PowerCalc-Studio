interface CompactNumericInputProps {
  label: string;
  value: number;
  unit?: string;
  step?: number;
  min?: number;
  onChange: (val: number) => void;
}

export function CompactNumericInput({
  label,
  value,
  unit,
  step = 0.1,
  min = 0,
  onChange,
}: CompactNumericInputProps) {
  return (
    <label className="block space-y-1">
      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <div className="flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500/30 dark:border-slate-700/80 dark:bg-slate-900">
        <input
          type="number"
          value={Number.isFinite(value) ? value : 0}
          min={min}
          step={step}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) {
              onChange(Math.max(min, v));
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