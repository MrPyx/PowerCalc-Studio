import type * as echarts from 'echarts';
import type {
  AxisSpec,
  GridResult,
  ParallelResult,
} from '../../engine/optimizer';
import type { InputFieldSchema } from '../../types/topology';

const EFF_COLORS = ['#7f1d1d', '#b45309', '#0e7490', '#15803d', '#4ade80'];

export interface OptimizerChartTheme {
  isDark: boolean;
  textColor: string;
  gridColor: string;
  tooltipBg: string;
  tooltipBorder: string;
}

export function getOptimizerChartTheme(isDark: boolean): OptimizerChartTheme {
  return {
    isDark,
    textColor: isDark ? '#94a3b8' : '#475569',
    gridColor: isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)',
    tooltipBg: isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)',
    tooltipBorder: isDark ? '#334155' : '#cbd5e1',
  };
}

export interface BuildHeatmapOptionArgs {
  gridResult: GridResult | null;
  gridLoading: boolean;
  gridResolution: number;
  xField: InputFieldSchema | undefined;
  yField: InputFieldSchema | undefined;
  theme: OptimizerChartTheme;
}

export function buildHeatmapOption({
  gridResult,
  gridLoading,
  gridResolution,
  xField,
  yField,
  theme,
}: BuildHeatmapOptionArgs): echarts.EChartsOption {
  const { isDark, textColor, gridColor, tooltipBg, tooltipBorder } = theme;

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
  const xSpan = gridResult.xs[gridResolution - 1] - gridResult.xs[0];
  const ySpan = gridResult.ys[gridResolution - 1] - gridResult.ys[0];
  const xDec = xSpan >= 200 ? 0 : xSpan >= 20 ? 1 : 2;
  const yDec = ySpan >= 200 ? 0 : ySpan >= 20 ? 1 : 2;
  const best = gridResult.best;

  const series: echarts.SeriesOption[] = [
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
  ];

  if (best) {
    series.push({
      name: '最优点',
      type: 'scatter',
      data: [[best.i, best.j]],
      symbol: 'pin',
      symbolSize: 30,
      itemStyle: { color: '#f8fafc', borderColor: '#0f172a', borderWidth: 1 },
      label: {
        show: true,
        position: best.i > gridResolution * 0.7 ? 'left' : 'right',
        distance: 4,
        formatter: `最优 ${best.eff.toFixed(2)}%`,
        color: isDark ? '#e2e8f0' : '#0f172a',
        fontSize: 10,
        backgroundColor: tooltipBg,
        padding: [2, 4],
        borderRadius: 3,
      },
      z: 10,
    });
  }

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
      formatter: (params: echarts.TooltipComponentFormatterCallbackParams) => {
        const item = Array.isArray(params) ? params[0] : params;
        if (!item || !Array.isArray(item.data)) return '';
        const i = Number(item.data[0]);
        const j = Number(item.data[1]);
        if (!Number.isInteger(i) || !Number.isInteger(j)) return '';
        const cell = gridResult.cells[j * gridResolution + i];
        if (!cell) return '';
        const head = `${xField.shortLabel ?? xField.label}=${cell.x.toFixed(xDec)} · ${yField.shortLabel ?? yField.label}=${cell.y.toFixed(yDec)}`;
        if (cell.state === 'invalid') {
          return `${head}<br/>无效工作点（违反约束，如 V_H ≤ V_L）`;
        }
        if (cell.state === 'overTemp') {
          return `${head}<br/>效率 ${cell.eff.toFixed(2)}% · 结温 ${cell.tj.toFixed(1)}°C 超限`;
        }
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
        formatter: (v) => `${Number(v).toFixed(1)}%`,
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
    series,
  };
}

export interface BuildParallelOptionArgs {
  parallelResult: ParallelResult | null;
  parallelLoading: boolean;
  activeAxes: AxisSpec[];
  sweepFields: InputFieldSchema[];
  theme: OptimizerChartTheme;
}

export function buildParallelOption({
  parallelResult,
  parallelLoading,
  activeAxes,
  sweepFields,
  theme,
}: BuildParallelOptionArgs): echarts.EChartsOption {
  const { isDark, textColor, gridColor, tooltipBg, tooltipBorder } = theme;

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

  const dims = activeAxes.map((a, idx) => {
    const f = sweepFields.find((sf) => sf.key === a.key);
    return {
      dim: idx,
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
      ...dims,
      {
        dim: dims.length,
        name: '效率 (%)',
        min: parallelResult.effMin,
        max: parallelResult.effMax,
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: {
          color: textColor,
          fontSize: 9,
          formatter: (v: number) => v.toFixed(1),
        },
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
      formatter: (v) => `${Number(v).toFixed(1)}%`,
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
}
