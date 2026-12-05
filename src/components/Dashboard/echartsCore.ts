/**
 * Tree-shaken ECharts entry: only the chart types and components actually used
 * by PowerCalc Studio are registered. When adding a new series type / component
 * to any chart option, register it here as well, otherwise ECharts will warn
 * "[ECharts] Series xxx is used but not imported" and the series won't render.
 */
import * as echarts from 'echarts/core';
import {
  BarChart,
  HeatmapChart,
  LineChart,
  ParallelChart,
  PieChart,
  ScatterChart,
} from 'echarts/charts';
import {
  AxisPointerComponent,
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  ParallelComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  HeatmapChart,
  ParallelChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  AxisPointerComponent,
  DataZoomComponent,
  VisualMapComponent,
  MarkLineComponent,
  MarkAreaComponent,
  MarkPointComponent,
  ParallelComponent,
  LabelLayout,
  CanvasRenderer,
]);

export interface ChartThemeTokens {
  textColor: string;
  mutedTextColor: string;
  gridColor: string;
  axisLineColor: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipTextColor: string;
  cardBg: string;
}

const DARK_TOKENS: ChartThemeTokens = {
  textColor: '#94a3b8',
  mutedTextColor: '#64748b',
  gridColor: 'rgba(51, 65, 85, 0.45)',
  axisLineColor: '#334155',
  tooltipBg: 'rgba(15, 23, 42, 0.96)',
  tooltipBorder: '#334155',
  tooltipTextColor: '#e2e8f0',
  cardBg: '#0e1726',
};

const LIGHT_TOKENS: ChartThemeTokens = {
  textColor: '#475569',
  mutedTextColor: '#94a3b8',
  gridColor: 'rgba(203, 213, 225, 0.7)',
  axisLineColor: '#cbd5e1',
  tooltipBg: 'rgba(255, 255, 255, 0.96)',
  tooltipBorder: '#cbd5e1',
  tooltipTextColor: '#0f172a',
  cardBg: '#ffffff',
};

export function getChartThemeTokens(isDark: boolean): ChartThemeTokens {
  return isDark ? DARK_TOKENS : LIGHT_TOKENS;
}

function buildEChartsTheme(tokens: ChartThemeTokens) {
  return {
    backgroundColor: 'transparent',
    textStyle: {
      color: tokens.textColor,
      fontFamily:
        'Inter, -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
    },
    title: {
      textStyle: { color: tokens.textColor },
      subtextStyle: { color: tokens.mutedTextColor },
    },
    legend: {
      textStyle: { color: tokens.textColor },
      pageTextStyle: { color: tokens.textColor },
    },
    tooltip: {
      backgroundColor: tokens.tooltipBg,
      borderColor: tokens.tooltipBorder,
      textStyle: { color: tokens.tooltipTextColor },
    },
    categoryAxis: {
      axisLine: { lineStyle: { color: tokens.axisLineColor } },
      axisTick: { lineStyle: { color: tokens.axisLineColor } },
      axisLabel: { color: tokens.textColor },
      splitLine: { lineStyle: { color: tokens.gridColor } },
    },
    valueAxis: {
      axisLine: { lineStyle: { color: tokens.axisLineColor } },
      axisTick: { lineStyle: { color: tokens.axisLineColor } },
      axisLabel: { color: tokens.textColor },
      splitLine: { lineStyle: { color: tokens.gridColor } },
    },
  };
}

export const ECHARTS_THEME_DARK = 'powercalc-dark';
export const ECHARTS_THEME_LIGHT = 'powercalc-light';

echarts.registerTheme(ECHARTS_THEME_DARK, buildEChartsTheme(DARK_TOKENS));
echarts.registerTheme(ECHARTS_THEME_LIGHT, buildEChartsTheme(LIGHT_TOKENS));

export { echarts };
