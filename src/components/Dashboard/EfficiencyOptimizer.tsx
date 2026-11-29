import { useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  evaluatePoint,
  type AxisSpec,
  type GridResult,
  type Objective,
  type OptimizeResult,
  type ParallelResult,
} from '../../engine/optimizer';
import type { ComponentConfig } from '../../types/components';
import type { InputFieldSchema, TopologyPlugin } from '../../types/topology';
import type { SliderRange } from '../../utils/sliderRanges';
import { EChartBox } from './EChartBox';
import { CollapsibleSection } from './CollapsibleSection';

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
const EFF_COLORS = ['#7f1d1d', '#b45309', '#0e7490', '#15803d', '#4ade80'];

type WorkerReply =
  | { jobId: number; kind: 'progress'; done: number; total: number }
  | { jobId: number; kind: 'grid'; result?: GridResult; error?: string }
  | { jobId: number; kind: 'optimize'; result?: OptimizeResult | null; error?: string }
  | { jobId: number; kind: 'parallel'; result?: ParallelResult; error?: string };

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

  const [gridResult, setGridResult] = useState<GridResult | null>(null);
  const [gridLoading, setGridLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [parallelResult, setParallelResult] = useState<ParallelResult | null>(null);
  const [parallelLoading, setParallelLoading] = useState(false);
  const [optResult, setOptResult] = useState<OptimizeResult | null>(null);
  const [optLoading, setOptLoading] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const jobSeq = useRef(0);
  const latestGrid = useRef(0);
  const latestParallel = useRef(0);
  const latestOpt = useRef(0);

  const sweepFields = useMemo(() => {
    const powerGroup = plugin.inputSchema.find(
      (f) => f.key === plugin.loadPowerParamKey,
    )?.group;
    return plugin.inputSchema.filter(
      (f) => f.group === powerGroup && f.type === 'number',
    );
  }, [plugin]);

  const phaseField = plugin.inputSchema.find((f) => f.type === 'phase-count');

  const xField =
    sweepFields.find((f) => f.key === xKey) ?? sweepFields[0];
  const yField =
    sweepFields.find((f) => f.key === yKey && f.key !== xField?.key) ??
    sweepFields.find((f) => f.key !== xField?.key);
  const sliceOptions = [...sweepFields, ...(phaseField ? [phaseField] : [])].filter(
    (f) => f.key !== xField?.key && f.key !== yField?.key,
  );
  const sliceField = sliceOptions.find((f) => f.key === sliceKey);

  const axisSpec = (f: InputFieldSchema): AxisSpec => {
    const r = ranges[f.key];
    return { key: f.key, min: r?.min ?? f.min ?? 0, max: r?.max ?? f.max ?? 1000 };
  };

  const activeAxes = useMemo(() => {
    const list = [xField, yField].filter(Boolean) as InputFieldSchema[];
    return list.map(axisSpec);
  }, [xField, yField, ranges]);

  // 相数等切片维度固定不参与寻优：有切片取切片值，否则沿用当前设定
  const fixedParams = useMemo(
    () => (sliceField ? { [sliceField.key]: sliceVal } : undefined),
    [sliceField, sliceVal],
  );

  const ensureWorker = () => {
    if (workerRef.current) return workerRef.current;
    const worker = new Worker(
      new URL('../../engine/optimizerWorker.ts', import.meta.url),
      { type: 'module' },
    );
    worker.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data;
      if (msg.kind === 'progress') {
        if (msg.jobId === latestGrid.current) {
          setProgress({ done: msg.done, total: msg.total });
        }
        return;
      }
      if (msg.kind === 'grid' && msg.jobId === latestGrid.current) {
        setGridLoading(false);
        setProgress(null);
        if (msg.result) setGridResult(msg.result);
      } else if (msg.kind === 'parallel' && msg.jobId === latestParallel.current) {
        setParallelLoading(false);
        if (msg.result) setParallelResult(msg.result);
      } else if (msg.kind === 'optimize' && msg.jobId === latestOpt.current) {
        setOptLoading(false);
        setOptResult(msg.result ?? null);
      }
    };
    workerRef.current = worker;
    return worker;
  };

  const post = (kind: 'grid' | 'parallel' | 'optimize', req: unknown) => {
    const worker = ensureWorker();
    const jobId = ++jobSeq.current;
    if (kind === 'grid') latestGrid.current = jobId;
    if (kind === 'parallel') latestParallel.current = jobId;
    if (kind === 'optimize') latestOpt.current = jobId;
    worker.postMessage({ jobId, kind, pluginId: plugin.id, params, components, req });
  };

  useEffect(() => {
    if (!open || !xField || !yField) return;
    // 配置变化立即作废旧结果；不能放在防抖定时器里，否则会抹掉其后返回的寻优结果
    setOptResult(null);
    setParallelResult(null);
    const timer = setTimeout(() => {
      setGridLoading(true);
      post('grid', {
        x: axisSpec(xField),
        y: axisSpec(yField),
        sliceKey: sliceField?.key,
        sliceValue: sliceField ? sliceVal : undefined,
        objective,
        tjLimit,
        resolution: GRID_N,
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [open, xField, yField, sliceField, sliceVal, objective, tjLimit, params, components, ranges, plugin]);

  useEffect(() => {
    if (!open || tab !== 'parallel' || parallelResult || parallelLoading) return;
    if (activeAxes.length === 0) return;
    setParallelLoading(true);
    post('parallel', { axes: activeAxes, objective, tjLimit, samples: PARALLEL_SAMPLES, fixed: fixedParams });
  }, [open, tab, parallelResult, parallelLoading, activeAxes, objective, tjLimit, params, components, fixedParams]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const currentEval = useMemo(
    () => (open ? evaluatePoint(plugin, params, components, objective) : null),
    [open, plugin, params, components, objective],
  );

  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
  const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';
  const tooltipBorder = isDark ? '#334155' : '#cbd5e1';

  const heatOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!gridResult || !xField || !yField) {
      return {
        title: {
          text: gridLoading ? '计算中…' : '展开后选择参数轴开始计算',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }
    const ok = gridResult.cells.filter((c) => c.state === 'ok');
    const bad = gridResult.cells.filter((c) => c.state !== 'ok');
    if (ok.length === 0) {
      return {
        title: {
          text: '当前范围内无满足约束的工作点',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }
    const sortedEff = ok.map((c) => c.eff).sort((a, b) => a - b);
    const effMax = sortedEff[sortedEff.length - 1];
    // 色标聚焦高效率区（下十分位截断），避免少数低效格把整图拉成单色
    const scaleMin = sortedEff[Math.floor(sortedEff.length * 0.1)];
    const xSpan = gridResult.xs[GRID_N - 1] - gridResult.xs[0];
    const ySpan = gridResult.ys[GRID_N - 1] - gridResult.ys[0];
    const xDec = xSpan >= 200 ? 0 : xSpan >= 20 ? 1 : 2;
    const yDec = ySpan >= 200 ? 0 : ySpan >= 20 ? 1 : 2;
    const best = gridResult.best;

    return {
      animation: false,
      tooltip: {
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (p: unknown) => {
          const params = p as { seriesType: string; data: number[] };
          const [i, j] = params.data;
          const cell = gridResult.cells[j * GRID_N + i];
          if (!cell) return '';
          const head = `${xField.shortLabel ?? xField.label}=${cell.x.toFixed(xDec)} · ${yField.shortLabel ?? yField.label}=${cell.y.toFixed(yDec)}`;
          if (cell.state === 'invalid') return `${head}<br/>无效工作点（违反约束，如 V_H ≤ V_L）`;
          if (cell.state === 'overTemp') return `${head}<br/>效率 ${cell.eff.toFixed(2)}% · 结温 ${cell.tj.toFixed(1)}°C 超限`;
          return [
            head,
            `效率 ${cell.eff.toFixed(2)}% · 损耗 ${cell.loss.toFixed(2)} W`,
            `结温 ${cell.tj.toFixed(1)} °C`,
            '<span style="opacity:0.7">点击将该组合应用到设计</span>',
          ].join('<br/>');
        },
      },
      grid: { left: 70, right: 92, top: 26, bottom: 46 },
      xAxis: {
        type: 'category',
        data: gridResult.xs.map((v) => v.toFixed(xDec)),
        name: `${xField.shortLabel ?? xField.label}${xField.unit ? ` (${xField.unit})` : ''}`,
        nameLocation: 'middle',
        nameGap: 30,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 9, interval: 3 },
        axisLine: { lineStyle: { color: gridColor } },
        splitArea: { show: false },
      },
      yAxis: {
        type: 'category',
        data: gridResult.ys.map((v) => v.toFixed(yDec)),
        name: `${yField.shortLabel ?? yField.label}${yField.unit ? ` (${yField.unit})` : ''}`,
        nameLocation: 'middle',
        nameGap: 44,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 9, interval: 3 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      visualMap: [
        {
          seriesIndex: 0,
          min: scaleMin,
          max: effMax === scaleMin ? scaleMin + 1 : effMax,
          calculable: true,
          orient: 'vertical',
          right: 6,
          top: 'center',
          itemHeight: 130,
          precision: 2,
          formatter: (v: number) => `${v.toFixed(1)}%`,
          textStyle: { color: textColor, fontSize: 10 },
          inRange: { color: EFF_COLORS },
        },
        {
          // heatmap 系列必须绑定 visualMap；受限区域用隐藏色标固定为灰色
          seriesIndex: 1,
          show: false,
          min: 0,
          max: 1,
          inRange: { color: [isDark ? '#1e293b' : '#e2e8f0'] },
        },
      ],
      series: [
        {
          name: '效率',
          type: 'heatmap',
          data: ok.map((c) => [c.i, c.j, Number(c.eff.toFixed(3))]),
          progressive: 0,
          emphasis: { itemStyle: { borderColor: '#f8fafc', borderWidth: 1 } },
        },
        {
          name: '受限区域',
          type: 'heatmap',
          data: bad.map((c) => [c.i, c.j, 0]),
          progressive: 0,
          itemStyle: { opacity: 0.6 },
          emphasis: { disabled: true },
        },
        ...(best
          ? [
              {
                name: '最优点',
                type: 'scatter',
                data: [[best.i, best.j]],
                symbol: 'pin',
                symbolSize: 30,
                itemStyle: { color: '#f8fafc', borderColor: '#0f172a', borderWidth: 1 },
                label: {
                  show: true,
                  position: best.i > GRID_N * 0.7 ? 'left' : 'right',
                  distance: 4,
                  formatter: `最优 ${best.eff.toFixed(2)}%`,
                  color: isDark ? '#e2e8f0' : '#0f172a',
                  fontSize: 10,
                  backgroundColor: tooltipBg,
                  padding: [2, 4],
                  borderRadius: 3,
                },
                z: 10,
              },
            ]
          : []),
      ],
    };
  }, [gridResult, gridLoading, xField, yField, isDark, textColor, tooltipBg, tooltipBorder, gridColor]);

  const parallelOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!parallelResult || parallelResult.rows.length === 0) {
      return {
        title: {
          text: parallelLoading ? '采样计算中…' : '暂无满足约束的采样点',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }
    const dims = activeAxes.map((a) => {
      const f = sweepFields.find((sf) => sf.key === a.key);
      return {
        dim: a.key,
        name: `${f?.shortLabel ?? f?.label ?? a.key}${f?.unit ? ` (${f.unit})` : ''}`,
        min: a.min,
        max: a.max,
      };
    });
    return {
      animation: false,
      tooltip: {
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
      },
      parallel: {
        left: 70,
        right: 110,
        top: 36,
        bottom: 24,
        parallelAxisDefault: {
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 9 },
          axisLine: { lineStyle: { color: gridColor } },
          axisTick: { lineStyle: { color: gridColor } },
        },
      },
      parallelAxis: [
        ...dims.map((d, idx) => ({ ...d, dim: idx })),
        {
          dim: dims.length,
          name: '效率 (%)',
          min: parallelResult.effMin,
          max: parallelResult.effMax,
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 9, formatter: (v: number) => v.toFixed(1) },
          axisLine: { lineStyle: { color: gridColor } },
        },
      ],
      visualMap: {
        dimension: dims.length,
        min: parallelResult.effMin,
        max: parallelResult.effMax,
        calculable: true,
        orient: 'vertical',
        right: 6,
        top: 'center',
        itemHeight: 130,
        precision: 2,
        formatter: (v: number) => `${v.toFixed(1)}%`,
        textStyle: { color: textColor, fontSize: 10 },
        inRange: { color: EFF_COLORS },
      },
      series: [
        {
          type: 'parallel',
          lineStyle: { width: 1, opacity: 0.4 },
          emphasis: { lineStyle: { width: 2, opacity: 1 } },
          data: parallelResult.rows,
        },
      ],
    };
  }, [parallelResult, parallelLoading, activeAxes, sweepFields, isDark, textColor, tooltipBg, tooltipBorder, gridColor]);

  const handleChartClick = (p: unknown) => {
    const params = p as { seriesType: string; seriesIndex: number; data: number[] };
    if (tab !== 'heatmap' || params.seriesType !== 'heatmap' || params.seriesIndex !== 0) return;
    if (!gridResult || !xField || !yField) return;
    const [i, j] = params.data;
    const cell = gridResult.cells[j * GRID_N + i];
    if (!cell || cell.state !== 'ok') return;
    onApply({
      [xField.key]: cell.x,
      [yField.key]: cell.y,
      ...(sliceField ? { [sliceField.key]: sliceVal } : {}),
    });
  };

  const runOptimize = () => {
    setOptLoading(true);
    const best = gridResult?.best;
    post('optimize', {
      axes: activeAxes,
      objective,
      tjLimit,
      start: best && xField && yField ? { [xField.key]: best.x, [yField.key]: best.y } : undefined,
      fixed: fixedParams,
    });
  };

  const fmtVal = (key: string, v: number) => {
    const f = sweepFields.find((sf) => sf.key === key);
    return `${f?.shortLabel ?? f?.label ?? key}=${v.toFixed(f?.precision ?? 2)}${f?.unit ?? ''}`;
  };

  const busy = (tab === 'heatmap' && gridLoading) || (tab === 'parallel' && parallelLoading);

  return (
    <CollapsibleSection
      title="多维效率寻优实验室"
      subtitle="2D 效率热力图 · 平行坐标探索 · 一键寻优（相数固定不参与）— 手动展开后才开始计算"
      defaultOpen={false}
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          workerRef.current?.terminate();
          workerRef.current = null;
          setGridLoading(false);
          setParallelLoading(false);
          setOptLoading(false);
          setProgress(null);
        }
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
              options={sweepFields.map((f) => ({ value: f.key, label: `${f.label}${f.unit ? ` (${f.unit})` : ''}` }))}
            />
            <Ctl
              label="Y 轴"
              value={yField?.key ?? ''}
              onChange={(v) => {
                if (v === xField?.key) setXKey(yField?.key ?? '');
                setYKey(v);
              }}
              options={sweepFields.map((f) => ({ value: f.key, label: `${f.label}${f.unit ? ` (${f.unit})` : ''}` }))}
            />
            <Ctl
              label="第三维切片"
              value={sliceField?.key ?? ''}
              onChange={(v) => {
                setSliceKey(v);
                const f = sliceOptions.find((sf) => sf.key === v);
                if (f) {
                  const r = axisSpec(f);
                  const cur = Number(params[f.key]);
                  setSliceVal(
                    Math.min(r.max, Math.max(r.min, Number.isFinite(cur) ? cur : (r.min + r.max) / 2)),
                  );
                }
              }}
              options={[
                { value: '', label: '无（固定当前值）' },
                ...sliceOptions.map((f) => ({ value: f.key, label: `${f.label}${f.unit ? ` (${f.unit})` : ''}` })),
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

          {sliceField && (
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {sliceField.label}
              </span>
              <input
                type="range"
                min={axisSpec(sliceField).min}
                max={axisSpec(sliceField).max}
                step={sliceField.type === 'phase-count' ? 1 : (axisSpec(sliceField).max - axisSpec(sliceField).min) / 40}
                value={sliceVal}
                onChange={(e) => setSliceVal(Number(e.target.value))}
                className="lab-slider min-w-0 flex-1"
              />
              <span className="w-24 shrink-0 text-right font-mono text-[11px] tabular-nums text-cyan-700 dark:text-cyan-300">
                {sliceField.type === 'phase-count' ? sliceVal : sliceVal.toFixed(2)} {sliceField.unit ?? ''}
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
              onClick={runOptimize}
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
                  )}
                  {' '}· 损耗 {optResult.loss.toFixed(2)} W · Tj {optResult.tj.toFixed(1)}°C
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {Object.entries(optResult.values).map(([k, v]) => fmtVal(k, v)).join(' · ')}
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
                  在所选轴上多起点坐标下降寻优，相数固定为切片/当前设定值不参与寻优，受结温约束与有效域过滤
                </span>
              )
            )}
          </div>
      </div>
    </CollapsibleSection>
  );
}