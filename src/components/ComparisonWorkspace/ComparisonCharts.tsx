import { useMemo } from 'react';
import type { EChartsCoreOption } from 'echarts';
import type {
  ComparisonSnapshot,
  MagneticsComparisonSnapshot,
  TopologyComparisonSnapshot,
} from '../../types/comparisonWorkspace';
import { EChartBox } from '../Dashboard/EChartBox';
import { getChartThemeTokens } from '../Dashboard/echartsCore';

interface ComparisonChartsProps {
  kind: 'topology' | 'magnetics';
  snapshots: ComparisonSnapshot[];
  isDark: boolean;
}

function truncateLabel(name: string, maxLen = 18): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

export function ComparisonCharts({
  kind,
  snapshots,
  isDark,
}: ComparisonChartsProps) {
  const tokens = useMemo(() => getChartThemeTokens(isDark), [isDark]);

  const lossOption = useMemo<EChartsCoreOption>(() => {
    const categories = snapshots.map((s) => truncateLabel(s.name, 20));
    const sliceDefs: { key: string; label: string; color: string }[] = [];
    const seen = new Set<string>();
    for (const snap of snapshots) {
      for (const sl of snap.lossSlices) {
        if (seen.has(sl.key)) continue;
        seen.add(sl.key);
        sliceDefs.push({ key: sl.key, label: sl.label, color: sl.color });
      }
    }

    const series = sliceDefs.map((def, idx) => ({
      name: def.label,
      type: 'bar',
      stack: 'loss',
      barMaxWidth: 42,
      itemStyle: {
        color: def.color,
        borderRadius: idx === sliceDefs.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0],
      },
      data: snapshots.map((snap) => {
        const found = snap.lossSlices.find((s) => s.key === def.key);
        return Number((found?.value_W ?? 0).toFixed(2));
      }),
    }));

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const items = Array.isArray(params) ? params : [];
          if (items.length === 0) return '';
          const idx = items[0].dataIndex as number;
          const snap = snapshots[idx];
          const total = snap?.chartKpis.totalLoss_W ?? 0;
          const lines = items.map(
            (it: { marker?: string; seriesName?: string; value?: number }) =>
              `${it.marker ?? ''}${it.seriesName ?? ''}: <b>${Number(it.value ?? 0).toFixed(2)} W</b>`,
          );
          return `<div style="font-size:12px;line-height:1.6">
            <div style="font-weight:700;margin-bottom:4px">${snap?.name ?? ''}</div>
            ${lines.join('<br/>')}
            <div style="margin-top:4px;border-top:1px solid ${tokens.tooltipBorder};padding-top:3px;font-weight:700">
              总损耗: ${total.toFixed(2)} W
            </div>
          </div>`;
        },
      },
      legend: {
        top: 0,
        textStyle: { fontSize: 11, color: tokens.textColor },
      },
      grid: {
        top: 36,
        left: 48,
        right: 16,
        bottom: 42,
      },
      xAxis: {
        type: 'category',
        data: categories,
        axisLabel: {
          fontSize: 11,
          color: tokens.textColor,
          interval: 0,
          rotate: snapshots.length > 4 ? 18 : 0,
        },
      },
      yAxis: {
        type: 'value',
        name: '损耗 (W)',
        nameTextStyle: { fontSize: 11, color: tokens.mutedTextColor },
        axisLabel: { fontSize: 11, color: tokens.textColor },
      },
      series,
    };
  }, [snapshots, tokens]);

  const kpiOption = useMemo<EChartsCoreOption>(() => {
    const categories = snapshots.map((s) => truncateLabel(s.name, 20));

    if (kind === 'topology') {
      const topoSnaps = snapshots as TopologyComparisonSnapshot[];
      const effs = topoSnaps.map((s) => Number(s.chartKpis.efficiency_pct.toFixed(2)));
      const tjs = topoSnaps.map((s) => Number(s.chartKpis.maxTj_C.toFixed(1)));
      const minEff = Math.min(...effs.filter((v) => v > 0), 90);
      const yMinEff = Math.max(0, Math.floor((minEff - 2) / 2) * 2);

      return {
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow' },
        },
        legend: {
          top: 0,
          textStyle: { fontSize: 11, color: tokens.textColor },
        },
        grid: {
          top: 36,
          left: 52,
          right: 52,
          bottom: 42,
        },
        xAxis: {
          type: 'category',
          data: categories,
          axisLabel: {
            fontSize: 11,
            color: tokens.textColor,
            interval: 0,
            rotate: snapshots.length > 4 ? 18 : 0,
          },
        },
        yAxis: [
          {
            type: 'value',
            name: '效率 (%)',
            min: yMinEff,
            max: 100,
            nameTextStyle: { fontSize: 11, color: tokens.mutedTextColor },
            axisLabel: { fontSize: 11, color: tokens.textColor, formatter: '{value}%' },
          },
          {
            type: 'value',
            name: '最高结温 (°C)',
            nameTextStyle: { fontSize: 11, color: tokens.mutedTextColor },
            axisLabel: { fontSize: 11, color: tokens.textColor, formatter: '{value}°C' },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: '整机效率 η (%)',
            type: 'bar',
            yAxisIndex: 0,
            barMaxWidth: 32,
            itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] },
            data: effs,
          },
          {
            name: '最高结温 max T_j (°C)',
            type: 'line',
            yAxisIndex: 1,
            smooth: false,
            symbolSize: 8,
            lineStyle: { width: 2.5, color: '#f97316' },
            itemStyle: { color: '#f97316' },
            data: tjs,
          },
        ],
      };
    }

    // Magnetics: Temp Rise (°C) + Peak Flux Density B_pk (mT)
    const magSnaps = snapshots as MagneticsComparisonSnapshot[];
    const tempRises = magSnaps.map((s) => Number(s.chartKpis.tempRise_C.toFixed(1)));
    const bpks = magSnaps.map((s) => Number(s.chartKpis.bpk_mT.toFixed(1)));

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
      },
      legend: {
        top: 0,
        textStyle: { fontSize: 11, color: tokens.textColor },
      },
      grid: {
        top: 36,
        left: 52,
        right: 52,
        bottom: 42,
      },
      xAxis: {
        type: 'category',
        data: categories,
        axisLabel: {
          fontSize: 11,
          color: tokens.textColor,
          interval: 0,
          rotate: snapshots.length > 4 ? 18 : 0,
        },
      },
      yAxis: [
        {
          type: 'value',
          name: '估算温升 (°C)',
          nameTextStyle: { fontSize: 11, color: tokens.mutedTextColor },
          axisLabel: { fontSize: 11, color: tokens.textColor, formatter: '{value}°C' },
        },
        {
          type: 'value',
          name: '峰值磁密 (mT)',
          nameTextStyle: { fontSize: 11, color: tokens.mutedTextColor },
          axisLabel: { fontSize: 11, color: tokens.textColor, formatter: '{value} mT' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '估算温升 ΔT (°C)',
          type: 'bar',
          yAxisIndex: 0,
          barMaxWidth: 32,
          itemStyle: { color: '#f97316', borderRadius: [4, 4, 0, 0] },
          data: tempRises,
        },
        {
          name: '稳态峰值磁密 B_pk (mT)',
          type: 'line',
          yAxisIndex: 1,
          smooth: false,
          symbolSize: 8,
          lineStyle: { width: 2.5, color: '#6366f1' },
          itemStyle: { color: '#6366f1' },
          data: bpks,
        },
      ],
    };
  }, [kind, snapshots, tokens]);

  if (snapshots.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-700">
        请至少勾选 1 条记录以生成对比图表
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          损耗构成堆叠对比
        </div>
        <EChartBox option={lossOption} className="h-64 w-full" />
      </div>
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-3 dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
          {kind === 'topology' ? '效率与最高结温对比' : '温升与峰值磁密对比'}
        </div>
        <EChartBox option={kpiOption} className="h-64 w-full" />
      </div>
    </div>
  );
}
