import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import { Activity, RotateCcw } from 'lucide-react';
import {
  calculateInductorDcBiasCurve,
  type InductorDesignInput,
  type InductorDesignResult,
} from '../../engine/magneticsDesigner';
import { EChartBox } from '../Dashboard/EChartBox';

interface DcBiasCurveCardProps {
  input: InductorDesignInput;
  result: InductorDesignResult;
  isDark: boolean;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const v = Number(trimmed);
  return Number.isFinite(v) ? v : null;
}

function fmtInductance(uH: number): string {
  if (!Number.isFinite(uH)) return '—';
  if (uH >= 1000) return `${(uH / 1000).toFixed(2)} mH`;
  if (uH >= 100) return `${uH.toFixed(1)} µH`;
  if (uH >= 10) return `${uH.toFixed(2)} µH`;
  return `${uH.toFixed(3)} µH`;
}

function fmtAxisTick(val: number, span: number): string {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) < 1e-9) return '0';
  if (span >= 100) return val.toFixed(0);
  if (span >= 10) return Number(val.toFixed(1)).toString();
  if (span >= 1) return Number(val.toFixed(2)).toString();
  return Number(val.toFixed(3)).toString();
}

export function DcBiasCurveCard({
  input,
  result,
  isDark,
}: DcBiasCurveCardProps) {
  const [xMinText, setXMinText] = useState('');
  const [xMaxText, setXMaxText] = useState('');
  const [yMinText, setYMinText] = useState('');
  const [yMaxText, setYMaxText] = useState('');
  const [showTemp25Ref, setShowTemp25Ref] = useState(true);

  const customXMin = parseOptionalNumber(xMinText);
  const customXMax = parseOptionalNumber(xMaxText);
  const customYMin = parseOptionalNumber(yMinText);
  const customYMax = parseOptionalNumber(yMaxText);

  const hasCustomRange =
    xMinText.trim() !== '' ||
    xMaxText.trim() !== '' ||
    yMinText.trim() !== '' ||
    yMaxText.trim() !== '';

  // Base auto bounds first so placeholders & fallback stay stable
  const autoBase = useMemo(
    () => calculateInductorDcBiasCurve(input, result, { sampleCount: 40 }),
    [input, result],
  );

  const effectiveXMinRaw = customXMin !== null ? Math.max(0, customXMin) : 0;
  const effectiveXMaxRaw =
    customXMax !== null ? customXMax : autoBase.suggestedXMax_A;
  const xRangeInvalid = effectiveXMaxRaw <= effectiveXMinRaw;

  const xMin = xRangeInvalid ? 0 : effectiveXMinRaw;
  const xMax = xRangeInvalid ? autoBase.suggestedXMax_A : effectiveXMaxRaw;

  const effectiveYMinRaw = customYMin !== null ? Math.max(0, customYMin) : 0;
  const effectiveYMaxRaw =
    customYMax !== null ? customYMax : autoBase.suggestedYMax_uH;
  const yRangeInvalid = effectiveYMaxRaw <= effectiveYMinRaw;

  const yMin = yRangeInvalid ? 0 : effectiveYMinRaw;
  const yMax = yRangeInvalid ? autoBase.suggestedYMax_uH : effectiveYMaxRaw;

  const curve = useMemo(
    () =>
      calculateInductorDcBiasCurve(input, result, {
        xMin_A: xMin,
        xMax_A: xMax,
        sampleCount: 140,
      }),
    [input, result, xMin, xMax],
  );

  const handleResetRange = () => {
    setXMinText('');
    setXMaxText('');
    setYMinText('');
    setYMaxText('');
  };

  const option = useMemo<echarts.EChartsOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark
      ? 'rgba(51, 65, 85, 0.45)'
      : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    const xSpan = Math.max(1e-6, xMax - xMin);
    const ySpan = Math.max(1e-6, yMax - yMin);

    const opData = curve.pointsOp.map((pt) => [pt.iDc_A, pt.inductance_uH]);
    const ref25Data =
      showTemp25Ref && curve.hasTemp25Ref
        ? curve.points25.map((pt) => [pt.iDc_A, pt.inductance_uH])
        : [];

    const markLineData: NonNullable<
      echarts.LineSeriesOption['markLine']
    >['data'] = [];

    const l80 = curve.l0_uH * 0.8;
    const l70 = curve.l0_uH * 0.7;
    if (l80 >= yMin && l80 <= yMax && curve.l0_uH > 0) {
      markLineData.push({
        yAxis: l80,
        lineStyle: { color: '#f59e0b', type: 'dashed', width: 1.1 },
        label: {
          formatter: '-20%',
          position: 'insideEndTop',
          color: isDark ? '#fbbf24' : '#b45309',
          fontSize: 9,
          fontFamily: 'JetBrains Mono, monospace',
        },
      });
    }
    if (l70 >= yMin && l70 <= yMax && curve.l0_uH > 0) {
      markLineData.push({
        yAxis: l70,
        lineStyle: { color: '#f43f5e', type: 'dashed', width: 1.1 },
        label: {
          formatter: '-30%',
          position: 'insideEndBottom',
          color: isDark ? '#fb7185' : '#be123c',
          fontSize: 9,
          fontFamily: 'JetBrains Mono, monospace',
        },
      });
    }

    const addVerticalMark = (
      xVal: number,
      name: string,
      color: string,
      pos: 'insideEndTop' | 'insideMiddleTop' | 'insideStartTop',
    ) => {
      if (xVal > xMin && xVal <= xMax) {
        markLineData.push({
          xAxis: xVal,
          lineStyle: { color, type: 'dotted', width: 1.3 },
          label: {
            formatter: `${name} ${xVal.toFixed(1)}A`,
            position: pos,
            color,
            fontSize: 9.5,
            fontWeight: 'bold',
            fontFamily: 'JetBrains Mono, monospace',
          },
        });
      }
    };

    if (result.effectiveIDc_A > 0) {
      addVerticalMark(
        result.effectiveIDc_A,
        'I_dc',
        isDark ? '#22d3ee' : '#0284c7',
        'insideStartTop',
      );
    }
    if (
      result.effectiveIPeak_A > 0 &&
      Math.abs(result.effectiveIPeak_A - result.effectiveIDc_A) > xSpan * 0.03
    ) {
      addVerticalMark(
        result.effectiveIPeak_A,
        'I_pk',
        isDark ? '#fbbf24' : '#d97706',
        'insideMiddleTop',
      );
    }
    if (
      result.effectiveIOcp_A > 0 &&
      Math.abs(result.effectiveIOcp_A - result.effectiveIPeak_A) > xSpan * 0.03
    ) {
      addVerticalMark(
        result.effectiveIOcp_A,
        'I_ocp',
        isDark ? '#c084fc' : '#7c3aed',
        'insideEndTop',
      );
    }

    const series: echarts.SeriesOption[] = [
      {
        name: `L(I_dc) @ ${curve.operatingTemp_C}°C`,
        type: 'line',
        data: opData,
        showSymbol: false,
        smooth: false,
        lineStyle: {
          color: isDark ? '#22d3ee' : '#0284c7',
          width: 2.4,
        },
        itemStyle: { color: isDark ? '#22d3ee' : '#0284c7' },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              {
                offset: 0,
                color: isDark
                  ? 'rgba(34, 211, 238, 0.22)'
                  : 'rgba(2, 132, 199, 0.16)',
              },
              {
                offset: 1,
                color: isDark
                  ? 'rgba(34, 211, 238, 0.01)'
                  : 'rgba(2, 132, 199, 0.01)',
              },
            ],
          },
        },
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          data: markLineData,
        },
      },
    ];

    if (ref25Data.length > 0) {
      series.push({
        name: '25°C 参考',
        type: 'line',
        data: ref25Data,
        showSymbol: false,
        smooth: false,
        lineStyle: {
          color: isDark ? '#34d399' : '#059669',
          width: 1.5,
          type: 'dashed',
        },
        itemStyle: { color: isDark ? '#34d399' : '#059669' },
      });
    }

    return {
      animationDuration: 220,
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (
          params: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const list = Array.isArray(params) ? params : [params];
          const first = list[0];
          if (!first || typeof first.dataIndex !== 'number') return '';
          const idx = first.dataIndex;
          const pt = curve.pointsOp[idx];
          if (!pt) return '';
          const pt25 =
            showTemp25Ref && curve.hasTemp25Ref ? curve.points25[idx] : null;
          const bPct =
            curve.bsatOp_mT > 0 ? (pt.b_mT / curve.bsatOp_mT) * 100 : 0;
          const lines = [
            `<b>I_dc = ${pt.iDc_A.toFixed(2)} A</b>`,
            `<span style="color:${isDark ? '#22d3ee' : '#0284c7'}">●</span> ${curve.operatingTemp_C}°C 电感: <b>${fmtInductance(pt.inductance_uH)}</b> (${pt.retentionPct.toFixed(1)}%)`,
            `磁通密度 B: <b>${pt.b_mT.toFixed(1)} mT</b> (${bPct.toFixed(1)}% B_sat)`,
          ];
          if (pt25) {
            lines.push(
              `<span style="color:${isDark ? '#34d399' : '#059669'}">●</span> 25°C 参考: <b>${fmtInductance(pt25.inductance_uH)}</b> (${pt25.retentionPct.toFixed(1)}%)`,
            );
          }
          return lines.join('<br/>');
        },
      },
      legend: {
        top: 0,
        right: 8,
        itemWidth: 14,
        itemHeight: 8,
        textStyle: { color: textColor, fontSize: 10.5 },
      },
      grid: {
        left: 52,
        right: 18,
        top: 32,
        bottom: 40,
      },
      xAxis: {
        type: 'value',
        min: xMin,
        max: xMax,
        name: '直流偏置电流 I_dc (A)',
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (val: number) => fmtAxisTick(val, xSpan),
        },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: {
          show: true,
          lineStyle: { color: gridColor, type: 'dashed' },
        },
      },
      yAxis: {
        type: 'value',
        min: yMin,
        max: yMax,
        name: '电感量 L (µH)',
        nameTextStyle: {
          color: textColor,
          fontSize: 10.5,
          padding: [0, 0, 0, 12],
        },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (val: number) => fmtAxisTick(val, ySpan),
        },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: {
          show: true,
          lineStyle: { color: gridColor, type: 'dashed' },
        },
      },
      series,
    };
  }, [curve, isDark, result, showTemp25Ref, xMin, xMax, yMin, yMax]);

  const ocpToneCls =
    curve.atIOcp.retentionPct < 70
      ? 'text-rose-600 dark:text-rose-400'
      : curve.atIOcp.retentionPct < 85
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-emerald-600 dark:text-emerald-400';

  const axisInputCls =
    'w-16 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-cyan-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            电感直流偏置曲线 L(I_dc)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {curve.hasTemp25Ref ? (
            <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <input
                type="checkbox"
                checked={showTemp25Ref}
                onChange={(e) => setShowTemp25Ref(e.target.checked)}
                className="h-3 w-3 accent-emerald-500"
              />
              <span>25°C 参考</span>
            </label>
          ) : null}
          <span className="font-mono text-[10px] text-slate-400">
            B_sat({curve.operatingTemp_C}°C) = {curve.bsatOp_mT.toFixed(0)} mT
          </span>
        </div>
      </div>

      {/* Key Saturation Summary Strip */}
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-900/70 sm:grid-cols-4">
        <div className="px-1.5 py-0.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            零偏置电感 L₀
          </div>
          <div className="font-mono font-bold text-slate-800 dark:text-slate-100">
            {fmtInductance(curve.l0_uH)}
          </div>
        </div>
        <div className="px-1.5 py-0.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            I_sat (-20%)
          </div>
          <div className="font-mono font-bold text-amber-600 dark:text-amber-400">
            {curve.iSat20_A !== null ? `${curve.iSat20_A.toFixed(1)} A` : '—'}
          </div>
        </div>
        <div className="px-1.5 py-0.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            I_sat (-30%)
          </div>
          <div className="font-mono font-bold text-rose-600 dark:text-rose-400">
            {curve.iSat30_A !== null ? `${curve.iSat30_A.toFixed(1)} A` : '—'}
          </div>
        </div>
        <div className="px-1.5 py-0.5">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            L @ I_ocp ({result.effectiveIOcp_A.toFixed(1)}A)
          </div>
          <div className={`font-mono font-bold ${ocpToneCls}`}>
            {fmtInductance(curve.atIOcp.l_uH)}{' '}
            <span className="text-[10px] font-semibold">
              ({curve.atIOcp.retentionPct.toFixed(0)}%)
            </span>
          </div>
        </div>
      </div>

      {/* Custom X / Y Axis Range Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900/50">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              X 轴 (A):
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={xMinText}
              onChange={(e) => setXMinText(e.target.value)}
              placeholder="0"
              aria-label="X轴电流最小值"
              className={axisInputCls}
            />
            <span className="text-slate-400">~</span>
            <input
              type="number"
              min={0}
              step="any"
              value={xMaxText}
              onChange={(e) => setXMaxText(e.target.value)}
              placeholder={String(autoBase.suggestedXMax_A)}
              aria-label="X轴电流最大值"
              className={axisInputCls}
            />
          </div>

          <div className="flex items-center gap-1">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Y 轴 (µH):
            </span>
            <input
              type="number"
              min={0}
              step="any"
              value={yMinText}
              onChange={(e) => setYMinText(e.target.value)}
              placeholder="0"
              aria-label="Y轴电感最小值"
              className={axisInputCls}
            />
            <span className="text-slate-400">~</span>
            <input
              type="number"
              min={0}
              step="any"
              value={yMaxText}
              onChange={(e) => setYMaxText(e.target.value)}
              placeholder={String(autoBase.suggestedYMax_uH)}
              aria-label="Y轴电感最大值"
              className={axisInputCls}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {xRangeInvalid || yRangeInvalid ? (
            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
              上限需大于下限
            </span>
          ) : null}
          <button
            type="button"
            onClick={handleResetRange}
            disabled={!hasCustomRange}
            title="恢复自动横纵坐标范围"
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 transition enabled:hover:border-cyan-500/60 enabled:hover:text-cyan-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:enabled:hover:text-cyan-300"
          >
            <RotateCcw className="h-3 w-3" />
            自动范围
          </button>
        </div>
      </div>

      {/* Interactive ECharts Plot */}
      <EChartBox option={option} className="h-64 w-full" />

      {/* Engineering Note */}
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400 dark:text-slate-500">
        <span>
          基于非线性铁氧体 B-H 饱和曲线与气隙磁阻联合求解（计及温度 B_sat(T) 折减）
        </span>
        {result.effectiveIDc_A > 0 ? (
          <span className="font-mono">
            L(I_dc={result.effectiveIDc_A.toFixed(1)}A) ≈{' '}
            {fmtInductance(curve.atIDc.l_uH)} ({curve.atIDc.retentionPct.toFixed(1)}%)
          </span>
        ) : null}
      </div>
    </div>
  );
}
