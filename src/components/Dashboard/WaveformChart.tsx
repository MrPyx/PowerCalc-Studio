import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { TopologyStressResult } from '../../types/topology';
import { EChartBox } from './EChartBox';
import { CollapsibleSection } from './CollapsibleSection';

interface WaveformChartProps {
  stress: TopologyStressResult;
  isDark: boolean;
}

const PHASE_COLORS = [
  '#38bdf8',
  '#818cf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
];

interface WaveStats {
  peak: number;
  valley: number;
  pp: number;
  rms: number;
  acRms: number;
  avg: number;
}

function computeStats(values: number[]): WaveStats {
  let peak = -Infinity;
  let valley = Infinity;
  let sum = 0;
  let sumSq = 0;
  for (const v of values) {
    if (v > peak) peak = v;
    if (v < valley) valley = v;
    sum += v;
    sumSq += v * v;
  }
  const n = values.length;
  const avg = sum / n;
  const rms = Math.sqrt(sumSq / n);
  const acRms = Math.sqrt(Math.max(0, rms * rms - avg * avg));
  return {
    peak,
    valley,
    pp: peak - valley,
    rms,
    acRms,
    avg,
  };
}

export function WaveformChart({ stress, isDark }: WaveformChartProps) {
  const [viewMode, setViewMode] = useState<'inductor' | 'capacitor'>('inductor');

  const option = useMemo<echarts.EChartsCoreOption>(() => {
    const wf = stress.waveforms;
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';
    const tooltipBorder = isDark ? '#334155' : '#cbd5e1';
    const tooltipTextColor = isDark ? '#e2e8f0' : '#0f172a';

    if (!stress.valid || !wf) {
      return {
        title: {
          text: '暂无有效波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const xData = wf.time_us;
    const series: echarts.SeriesOption[] = [];
    const statsMap = new Map<string, WaveStats>();

    const baseYAxis = {
      type: 'value' as const,
      nameTextStyle: { color: textColor, fontSize: 11 },
      nameGap: 14,
      axisLabel: {
        color: textColor,
        fontSize: 11,
        fontFamily: 'JetBrains Mono, monospace',
      },
      splitLine: { lineStyle: { color: gridColor } },
    };

    const dualAxis = viewMode === 'inductor';
    let yAxes: echarts.EChartsCoreOption[];

    if (viewMode === 'inductor') {
      wf.phaseCurrents.forEach((ph, idx) => {
        const color = PHASE_COLORS[idx % PHASE_COLORS.length];
        statsMap.set(ph.name, computeStats(ph.values));
        series.push({
          name: ph.name,
          type: 'line',
          data: ph.values,
          showSymbol: false,
          smooth: false,
          lineStyle: {
            width: 1.5,
            type: 'dashed',
            color,
            opacity: 0.68,
          },
          itemStyle: { color },
          z: 2,
        });
      });

      const totalName = `${wf.totalCurrent.name} (总电流)`;
      statsMap.set(totalName, computeStats(wf.totalCurrent.values));

      series.push({
        name: totalName,
        type: 'line',
        data: wf.totalCurrent.values,
        yAxisIndex: 1,
        showSymbol: false,
        smooth: false,
        lineStyle: {
          width: 2.8,
          color: isDark ? '#22d3ee' : '#0284c7',
        },
        itemStyle: { color: isDark ? '#22d3ee' : '#0284c7' },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: {
            color: isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.4)',
            type: 'dotted',
            width: 1,
          },
          label: { show: false },
          data: [{ yAxis: 0 }],
        },
        z: 5,
      });

      yAxes = [
        { ...baseYAxis, name: '相电流 (A)' },
        {
          ...baseYAxis,
          name: '总电流 (A)',
          position: 'right',
          splitLine: { show: false },
        },
      ];
    } else {
      const highName = `${wf.highSideBusRipple.name} (AC纹波)`;
      const lowName = `${wf.lowSideBusRipple.name} (AC纹波)`;
      statsMap.set(highName, computeStats(wf.highSideBusRipple.values));
      statsMap.set(lowName, computeStats(wf.lowSideBusRipple.values));

      series.push(
        {
          name: highName,
          type: 'line',
          data: wf.highSideBusRipple.values,
          showSymbol: false,
          lineStyle: {
            width: 2,
            color: isDark ? '#f59e0b' : '#d97706',
          },
          itemStyle: { color: isDark ? '#f59e0b' : '#d97706' },
        },
        {
          name: lowName,
          type: 'line',
          data: wf.lowSideBusRipple.values,
          showSymbol: false,
          lineStyle: {
            width: 2.2,
            color: isDark ? '#22d3ee' : '#0284c7',
          },
          itemStyle: { color: isDark ? '#22d3ee' : '#0284c7' },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: {
              color: isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(100, 116, 139, 0.4)',
              type: 'dotted',
            },
            label: { show: false },
            data: [{ yAxis: 0 }],
          },
        },
      );

      yAxes = [{ ...baseYAxis, name: '纹波电流 (A)' }];
    }

    const fmt = (v: number) => v.toFixed(2);
    const statsRow = (label: string, value: number) =>
      `<div style="display:flex;justify-content:space-between;gap:18px;line-height:1.7">` +
      `<span style="opacity:0.75">${label}</span><span>${fmt(value)} A</span></div>`;

    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: tooltipBorder,
        textStyle: {
          color: tooltipTextColor,
          fontSize: 12,
          fontFamily: 'JetBrains Mono, monospace',
        },
        axisPointer: {
          type: 'cross',
          lineStyle: { color: isDark ? '#38bdf8' : '#0284c7', width: 1 },
        },
        valueFormatter: (val: unknown) => `${Number(val).toFixed(2)} A`,
      },
      legend: {
        top: 0,
        left: 8,
        textStyle: { color: textColor, fontSize: 11 },
        itemWidth: 18,
        itemHeight: 8,
        tooltip: {
          show: true,
          backgroundColor: tooltipBg,
          borderColor: tooltipBorder,
          padding: [8, 12],
          textStyle: {
            color: tooltipTextColor,
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
          },
          formatter: (params: { name: string }) => {
            const stats = statsMap.get(params.name);
            if (!stats) return params.name;
            return (
              `<div style="font-weight:700;margin-bottom:4px">${params.name}</div>` +
              statsRow('峰值', stats.peak) +
              statsRow('谷值', stats.valley) +
              statsRow('峰峰值', stats.pp) +
              statsRow('直流有效值 (RMS)', stats.rms) +
              statsRow('交流有效值 (AC RMS)', stats.acRms) +
              statsRow('直流平均值 (AVG)', stats.avg)
            );
          },
        },
      },
      grid: {
        left: 52,
        right: dualAxis ? 58 : 52,
        top: 56,
        bottom: dualAxis ? 66 : 54,
      },
      xAxis: {
        type: 'category',
        data: xData,
        boundaryGap: false,
        name: 't (µs)',
        nameLocation: dualAxis ? 'center' : 'end',
        nameGap: dualAxis ? 28 : 16,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridColor } },
        axisLabel: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: (val: string) => Number(val).toFixed(1),
        },
        splitLine: {
          show: true,
          lineStyle: { color: gridColor, type: 'dashed' },
        },
      },
      yAxis: yAxes,
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: 0,
          filterMode: 'none',
        },
        {
          type: 'slider',
          xAxisIndex: 0,
          height: 18,
          bottom: 8,
          borderColor: 'transparent',
          backgroundColor: isDark ? 'rgba(30,41,59,0.5)' : 'rgba(226,232,240,0.6)',
          fillerColor: 'rgba(34,211,238,0.18)',
          handleStyle: { color: '#22d3ee' },
          textStyle: { color: textColor, fontSize: 10 },
        },
      ],
      series,
    };
  }, [stress, viewMode, isDark]);

  return (
    <CollapsibleSection
      title="时域电流波形示波器 (2 个开关周期 · 2400 点/周期精确合成)"
      subtitle={
        viewMode === 'inductor'
          ? `虚线展示第 1~${stress.phaseCount} 相电感电流，高亮实线为交错叠加总电流 I_L,total（支持滚轮缩放与拖动，悬停图例查看峰谷/有效值统计）`
          : '展示高压侧与低压侧母线电容交流纹波电流波形（均方根用于精确计算电容 ESR 损耗，悬停图例查看统计）'
      }
      actions={
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setViewMode('inductor')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === 'inductor'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            多相电感电流
          </button>
          <button
            type="button"
            onClick={() => setViewMode('capacitor')}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              viewMode === 'capacitor'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            母线电容纹波电流
          </button>
        </div>
      }
    >
      <EChartBox option={option} className="h-[320px] w-full" />
    </CollapsibleSection>
  );
}