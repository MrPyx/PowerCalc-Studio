import { Sparkles } from 'lucide-react';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import type { SliderRange } from '../../utils/sliderRanges';
import type { CycloconverterDabParams } from './engine';

interface EfficiencyTrackerToggleProps {
  groupId: string;
  params: CycloconverterDabParams;
  ranges: Record<string, SliderRange>;
  onChangeParams: (patch: Partial<CycloconverterDabParams>) => void;
}

const QUICK_UPDATE_CYCLES = [1, 5, 10, 20, 50];

export function EfficiencyTrackerToggle({
  groupId,
  params,
  ranges,
  onChangeParams,
}: EfficiencyTrackerToggleProps) {
  if (groupId !== 'resonant') return null;

  const isTracking = Boolean(params.autoTrackEfficiency);
  const trackUpdateCycles = Math.max(
    1,
    Math.min(500, Math.round(Number(params.trackUpdateCycles) || 10)),
  );

  const fMin = ranges.fSw_kHz?.min ?? 20;
  const fMax = ranges.fSw_kHz?.max ?? 250;
  const aPriMin = ranges.alphaPri_deg?.min ?? 0;
  const aPriMax = ranges.alphaPri_deg?.max ?? 150;
  const aSecMin = ranges.alphaSec_deg?.min ?? 0;
  const aSecMax = ranges.alphaSec_deg?.max ?? 150;

  const handleToggle = () => {
    onChangeParams({ autoTrackEfficiency: isTracking ? 0 : 1 });
  };

  return (
    <div className="mt-3.5 space-y-2.5 border-t border-slate-100 pt-3 dark:border-slate-800/80">
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={isTracking}
        className={`group flex w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
          isTracking
            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-800 shadow-sm dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
            : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-cyan-400/60 hover:bg-cyan-50/50 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-200 dark:hover:border-cyan-500/50 dark:hover:bg-cyan-950/30'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition ${
              isTracking
                ? 'bg-emerald-500 text-white shadow-sm shadow-emerald-500/30'
                : 'bg-slate-200/80 text-slate-500 group-hover:bg-cyan-500/15 group-hover:text-cyan-600 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:text-cyan-300'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <span>最优效率追踪</span>
              {isTracking ? (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  逐相位动态寻优
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
              {isTracking
                ? '按工频相位每 n 个开关周期动态调节 f_s、α_p、α_s，整机效率取加权平均'
                : '开启后按工频相位动态调节 f_s 与原/副边内移相角至瞬时最优效率'}
            </p>
          </div>
        </div>

        {/* Toggle Switch Indicator */}
        <span
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
            isTracking
              ? 'bg-emerald-500'
              : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
              isTracking ? 'translate-x-4' : 'translate-x-1'
            }`}
          />
        </span>
      </button>

      {isTracking ? (
        <div className="space-y-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 p-2.5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                更新周期 n
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                每 n 个开关周期更新一次控制量
              </div>
            </div>
            <div className="w-24 shrink-0">
              <CompactNumericInput
                label=""
                value={trackUpdateCycles}
                unit="周期"
                min={1}
                max={500}
                step={1}
                onChange={(v) =>
                  onChangeParams({
                    trackUpdateCycles: Math.max(1, Math.min(500, Math.round(v))),
                  })
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {QUICK_UPDATE_CYCLES.map((nVal) => {
              const active = trackUpdateCycles === nVal;
              return (
                <button
                  key={nVal}
                  type="button"
                  onClick={() => onChangeParams({ trackUpdateCycles: nVal })}
                  className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                    active
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-emerald-400 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-emerald-500/60'
                  }`}
                >
                  n={nVal}
                </button>
              );
            })}
          </div>

          <div className="rounded-md border border-slate-200/80 bg-white/70 px-2 py-1.5 font-mono text-[10px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <div className="font-sans text-[10px] font-medium text-slate-500 dark:text-slate-400">
              动态调节上下限（跟随上方滑块范围）：
            </div>
            <div>
              f_s: {fMin}~{fMax} kHz · α_p: {aPriMin}~{aPriMax}° · α_s: {aSecMin}~{aSecMax}°
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
