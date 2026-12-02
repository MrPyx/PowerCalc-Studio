import type { InputFieldSchema } from '../../types/topology';
import type { SliderRange } from '../../utils/sliderRanges';
import { SliderNumberInput } from './SliderNumberInput';

interface SchemaFieldRendererProps {
  field: InputFieldSchema;
  value: number | string;
  onChange: (key: string, value: number | string) => void;
  range?: SliderRange;
  onRangeChange?: (min: number, max: number) => void;
}

export function SchemaFieldRenderer({
  field,
  value,
  onChange,
  range,
  onRangeChange,
}: SchemaFieldRendererProps) {
  if (field.type === 'segmented' && field.options) {
    return (
      <div className="space-y-1.5">
        <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {field.label}
        </div>
        <div
          className={`grid gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900/90 ${
            field.options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {field.options.map((opt) => {
            const active = String(value) === String(opt.value);
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => onChange(field.key, opt.value)}
                className={`rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:ring-1 dark:ring-cyan-400/40'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  if (field.type === 'phase-count' && field.options) {
    const currentN = Math.max(1, Math.round(Number(value) || 1));
    const maxN = field.max ?? 8;
    const minN = field.min ?? 1;
    const phaseAngle = (360 / currentN).toFixed(currentN === 3 ? 0 : 1).replace(/\.0$/, '');

    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span
            title={field.tooltip}
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            {field.label}
          </span>
          <span className="font-mono text-[11px] text-cyan-700 dark:text-cyan-400">
            相移 {phaseAngle}°
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-4 gap-1">
            {field.options.map((opt) => {
              const active = currentN === Number(opt.value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => onChange(field.key, Number(opt.value))}
                  className={`flex flex-col items-center justify-center rounded-lg border py-1.5 transition ${
                    active
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:border-cyan-400/60 dark:bg-cyan-500/15 dark:text-cyan-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="font-mono text-xs font-bold">{opt.label}</span>
                  {opt.hint ? (
                    <span className="font-mono text-[10px] opacity-75">
                      {opt.hint}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Extension stepper for N > 4 */}
          <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-0.5 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-[9px] text-slate-400">扩展相</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="减少相数"
                disabled={currentN <= minN}
                onClick={() => onChange(field.key, Math.max(minN, currentN - 1))}
                className="px-1 font-mono text-xs text-slate-500 hover:text-cyan-500 disabled:opacity-30"
              >
                -
              </button>
              <span className="w-4 text-center font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-200">
                {currentN}
              </span>
              <button
                type="button"
                aria-label="增加相数"
                disabled={currentN >= maxN}
                onClick={() => onChange(field.key, Math.min(maxN, currentN + 1))}
                className="px-1 font-mono text-xs text-slate-500 hover:text-cyan-500 disabled:opacity-30"
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (field.type === 'select' && field.options) {
    return (
      <label className="block space-y-1">
        <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
          {field.label}
        </span>
        <select
          value={String(value)}
          onChange={(e) => onChange(field.key, e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          {field.options.map((opt) => (
            <option key={String(opt.value)} value={String(opt.value)}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === 'toggle') {
    const enabled = Boolean(Number(value));
    const tone = field.toggleTone ?? 'cyan';
    const activeContainerCls =
      tone === 'emerald'
        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 shadow-sm dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
        : tone === 'violet'
          ? 'border-violet-500/50 bg-violet-500/10 text-violet-800 shadow-sm dark:border-violet-400/50 dark:bg-violet-500/15 dark:text-violet-200'
          : 'border-cyan-500/50 bg-cyan-500/10 text-cyan-800 shadow-sm dark:border-cyan-400/50 dark:bg-cyan-500/15 dark:text-cyan-200';
    const activeBadgeCls =
      tone === 'emerald'
        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
        : tone === 'violet'
          ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300'
          : 'bg-cyan-500/20 text-cyan-700 dark:text-cyan-300';
    const activeDotCls =
      tone === 'emerald'
        ? 'bg-emerald-500'
        : tone === 'violet'
          ? 'bg-violet-500'
          : 'bg-cyan-500';
    const activeSwitchCls =
      tone === 'emerald'
        ? 'bg-emerald-500'
        : tone === 'violet'
          ? 'bg-violet-500'
          : 'bg-cyan-500';

    const button = (
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        title={field.tooltip}
        onClick={() => onChange(field.key, enabled ? 0 : 1)}
        className={`group flex w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
          enabled
            ? activeContainerCls
            : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-cyan-400/60 hover:bg-cyan-50/50 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-cyan-500/50 dark:hover:bg-cyan-950/30'
        }`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <span>{field.label}</span>
            {enabled && field.toggleActiveBadge ? (
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${activeBadgeCls}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${activeDotCls}`} />
                {field.toggleActiveBadge}
              </span>
            ) : null}
          </div>
          {field.toggleDescription ? (
            <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
              {field.toggleDescription}
            </p>
          ) : null}
        </div>

        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            enabled ? activeSwitchCls : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              enabled ? 'translate-x-4' : 'translate-x-1'
            }`}
          />
        </span>
      </button>
    );

    if (field.nested) {
      return (
        <div className="ml-3 border-l-2 border-violet-500/35 pl-2.5">
          {button}
        </div>
      );
    }

    return button;
  }

  return (
    <SliderNumberInput
      label={field.label}
      value={Number(value)}
      onChange={(val) => onChange(field.key, val)}
      min={range?.min ?? field.min ?? 0}
      max={range?.max ?? field.max ?? 1000}
      step={field.step ?? 1}
      precision={field.precision}
      unit={field.unit}
      tooltip={field.tooltip}
      rangeEditable={!!onRangeChange}
      defaultRange={{ min: field.min ?? 0, max: field.max ?? 1000 }}
      onRangeChange={onRangeChange}
    />
  );
}
