import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import type { SimulationResult } from '../../types/engine';
import { EChartBox } from './EChartBox';
import { CollapsibleSection } from './CollapsibleSection';

interface LossBreakdownChartProps {
  result: SimulationResult;
  isDark: boolean;
}

const LOSS_COLORS = [
  '#22d3ee', // 上管导通
  '#0284c7', // 上管开关
  '#34d399', // 下管导通
  '#059669', // 下管开关
  '#f97316', // 反向恢复
  '#fbbf24', // 死区体二极管
  '#a78bfa', // 驱动损耗
  '#f472b6', // Coss 损耗
  '#fb7185', // 电感总损耗
  '#94a3b8', // 电容 ESR 损耗
  '#14b8a6', // 线路电阻损耗
];

export function LossBreakdownChart({ result, isDark }: LossBreakdownChartProps) {
  const [chartType, setChartType] = useState<'pie' | 'bar'>('pie');

  const option = useMemo<echarts.EChartsOption>(() => {
    const { breakdown, totalLoss_W, inductor, capacitors, lineResistances, stress } = result;
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!stress.valid) {
      return {
        title: {
          text: '暂无有效损耗数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const items = [
      { name: '上管导通', value: breakdown.hsConduction_W },
      { name: '上管开关', value: breakdown.hsSwitching_W },
      { name: '下管导通', value: breakdown.lsConduction_W },
      { name: '下管开关', value: breakdown.lsSwitching_W },
      { name: '反向恢复', value: breakdown.reverseRecovery_W },
      { name: '死区体二极管', value: breakdown.deadTime_W },
      { name: '驱动损耗', value: breakdown.gateDrive_W },
      { name: 'Coss 损耗', value: breakdown.coss_W },
      { name: '电感总损耗', value: breakdown.inductorTotal_W },
      { name: '电容 ESR 损耗', value: breakdown.capacitorEsr_W },
      { name: '线路电阻损耗', value: breakdown.lineResistance_W },
    ];

    const formatTooltipExtra = (name: string) => {
      if (name === '电感总损耗') {
        return `<br/><span style="color:#94a3b8">铜损 ${inductor.copper_W.toFixed(2)} W · 铁损 ${inductor.core_W.toFixed(2)} W</span>`;
      }
      if (name === '电容 ESR 损耗') {
        return `<br/><span style="color:#94a3b8">高压侧 ${capacitors.highSide_W.toFixed(2)} W · 低压侧 ${capacitors.lowSide_W.toFixed(2)} W</span>`;
      }
      if (name === '线路电阻损耗') {
        return `<br/><span style="color:#94a3b8">输入线路 ${lineResistances.input_W.toFixed(2)} W · 输出线路 ${lineResistances.output_W.toFixed(2)} W</span>`;
      }
      return '';
    };

    if (chartType === 'pie') {
      return {
        color: LOSS_COLORS,
        tooltip: {
          trigger: 'item',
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
            const p = Array.isArray(params) ? params[0] : params;
            if (!p) return '';
            const val = Number(p.value);
            const pct = p.percent ?? 0;
            return `${p.name}<br/><b>${val.toFixed(2)} W</b> (${pct.toFixed(1)}%)${formatTooltipExtra(p.name)}`;
          },
        },
        legend: {
          type: 'scroll',
          orient: 'vertical',
          right: 4,
          top: 'middle',
          textStyle: { color: textColor, fontSize: 11 },
          itemWidth: 10,
          itemHeight: 10,
        },
        series: [
          {
            name: '损耗拆解',
            type: 'pie',
            radius: ['46%', '74%'],
            center: ['36%', '52%'],
            avoidLabelOverlap: true,
            itemStyle: {
              borderRadius: 4,
              borderColor: isDark ? '#0e1726' : '#ffffff',
              borderWidth: 2,
            },
            label: {
              show: false,
            },
            emphasis: {
              label: {
                show: true,
                fontSize: 12,
                fontWeight: 'bold',
                color: isDark ? '#f8fafc' : '#0f172a',
                formatter: '{b}\n{d}%',
              },
            },
            data: items,
          },
          {
            type: 'pie',
            radius: ['0%', '0%'],
            center: ['36%', '52%'],
            silent: true,
            label: {
              show: true,
              position: 'center',
              formatter: () =>
                `{val|${totalLoss_W.toFixed(2)}W}\n{lbl|总损耗}`,
              rich: {
                val: {
                  fontSize: 16,
                  fontWeight: 'bold',
                  fontFamily: 'JetBrains Mono, monospace',
                  color: isDark ? '#f1f5f9' : '#0f172a',
                  lineHeight: 22,
                },
                lbl: {
                  fontSize: 11,
                  color: textColor,
                },
              },
            },
            data: [{ value: 1 }],
          },
        ],
      };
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
          const p = Array.isArray(params) ? params[0] : params;
          if (!p) return '';
          const val = Number(p.value);
          const pct = totalLoss_W > 0 ? (val / totalLoss_W) * 100 : 0;
          return `${p.name}<br/><b>${val.toFixed(2)} W</b> (${pct.toFixed(1)}%)${formatTooltipExtra(p.name)}`;
        },
      },
      grid: {
        left: 96,
        right: 36,
        top: 12,
        bottom: 24,
      },
      xAxis: {
        type: 'value',
        name: 'W',
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: items.map((i) => i.name),
        axisLabel: { color: textColor, fontSize: 11 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          type: 'bar',
          data: items.map((i, idx) => ({
            value: Number(i.value.toFixed(3)),
            itemStyle: {
              color: LOSS_COLORS[idx % LOSS_COLORS.length],
              borderRadius: [0, 4, 4, 0],
            },
          })),
          barMaxWidth: 16,
          label: {
            show: true,
            position: 'right',
            color: textColor,
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: (p: echarts.DefaultLabelFormatterCallbackParams) =>
              `${Number(p.value).toFixed(2)}W`,
          },
        },
      ],
    };
  }, [result, chartType, isDark]);

  return (
    <CollapsibleSection
      title="损耗拆解分析 (11 项细分)"
      subtitle="含热态 R_ds(on)(T_j)、铜损 DCR(T_L) 温度修正及输入/输出线路电阻损耗"
      actions={
        <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setChartType('pie')}
            className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
              chartType === 'pie'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            环形图
          </button>
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`rounded-md px-2 py-1 text-xs font-semibold transition ${
              chartType === 'bar'
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            柱状图
          </button>
        </div>
      }
    >
      <EChartBox option={option} className="h-[296px] w-full" />
    </CollapsibleSection>
  );
}
