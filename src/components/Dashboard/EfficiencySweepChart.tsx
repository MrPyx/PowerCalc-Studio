import { useDeferredValue, useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import { runParameterSweep } from '../../engine/simulator';
import type { ComponentConfig } from '../../types/components';
import type { TopologyPlugin } from '../../types/topology';
import type { SliderRange } from '../../utils/sliderRanges';
import { EChartBox } from './EChartBox';
import { getChartThemeTokens } from './echartsCore';
import { CollapsibleSection } from './CollapsibleSection';

interface EfficiencySweepChartProps {
  plugin: TopologyPlugin;
  params: Record<string, number | string>;
  components: ComponentConfig;
  ranges: Record<string, SliderRange>;
  isDark: boolean;
}

const SWEEP_SAMPLES = 21;

export function EfficiencySweepChart({
  plugin,
  params,
  components,
  ranges,
  isDark,
}: EfficiencySweepChartProps) {
  const [sweepKey, setSweepKey] = useState<string>(plugin.loadPowerParamKey);

  const sweepFields = useMemo(() => {
    const powerGroup = plugin.inputSchema.find(
      (f) => f.key === plugin.loadPowerParamKey,
    )?.group;
    return plugin.inputSchema.filter(
      (f) => f.group === powerGroup && f.type === 'number',
    );
  }, [plugin]);

  const field =
    sweepFields.find((f) => f.key === sweepKey) ??
    sweepFields.find((f) => f.key === plugin.loadPowerParamKey) ??
    sweepFields[0];

  const range: SliderRange = field
    ? (ranges[field.key] ?? { min: field.min ?? 0, max: field.max ?? 1000 })
    : { min: 0, max: 1000 };

  // The sweep re-runs the full simulation SWEEP_SAMPLES times; defer it so that
  // slider drags update KPIs/waveforms first and the sweep catches up afterwards.
  const deferredParams = useDeferredValue(params);
  const deferredComponents = useDeferredValue(components);
  const isSweepStale =
    deferredParams !== params || deferredComponents !== components;

  const sweep = useMemo(() => {
    if (!field) return [];
    return runParameterSweep(
      plugin,
      deferredParams,
      deferredComponents,
      field.key,
      range.min,
      range.max,
      SWEEP_SAMPLES,
    );
  }, [plugin, deferredParams, deferredComponents, field, range.min, range.max]);

  const option = useMemo<echarts.EChartsOption>(() => {
    const { textColor, gridColor, tooltipBg } = getChartThemeTokens(isDark);

    if (!field || sweep.length === 0) {
      return {
        title: {
          text: '当前扫描范围内无有效工作点（请检查参数约束，如 V_H > V_L）',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const unit = field.unit ?? '';
    const span = range.max - range.min;
    const axisDecimals = span >= 200 ? 0 : span >= 20 ? 1 : 2;
    const minEff = Math.min(...sweep.map((p) => p.efficiency_pct));
    const yEffMin = Math.max(0, Math.floor((minEff - 1.5) * 2) / 2);
    const currentVal = Number(params[field.key]);
    const showCurrentMark =
      Number.isFinite(currentVal) && currentVal >= range.min && currentVal <= range.max;

    let maxIdx = 0;
    sweep.forEach((p, i) => {
      if (p.efficiency_pct > sweep[maxIdx].efficiency_pct) maxIdx = i;
    });
    const maxFrac = (sweep[maxIdx].xValue - range.min) / span;
    const pinShift = maxFrac < 0.02 ? 16 : maxFrac > 0.98 ? -16 : 0;

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 12,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (
          tooltipParams: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const first = Array.isArray(tooltipParams)
            ? tooltipParams[0]
            : tooltipParams;
          if (!first) return '';
          const pt = sweep[first.dataIndex];
          if (!pt) return '';
          return [
            `<b>${field.shortLabel ?? field.label} = ${pt.xValue.toFixed(field.precision ?? 2)} ${unit}</b> · ${pt.conductionMode}`,
            `负载功率: ${pt.pOut_W.toFixed(0)} W`,
            `整机效率: <b style="color:#22d3ee">${pt.efficiency_pct.toFixed(2)}%</b>`,
            `系统总损耗: <b style="color:#f59e0b">${pt.totalLoss_W.toFixed(2)} W</b>`,
            `最高结温: ${pt.maxTj_C.toFixed(1)} °C`,
          ].join('<br/>');
        },
      },
      legend: {
        top: 0,
        right: 12,
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: {
        left: 52,
        right: 54,
        top: 52,
        bottom: 42,
      },
      xAxis: {
        type: 'value',
        min: range.min,
        max: range.max,
        name: `${field.shortLabel ?? field.label} (${unit})`,
        nameLocation: 'middle',
        nameGap: 28,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (val: number) => val.toFixed(axisDecimals),
        },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value',
          name: '效率 (%)',
          min: yEffMin,
          max: 100,
          nameTextStyle: { color: isDark ? '#22d3ee' : '#0284c7', fontSize: 11 },
          axisLabel: {
            color: textColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '总损耗 (W)',
          nameTextStyle: { color: isDark ? '#f59e0b' : '#d97706', fontSize: 11 },
          axisLabel: {
            color: textColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}W',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '整机效率 (%)',
          type: 'line',
          yAxisIndex: 0,
          smooth: 0.25,
          symbol: 'circle',
          symbolSize: 5,
          data: sweep.map((p) => [p.xValue, Number(p.efficiency_pct.toFixed(2))]),
          lineStyle: { width: 2.6, color: isDark ? '#22d3ee' : '#0284c7' },
          itemStyle: { color: isDark ? '#22d3ee' : '#0284c7' },
          markPoint: {
            symbolSize: 38,
            symbolOffset: [pinShift, 0],
            data: [{ type: 'max', name: '峰值效率', valueDim: 'y' }],
            label: {
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              formatter: (p: echarts.DefaultLabelFormatterCallbackParams) =>
                `${Number(p.value).toFixed(1)}%`,
            },
          },
          markLine: showCurrentMark
            ? {
                silent: true,
                symbol: 'none',
                lineStyle: {
                  color: isDark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(100, 116, 139, 0.55)',
                  type: 'dotted',
                  width: 1.2,
                },
                label: {
                  formatter: '当前设定',
                  position: 'insideStartTop',
                  rotate: 0,
                  color: textColor,
                  fontSize: 10,
                  backgroundColor: tooltipBg,
                  padding: [2, 4],
                  borderRadius: 3,
                },
                data: [{ xAxis: currentVal }],
              }
            : undefined,
        },
        {
          name: '总损耗 (W)',
          type: 'line',
          yAxisIndex: 1,
          smooth: 0.25,
          symbol: 'none',
          data: sweep.map((p) => [p.xValue, Number(p.totalLoss_W.toFixed(2))]),
          lineStyle: {
            width: 2,
            type: 'dashed',
            color: isDark ? '#f59e0b' : '#d97706',
          },
          itemStyle: { color: isDark ? '#f59e0b' : '#d97706' },
          areaStyle: {
            color: isDark
              ? 'rgba(245, 158, 11, 0.08)'
              : 'rgba(217, 119, 6, 0.08)',
          },
        },
      ],
    };
  }, [sweep, field, range.min, range.max, params, isDark]);

  const fmtBound = (v: number) =>
    Number.isInteger(v) ? String(v) : v.toFixed(2);

  return (
    <CollapsibleSection
      title="效率与总损耗扫描曲线"
      subtitle={
        field
          ? `扫描 ${field.label}：${fmtBound(range.min)} ~ ${fmtBound(range.max)} ${field.unit ?? ''}（取自滑块上下限）· 其余参数固定于当前设定值 · 每点独立电-热耦合迭代求解`
          : '暂无可扫描参数'
      }
      actions={
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
          扫描参数
          <select
            value={field?.key ?? ''}
            onChange={(e) => setSweepKey(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          >
            {sweepFields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
                {f.unit ? ` (${f.unit})` : ''}
              </option>
            ))}
          </select>
        </label>
      }
    >
      <div
        aria-busy={isSweepStale}
        className={`transition-opacity duration-150 ${isSweepStale ? 'opacity-60' : ''}`}
      >
        <EChartBox option={option} className="h-[270px] w-full" />
      </div>
    </CollapsibleSection>
  );
}