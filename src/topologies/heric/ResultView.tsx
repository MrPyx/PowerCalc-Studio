import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Gauge,
  Microscope,
  Thermometer,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  calculateHeric,
  synthesizeHericSwitchingWaveforms,
  type HericParams,
} from './engine';
import {
  HericSchematicSvg,
  type HericOperatingMode,
} from './SchematicSvg';

interface HericResultViewProps {
  params: HericParams;
  isDark: boolean;
}

const LOSS_COLORS = [
  '#22d3ee', // 主桥 Q1~Q4 导通
  '#0284c7', // 主桥 Q1~Q4 开关 & Coss
  '#38bdf8', // 主桥栅极驱动
  '#34d399', // 交流旁路 Q5~Q6 导通
  '#fbbf24', // 交流旁路死区体二极管 & 驱动
  '#a78bfa', // 对称电感 Lf1+Lf2 铜损
  '#f97316', // 对称电感 Lf1+Lf2 铁损
  '#fb7185', // 滤波电容 Cf ESR
];

const MODE_OPTIONS: { id: HericOperatingMode; label: string }[] = [
  { id: 'pos-active', label: '正半周有效 (Q1/Q4)' },
  { id: 'pos-bypass', label: '正半周续流 (Q5/Q6)' },
  { id: 'neg-active', label: '负半周有效 (Q2/Q3)' },
  { id: 'neg-bypass', label: '负半周续流 (Q6/Q5)' },
];

const ZOOM_ANGLES = [
  { label: '30°', value: 30 },
  { label: '60°', value: 60 },
  { label: '90° 峰值', value: 90 },
  { label: '135°', value: 135 },
  { label: '270° 负峰', value: 270 },
];

export function HericResultView({ params, isDark }: HericResultViewProps) {
  const [svgMode, setSvgMode] = useState<HericOperatingMode>('pos-active');
  const [zoomTheta, setZoomTheta] = useState<number>(90);
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');

  const result = useMemo(() => calculateHeric(params), [params]);

  const swWaveforms = useMemo(
    () =>
      result.valid
        ? synthesizeHericSwitchingWaveforms(params, zoomTheta, 2, 120)
        : null,
    [params, zoomTheta, result.valid],
  );

  // 1. Line-cycle waveform chart (v_grid, i_L with ripple envelope, v_CM)
  const lineWaveOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark
      ? 'rgba(51, 65, 85, 0.45)'
      : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    if (!result.valid || result.lineSlices.length === 0) {
      return {
        title: {
          text: '暂无有效工频波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const tMs = result.lineSlices.map((s) => Number(s.time_ms.toFixed(2)));
    const vGrid = result.lineSlices.map((s) => Number(s.vGrid_V.toFixed(1)));
    const vCm = result.lineSlices.map((s) => Number(s.vCm_V.toFixed(1)));
    const iFund = result.lineSlices.map((s) => Number(s.iLFund_A.toFixed(2)));
    const iUpper = result.lineSlices.map((s) => Number(s.iLUpper_A.toFixed(2)));
    const iLower = result.lineSlices.map((s) => Number(s.iLLower_A.toFixed(2)));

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
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 58, right: 58, top: 36, bottom: 28 },
      xAxis: {
        type: 'category',
        data: tMs,
        name: 't (ms)',
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '电压 (V)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: '电感电流 (A)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '电网电压 v_grid (V)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2, color: '#38bdf8' },
          data: vGrid,
        },
        {
          name: '共模电压 v_CM (V)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#fbbf24' },
          data: vCm,
        },
        {
          name: '电感电流基波 i_L (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#10b981' },
          data: iFund,
        },
        {
          name: '纹波上包络 i_L+Δi/2',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1, type: 'dotted', color: 'rgba(16,185,129,0.55)' },
          data: iUpper,
        },
        {
          name: '纹波下包络 i_L-Δi/2',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1, type: 'dotted', color: 'rgba(16,185,129,0.55)' },
          data: iLower,
        },
      ],
    };
  }, [result, isDark]);

  // 2. Switching-cycle zoom waveform chart
  const swZoomOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark
      ? 'rgba(51, 65, 85, 0.45)'
      : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    if (!swWaveforms) {
      return {
        title: {
          text: '暂无开关周期波形',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const tUs = swWaveforms.time_us.map((t) => Number(t.toFixed(2)));
    const vgsMain = swWaveforms.vgsMain_V.map((v) => Number(v.toFixed(1)));
    const vgsBypass = swWaveforms.vgsBypass_V.map((v) => Number(v.toFixed(1)));
    const iL = swWaveforms.iL_A.map((v) => Number(v.toFixed(2)));
    const iMain = swWaveforms.iMain_A.map((v) => Number(v.toFixed(2)));
    const iBypass = swWaveforms.iBypass_A.map((v) => Number(v.toFixed(2)));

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
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 56, right: 56, top: 36, bottom: 28 },
      xAxis: {
        type: 'category',
        data: tUs,
        name: 't (µs)',
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '电流 (A)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: '驱动 V_gs (V)',
          min: -2,
          max: Math.max(22, (Number(params.vgsMain_V) || 15) + 6),
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '电感电流 i_L (A)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#10b981' },
          data: iL,
        },
        {
          name: '主桥电流 i_Q1,4 (A)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#38bdf8' },
          areaStyle: { color: 'rgba(56,189,248,0.12)' },
          data: iMain,
        },
        {
          name: '旁路电流 i_Q5,6 (A)',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#f59e0b' },
          areaStyle: { color: 'rgba(245,158,11,0.12)' },
          data: iBypass,
        },
        {
          name: '主桥驱动 V_gs1,4 (V)',
          type: 'line',
          step: 'end',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.4, type: 'dashed', color: '#0284c7' },
          data: vgsMain,
        },
        {
          name: '旁路驱动 V_gs5,6 (V)',
          type: 'line',
          step: 'end',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.4, type: 'dotted', color: '#d97706' },
          data: vgsBypass,
        },
      ],
    };
  }, [swWaveforms, isDark, params.vgsMain_V]);

  // 3. Loss breakdown chart
  const lossItems = useMemo(() => {
    const l = result.losses;
    return [
      { name: '主桥 Q1~Q4 导通', value: l.mainCond_W },
      { name: '主桥 Q1~Q4 开关+Coss', value: l.mainSwOn_W + l.mainSwOff_W + l.mainCoss_W },
      { name: '主桥栅极驱动', value: l.mainGate_W },
      { name: '交流旁路 Q5~Q6 导通', value: l.bypassCond_W },
      { name: '旁路死区体二极管+驱动', value: l.bypassDeadtime_W + l.bypassGate_W },
      { name: '对称电感 Lf1/Lf2 铜损', value: l.lfCopperDc_W + l.lfCopperAc_W },
      { name: '对称电感 Lf1/Lf2 铁损', value: l.lfCore_W },
      { name: '滤波电容 Cf ESR', value: l.cfEsr_W },
    ];
  }, [result.losses]);

  const lossChartOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    if (lossChartType === 'pie') {
      return {
        color: LOSS_COLORS,
        tooltip: {
          trigger: 'item',
          backgroundColor: tooltipBg,
          borderColor: isDark ? '#334155' : '#cbd5e1',
          textStyle: { color: isDark ? '#e2e8f0' : '#0f172a', fontSize: 11 },
          formatter: '{b}: {c} W ({d}%)',
        },
        legend: {
          type: 'scroll',
          bottom: 0,
          textStyle: { color: textColor, fontSize: 10.5 },
        },
        series: [
          {
            type: 'pie',
            radius: ['42%', '68%'],
            center: ['50%', '44%'],
            label: { show: false },
            data: lossItems.map((it) => ({
              name: it.name,
              value: Number(it.value.toFixed(2)),
            })),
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
        textStyle: { color: isDark ? '#e2e8f0' : '#0f172a', fontSize: 11 },
      },
      grid: { left: 120, right: 24, top: 14, bottom: 24 },
      xAxis: {
        type: 'value',
        name: 'W',
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: {
          lineStyle: {
            color: isDark ? 'rgba(51,65,85,0.4)' : 'rgba(203,213,225,0.6)',
          },
        },
      },
      yAxis: {
        type: 'category',
        data: lossItems.map((it) => it.name),
        axisLabel: { color: textColor, fontSize: 10 },
      },
      series: [
        {
          type: 'bar',
          data: lossItems.map((it, idx) => ({
            value: Number(it.value.toFixed(2)),
            itemStyle: { color: LOSS_COLORS[idx % LOSS_COLORS.length], borderRadius: [0, 4, 4, 0] },
          })),
        },
      ],
    };
  }, [lossItems, lossChartType, isDark]);

  return (
    <div className="space-y-4">
      {/* Warnings Banner */}
      {result.warnings.length > 0 ? (
        <div className="space-y-1.5">
          {result.warnings.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                w.severity === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{w.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Dynamic SVG Schematic with 4-Mode Selector */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>动态电路原理图 · 非隔离单项逆变器(Heric)</span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                result.direction === 'rectifier'
                  ? 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {result.direction === 'rectifier' ? '双向整流 AC→DC' : '双向逆变 DC→AC'}
            </span>
          </>
        }
        subtitle={`Vdc = ${params.vDc_V}V · Vgrid = ${params.vGridRms_V}V/${params.fGrid_Hz}Hz · Lf1 = Lf2 = ${params.lfSingle_uH}µH · 共源极交流旁路 Q5/Q6 实现零矢量交直流解耦`}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSvgMode(opt.id)}
                className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                  svgMode === opt.id
                    ? opt.id.includes('bypass')
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#080d16]/70">
          <HericSchematicSvg
            isDark={isDark}
            params={params}
            result={result}
            mode={svgMode}
          />
        </div>
      </CollapsibleSection>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {result.direction === 'rectifier' ? '整机整流效率 η' : '整机逆变效率 η'}
            </span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `P_in ${result.pIn_W.toFixed(1)} W · |P_out| ${result.pOutAbs_W.toFixed(0)} W`
              : '--'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统总损耗</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.losses.totalLoss_W.toFixed(2)} W` : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  主桥 {result.losses.mainTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  旁路 {result.losses.bypassTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  磁件 {result.losses.lfTotal_W.toFixed(1)}W
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最大纹波电流 ΔI_L,max</span>
            <Activity className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.magnetics.deltaILMax_A.toFixed(2)} A` : '--'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_rms ${result.iGridRms_A.toFixed(2)} A · 峰值 ${result.magnetics.iLPeak_A.toFixed(2)} A`
              : '--'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最高估算结温 T_j</span>
            <Thermometer className="h-4 w-4 text-orange-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid
              ? `${Math.max(result.thermal.tjMain_C, result.thermal.tjBypass_C).toFixed(1)} °C`
              : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  主桥 {result.thermal.tjMain_C.toFixed(1)}°C
                </span>
                <span className="whitespace-nowrap">
                  旁路 {result.thermal.tjBypass_C.toFixed(1)}°C
                </span>
                <span className="whitespace-nowrap">
                  电感 {result.thermal.tInductor_C.toFixed(1)}°C
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>
      </div>

      {/* Line-Cycle Waveform Chart */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-emerald-500" />
            <span>工频尺度波形（v_grid、i_L 纹波包络与恒定共模电压 v_CM）</span>
          </>
        }
        subtitle={`调制度 M = ${result.modulationIndex.toFixed(3)} · 有效态平均占比 ${(result.activeDutyAvg * 100).toFixed(1)}% · 交流旁路续流占比 ${(result.bypassDutyAvg * 100).toFixed(1)}%`}
      >
        <EChartBox option={lineWaveOption} className="h-72 w-full" />
      </CollapsibleSection>

      {/* Switching-Cycle Zoom Chart */}
      <CollapsibleSection
        title={
          <>
            <Microscope className="h-4 w-4 text-cyan-500" />
            <span>开关周期局部放大（θ = {zoomTheta}°）</span>
          </>
        }
        subtitle={
          swWaveforms
            ? `瞬时占空比 d = ${(swWaveforms.duty * 100).toFixed(1)}% · i_L,avg = ${swWaveforms.iLAvg_A.toFixed(2)} A · Δi_L = ${swWaveforms.deltaIL_A.toFixed(2)} A · T_s = ${swWaveforms.period_us.toFixed(1)} µs`
            : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-1">
            {ZOOM_ANGLES.map((a) => (
              <button
                key={a.value}
                type="button"
                onClick={() => setZoomTheta(a.value)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10.5px] font-semibold transition ${
                  zoomTheta === a.value
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>
        }
      >
        <EChartBox option={swZoomOption} className="h-72 w-full" />
      </CollapsibleSection>

      {/* Loss Breakdown + Thermal & Magnetics Stress */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollapsibleSection
          title="损耗分布与分项占比"
          subtitle={`整机总损耗 ${result.losses.totalLoss_W.toFixed(2)} W`}
          actions={
            <div className="flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(['pie', 'bar'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLossChartType(t)}
                  className={`rounded px-2 py-0.5 text-[10.5px] font-semibold ${
                    lossChartType === t
                      ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {t === 'pie' ? '饼图' : '柱图'}
                </button>
              ))}
            </div>
          }
        >
          <EChartBox option={lossChartOption} className="h-72 w-full" />
        </CollapsibleSection>

        <CollapsibleSection
          title="器件损耗、磁件与结温明细"
          subtitle={`环境温度 T_amb = ${params.tAmb_C}°C · 对称滤波电感 L_f1 + L_f2 = ${result.magnetics.lTotal_uH.toFixed(0)} µH`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">子系统 / 器件</th>
                  <th className="py-2 px-2 text-right font-semibold">损耗 (W)</th>
                  <th className="py-2 px-2 text-right font-semibold">占比</th>
                  <th className="py-2 pl-2 text-right font-semibold">温升/关键指标</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11.5px] dark:divide-slate-800/70">
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    主全桥 Q1~Q4（导通+开关+驱动）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.mainTotal_W.toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-500">
                    {result.losses.totalLoss_W > 0
                      ? `${((result.losses.mainTotal_W / result.losses.totalLoss_W) * 100).toFixed(1)}%`
                      : '0%'}
                  </td>
                  <td className="py-2 pl-2 text-right text-cyan-700 dark:text-cyan-300">
                    T_j {result.thermal.tjMain_C.toFixed(1)}°C
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    交流旁路 Q5~Q6（续流+死区）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.bypassTotal_W.toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-500">
                    {result.losses.totalLoss_W > 0
                      ? `${((result.losses.bypassTotal_W / result.losses.totalLoss_W) * 100).toFixed(1)}%`
                      : '0%'}
                  </td>
                  <td className="py-2 pl-2 text-right text-emerald-700 dark:text-emerald-300">
                    T_j {result.thermal.tjBypass_C.toFixed(1)}°C
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    滤波电感 Lf1/Lf2 铜损（DC+AC）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {(result.losses.lfCopperDc_W + result.losses.lfCopperAc_W).toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-500">
                    {result.losses.totalLoss_W > 0
                      ? `${(((result.losses.lfCopperDc_W + result.losses.lfCopperAc_W) / result.losses.totalLoss_W) * 100).toFixed(1)}%`
                      : '0%'}
                  </td>
                  <td className="py-2 pl-2 text-right text-violet-700 dark:text-violet-300">
                    Fr {result.magnetics.racOverRdc.toFixed(2)}×
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    滤波电感 Lf1/Lf2 铁损（×2 颗）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.lfCore_W.toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-500">
                    {result.losses.totalLoss_W > 0
                      ? `${((result.losses.lfCore_W / result.losses.totalLoss_W) * 100).toFixed(1)}%`
                      : '0%'}
                  </td>
                  <td className="py-2 pl-2 text-right text-amber-700 dark:text-amber-300">
                    B_pk {result.magnetics.bpk_mT.toFixed(0)} mT
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    滤波电容 C_f ESR 损耗
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.cfEsr_W.toFixed(2)}
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums text-slate-500">
                    {result.losses.totalLoss_W > 0
                      ? `${((result.losses.cfEsr_W / result.losses.totalLoss_W) * 100).toFixed(1)}%`
                      : '0%'}
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500">
                    {params.cf_uF}µF / {params.cfEsr_mOhm}mΩ
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CollapsibleSection>
      </div>
    </div>
  );
}
