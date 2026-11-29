import { useMemo } from 'react';
import type * as echarts from 'echarts';
import type { SimulationResult } from '../../types/engine';
import { EChartBox } from './EChartBox';
import { CollapsibleSection } from './CollapsibleSection';

interface ThermalComparisonChartProps {
  result: SimulationResult;
  isDark: boolean;
}

function getTempBarColor(temp: number): string {
  if (temp > 150) return '#ef4444';
  if (temp > 125) return '#f97316';
  if (temp > 105) return '#f59e0b';
  return '#10b981';
}

export function ThermalComparisonChart({
  result,
  isDark,
}: ThermalComparisonChartProps) {
  const option = useMemo<echarts.EChartsOption>(() => {
    const { switches, inductor, stress } = result;
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!stress.valid) {
      return {
        title: {
          text: '暂无有效热仿真数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const hs = switches.find((s) => s.id === 'hs');
    const ls = switches.find((s) => s.id === 'ls');

    const rows = [
      {
        name: '上管 Q_HS',
        temp: hs?.tj_C ?? 0,
        detail: hs
          ? `单管芯片功耗 ${hs.perDeviceDieLoss_W.toFixed(2)} W · R_ds(on) ${hs.rdsOnHot_mOhm.toFixed(2)} mΩ`
          : '',
      },
      {
        name: '下管 Q_LS',
        temp: ls?.tj_C ?? 0,
        detail: ls
          ? `单管芯片功耗 ${ls.perDeviceDieLoss_W.toFixed(2)} W · R_ds(on) ${ls.rdsOnHot_mOhm.toFixed(2)} mΩ`
          : '',
      },
      {
        name: '功率电感 L',
        temp: inductor.temp_C,
        detail: `单相总功耗 ${inductor.perPhaseLoss_W.toFixed(2)} W · DCR ${inductor.dcrHot_mOhm.toFixed(2)} mΩ`,
      },
    ];

    const maxDataTemp = Math.max(...rows.map((r) => r.temp), 160);
    const yAxisMax = Math.ceil(Math.max(170, maxDataTemp + 15) / 10) * 10;

    const markLines: NonNullable<echarts.MarkLineComponentOption['data']> = [
      {
        yAxis: 125,
        name: '125°C 警戒线',
        lineStyle: { color: '#f59e0b', type: 'dashed', width: 1.5 },
        label: {
          formatter: '125°C 降额线',
          position: 'insideEndTop',
          color: '#f59e0b',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
      },
      {
        yAxis: 150,
        name: '150°C 安全红线',
        lineStyle: { color: '#ef4444', type: 'solid', width: 1.8 },
        label: {
          formatter: '150°C 安全红线',
          position: 'insideEndTop',
          color: '#ef4444',
          fontSize: 10,
          fontWeight: 'bold',
          fontFamily: 'JetBrains Mono, monospace',
        },
      },
    ];

    if (maxDataTemp > 145) {
      markLines.push({
        yAxis: 175,
        name: '175°C 极限',
        lineStyle: { color: '#dc2626', type: 'dotted', width: 1.5 },
        label: {
          formatter: '175°C 失控阈值',
          position: 'insideEndTop',
          color: '#dc2626',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
      });
    }

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 12,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (
          params: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const first = Array.isArray(params) ? params[0] : params;
          if (!first) return '';
          const row = rows[first.dataIndex];
          if (!row) return '';
          return `<b>${row.name}</b>: ${row.temp.toFixed(1)} °C<br/><span style="color:#94a3b8">${row.detail}</span>`;
        },
      },
      grid: {
        left: 46,
        right: 22,
        top: 28,
        bottom: 30,
      },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.name),
        axisLabel: { color: textColor, fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'value',
        name: '温度 (°C)',
        max: yAxisMax,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 48,
          data: rows.map((r) => ({
            value: Number(r.temp.toFixed(1)),
            itemStyle: {
              color: getTempBarColor(r.temp),
              borderRadius: [6, 6, 0, 0],
            },
          })),
          label: {
            show: true,
            position: 'top',
            color: isDark ? '#f1f5f9' : '#0f172a',
            fontSize: 12,
            fontWeight: 'bold',
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{c} °C',
          },
          markLine: {
            silent: true,
            symbol: 'none',
            data: markLines,
          },
        },
      ],
    };
  }, [result, isDark]);

  return (
    <CollapsibleSection
      title="关键器件稳态结温 / 温升对比"
      subtitle="标注 125°C 降额警戒线与 150°C 安全红线"
      actions={
        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-900 dark:text-slate-300">
          {result.thermal.converged
            ? `${result.thermal.iterations} 次迭代收敛`
            : result.thermal.thermalRunaway
              ? '触发热失控限制'
              : '未完全收敛'}
        </span>
      }
    >
      <EChartBox option={option} className="h-[280px] w-full" />
    </CollapsibleSection>
  );
}
