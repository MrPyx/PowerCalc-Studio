import { useEffect, useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Flame,
  Gauge,
  Microscope,
  ShieldCheck,
  Sigma,
  Sparkles,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import type { SliderRange } from '../../utils/sliderRanges';
import {
  calculateCycloconverterDab,
  sweepLoadPower,
  synthesizeHighFreqWaveforms,
  type CycloconverterDabParams,
  type EfficiencyOptimizationBounds,
} from './engine';
import { ControlOptimizationDrawer } from './ControlOptimizationDrawer';
import { CycloconverterDetailedLossBreakdown } from './CycloconverterDetailedLossBreakdown';
import { MultiStrategyOptimizerPanel } from './MultiStrategyOptimizerPanel';
import {
  trajectoryToControlSchedule,
  type OptimizationRunResult,
} from './optimization';
import { SchematicSvg } from './SchematicSvg';

interface CycloconverterResultViewProps {
  params: CycloconverterDabParams;
  isDark: boolean;
  ranges?: Record<string, SliderRange>;
  onChangeParams?: (patch: Partial<CycloconverterDabParams>) => void;
}

const LOSS_COLORS = [
  '#22d3ee', // 原边 MOS 导通
  '#0284c7', // 原边 MOS 开关
  '#34d399', // 副边对顶 MOS 导通 (2x Rds)
  '#fbbf24', // 副边死区体二极管
  '#f97316', // 副边 MOS 开关
  '#38bdf8', // 栅极驱动损耗 (12 管)
  '#a78bfa', // 谐振腔/绕组 ESR
  '#fb7185', // 磁性元件铁损
];

const QUICK_THETAS = [
  { label: '15° 过零附近', value: 15 },
  { label: '45°', value: 45 },
  { label: '90° 峰值', value: 90 },
  { label: '135°', value: 135 },
  { label: '165° 过零附近', value: 165 },
];

export function CycloconverterResultView({
  params,
  isDark,
  ranges,
  onChangeParams,
}: CycloconverterResultViewProps) {
  const [thetaDeg, setThetaDeg] = useState<number>(90);
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerInitialTab, setDrawerInitialTab] = useState<'calc' | 'optimality'>('calc');
  const [appliedStrategyResult, setAppliedStrategyResult] =
    useState<OptimizationRunResult | null>(null);

  const circuitFingerprint = `${params.vDc_V}|${params.vGridRms_V}|${params.fGrid_Hz}|${params.pRated_W}|${params.turnsRatio_n}|${params.lm_uH}|${params.lr_uH}|${params.cr_nF}`;
  useEffect(() => {
    setAppliedStrategyResult(null);
  }, [circuitFingerprint]);

  const appliedControlSchedule = useMemo(
    () =>
      appliedStrategyResult?.valid
        ? trajectoryToControlSchedule(appliedStrategyResult.trajectory)
        : null,
    [appliedStrategyResult],
  );

  const openControlDrawer = (tab: 'calc' | 'optimality') => {
    setDrawerInitialTab(tab);
    setDrawerOpen(true);
  };

  const trackingBounds = useMemo<EfficiencyOptimizationBounds>(
    () => ({
      fSwMin_kHz: ranges?.fSw_kHz?.min ?? 20,
      fSwMax_kHz: ranges?.fSw_kHz?.max ?? 250,
      alphaPriMin_deg: ranges?.alphaPri_deg?.min ?? 0,
      alphaPriMax_deg: ranges?.alphaPri_deg?.max ?? 150,
      alphaSecMin_deg: ranges?.alphaSec_deg?.min ?? 0,
      alphaSecMax_deg: ranges?.alphaSec_deg?.max ?? 150,
    }),
    [ranges],
  );

  // When dynamic tracking is ON, syncing fSw_kHz / alphaPri_deg / alphaSec_deg to the left sliders
  // for display at the current microscope thetaDeg should not trigger redundant full-cycle recalculations.
  const calcDependencyKey = useMemo(() => {
    if (!params.autoTrackEfficiency) return JSON.stringify(params);
    const {
      fSw_kHz: _fSw,
      alphaPri_deg: _aPri,
      alphaSec_deg: _aSec,
      ...rest
    } = params;
    return JSON.stringify(rest);
  }, [params]);

  const calcParams = useMemo<CycloconverterDabParams>(
    () => params,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calcDependencyKey],
  );

  const result = useMemo(
    () => calculateCycloconverterDab(calcParams, trackingBounds, appliedControlSchedule),
    [calcParams, trackingBounds, appliedControlSchedule],
  );

  const hfWaveforms = useMemo(
    () =>
      result.valid
        ? synthesizeHighFreqWaveforms(
            calcParams,
            thetaDeg,
            120,
            trackingBounds,
            appliedControlSchedule,
          )
        : null,
    [calcParams, thetaDeg, result.valid, trackingBounds, appliedControlSchedule],
  );

  // Sync left-sidebar (f_s, alpha_p, alpha_s) sliders to the dynamically tracked values at thetaDeg
  useEffect(() => {
    if (!params.autoTrackEfficiency || !hfWaveforms || !onChangeParams) return;
    const changed =
      Math.abs(hfWaveforms.fSw_kHz - params.fSw_kHz) > 1e-4 ||
      Math.abs(hfWaveforms.alphaPri_deg - params.alphaPri_deg) > 1e-4 ||
      Math.abs(hfWaveforms.alphaSec_deg - params.alphaSec_deg) > 1e-4;
    if (changed) {
      onChangeParams({
        fSw_kHz: hfWaveforms.fSw_kHz,
        alphaPri_deg: hfWaveforms.alphaPri_deg,
        alphaSec_deg: hfWaveforms.alphaSec_deg,
      });
    }
  }, [
    params.autoTrackEfficiency,
    params.fSw_kHz,
    params.alphaPri_deg,
    params.alphaSec_deg,
    hfWaveforms,
    onChangeParams,
  ]);

  const loadSweep = useMemo(
    () =>
      result.valid
        ? sweepLoadPower(calcParams, calcParams.autoTrackEfficiency ? 11 : 19, trackingBounds)
        : [],
    [calcParams, result.valid, trackingBounds],
  );

  // 1. Line-cycle (0° ~ 180°) main ECharts option
  const lineCycleOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid || result.slices.length === 0) {
      return {
        title: {
          text: '暂无有效工频波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const vGridData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.vGrid_V.toFixed(2))]);
    const iGridData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iGridActual_A.toFixed(2))]);
    const iGridTargetData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iGrid_A.toFixed(2))]);
    const iLrPkData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.iLrPeak_A.toFixed(2))]);
    const pOutData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number((s.pActual_W / 1000).toFixed(3))]);
    const phiData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.phiDeg.toFixed(2))]);

    const hardMarkAreas = result.anyHardIntervals.map((iv) => [
      {
        xAxis: iv.startDeg,
        itemStyle: {
          color: isDark ? 'rgba(244, 63, 94, 0.16)' : 'rgba(244, 63, 94, 0.12)',
        },
      },
      { xAxis: iv.endDeg },
    ]);

    const distortionMarkAreas = result.distortionIntervals.map((iv) => [
      {
        xAxis: iv.startDeg,
        itemStyle: {
          color: isDark ? 'rgba(245, 158, 11, 0.24)' : 'rgba(245, 158, 11, 0.20)',
        },
      },
      { xAxis: iv.endDeg },
    ]);

    return {
      animation: false,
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
          items: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const first = Array.isArray(items) ? items[0] : items;
          if (!first) return '';
          const sl = result.slices[first.dataIndex];
          if (!sl) return '';
          const zvsStr =
            sl.priZvs && sl.secZvs
              ? '<span style="color:#34d399">原/副边全 ZVS</span>'
              : `<span style="color:#fb7185">硬开关 (${!sl.priZvs ? '原边' : ''}${!sl.priZvs && !sl.secZvs ? '+' : ''}${!sl.secZvs ? '副边' : ''})</span>`;
          const limStr = sl.powerLimited
            ? '<br/><span style="color:#fbbf24">⚠ 功率超限 (|sin φ| > 1)</span>'
            : '';
          const lines = [
            `<b>工频相位 θ = ${sl.thetaDeg.toFixed(1)}°</b> · ${zvsStr}${limStr}`,
            `v_g(θ): <b>${sl.vGrid_V.toFixed(1)} V</b>`,
            `i_g(θ): <b>${sl.iGrid_A.toFixed(2)} A</b>`,
            `p_o(θ): <b>${(sl.pActual_W / 1000).toFixed(2)} kW</b> (${sl.pActual_W.toFixed(0)} W)`,
            `i_Lr,pk(θ): <b>${sl.iLrPeak_A.toFixed(2)} A</b> (RMS ${sl.iLrRms_A.toFixed(2)} A)`,
            `外移相角 φ(θ): <b>${sl.phiDeg.toFixed(1)}°</b>`,
          ];
          if (result.isDynamicTracking) {
            lines.push(
              `动态控制 (块 #${sl.blockIndex + 1}): <b>f_s=${sl.fSw_kHz.toFixed(1)} kHz</b> · <b>α_p=${sl.alphaPri_deg.toFixed(0)}°</b> · <b>α_s=${sl.alphaSec_deg.toFixed(0)}°</b>`,
            );
            lines.push(
              `瞬时效率 η(θ): <b>${sl.instEfficiency_pct.toFixed(2)}%</b> (损耗 ${sl.instLoss_W.toFixed(1)} W)`,
            );
          }
          return lines.join('<br/>');
        },
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: {
        left: 140,
        right: 136,
        top: 48,
        bottom: 34,
      },
      xAxis: {
        type: 'value',
        name: '工频相位 θ (°)',
        nameLocation: 'middle',
        nameGap: 22,
        min: 0,
        max: 180,
        interval: 30,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: {
          color: textColor,
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
          formatter: '{value}°',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '电流 (A)',
          position: 'left',
          nameTextStyle: { color: textColor, fontSize: 11, align: 'left', padding: [0, 0, 0, 4] },
          axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '电网电压 (V)',
          position: 'right',
          nameTextStyle: { color: '#38bdf8', fontSize: 11, align: 'right', padding: [0, 4, 0, 0] },
          axisLabel: { color: '#38bdf8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { show: false },
        },
        {
          type: 'value',
          name: '外移相角 φ (°)',
          position: 'right',
          offset: 60,
          min: -95,
          max: 95,
          nameTextStyle: { color: '#a78bfa', fontSize: 11, align: 'left', padding: [0, 0, 0, 4] },
          axisLabel: {
            color: '#a78bfa',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}°',
          },
          splitLine: { show: false },
        },
        {
          type: 'value',
          name: '输出功率 (kW)',
          position: 'left',
          offset: 56,
          nameTextStyle: { color: '#f97316', fontSize: 11, align: 'right', padding: [0, 4, 0, 0] },
          axisLine: { show: true, lineStyle: { color: '#f97316' } },
          axisLabel: {
            color: '#f97316',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '电网电压 v_g(θ)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2, color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          data: vGridData,
          markArea: {
            silent: true,
            data: [...hardMarkAreas, ...distortionMarkAreas],
          },
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: {
              color: '#f43f5e',
              width: 2,
              type: 'dashed',
            },
            label: {
              formatter: `显微镜 θ=${thetaDeg.toFixed(0)}°`,
              color: '#f43f5e',
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              position: 'insideEndTop',
            },
            data: [{ xAxis: thetaDeg }],
          },
        },
        {
          name: result.hasPowerLimitViolation ? '实际并网电流 i_g(θ) [限幅平顶]' : '并网电流 i_g(θ)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#34d399' },
          itemStyle: { color: '#34d399' },
          data: iGridData,
        },
        ...(result.hasPowerLimitViolation
          ? [
              {
                name: '目标正弦电流 i_g,ref(θ)',
                type: 'line' as const,
                yAxisIndex: 0,
                showSymbol: false,
                lineStyle: { width: 1.4, type: 'dotted' as const, color: '#94a3b8' },
                itemStyle: { color: '#94a3b8' },
                data: iGridTargetData,
              },
            ]
          : []),
        {
          name: '谐振电流包络 i_Lr,pk(θ)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2, color: '#fbbf24' },
          itemStyle: { color: '#fbbf24' },
          areaStyle: {
            color: isDark ? 'rgba(251, 191, 36, 0.10)' : 'rgba(245, 158, 11, 0.12)',
          },
          data: iLrPkData,
        },
        {
          name: '输出功率 p_o(θ)',
          type: 'line',
          yAxisIndex: 3,
          showSymbol: false,
          lineStyle: { width: 2, color: '#f97316' },
          itemStyle: { color: '#f97316' },
          data: pOutData,
        },
        {
          name: '外移相角 φ(θ)',
          type: 'line',
          yAxisIndex: 2,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#a78bfa' },
          itemStyle: { color: '#a78bfa' },
          data: phiData,
        },
      ],
    };
  }, [result, isDark, thetaDeg]);

  // 1b. Dynamic efficiency tracking trajectory chart (f_s, alpha_p, alpha_s vs theta)
  const trackingTrajectoryOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid || !result.isDynamicTracking || result.slices.length === 0) {
      return {};
    }

    const fSwData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.fSw_kHz.toFixed(1))]);
    const alphaPriData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.alphaPri_deg.toFixed(1))]);
    const alphaSecData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.alphaSec_deg.toFixed(1))]);
    const instEffData = result.slices.map((s) => [Number(s.thetaDeg.toFixed(1)), Number(s.instEfficiency_pct.toFixed(2))]);

    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
        formatter: (items: echarts.TooltipComponentFormatterCallbackParams) => {
          const first = Array.isArray(items) ? items[0] : items;
          if (!first) return '';
          const sl = result.slices[first.dataIndex];
          if (!sl) return '';
          return [
            `<b>工频相位 θ = ${sl.thetaDeg.toFixed(1)}°</b> · 更新块 #${sl.blockIndex + 1}`,
            `开关频率 f_s(θ): <b>${sl.fSw_kHz.toFixed(1)} kHz</b>`,
            `原边内移相 α_p(θ): <b>${sl.alphaPri_deg.toFixed(0)}°</b>`,
            `副边内移相 α_s(θ): <b>${sl.alphaSec_deg.toFixed(0)}°</b>`,
            `瞬时效率 η(θ): <b>${sl.instEfficiency_pct.toFixed(2)}%</b> (瞬时损耗 ${sl.instLoss_W.toFixed(1)} W)`,
          ].join('<br/>');
        },
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: {
        left: 56,
        right: 124,
        top: 42,
        bottom: 34,
      },
      xAxis: {
        type: 'value',
        name: '工频相位 θ (°)',
        nameLocation: 'middle',
        nameGap: 22,
        min: 0,
        max: 180,
        interval: 30,
        axisLabel: { color: textColor, fontSize: 10, formatter: '{value}°' },
        nameTextStyle: { color: textColor, fontSize: 11 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: [
        {
          type: 'value',
          name: 'f_s (kHz)',
          axisLabel: { color: '#22d3ee', fontSize: 10 },
          nameTextStyle: { color: '#22d3ee', fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: 'α_p / α_s (°)',
          position: 'right',
          min: 0,
          max: 150,
          axisLabel: { color: '#f59e0b', fontSize: 10, formatter: '{value}°' },
          nameTextStyle: { color: '#f59e0b', fontSize: 10, align: 'right', padding: [0, 4, 0, 0] },
          splitLine: { show: false },
        },
        {
          type: 'value',
          name: 'η (%)',
          position: 'right',
          offset: 58,
          min: (v: { min: number }) => Math.max(0, Math.floor((v.min - 2) / 5) * 5),
          max: 100,
          axisLabel: { color: '#34d399', fontSize: 10, formatter: '{value}%' },
          nameTextStyle: { color: '#34d399', fontSize: 10, align: 'left', padding: [0, 0, 0, 4] },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '开关频率 f_s(θ)',
          type: 'line',
          step: 'end',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#22d3ee' },
          itemStyle: { color: '#22d3ee' },
          data: fSwData,
        },
        {
          name: '原边内移相 α_p(θ)',
          type: 'line',
          step: 'end',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
          data: alphaPriData,
        },
        {
          name: '副边内移相 α_s(θ)',
          type: 'line',
          step: 'end',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2, color: '#a78bfa', type: 'dashed' },
          itemStyle: { color: '#a78bfa' },
          data: alphaSecData,
        },
        {
          name: '瞬时效率 η(θ)',
          type: 'line',
          yAxisIndex: 2,
          showSymbol: false,
          smooth: true,
          lineStyle: { width: 1.8, color: '#34d399' },
          itemStyle: { color: '#34d399' },
          data: instEffData,
        },
      ],
    };
  }, [result, isDark]);

  // 2. High-Frequency Microscope (2 switching cycles) ECharts option
  const hfOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!hfWaveforms) {
      return {
        title: {
          text: '暂无高频波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const findNearestTimeLabel = (targetUs: number): string => {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < hfWaveforms.time_us.length; i++) {
        const d = Math.abs(hfWaveforms.time_us[i] - targetUs);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      return hfWaveforms.time_us[bestIdx].toFixed(2);
    };
    const priMarkLabel = findNearestTimeLabel(hfWaveforms.tPriTurnOn_us);
    const secMarkLabel = findNearestTimeLabel(hfWaveforms.tSecTurnOn_us);

    return {
      animation: false,
      tooltip: {
        trigger: 'axis',
        backgroundColor: tooltipBg,
        borderColor: isDark ? '#334155' : '#cbd5e1',
        textStyle: {
          color: isDark ? '#e2e8f0' : '#0f172a',
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: {
        left: 58,
        right: 58,
        top: 38,
        bottom: 34,
      },
      xAxis: {
        type: 'category',
        data: hfWaveforms.time_us.map((t) => t.toFixed(2)),
        name: '时间 t (µs)',
        nameLocation: 'middle',
        nameGap: 22,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
          interval: Math.floor(hfWaveforms.time_us.length / 8),
        },
        splitLine: { show: false },
      },
      yAxis: [
        {
          type: 'value',
          name: '电压 (V)',
          position: 'left',
          nameTextStyle: { color: textColor, fontSize: 11 },
          axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '电流 (A)',
          position: 'right',
          nameTextStyle: { color: '#fbbf24', fontSize: 11 },
          axisLabel: { color: '#fbbf24', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "原边折算方波 v_p'(t)",
          type: 'line',
          yAxisIndex: 0,
          step: 'end',
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          data: hfWaveforms.vpRef_V,
        },
        {
          name: '副边方波 v_s(t)',
          type: 'line',
          yAxisIndex: 0,
          step: 'end',
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#34d399' },
          itemStyle: { color: '#34d399' },
          data: hfWaveforms.vs_V,
        },
        {
          name: '谐振电容电压 v_Cr(t)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#f472b6' },
          itemStyle: { color: '#f472b6' },
          data: hfWaveforms.vCr_V,
        },
        {
          name: '谐振电感电流 i_Lr(t)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#fbbf24' },
          itemStyle: { color: '#fbbf24' },
          data: hfWaveforms.iLr_A,
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: { width: 1.4, type: 'dotted' },
            data: [
              {
                xAxis: priMarkLabel,
                lineStyle: { color: '#38bdf8' },
                label: {
                  formatter: '原边开通',
                  color: '#38bdf8',
                  fontSize: 9.5,
                  position: 'insideStartTop',
                },
              },
              {
                xAxis: secMarkLabel,
                lineStyle: { color: '#34d399' },
                label: {
                  formatter: '副边开通',
                  color: '#34d399',
                  fontSize: 9.5,
                  position: 'insideEndTop',
                },
              },
            ],
          },
        },
        {
          name: '原边电流 i_p(t)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#a78bfa' },
          itemStyle: { color: '#a78bfa' },
          data: hfWaveforms.iPri_A,
        },
        {
          name: '励磁电流 i_Lm(t)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#fb7185' },
          itemStyle: { color: '#fb7185' },
          data: hfWaveforms.iLm_A,
        },
      ],
    };
  }, [hfWaveforms, isDark]);

  // 3. Loss Breakdown Chart Option
  const lossOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid) {
      return {
        title: {
          text: '暂无损耗数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const { losses } = result;
    const totalFets =
      4 * Math.max(1, Math.round(params.nParallelPri ?? 1)) +
      8 * Math.max(1, Math.round(params.nParallelSec ?? 1));
    const items = [
      { name: '原边 MOS 导通', value: Number(losses.priConduction_W.toFixed(2)) },
      { name: '原边 MOS 开关', value: Number(losses.priSwitching_W.toFixed(2)) },
      { name: '副边对顶 MOS 导通', value: Number(losses.secConduction_W.toFixed(2)) },
      { name: '副边死区体二极管', value: Number(losses.secDeadTime_W.toFixed(2)) },
      { name: '副边 MOS 开关', value: Number(losses.secSwitching_W.toFixed(2)) },
      { name: `栅极驱动 (${totalFets} 管)`, value: Number(losses.gateDriveTotal_W.toFixed(2)) },
      { name: '谐振腔/绕组 ESR', value: Number(losses.tankEsr_W.toFixed(2)) },
      { name: '磁性元件铁损', value: Number(losses.magCore_W.toFixed(2)) },
    ];

    if (lossChartType === 'pie') {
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
            const item = Array.isArray(params) ? params[0] : params;
            if (!item) return '';
            const val = Number(item.value);
            const pct = item.percent ?? 0;
            return `${item.name}<br/><b>${val.toFixed(2)} W</b> (${pct.toFixed(1)}%)`;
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
            itemStyle: {
              borderRadius: 4,
              borderColor: isDark ? '#0e1726' : '#ffffff',
              borderWidth: 2,
            },
            label: { show: false },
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
        ],
      };
    }

    return {
      color: LOSS_COLORS,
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
      },
      grid: { left: 118, right: 24, top: 14, bottom: 28 },
      xAxis: {
        type: 'value',
        name: 'W',
        axisLabel: { color: textColor, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: items.map((i) => i.name),
        axisLabel: { color: textColor, fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 20,
          data: items.map((item, idx) => ({
            value: item.value,
            itemStyle: { color: LOSS_COLORS[idx % LOSS_COLORS.length], borderRadius: [0, 4, 4, 0] },
          })),
          label: {
            show: true,
            position: 'right',
            color: textColor,
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{c} W',
          },
        },
      ],
    };
  }, [result, isDark, lossChartType, params.nParallelPri, params.nParallelSec]);

  // 4. Load Efficiency & ZVS Coverage Sweep Option (10% ~ 100% load)
  const loadSweepOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid || loadSweep.length === 0) {
      return {
        title: {
          text: '暂无负载扫描数据（功率为 0 W）',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const effValues = loadSweep.map((p) => p.efficiency_pct);
    const minEff = Math.max(0, Math.floor(Math.min(...effValues) - 2));

    return {
      animation: false,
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
          items: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const first = Array.isArray(items) ? items[0] : items;
          if (!first) return '';
          const pt = loadSweep[first.dataIndex];
          if (!pt) return '';
          return [
            `<b>负载率 ${pt.loadPct.toFixed(0)}%</b> (${Math.abs(pt.pActual_W).toFixed(0)} W)`,
            `整机效率 η: <b style="color:#22d3ee">${pt.efficiency_pct.toFixed(2)}%</b>`,
            `系统总损耗: <b>${pt.totalLoss_W.toFixed(1)} W</b>`,
            `最高结温 T_j: <b style="color:#f97316">${pt.maxTj_C.toFixed(1)}°C</b> (原边 ${pt.tjPri_C.toFixed(1)}°C / 副边 ${pt.tjSec_C.toFixed(1)}°C)`,
            `双边全 ZVS: <b style="color:#34d399">${pt.fullZvsCoverage_pct.toFixed(1)}%</b>`,
            `原边 ZVS: ${pt.priZvsCoverage_pct.toFixed(1)}% · 副边 ZVS: ${pt.secZvsCoverage_pct.toFixed(1)}%`,
          ].join('<br/>');
        },
      },
      legend: {
        top: 0,
        type: 'scroll',
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 56, right: 56, top: 36, bottom: 32 },
      xAxis: {
        type: 'category',
        data: loadSweep.map((p) => `${p.loadPct.toFixed(0)}%`),
        name: '负载率 (% 额定功率)',
        nameLocation: 'middle',
        nameGap: 20,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
      },
      yAxis: [
        {
          type: 'value',
          name: '效率 η (%)',
          min: minEff,
          max: 100,
          nameTextStyle: { color: '#22d3ee', fontSize: 11 },
          axisLabel: {
            color: '#22d3ee',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: 'ZVS 覆盖率 (%)',
          min: 0,
          max: 100,
          nameTextStyle: { color: '#34d399', fontSize: 11 },
          axisLabel: {
            color: '#34d399',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '整机效率 η (%)',
          type: 'line',
          yAxisIndex: 0,
          smooth: true,
          symbolSize: 5,
          lineStyle: { width: 2.5, color: '#22d3ee' },
          itemStyle: { color: '#22d3ee' },
          markPoint: {
            symbolSize: 38,
            label: { fontSize: 9.5, fontFamily: 'JetBrains Mono, monospace' },
            data: [{ type: 'max', name: '峰值效率' }],
          },
          data: loadSweep.map((p) => p.efficiency_pct),
        },
        {
          name: '原边 ZVS 覆盖率',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.6, type: 'dashed', color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          data: loadSweep.map((p) => p.priZvsCoverage_pct),
        },
        {
          name: '副边 ZVS 覆盖率',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.6, type: 'dashed', color: '#fbbf24' },
          itemStyle: { color: '#fbbf24' },
          data: loadSweep.map((p) => p.secZvsCoverage_pct),
        },
        {
          name: '双边全 ZVS 覆盖率',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2, color: '#34d399' },
          itemStyle: { color: '#34d399' },
          areaStyle: {
            color: isDark ? 'rgba(52, 211, 153, 0.08)' : 'rgba(16, 185, 129, 0.10)',
          },
          data: loadSweep.map((p) => p.fullZvsCoverage_pct),
        },
      ],
    };
  }, [result.valid, loadSweep, isDark]);

  // 5. Thermal Comparison Bar Chart Option (matching synchronous half-bridge ThermalComparisonChart)
  const thermalChartOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid) {
      return {
        title: {
          text: '暂无有效热仿真数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const { thermal } = result;
    const getTempBarColor = (temp: number): string => {
      if (temp > 150) return '#ef4444';
      if (temp > 125) return '#f97316';
      if (temp > 105) return '#f59e0b';
      return '#10b981';
    };

    const rows = [
      {
        name: '原边全桥 Q1~Q4',
        temp: thermal.tjPri_C,
        detail: `单管芯片功耗 ${thermal.priDieLossPerFet_W.toFixed(2)} W · R_ds(T_j) ${thermal.rdsOnPriHot_mOhm.toFixed(2)} mΩ (×${thermal.priTempFactor.toFixed(2)})`,
      },
      {
        name: '副边对顶 8 管',
        temp: thermal.tjSec_C,
        detail: `单管芯片功耗 ${thermal.secDieLossPerFet_W.toFixed(2)} W · R_ds(T_j) ${thermal.rdsOnSecHot_mOhm.toFixed(2)} mΩ (×${thermal.secTempFactor.toFixed(2)})`,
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
      animation: false,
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
          tipParams: echarts.TooltipComponentFormatterCallbackParams,
        ) => {
          const first = Array.isArray(tipParams) ? tipParams[0] : tipParams;
          if (!first) return '';
          const row = rows[first.dataIndex];
          if (!row) return '';
          return `<b>${row.name}</b>: ${row.temp.toFixed(1)} °C<br/><span style="color:#94a3b8">${row.detail}</span>`;
        },
      },
      grid: { left: 48, right: 24, top: 28, bottom: 28 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.name),
        axisLabel: { color: textColor, fontSize: 11, fontWeight: 600 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'value',
        name: '结温 (°C)',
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
          barMaxWidth: 52,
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

  const peakSweepPoint = useMemo(() => {
    if (loadSweep.length === 0) return null;
    return loadSweep.reduce((best, cur) =>
      cur.efficiency_pct > best.efficiency_pct ? cur : best,
    );
  }, [loadSweep]);

  const handleLineChartClick = (eventParams: echarts.ECElementEvent) => {
    if (
      Array.isArray(eventParams.value) &&
      typeof eventParams.value[0] === 'number'
    ) {
      const clickedTheta = Math.max(
        1,
        Math.min(179, Math.round(eventParams.value[0])),
      );
      setThetaDeg(clickedTheta);
    }
  };

  return (
    <div className="space-y-4">
      {/* Validation Error or Engineering Warnings */}
      {!result.valid && result.validationError ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div>
            <div className="font-bold">参数配置无效</div>
            <div className="mt-0.5">{result.validationError}</div>
          </div>
        </div>
      ) : null}

      {result.valid && result.warnings.length > 0 ? (
        <div className="space-y-2">
          {result.warnings.map((w, idx) => {
            const isCritical =
              w.includes('非感性区') ||
              w.includes('功率超限') ||
              w.includes('严重过温') ||
              w.includes('结温超限') ||
              w.includes('耐压超限');
            return (
              <div
                key={idx}
                className={`flex items-start gap-2.5 rounded-xl border px-4 py-2.5 text-xs ${
                  isCritical
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                }`}
              >
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    isCritical ? 'text-rose-500' : 'text-amber-500'
                  }`}
                />
                <span className="leading-relaxed">{w}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Schematic Section */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>拓扑原理图 · 谐振型周波变换器 (Cycloconverter-DAB)</span>
          </>
        }
        subtitle="原边 DC 全桥 (Q1~Q4) → 原边励磁电感 L_m & 高频隔离变 (1:n) → 副边串联谐振腔 (L_r, C_r) → 副边对顶双向全桥 (8 管) → C_bus / EMI 滤波 → 交流电网"
        actions={
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            内置矢量 SVG · 支持本地精修版替换
          </span>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#080d16]/70">
          <SchematicSvg isDark={isDark} params={params} result={result} />
        </div>
      </CollapsibleSection>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* 1. Efficiency */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{result.isDynamicTracking ? '整机加权效率 η' : '整机估算效率 η'}</span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.losses.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? result.isDynamicTracking
                ? `每 ${result.trackUpdateCycles} 周期追踪 · ${result.trackUpdateCount} 次更新`
                : result.operatingModeLabel
              : '--'}
          </div>
        </div>

        {/* 2. Total Loss */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统总损耗</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.losses.totalLoss_W.toFixed(1)} W` : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  原边 {result.losses.priTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  副边 {result.losses.secTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  磁腔 {result.losses.magTankTotal_W.toFixed(1)}W
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>

        {/* 3. Max MOSFET Junction Temperature (matching Synchronous Half-Bridge KpiCards) */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最高 MOSFET 结温</span>
            <Flame className="h-4 w-4 text-orange-500" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              !result.valid
                ? 'text-slate-400'
                : result.thermal.overTempRunaway175
                  ? 'text-rose-500 dark:text-rose-400'
                  : result.thermal.overTempCritical150
                    ? 'text-orange-500 dark:text-orange-400'
                    : result.thermal.overTempWarning125
                      ? 'text-amber-500 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {result.valid ? `${result.thermal.maxTj_C.toFixed(1)} °C` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? result.thermal.thermalRunaway
                ? `未收敛 · 热失控保护 (${result.thermal.iterations}次)`
                : `原边 ${result.thermal.tjPri_C.toFixed(1)}°C · 副边 ${result.thermal.tjSec_C.toFixed(1)}°C`
              : '--'}
          </div>
        </div>

        {/* 3. Resonant Tank */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>谐振腔状态 (f_s / f_r)</span>
            <Waves className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums tracking-tight ${
                result.isInductiveRegion
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-500 dark:text-rose-400'
              }`}
            >
              {result.valid ? `${result.freqRatio.toFixed(2)}×` : '--'}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                result.isInductiveRegion
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-500 dark:text-rose-300'
              }`}
            >
              {result.isInductiveRegion ? '感性区' : '非感性区!'}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `f_r ${result.fRes_kHz.toFixed(1)} kHz · X_r ${result.xr_Ohm.toFixed(2)} Ω`
              : '--'}
          </div>
        </div>

        {/* 4. ZVS Coverage */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>ZVS 软开关覆盖率</span>
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-emerald-300">
            {result.valid ? `${result.fullZvsCoverage_pct.toFixed(1)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `原边 ${result.priZvsCoverage_pct.toFixed(1)}% · 副边 ${result.secZvsCoverage_pct.toFixed(1)}%`
              : '--'}
          </div>
        </div>

        {/* 5. Max Phase Shift & Power Headroom */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>峰值移相角 |φ|_max</span>
            <Activity className="h-4 w-4 text-violet-400" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              result.hasPowerLimitViolation
                ? 'text-rose-500 dark:text-rose-400'
                : 'text-slate-900 dark:text-violet-300'
            }`}
          >
            {result.valid ? `${result.stress.maxPhiDeg.toFixed(1)}°` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `极限功率 P_max ≈ ${(result.stress.maxPowerCapability_W / 1000).toFixed(2)} kW`
              : '--'}
          </div>
        </div>
      </div>

      {/* Dual-Timescale Linked Waveforms */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-cyan-500" />
            <span>双时间尺度联动波形 · 工频半周期 (0°~180°) 与高频显微镜</span>
          </>
        }
        subtitle="主视图展示工频包络与硬开关阴影区（红色色块），点击主图或拖动下方相位滑块实时检视该相位点 2 个高频开关周期的精确谐波波形"
        actions={
          <div className="flex items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-600 dark:text-rose-300">
              <span className="h-2 w-2 rounded-sm bg-rose-500/60" />
              硬开关区间 (丢失 ZVS)
            </span>
            {result.hasPowerLimitViolation ? (
              <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                <span className="h-2 w-2 rounded-sm bg-amber-500/70" />
                功率超限失真区
              </span>
            ) : null}
          </div>
        }
      >
        <div className="space-y-4">
          {/* Main Line-Cycle Chart */}
          <EChartBox
            option={lineCycleOption}
            className="h-[300px] w-full"
            onClick={handleLineChartClick}
          />

          {/* High-Frequency Microscope Control Bar */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Microscope className="h-4 w-4 text-cyan-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  高频显微镜 (2 × T_s = {hfWaveforms ? (2 * hfWaveforms.period_us).toFixed(2) : '--'} µs)
                </span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                  θ = {thetaDeg}°
                </span>
                <button
                  type="button"
                  onClick={() => openControlDrawer('calc')}
                  className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:border-cyan-400/35 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                  title="查看外移相角 φ、频率 f_s、内移相角 α_p/α_s 的计算过程与最优效率验证"
                >
                  <Sigma className="h-3 w-3" />
                  <span>调控与寻优原理</span>
                </button>
              </div>

              {/* Quick-jump phase buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_THETAS.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() => setThetaDeg(qt.value)}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold transition ${
                      thetaDeg === qt.value
                        ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    {qt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Phase Angle Slider */}
            <div className="mt-3 flex items-center gap-3">
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">1°</span>
              <input
                type="range"
                min={1}
                max={179}
                step={1}
                value={thetaDeg}
                aria-label="工频相位角滑块"
                onChange={(e) => setThetaDeg(Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
              />
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">179°</span>
            </div>

            {/* Instantaneous Microscope Telemetry Strip */}
            {hfWaveforms ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  v_g({thetaDeg}°) = {hfWaveforms.vGrid_V.toFixed(1)} V
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  φ = {hfWaveforms.phiDeg.toFixed(1)}°
                </span>
                {result.isDynamicTracking ? (
                  <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                    动态 f_s={hfWaveforms.fSw_kHz.toFixed(1)} kHz · α_p={hfWaveforms.alphaPri_deg.toFixed(0)}° · α_s={hfWaveforms.alphaSec_deg.toFixed(0)}°
                  </span>
                ) : (hfWaveforms.alphaPri_deg ?? 0) > 0 || (hfWaveforms.alphaSec_deg ?? 0) > 0 ? (
                  <span className="rounded border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                    内移相 α_p={hfWaveforms.alphaPri_deg.toFixed(1)}° · α_s={hfWaveforms.alphaSec_deg.toFixed(1)}°
                  </span>
                ) : null}
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  i_Lr,pk = {hfWaveforms.iLrPeak_A.toFixed(2)} A · v_Cr,pk = {hfWaveforms.vCrPeak_V.toFixed(1)} V
                </span>
                <span className="rounded border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-violet-700 dark:text-violet-300">
                  i_p,pk = {hfWaveforms.iPriPeak_A.toFixed(2)} A (RMS {hfWaveforms.iPriRms_A.toFixed(2)} A)
                </span>
                <span className="rounded border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-rose-700 dark:text-rose-300">
                  i_Lm,pk = {hfWaveforms.iLmPeak_A.toFixed(2)} A (RMS {hfWaveforms.iLmRms_A.toFixed(2)} A)
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    hfWaveforms.priZvs
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  原边: {hfWaveforms.priZvs ? 'ZVS 软开关' : '硬开关'} (i_p0={hfWaveforms.iPriTurnOn_A.toFixed(1)}A)
                </span>
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    hfWaveforms.secZvs
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  }`}
                >
                  副边: {hfWaveforms.secZvs ? 'ZVS 软开关' : '硬开关'} (i_sφ={hfWaveforms.iSecTurnOn_A.toFixed(1)}A)
                </span>
                <span className="rounded border border-violet-500/25 bg-violet-500/10 px-2 py-0.5 text-violet-700 dark:text-violet-300">
                  谐波电流幅值:{' '}
                  {hfWaveforms.harmonicStats
                    .map((h) => `${h.k}次 ${h.amp_A.toFixed(1)}A (${h.share_pct}%)`)
                    .join(' · ')}
                </span>
              </div>
            ) : null}

            {/* HF Microscope Chart */}
            <div className="mt-3">
              <EChartBox option={hfOption} className="h-[270px] w-full" />
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Multi-Strategy Optimization & Comparison Center */}
      <MultiStrategyOptimizerPanel
        params={calcParams}
        isDark={isDark}
        ranges={ranges}
        appliedResult={appliedStrategyResult}
        onApplyResult={setAppliedStrategyResult}
        onSelectTheta={setThetaDeg}
      />

      {/* Dynamic Per-Phase Optimal Efficiency Tracking Trajectory */}
      {result.valid && result.isDynamicTracking ? (
        <CollapsibleSection
          title={
            <>
              <Sparkles className="h-4 w-4 text-emerald-500" />
              <span>动态最优效率追踪轨迹 · f_s(θ) / α_p(θ) / α_s(θ)</span>
            </>
          }
          subtitle={`每 ${result.trackUpdateCycles} 个开关周期更新一次控制量（半周期共 ${result.trackUpdateCount} 次更新），整机功率加权效率 ${result.losses.efficiency_pct.toFixed(2)}%`}
          actions={
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-semibold text-cyan-700 dark:text-cyan-300">
                f_s: {result.fSwMinTracked_kHz.toFixed(1)}~{result.fSwMaxTracked_kHz.toFixed(1)} kHz
              </span>
              <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                α_p: {result.alphaPriMinTracked_deg.toFixed(0)}°~{result.alphaPriMaxTracked_deg.toFixed(0)}°
              </span>
              <span className="rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 font-semibold text-violet-700 dark:text-violet-300">
                α_s: {result.alphaSecMinTracked_deg.toFixed(0)}°~{result.alphaSecMaxTracked_deg.toFixed(0)}°
              </span>
              <button
                type="button"
                onClick={() => openControlDrawer('optimality')}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-sans text-[10.5px] font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:border-emerald-400/40 dark:text-emerald-300"
              >
                <Sigma className="h-3 w-3" />
                <span>寻优原理与谷底验证</span>
              </button>
            </div>
          }
        >
          <EChartBox
            option={trackingTrajectoryOption}
            className="h-[260px] w-full"
            onClick={handleLineChartClick}
          />
        </CollapsibleSection>
      ) : null}

      {/* Loss Breakdown + Electrical Stress Summary Grid */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {/* Loss Breakdown Chart */}
        <CollapsibleSection
          title="损耗拆解分析"
          subtitle="原边全桥 MOS、副边对顶双向全桥 MOS (按 2×R_ds(on),s 串联路径计) 及谐振腔/磁性元件损耗占比"
          actions={
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setLossChartType('pie')}
                className={`rounded-md px-2 py-0.5 font-semibold transition ${
                  lossChartType === 'pie'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                饼图
              </button>
              <button
                type="button"
                onClick={() => setLossChartType('bar')}
                className={`rounded-md px-2 py-0.5 font-semibold transition ${
                  lossChartType === 'bar'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                柱状图
              </button>
            </div>
          }
        >
          <EChartBox option={lossOption} className="h-[290px] w-full" />
        </CollapsibleSection>

        {/* Electrical Stress & Loss Summary Table */}
        <CollapsibleSection
          title="全周期电应力与关键参数汇总"
          subtitle="基于半工频周期 180 点准稳态解耦与 1/3/5 次奇次谐波叠加求解"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">器件 / 指标</th>
                  <th className="py-2 px-2 text-right font-semibold">RMS / 均值</th>
                  <th className="py-2 pl-2 text-right font-semibold">峰值 / 备注</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    谐振电感 L_r 电流
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.stress.iLrRmsTotal_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-amber-600 dark:text-amber-300">
                    Peak {result.stress.iLrPeakMax_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    谐振电容 C_r 应力
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.stress.iCrRmsTotal_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-pink-600 dark:text-pink-300">
                    V_pk {result.stress.vCrPeakMax_V.toFixed(1)} V
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边母线电容 C_in ({params.fGrid_Hz * 2}Hz 纹波)
                  </td>
                  <td className="py-2 px-2 text-right text-cyan-700 dark:text-cyan-300">
                    {result.stress.iCin2fRms_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    I_dc,avg {result.stress.iDcAvg_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边励磁电感 L_m 电流
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.stress.iLmRmsTotal_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-rose-600 dark:text-rose-300">
                    Peak {result.stress.iLmPeakMax_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边全桥 (Q1~Q4
                    {Math.max(1, Math.round(params.nParallelPri ?? 1)) > 1
                      ? `, ${Math.max(1, Math.round(params.nParallelPri ?? 1))}并`
                      : ''}
                    ) 电流
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.stress.iPriRmsTotal_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    Peak {result.stress.iPriPeakMax_A.toFixed(2)} A · ZVS {result.priZvsCoverage_pct.toFixed(1)}% · {result.losses.priTotal_W.toFixed(1)} W
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    副边对顶全桥 ({8 * Math.max(1, Math.round(params.nParallelSec ?? 1))} 管
                    {Math.max(1, Math.round(params.nParallelSec ?? 1)) > 1
                      ? `, ${Math.max(1, Math.round(params.nParallelSec ?? 1))}并`
                      : ', 2×R_ds'}
                    )
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.stress.iLrRmsTotal_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    ZVS {result.secZvsCoverage_pct.toFixed(1)}% · 损耗 {result.losses.secTotal_W.toFixed(1)} W
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    交流电网端口 (v_g / i_g)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {params.vGridRms_V.toFixed(0)} V / {result.stress.iGridRms_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    Peak {result.stress.vGridPeak_V.toFixed(1)} V / {result.stress.iGridPeak_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    谐振腔特性 (f_r / Z_0 / X_r)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.fRes_kHz.toFixed(2)} kHz
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    Z_0 {result.zChar_Ohm.toFixed(1)} Ω · X_r {result.xr_Ohm.toFixed(2)} Ω
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    MOSFET 耐压裕量 (原边 / 副边)
                  </td>
                  <td
                    className={`py-2 px-2 text-right ${
                      result.stress.priVoltageMargin_pct < 20
                        ? 'font-bold text-rose-500 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    原边 {result.stress.priVoltageMargin_pct.toFixed(1)}%
                  </td>
                  <td
                    className={`py-2 pl-2 text-right ${
                      result.stress.secVoltageMargin_pct < 20
                        ? 'font-bold text-rose-500 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    副边 {result.stress.secVoltageMargin_pct.toFixed(1)}% ({params.vdsMaxPri_V}V / {params.vdsMaxSec_V}V)
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    实际传输功率 / 并网电流 THD_i
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.pAvgDelivered_W.toFixed(0)} W
                  </td>
                  <td
                    className={`py-2 pl-2 text-right ${
                      result.stress.gridCurrentThd_pct > 3
                        ? 'font-bold text-amber-600 dark:text-amber-300'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    THD_i {result.stress.gridCurrentThd_pct.toFixed(2)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    MOSFET 稳态结温 (原边 / 副边)
                  </td>
                  <td
                    className={`py-2 px-2 text-right ${
                      result.thermal.overTempCritical150
                        ? 'font-bold text-rose-500 dark:text-rose-400'
                        : result.thermal.overTempWarning125
                          ? 'font-bold text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {result.thermal.tjPri_C.toFixed(1)}°C / {result.thermal.tjSec_C.toFixed(1)}°C
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    {result.thermal.model === 'ambient' ? 'T_a' : 'T_sink'} {result.thermal.tRef_C}°C · R_ds热{' '}
                    {result.thermal.rdsOnPriHot_mOhm.toFixed(1)}/{result.thermal.rdsOnSecHot_mOhm.toFixed(1)} mΩ
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CollapsibleSection>
      </div>

      {/* Thermal Comparison & Electro-Thermal Coupling Section */}
      <CollapsibleSection
        title={
          <>
            <Flame className="h-4 w-4 text-orange-500" />
            <span>关键器件稳态结温与热态导通电阻对比</span>
          </>
        }
        subtitle={`当前散热模型：${
          result.thermal.model === 'ambient'
            ? `自然环境 R_thJA (环境温度 T_a = ${result.thermal.tRef_C}°C)`
            : `散热器 T_sink 模型 (散热器温度 T_sink = ${result.thermal.tRef_C}°C，R_th = R_thJC + R_thCS)`
        } · 标注 125°C 降额警戒线与 150°C 安全红线`}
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
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="xl:col-span-2">
            <EChartBox option={thermalChartOption} className="h-[260px] w-full" />
          </div>
          <div className="flex flex-col justify-center space-y-2.5">
            {/* Primary Bridge Thermal Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
                <span>原边全桥 Q1~Q4</span>
                <span className="font-mono text-sm text-cyan-700 dark:text-cyan-300">
                  {result.thermal.tjPri_C.toFixed(1)} °C
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                <span>等效热阻 R_th,p</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  {result.thermal.rthEffPri_CPerW.toFixed(2)} °C/W
                </span>
                <span>单管芯片功耗</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  {result.thermal.priDieLossPerFet_W.toFixed(2)} W
                </span>
                <span>温升 ΔT_j,p</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  +{(result.thermal.tjPri_C - result.thermal.tRef_C).toFixed(1)} °C
                </span>
                <span>R_ds(on) 25°C→热态</span>
                <span className="text-right text-amber-600 dark:text-amber-300">
                  {params.rdsOnPri_mOhm.toFixed(1)} → {result.thermal.rdsOnPriHot_mOhm.toFixed(1)} mΩ (×
                  {result.thermal.priTempFactor.toFixed(2)})
                </span>
              </div>
            </div>

            {/* Secondary Bridge Thermal Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100">
                <span>副边对顶 8 管 S11~S14</span>
                <span className="font-mono text-sm text-emerald-700 dark:text-emerald-300">
                  {result.thermal.tjSec_C.toFixed(1)} °C
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                <span>等效热阻 R_th,s</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  {result.thermal.rthEffSec_CPerW.toFixed(2)} °C/W
                </span>
                <span>单管芯片功耗</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  {result.thermal.secDieLossPerFet_W.toFixed(2)} W
                </span>
                <span>温升 ΔT_j,s</span>
                <span className="text-right text-slate-800 dark:text-slate-200">
                  +{(result.thermal.tjSec_C - result.thermal.tRef_C).toFixed(1)} °C
                </span>
                <span>R_ds(on) 25°C→热态</span>
                <span className="text-right text-amber-600 dark:text-amber-300">
                  {params.rdsOnSec_mOhm.toFixed(1)} → {result.thermal.rdsOnSecHot_mOhm.toFixed(1)} mΩ (×
                  {result.thermal.secTempFactor.toFixed(2)})
                </span>
              </div>
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Detailed Loss Breakdown (matching Synchronous Half-Bridge / Full-Bridge style) */}
      <CycloconverterDetailedLossBreakdown params={params} result={result} />

      {/* Load Efficiency & ZVS Coverage Sweep Section */}
      <CollapsibleSection
        title={
          <>
            <TrendingUp className="h-4 w-4 text-cyan-500" />
            <span>全负载效率与 ZVS 软开关覆盖率扫描 (10% ~ 100% 额定功率)</span>
          </>
        }
        subtitle="评估轻载至满载的效率拐点与原/副边 ZVS 丢失趋势，辅助评估加权效率与轻载调频/移相优化空间"
        actions={
          peakSweepPoint ? (
            <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
              峰值效率 {peakSweepPoint.efficiency_pct.toFixed(2)}% @ {peakSweepPoint.loadPct.toFixed(0)}% 负载
            </span>
          ) : null
        }
      >
        <EChartBox option={loadSweepOption} className="h-[280px] w-full" />
      </CollapsibleSection>

      {/* Slide-over Control & Optimal Efficiency Explanation Drawer (zero layout impact when closed) */}
      <ControlOptimizationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        params={calcParams}
        thetaDeg={thetaDeg}
        onChangeThetaDeg={setThetaDeg}
        isDark={isDark}
        bounds={trackingBounds}
        activeControl={
          hfWaveforms
            ? {
                fSw_kHz: hfWaveforms.fSw_kHz,
                alphaPri_deg: hfWaveforms.alphaPri_deg,
                alphaSec_deg: hfWaveforms.alphaSec_deg,
              }
            : undefined
        }
        thermalContext={
          result.valid
            ? {
                tjPri_C: result.thermal.tjPri_C,
                tjSec_C: result.thermal.tjSec_C,
              }
            : undefined
        }
        trackUpdateCycles={result.trackUpdateCycles}
        trackUpdateCount={result.trackUpdateCount}
        initialTab={drawerInitialTab}
      />
    </div>
  );
}
