import { useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  evaluatePoint,
  type AxisSpec,
  type Objective,
} from '../../engine/optimizer';
import type { ComponentConfig } from '../../types/components';
import type { InputFieldSchema, TopologyPlugin } from '../../types/topology';
import type { SliderRange } from '../../utils/sliderRanges';
import { CollapsibleSection } from './CollapsibleSection';
import { EChartBox } from './EChartBox';
import {
  buildHeatmapOption,
  buildParallelOption,
  getOptimizerChartTheme,
} from './optimizerChartOptions';
import { useOptimizerWorker } from './useOptimizerWorker';

interface EfficiencyOptimizerProps {
  plugin: TopologyPlugin;
  params: Record<string, number | string>;
  components: ComponentConfig;
  ranges: Record<string, SliderRange>;
  isDark: boolean;
  onApply: (values: Record<string, number | string>) => void;
}

const GRID_N = 40;
const PARALLEL_SAMPLES = 240;

function Ctl({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function getAxisBounds(
  field: InputFieldSchema,
  ranges: Record<string, SliderRange>,
): AxisSpec {
  const r = ranges[field.key];
  return {
    key: field.key,
    min: r?.min ?? field.min ?? 0,
    max: r?.max ?? field.max ?? 1000,
  };
}

export function EfficiencyOptimizer({
  plugin,
  params,
  components,
  ranges,
  isDark,
  onApply,
}: EfficiencyOptimizerProps) {
  const [open, setOpen] = useState(false);
  const [xKey, setXKey] = useState('fsw_kHz');
  const [yKey, setYKey] = useState('inductance_uH');
  const [sliceKey, setSliceKey] = useState('');
  const [sliceVal, setSliceVal] = useState(0);
  const [objective, setObjective] = useState<Objective>('rated');
  const [tjLimit, setTjLimit] = useState<number | null>(150);
  const [tab, setTab] = useState<'heatmap' | 'parallel'>('heatmap');

  const {
    gridResult,
    gridLoading,
    progress,
    parallelResult,
    parallelLoading,
    optResult,
    optLoading,
    runGrid,
    runParallel,
    runOptimize: dispatchOptimize,
    invalidateDerived,
    terminate,
  } = useOptimizerWorker();

  const sweepFields = useMemo(() => {
    const powerGroup = plugin.inputSchema.find(
      (f) => f.key === plugin.loadPowerParamKey,
    )?.group;
    return plugin.inputSchema.filter(
      (f) => f.group === powerGroup && f.type === 'number',
    );
  }, [plugin]);

  const phaseField = useMemo(
    () => plugin.inputSchema.find((f) => f.type === 'phase-count'),
    [plugin],
  );

  const xField = sweepFields.find((f) => f.key === xKey) ?? sweepFields[0];
  const yField =
    sweepFields.find((f) => f.key === yKey && f.key !== xField?.key) ??
    sweepFields.find((f) => f.key !== xField?.key);
  const sliceOptions = useMemo(
    () =>
      [...sweepFields, ...(phaseField ? [phaseField] : [])].filter(
        (f) => f.key !== xField?.key && f.key !== yField?.key,
      ),
    [sweepFields, phaseField, xField, yField],
  );
  const sliceField = sliceOptions.find((f) => f.key === sliceKey);

  const xAxis = xField ? getAxisBounds(xField, ranges) : undefined;
  const yAxis = yField ? getAxisBounds(yField, ranges) : undefined;
  const sliceAxis = sliceField ? getAxisBounds(sliceField, ranges) : undefined;

  const activeAxes = useMemo<AxisSpec[]>(() => {
    const list: AxisSpec[] = [];
    if (xAxis) list.push(xAxis);
    if (yAxis) list.push(yAxis);
    return list;
  }, [xAxis?.key, xAxis?.min, xAxis?.max, yAxis?.key, yAxis?.min, yAxis?.max]);

  // 仅对与当前寻优轴/切片无关的固定参数生成稳定签名，避免调整被扫轴参数或无关滑块范围触发整张 40×40 网格重算
  const fixedContextKey = useMemo(() => {
    const swept = new Set<string>();
    if (xField) swept.add(xField.key);
    if (yField) swept.add(yField.key);
    if (sliceField) swept.add(sliceField.key);
    const entries = Object.keys(params)
      .filter((k) => !swept.has(k))
      .sort()
      .map((k) => [k, params[k]]);
    return JSON.stringify(entries);
  }, [params, xField, yField, sliceField]);

  const paramsRef = useRef(params);
  paramsRef.current = params;

  // 相数等切片维度固定不参与寻优：有切片取切片值，否则沿用当前设定
  const fixedParams = useMemo(
    () => (sliceField ? { [sliceField.key]: sliceVal } : undefined),
    [sliceField, sliceVal],
  );

  const xAxisKey = xAxis?.key;
  const xMin = xAxis?.min;
  const xMax = xAxis?.max;
  const yAxisKey = yAxis?.key;
  const yMin = yAxis?.min;
  const yMax = yAxis?.max;
  const sliceFieldKey = sliceField?.key;
  const effectiveSliceVal = sliceFieldKey ? sliceVal : undefined;

  useEffect(() => {
    if (
      !open ||
      !xAxisKey ||
      !yAxisKey ||
      xMin === undefined ||
      xMax === undefined ||
      yMin === undefined ||
      yMax === undefined
    ) {
      return;
    }
    // 配置变化立即作废旧结果；不能放在防抖定时器里，否则会抹掉其后返回的寻优结果
    invalidateDerived();
    const timer = window.setTimeout(() => {
      runGrid(plugin.id, paramsRef.current, components, {
        x: { key: xAxisKey, min: xMin, max: xMax },
        y: { key: yAxisKey, min: yMin, max: yMax },
        sliceKey: sliceFieldKey,
        sliceValue: effectiveSliceVal,
        objective,
        tjLimit,
        resolution: GRID_N,
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    open,
    plugin.id,
    xAxisKey,
    xMin,
    xMax,
    yAxisKey,
    yMin,
    yMax,
    sliceFieldKey,
    effectiveSliceVal,
    objective,
    tjLimit,
    fixedContextKey,
    components,
    invalidateDerived,
    runGrid,
  ]);

  useEffect(() => {
    if (!open || tab !== 'parallel' || parallelResult || parallelLoading) return;
    if (activeAxes.length === 0) return;
    runParallel(plugin.id, paramsRef.current, components, {
      axes: activeAxes,
      objective,
      tjLimit,
      samples: PARALLEL_SAMPLES,
      fixed: fixedParams,
    });
  }, [
    open,
    tab,
    parallelResult,
    parallelLoading,
    plugin.id,
    activeAxes,
    objective,
    tjLimit,
    fixedContextKey,
    components,
    fixedParams,
    runParallel,
  ]);

  const currentEval = useMemo(
    () => (open ? evaluatePoint(plugin, params, components, objective) : null),
    [open, plugin, params, components, objective],
  );

  const theme = useMemo(() => getOptimizerChartTheme(isDark), [isDark]);

  const heatOption = useMemo(
    () =>
      buildHeatmapOption({
        gridResult,
        gridLoading,
        gridResolution: GRID_N,
        xField,
        yField,
        theme,
      }),
    [gridResult, gridLoading, xField, yField, theme],
  );

  const parallelOption = useMemo(
    () =>
      buildParallelOption({
        parallelResult,
        parallelLoading,
        activeAxes,
        sweepFields,
        theme,
      }),
    [parallelResult, parallelLoading, activeAxes, sweepFields, theme],
  );

  const handleChartClick = (eventParams: echarts.ECElementEvent) => {
    if (
      tab !== 'heatmap' ||
      eventParams.seriesType !== 'heatmap' ||
      eventParams.seriesIndex !== 0
    ) {
      return;
    }
    if (!gridResult || !xField || !yField || !Array.isArray(eventParams.data)) {
      return;
    }
    const i = Number(eventParams.data[0]);
    const j = Number(eventParams.data[1]);
    if (!Number.isInteger(i) || !Number.isInteger(j)) return;
    const cell = gridResult.cells[j * GRID_N + i];
    if (!cell || cell.state !== 'ok') return;
    onApply({
      [xField.key]: cell.x,
      [yField.key]: cell.y,
      ...(sliceField ? { [sliceField.key]: sliceVal } : {}),
    });
  };

  const handleRunOptimize = () => {
    const best = gridResult?.best;
    dispatchOptimize(plugin.id, params, components, {
      axes: activeAxes,
      objective,
      tjLimit,
      start:
        best && xField && yField
          ? { [xField.key]: best.x, [yField.key]: best.y }
          : undefined,
      fixed: fixedParams,
    });
  };

  const fmtVal = (key: string, v: number) => {
    const f = sweepFields.find((sf) => sf.key === key);
    return `${f?.shortLabel ?? f?.label ?? key}=${v.toFixed(f?.precision ?? 2)}${f?.unit ?? ''}`;
  };

  const busy =
    (tab === 'heatmap' && gridLoading) || (tab === 'parallel' && parallelLoading);

  return (
    <CollapsibleSection
      title="多维效率寻优实验室"
      subtitle="2D 效率热力图 · 平行坐标探索 · 一键寻优（相数固定不参与）— 手动展开后才开始计算"
      defaultOpen={false}
      open={open}
      onOpenChange={(next) => {
        if (!next) terminate();
        setOpen(next);
      }}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Ctl
            label="X 轴"
            value={xField?.key ?? ''}
            onChange={(v) => {
              if (v === yField?.key) setYKey(xField?.key ?? '');
              setXKey(v);
            }}
            options={sweepFields.map((f) => ({
              value: f.key,
              label: `${f.label}${f.unit ? ` (${f.unit})` : ''}`,
            }))}
          />
          <Ctl
            label="Y 轴"
            value={yField?.key ?? ''}
            onChange={(v) => {
              if (v === xField?.key) setXKey(yField?.key ?? '');
              setYKey(v);
            }}
            options={sweepFields.map((f) => ({
              value: f.key,
              label: `${f.label}${f.unit ? ` (${f.unit})` : ''}`,
            }))}
          />
          <Ctl
            label="第三维切片"
            value={sliceField?.key ?? ''}
            onChange={(v) => {
              setSliceKey(v);
              const f = sliceOptions.find((sf) => sf.key === v);
              if (f) {
                const r = getAxisBounds(f, ranges);
                const cur = Number(params[f.key]);
                setSliceVal(
                  Math.min(
                    r.max,
                    Math.max(
                      r.min,
                      Number.isFinite(cur) ? cur : (r.min + r.max) / 2,
                    ),
                  ),
                );
              }
            }}
            options={[
              { value: '', label: '无（固定当前值）' },
              ...sliceOptions.map((f) => ({
                value: f.key,
                label: `${f.label}${f.unit ? ` (${f.unit})` : ''}`,
              })),
            ]}
          />
          <Ctl
            label="目标"
            value={objective}
            onChange={(v) => setObjective(v as Objective)}
            options={[
              { value: 'rated', label: '额定点效率' },
              { value: 'weighted', label: '全负载平均效率 (10~100%)' },
            ]}
          />
          <Ctl
            label="结温约束"
            value={tjLimit === null ? 'none' : String(tjLimit)}
            onChange={(v) => setTjLimit(v === 'none' ? null : Number(v))}
            options={[
              { value: 'none', label: '无限制' },
              { value: '125', label: 'Tj ≤ 125°C' },
              { value: '150', label: 'Tj ≤ 150°C' },
            ]}
          />
        </div>

        {sliceField && sliceAxis && (
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              {sliceField.label}
            </span>
            <input
              type="range"
              min={sliceAxis.min}
              max={sliceAxis.max}
              step={
                sliceField.type === 'phase-count'
                  ? 1
                  : (sliceAxis.max - sliceAxis.min) / 40
              }
              value={sliceVal}
              onChange={(e) => setSliceVal(Number(e.target.value))}
              className="lab-slider min-w-0 flex-1"
            />
            <span className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-cyan-700 dark:text-cyan-300">
              {sliceField.type === 'phase-count'
                ? sliceVal
                : sliceVal.toFixed(2)}{' '}
              {sliceField.unit ?? ''}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                ['heatmap', '效率热力图'],
                ['parallel', '平行坐标探索'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  tab === key
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'heatmap' && gridLoading && progress && (
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              计算中 {progress.done}/{progress.total} 行
            </span>
          )}
        </div>

        <div className="relative">
          <EChartBox
            option={tab === 'heatmap' ? heatOption : parallelOption}
            className="h-[380px] w-full"
            onClick={handleChartClick}
          />
          {busy && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex items-center gap-2 rounded-lg bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-cyan-200 backdrop-blur">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-cyan-300 border-t-transparent" />
                后台计算中…
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <button
            type="button"
            onClick={handleRunOptimize}
            disabled={optLoading || activeAxes.length === 0}
            className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-500 disabled:opacity-50"
          >
            {optLoading ? '寻优中…' : '一键寻优'}
          </button>
          {optResult ? (
            <>
              <span className="font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-200">
                效率{' '}
                <b className="text-cyan-700 dark:text-cyan-300">
                  {currentEval?.valid ? `${currentEval.eff.toFixed(2)}% → ` : ''}
                  {optResult.eff.toFixed(2)}%
                </b>
                {currentEval?.valid && (
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {' '}
                    (+{(optResult.eff - currentEval.eff).toFixed(2)} pp)
                  </span>
                )}{' '}
                · 损耗 {optResult.loss.toFixed(2)} W · Tj{' '}
                {optResult.tj.toFixed(1)}°C
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {Object.entries(optResult.values)
                  .map(([k, v]) => fmtVal(k, v))
                  .join(' · ')}
              </span>
              <button
                type="button"
                onClick={() => onApply({ ...optResult.values, ...fixedParams })}
                className="rounded-lg border border-cyan-500/50 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                应用到设计
              </button>
            </>
          ) : (
            !optLoading && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                在所选轴上多起点坐标下降与局部精修寻优，相数固定为切片/当前设定值不参与寻优，受结温约束与有效域过滤
              </span>
            )
          )}
        </div>
      </div>
    </CollapsibleSection>
  );
}
