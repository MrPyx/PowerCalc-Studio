import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  Gauge,
  Layers,
  ShieldAlert,
  Star,
  Thermometer,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  calculateFlyback,
  synthesizeFlybackWaveforms,
  type FlybackConductionMode,
  type FlybackParams,
} from './engine';
import { FlybackSchematicSvg } from './SchematicSvg';

interface FlybackResultViewProps {
  params: FlybackParams;
  isDark: boolean;
  onChangeParams?: (patch: Partial<FlybackParams>) => void;
}

const LOSS_COLORS = [
  '#22d3ee', // 原边导通损耗
  '#0284c7', // 原边开关与容性损耗
  '#fbbf24', // RCD 钳位损耗
  '#34d399', // 副边整流损耗
  '#a78bfa', // 栅极驱动损耗
  '#f97316', // 变压器磁芯铁损
  '#ec4899', // 变压器绕组铜损
];

const SEC_WAVEFORM_COLORS = [
  '#34d399',
  '#a78bfa',
  '#fbbf24',
  '#fb7185',
  '#2dd4bf',
  '#f97316',
];

type CornerKey = 'min' | 'nom' | 'max';

function modeBadgeClasses(mode: FlybackConductionMode): string {
  if (mode === 'CCM') {
    return 'border-cyan-500/35 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300';
  }
  if (mode === 'BCM') {
    return 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
  return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
}

export function FlybackResultView({ params, isDark }: FlybackResultViewProps) {
  const [waveformCorner, setWaveformCorner] = useState<CornerKey>('nom');
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');

  const result = useMemo(() => calculateFlyback(params), [params]);

  const activeOp = result.corners[waveformCorner];

  const waveforms = useMemo(() => {
    if (!result.valid) return null;
    return synthesizeFlybackWaveforms(params, activeOp, result.vOr_V, result.lLk_uH, 2.5, 200);
  }, [params, activeOp, result.valid, result.vOr_V, result.lLk_uH]);

  // 1. Voltage Waveforms (V_gs & Single-Switch V_ds)
  const voltageWaveformOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!waveforms) {
      return {
        title: {
          text: '暂无有效电压波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const vgsData = waveforms.time_us.map((t, idx) => [t, waveforms.vgs_V[idx]]);
    const vdsData = waveforms.time_us.map((t, idx) => [t, waveforms.vdsSingle_V[idx]]);
    const vdsMaxPlot = Math.max(
      ...waveforms.vdsSingle_V,
      params.vdsRated_V * 0.85,
      10,
    );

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
      grid: { left: 58, right: 64, top: 34, bottom: 28 },
      xAxis: {
        type: 'value',
        name: '时间 t (µs)',
        nameLocation: 'middle',
        nameGap: 18,
        min: 0,
        max: Number((waveforms.cycles * waveforms.period_us).toFixed(3)),
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '单管 V_ds (V)',
          position: 'left',
          min: 0,
          max: Math.ceil(vdsMaxPlot * 1.12),
          nameTextStyle: { color: '#38bdf8', fontSize: 11 },
          axisLabel: {
            color: '#38bdf8',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
          },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '驱动 V_gs (V)',
          position: 'right',
          min: -2,
          max: Math.max(20, Math.ceil(params.vgs_V * 1.4)),
          nameTextStyle: { color: '#fbbf24', fontSize: 11 },
          axisLabel: {
            color: '#fbbf24',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `单管 V_ds (1/${result.nSeries} 分压)`,
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#38bdf8' },
          itemStyle: { color: '#38bdf8' },
          areaStyle: {
            color: isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(2, 132, 199, 0.08)',
          },
          data: vdsData,
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            data: [
              {
                yAxis: Number((params.vdsRated_V * 0.8).toFixed(1)),
                lineStyle: { color: '#f43f5e', type: 'dashed', width: 1.4 },
                label: {
                  formatter: `80% 降额线 (${(params.vdsRated_V * 0.8).toFixed(0)}V)`,
                  color: '#f43f5e',
                  fontSize: 10,
                  fontFamily: 'JetBrains Mono, monospace',
                  position: 'insideEndTop',
                },
              },
              {
                yAxis: Number(activeOp.vdsSinglePlateau_V.toFixed(1)),
                lineStyle: { color: '#a78bfa', type: 'dotted', width: 1.2 },
                label: {
                  formatter: `平台 (V_in+V_or)/N_s = ${activeOp.vdsSinglePlateau_V.toFixed(0)}V`,
                  color: '#a78bfa',
                  fontSize: 10,
                  fontFamily: 'JetBrains Mono, monospace',
                  position: 'insideStartTop',
                },
              },
            ],
          },
        },
        {
          name: '驱动信号 V_gs',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          step: 'end',
          lineStyle: { width: 1.8, color: '#fbbf24' },
          itemStyle: { color: '#fbbf24' },
          data: vgsData,
        },
      ],
    };
  }, [waveforms, isDark, params.vdsRated_V, params.vgs_V, result.nSeries, activeOp.vdsSinglePlateau_V]);

  // 2. Current Waveforms (I_pri & I_sec)
  const currentWaveformOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (!waveforms) {
      return {
        title: {
          text: '暂无有效电流波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const iPriData = waveforms.time_us.map((t, idx) => [t, waveforms.iPri_A[idx]]);

    const secSeries = waveforms.iSecByWinding.map((ws, wIdx) => {
      const color = SEC_WAVEFORM_COLORS[wIdx % SEC_WAVEFORM_COLORS.length];
      return {
        name: `${ws.name}${ws.isMainFeedback ? ' (主反馈)' : ''} I_sec`,
        type: 'line' as const,
        yAxisIndex: 1,
        showSymbol: false,
        lineStyle: {
          width: ws.isMainFeedback ? 2.2 : 1.7,
          color,
          type: ws.isMainFeedback ? ('solid' as const) : ('dashed' as const),
        },
        itemStyle: { color },
        areaStyle:
          waveforms.iSecByWinding.length === 1
            ? { color: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(16, 185, 129, 0.12)' }
            : undefined,
        data: waveforms.time_us.map((t, idx) => [t, ws.values[idx]]),
      };
    });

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
        textStyle: { color: textColor, fontSize: 10.5 },
      },
      grid: { left: 58, right: 64, top: 34, bottom: 28 },
      xAxis: {
        type: 'value',
        name: '时间 t (µs)',
        nameLocation: 'middle',
        nameGap: 18,
        min: 0,
        max: Number((waveforms.cycles * waveforms.period_us).toFixed(3)),
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '原边电流 I_pri (A)',
          position: 'left',
          min: 0,
          nameTextStyle: { color: '#22d3ee', fontSize: 11 },
          axisLabel: {
            color: '#22d3ee',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
          },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '副边各路电流 I_sec (A)',
          position: 'right',
          min: 0,
          nameTextStyle: { color: '#34d399', fontSize: 11 },
          axisLabel: {
            color: '#34d399',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: `原边电流 I_pri (${activeOp.mode === 'DCM' ? '三角波' : '梯形波'})`,
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#22d3ee' },
          itemStyle: { color: '#22d3ee' },
          areaStyle: {
            color: isDark ? 'rgba(34, 211, 238, 0.14)' : 'rgba(6, 182, 212, 0.12)',
          },
          data: iPriData,
        },
        ...secSeries,
      ],
    };
  }, [waveforms, isDark, activeOp.mode]);

  // 3. Loss Breakdown Chart (Pie / Bar)
  const lossOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    const L = result.nominal.losses;
    const items = [
      { name: '原边导通损耗', value: Number(L.priConductionTotal_W.toFixed(3)) },
      { name: '原边开关与容性损耗', value: Number(L.priSwitchingTotal_W.toFixed(3)) },
      { name: 'RCD 钳位吸收损耗', value: Number(L.rcdClamp_W.toFixed(3)) },
      {
        name:
          result.windings.length > 1
            ? '副边多路整流损耗'
            : result.mainFeedbackWinding.rectMode === 'sr'
              ? '副边同步整流导通'
              : '副边二极管导通',
        value: Number(L.secRectification_W.toFixed(3)),
      },
      { name: '栅极驱动损耗', value: Number(L.gateDriveTotal_W.toFixed(3)) },
      { name: '变压器磁芯铁损', value: Number(L.xfmrCore_W.toFixed(3)) },
      { name: '变压器绕组铜损', value: Number(L.xfmrCopper_W.toFixed(3)) },
    ];

    if (lossChartType === 'pie') {
      return {
        animation: false,
        color: LOSS_COLORS,
        tooltip: {
          trigger: 'item',
          backgroundColor: tooltipBg,
          borderColor: isDark ? '#334155' : '#cbd5e1',
          textStyle: {
            color: isDark ? '#e2e8f0' : '#0f172a',
            fontSize: 11,
            fontFamily: 'JetBrains Mono, monospace',
          },
          formatter: '{b}<br/><b>{c} W</b> ({d}%)',
        },
        legend: {
          bottom: 0,
          textStyle: { color: textColor, fontSize: 10.5 },
        },
        series: [
          {
            type: 'pie',
            radius: ['42%', '68%'],
            center: ['50%', '43%'],
            itemStyle: {
              borderRadius: 5,
              borderColor: isDark ? '#0e1726' : '#ffffff',
              borderWidth: 2,
            },
            label: {
              color: textColor,
              fontSize: 10.5,
              fontFamily: 'JetBrains Mono, monospace',
              formatter: '{d}%',
            },
            data: items,
          },
        ],
      };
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
          fontSize: 11,
          fontFamily: 'JetBrains Mono, monospace',
        },
      },
      grid: { left: 116, right: 38, top: 14, bottom: 24 },
      xAxis: {
        type: 'value',
        name: 'W',
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: items.map((x) => x.name),
        axisLabel: { color: textColor, fontSize: 10.5 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      series: [
        {
          type: 'bar',
          barWidth: 18,
          data: items.map((x, idx) => ({
            value: x.value,
            itemStyle: { color: LOSS_COLORS[idx], borderRadius: [0, 4, 4, 0] },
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
  }, [result.nominal.losses, params.secRectMode, isDark, lossChartType]);

  // 4. Multi-Condition Comparison Chart (V_in_min / V_in_nom / V_in_max)
  const cornerCompareOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    const pts = [result.corners.min, result.corners.nom, result.corners.max];
    const categories = [
      `低压 V_in_min\n(${params.vInMin_V}V · ${result.corners.min.mode})`,
      `额定 V_in_nom\n(${params.vInNom_V}V · ${result.corners.nom.mode})`,
      `高压 V_in_max\n(${params.vInMax_V}V · ${result.corners.max.mode})`,
    ];

    return {
      animation: false,
      color: LOSS_COLORS,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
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
        textStyle: { color: textColor, fontSize: 10.5 },
      },
      grid: { left: 52, right: 56, top: 38, bottom: 40 },
      xAxis: {
        type: 'category',
        data: categories,
        axisLabel: { color: textColor, fontSize: 10.5 },
        axisLine: { lineStyle: { color: gridColor } },
      },
      yAxis: [
        {
          type: 'value',
          name: '损耗 (W)',
          position: 'left',
          nameTextStyle: { color: textColor, fontSize: 10.5 },
          axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: '效率 η (%)',
          position: 'right',
          min: (v: { min: number }) => Math.max(0, Math.floor(v.min - 3)),
          max: 100,
          nameTextStyle: { color: '#f43f5e', fontSize: 10.5 },
          axisLabel: {
            color: '#f43f5e',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '原边导通',
          type: 'bar',
          stack: 'loss',
          barWidth: 42,
          data: pts.map((p) => Number(p.losses.priConductionTotal_W.toFixed(2))),
        },
        {
          name: '原边开关+Coss',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.priSwitchingTotal_W.toFixed(2))),
        },
        {
          name: 'RCD 钳位',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.rcdClamp_W.toFixed(2))),
        },
        {
          name: '副边整流',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.secRectification_W.toFixed(2))),
        },
        {
          name: '栅极驱动',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.gateDriveTotal_W.toFixed(2))),
        },
        {
          name: '变压器铁损',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.xfmrCore_W.toFixed(2))),
        },
        {
          name: '变压器铜损',
          type: 'bar',
          stack: 'loss',
          data: pts.map((p) => Number(p.losses.xfmrCopper_W.toFixed(2))),
        },
        {
          name: '整机效率 η',
          type: 'line',
          yAxisIndex: 1,
          symbol: 'circle',
          symbolSize: 8,
          lineStyle: { width: 2.4, color: '#f43f5e' },
          itemStyle: { color: '#f43f5e' },
          data: pts.map((p) => Number(p.losses.efficiency_pct.toFixed(2))),
        },
      ],
    };
  }, [result.corners, params.vInMin_V, params.vInNom_V, params.vInMax_V, isDark]);

  const vdsAlertLevel =
    result.vdsDeratingRatio_pct > 100
      ? 'critical'
      : result.vdsDeratingRatio_pct > 80
        ? 'warning'
        : 'ok';

  return (
    <div className="space-y-4">
      {/* Engineering Alerts & Warnings */}
      {result.warnings.length > 0 ? (
        <div className="space-y-2">
          {result.warnings.map((w) => {
            const isCritical = w.severity === 'critical';
            return (
              <div
                key={w.code}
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
                <span className="leading-relaxed">{w.message}</span>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Dynamic SVG Schematic Section */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>动态电路原理图 · 多管串并联反激变换器 (Flyback)</span>
          </>
        }
        subtitle={`原边 ${result.nSeries} 串 × ${result.nParallel} 并开关阵列 (${result.totalPriSwitches} 管) · 含 RCD 钳位、漏感 L_lk、反激同名端与实时电应力标注`}
        actions={
          <div className="flex items-center gap-1.5">
            <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
              {result.nSeries}S{result.nParallel}P 阵列
            </span>
            {result.valid ? (
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${modeBadgeClasses(result.nominal.mode)}`}
              >
                {result.nominal.mode}
              </span>
            ) : null}
          </div>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#080d16]/70">
          <FlybackSchematicSvg isDark={isDark} params={params} result={result} />
        </div>
      </CollapsibleSection>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {/* 1. Efficiency & Mode */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>整机估算效率 η</span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
              {result.valid ? `${result.nominal.losses.efficiency_pct.toFixed(2)}%` : '--'}
            </span>
            {result.valid ? (
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${modeBadgeClasses(result.nominal.mode)}`}
              >
                {result.nominal.mode}
              </span>
            ) : null}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `总输出 ${result.pOut_W.toFixed(1)}W · ${result.windings.length} 路绕组`
              : '--'}
          </div>
        </div>

        {/* 2. Total Loss */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统总损耗 (额定)</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.nominal.losses.totalLoss_W.toFixed(2)} W` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `原管 ${(result.nominal.losses.priConductionTotal_W + result.nominal.losses.priSwitchingTotal_W).toFixed(1)}W · 磁件 ${result.nominal.losses.xfmrTotal_W.toFixed(1)}W`
              : '--'}
          </div>
        </div>

        {/* 3. Single-Switch Max Voltage Stress & Derating */}
        <div
          className={`rounded-xl border p-3.5 shadow-sm ${
            vdsAlertLevel === 'critical'
              ? 'border-rose-500/50 bg-rose-500/5 dark:bg-rose-950/20'
              : vdsAlertLevel === 'warning'
                ? 'border-amber-500/50 bg-amber-500/5 dark:bg-amber-950/20'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0e1726]'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>单管最大耐压应力</span>
            <ShieldAlert
              className={`h-4 w-4 ${
                vdsAlertLevel === 'critical'
                  ? 'text-rose-500'
                  : vdsAlertLevel === 'warning'
                    ? 'text-amber-500'
                    : 'text-emerald-500'
              }`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span
              className={`font-mono text-2xl font-bold tabular-nums tracking-tight ${
                vdsAlertLevel === 'critical'
                  ? 'text-rose-600 dark:text-rose-400'
                  : vdsAlertLevel === 'warning'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {result.valid ? `${result.vdsSingleMax_V.toFixed(0)} V` : '--'}
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              / {params.vdsRated_V}V
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `占比 ${result.vdsDeratingRatio_pct.toFixed(1)}% · 裕量 ${result.vdsMargin_pct.toFixed(1)}%`
              : '--'}
          </div>
        </div>

        {/* 4. Duty Cycle & Reflected Voltage */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>占空比 D / 反射电压</span>
            <Activity className="h-4 w-4 text-violet-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-violet-300">
            {result.valid ? `${(result.nominal.dutyCycle * 100).toFixed(1)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `V_or ${result.vOr_V.toFixed(1)}V · L_crit ${result.nominal.lCrit_uH.toFixed(0)}µH`
              : '--'}
          </div>
        </div>

        {/* 5. Single MOSFET Thermal Rise */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>单管估算结温 T_j</span>
            <Thermometer className="h-4 w-4 text-rose-400" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              result.nominal.losses.tjEst_C > 125
                ? 'text-rose-500 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {result.valid ? `${result.nominal.losses.tjEst_C.toFixed(1)} °C` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `ΔT_j +${result.nominal.losses.deltaTj_C.toFixed(1)}°C · 单管 ${result.nominal.losses.singleMosfetPower_W.toFixed(2)}W`
              : '--'}
          </div>
        </div>
      </div>

      {/* Synchronized Time-Domain Waveforms (2.5 Cycles) */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-cyan-500" />
            <span>时域关键开关波形 (2.5 个开关周期)</span>
          </>
        }
        subtitle="同步展示驱动信号 V_gs、原边单管 V_ds（含漏感尖峰、反射平台 V_or/N_s 及 DCM 阻尼振荡）、原边电流 I_pri 与副边电流 I_sec"
        actions={
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                { key: 'min', label: `低压 ${params.vInMin_V}V` },
                { key: 'nom', label: `额定 ${params.vInNom_V}V` },
                { key: 'max', label: `高压 ${params.vInMax_V}V` },
              ] as { key: CornerKey; label: string }[]
            ).map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setWaveformCorner(btn.key)}
                className={`rounded-md px-2 py-0.5 font-mono font-semibold transition ${
                  waveformCorner === btn.key
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        }
      >
        {result.valid ? (
          <div className="space-y-3">
            {/* Waveform Operating Point Telemetry Strip */}
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span
                className={`rounded border px-2 py-0.5 font-bold ${modeBadgeClasses(activeOp.mode)}`}
              >
                {activeOp.mode} 模式
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                D = {(activeOp.dutyCycle * 100).toFixed(1)}% · D_2 = {(activeOp.dutyCycleSec * 100).toFixed(1)}%
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                I_pk,p = {activeOp.iPkPri_A.toFixed(2)} A · I_val,p = {activeOp.iValPri_A.toFixed(2)} A
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                I_pk,s = {activeOp.iPkSec_A.toFixed(2)} A · I_rms,s = {activeOp.iRmsSec_A.toFixed(2)} A
              </span>
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                单管尖峰 ≈ {((activeOp.vIn_V + params.vClamp_V) / result.nSeries).toFixed(0)} V
              </span>
            </div>

            <EChartBox option={voltageWaveformOption} className="h-[240px] w-full" />
            <EChartBox option={currentWaveformOption} className="h-[225px] w-full" />
          </div>
        ) : (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            请修正左侧非法参数后查看实时开关波形。
          </div>
        )}
      </CollapsibleSection>

      {/* Multi-Winding Secondary Output Details Table */}
      <CollapsibleSection
        title={
          <>
            <Layers className="h-4 w-4 text-emerald-500" />
            <span>副边多绕组输出明细与变比校核 ({result.windings.length} 路)</span>
          </>
        }
        subtitle={`主反馈绕组「${result.mainFeedbackWinding.name}」决定反射电压 V_or = ${result.vOr_V.toFixed(1)} V · 各辅绕组自动校核伏秒耦合电压与整流器件应力`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-2 font-semibold">输出名称</th>
                <th className="py-2 px-2 text-right font-semibold">V_out / I_out</th>
                <th className="py-2 px-2 text-right font-semibold">功率 P_out</th>
                <th className="py-2 px-2 text-right font-semibold">匝比 n_i</th>
                <th className="py-2 px-2 text-right font-semibold">耦合电压校核</th>
                <th className="py-2 px-2 text-right font-semibold">I_pk / I_rms</th>
                <th className="py-2 px-2 text-right font-semibold">最大反压 V_rev</th>
                <th className="py-2 pl-2 text-right font-semibold">整流损耗</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
              {result.nominal.windingStresses.map((ws) => (
                <tr key={ws.id}>
                  <td className="py-2 pr-2 font-sans font-semibold text-slate-800 dark:text-slate-100">
                    <div className="flex items-center gap-1.5">
                      <span>{ws.name}</span>
                      {ws.isMainFeedback ? (
                        <span className="inline-flex items-center gap-0.5 rounded border border-amber-500/45 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          <Star className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                          主反馈
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-2 px-2 text-right">
                    {ws.vOut_V.toFixed(1)}V / {ws.iOut_A.toFixed(2)}A
                  </td>
                  <td className="py-2 px-2 text-right font-semibold text-cyan-700 dark:text-cyan-300">
                    {ws.pOut_W.toFixed(1)} W
                  </td>
                  <td className="py-2 px-2 text-right">{ws.turnsRatio_n.toFixed(2)} : 1</td>
                  <td
                    className={`py-2 px-2 text-right ${
                      !ws.isMainFeedback && ws.turnsMismatch_pct > 5
                        ? 'font-bold text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {ws.isMainFeedback
                      ? '闭环稳压'
                      : `${ws.vOutCoupled_V.toFixed(2)}V (${ws.turnsMismatch_pct.toFixed(1)}%)`}
                  </td>
                  <td className="py-2 px-2 text-right">
                    {ws.iPkSec_A.toFixed(1)} / {ws.iRmsSec_A.toFixed(2)} A
                  </td>
                  <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-300">
                    {ws.vSecReverseMax_V.toFixed(1)} V
                  </td>
                  <td className="py-2 pl-2 text-right">
                    <span className="text-slate-500 dark:text-slate-400">
                      {ws.rectMode === 'sr' ? 'SR ' : 'D '}
                    </span>
                    {(ws.rectLoss_W + ws.gateDriveLoss_W).toFixed(2)} W
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CollapsibleSection>

      {/* Transformer Magnetics Design & Loss Verification Section */}
      {result.valid ? (
        <CollapsibleSection
          title={
            <>
              <Cpu className="h-4 w-4 text-violet-500" />
              <span>
                变压器磁件设计与损耗校核 · {result.nominal.transformer.coreLabel} ({result.nominal.transformer.materialId})
              </span>
            </>
          }
          subtitle={`复用佰磁磁芯与材料库 · N_p = ${result.nominal.transformer.primaryTurns}Ts · 气隙 l_g ≈ ${result.nominal.transformer.airGap_mm.toFixed(2)} mm · 总磁损 ${result.nominal.transformer.totalLoss_W.toFixed(2)} W (铁损 ${result.nominal.transformer.coreLoss_W.toFixed(2)}W + 铜损 ${result.nominal.transformer.copperLossTotal_W.toFixed(2)}W)`}
          actions={
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${
                result.transformerWorstSatRatio >= 1
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : result.transformerWorstSatRatio >= 0.8
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              最恶劣 B_pk {(result.transformerWorstSatRatio * 100).toFixed(0)}% B_sat
            </span>
          }
        >
          <div className="space-y-4">
            {/* 4 Magnetics Summary Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {/* Core Geometry */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  磁芯型号与材质
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {result.nominal.transformer.coreLabel} · {result.nominal.transformer.materialId}
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  Ae {result.nominal.transformer.ae_mm2.toFixed(1)}mm² · Le{' '}
                  {result.nominal.transformer.le_mm.toFixed(1)}mm · Ve{' '}
                  {(result.nominal.transformer.ve_mm3 / 1000).toFixed(2)}cm³
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  {result.nominal.transformer.coreWeight_g !== null
                    ? `磁芯 ${result.nominal.transformer.coreWeight_g.toFixed(1)}g · `
                    : ''}
                  铜重 {result.nominal.transformer.copperWeight_g.toFixed(1)}g
                </div>
              </div>

              {/* Flux Density & Saturation */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>峰值磁密 B_pk (最恶劣 / 额定)</span>
                  <span className="font-mono text-[10px]">
                    @{result.nominal.transformer.temp_C.toFixed(0)}°C
                  </span>
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 font-mono">
                  <span
                    className={`text-sm font-bold ${
                      result.transformerWorstSatRatio >= 1
                        ? 'text-rose-600 dark:text-rose-400'
                        : result.transformerWorstSatRatio >= 0.8
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {result.transformerWorstBpk_mT.toFixed(0)} mT
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    / B_sat {result.nominal.transformer.bsat_mT.toFixed(0)} mT
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${
                      result.transformerWorstSatRatio >= 1
                        ? 'bg-rose-500'
                        : result.transformerWorstSatRatio >= 0.8
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{
                      width: `${Math.min(100, result.transformerWorstSatRatio * 100)}%`,
                    }}
                  />
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  额定 B_pk {result.nominal.transformer.bpk_mT.toFixed(0)}mT · ΔB{' '}
                  {result.nominal.transformer.deltaB_mT.toFixed(0)}mT · B_ac{' '}
                  {result.nominal.transformer.bac_mT.toFixed(1)}mT
                </div>
              </div>

              {/* Air Gap & AL */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  气隙与电感系数 (L_m = {params.lm_uH} µH)
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-violet-700 dark:text-violet-300">
                  {result.nominal.transformer.airGapInsufficientTurns
                    ? '匝数不足 (无法达成)'
                    : `l_g ≈ ${result.nominal.transformer.airGap_mm.toFixed(2)} mm`}
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  目标 AL {result.nominal.transformer.alRequired_nH.toFixed(0)} / 无隙{' '}
                  {result.nominal.transformer.alUngapped_nH.toFixed(0)} nH/N²
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  等效磁导率 μ_e = {result.nominal.transformer.muEff.toFixed(1)} · 推荐 N_p ≥{' '}
                  {result.nominal.transformer.recPrimaryTurnsMin80}Ts
                </div>
              </div>

              {/* Losses & Window */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  变压器损耗与窗口需求
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-cyan-700 dark:text-cyan-300">
                  {result.nominal.transformer.totalLoss_W.toFixed(2)} W
                  <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    (铁 {result.nominal.transformer.coreLoss_W.toFixed(2)} + 铜{' '}
                    {result.nominal.transformer.copperLossTotal_W.toFixed(2)})
                  </span>
                </div>
                <div className="mt-1 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  损耗密度 P_v {result.nominal.transformer.pv_kW_per_m3.toFixed(1)} kW/m³ · δ{' '}
                  {result.nominal.transformer.skinDepth_mm.toFixed(2)} mm
                </div>
                <div className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  总铜面积 {result.nominal.transformer.totalCopperArea_mm2.toFixed(1)}mm² · 需窗口{' '}
                  {result.nominal.transformer.requiredWindowArea_mm2.toFixed(1)}mm² (k_u=0.3)
                </div>
              </div>
            </div>

            {/* Per-Winding Turns & Wire Sizing Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-2 font-semibold">绕组名称</th>
                    <th className="py-2 px-2 text-right font-semibold">取整匝数 (理论)</th>
                    <th className="py-2 px-2 text-right font-semibold">实际匝比 / 误差</th>
                    <th className="py-2 px-2 text-right font-semibold">I_rms (设计最大)</th>
                    <th className="py-2 px-2 text-right font-semibold">裸铜面积 / 等效线径</th>
                    <th className="py-2 px-2 text-right font-semibold">热态 DCR</th>
                    <th className="py-2 pl-2 text-right font-semibold">绕组铜损 (含 AC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
                  {result.nominal.transformer.windings.map((wd) => (
                    <tr key={wd.id}>
                      <td className="py-2 pr-2 font-sans font-semibold text-slate-800 dark:text-slate-100">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                              wd.role === 'primary'
                                ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {wd.role === 'primary' ? 'PRI' : 'SEC'}
                          </span>
                          <span>{wd.name}</span>
                        </div>
                      </td>
                      <td className="py-2 px-2 text-right font-bold text-slate-900 dark:text-slate-100">
                        {wd.turns} Ts
                        {wd.role === 'secondary' ? (
                          <span className="ml-1 font-normal text-slate-400">
                            ({wd.turnsExact.toFixed(2)})
                          </span>
                        ) : null}
                      </td>
                      <td
                        className={`py-2 px-2 text-right ${
                          wd.turnsRoundError_pct > 5
                            ? 'font-bold text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {wd.role === 'primary'
                          ? '基准绕组'
                          : `${wd.actualTurnsRatio_n?.toFixed(2)}:1 (${wd.turnsRoundError_pct.toFixed(1)}%)`}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {wd.iRms_A.toFixed(2)} A
                        <span className="ml-1 text-slate-400">
                          ({wd.iRmsDesign_A.toFixed(2)}A)
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right">
                        {wd.wireArea_mm2.toFixed(2)} mm² · Ø{wd.equivDia_mm.toFixed(2)}mm
                        {wd.exceedsSkinDepth ? (
                          <span
                            title={`线径超过 2δ (${(2 * result.nominal.transformer.skinDepth_mm).toFixed(2)}mm)，建议多股/利兹线`}
                            className="ml-1 rounded bg-amber-500/15 px-1 py-0.5 text-[9.5px] font-semibold text-amber-700 dark:text-amber-300"
                          >
                            多股/利兹
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-2 text-right text-slate-600 dark:text-slate-300">
                        {wd.dcrHot_mOhm.toFixed(1)} mΩ
                      </td>
                      <td className="py-2 pl-2 text-right font-semibold text-pink-600 dark:text-pink-400">
                        {wd.copperLoss_W.toFixed(2)} W
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {result.nominal.transformer.warnings.length > 0 ? (
              <div className="space-y-1 rounded-lg border border-amber-300/60 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/40 dark:text-amber-200">
                {result.nominal.transformer.warnings.map((msg, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <span>{msg}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </CollapsibleSection>
      ) : null}

      {/* Loss Breakdown + Electrical Stress Summary Grid */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        {/* Loss Breakdown Chart */}
        <CollapsibleSection
          title="损耗分布分析 (额定工况)"
          subtitle={`总损耗 ${result.nominal.losses.totalLoss_W.toFixed(2)} W · 含原边 ${result.nSeries}S${result.nParallel}P 阵列、RCD 钳位、副边整流、驱动及变压器铁/铜损`}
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

        {/* Electrical Stress & Series/Parallel Verification Table */}
        <CollapsibleSection
          title="多管串并联应力校核与关键参数"
          subtitle={`阵列配置: ${result.nSeries} 串 × ${result.nParallel} 并 (k_v=${params.kvUnbal.toFixed(2)}, k_i=${params.kiUnbal.toFixed(2)})`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">校核项目</th>
                  <th className="py-2 px-2 text-right font-semibold">额定 / 关键值</th>
                  <th className="py-2 pl-2 text-right font-semibold">最恶劣 / 备注</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边单管最大耐压 V_ds,max
                  </td>
                  <td
                    className={`py-2 px-2 text-right font-bold ${
                      vdsAlertLevel === 'critical'
                        ? 'text-rose-500 dark:text-rose-400'
                        : vdsAlertLevel === 'warning'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {result.vdsSingleMax_V.toFixed(1)} V
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    额定 {params.vdsRated_V}V · 裕量 {result.vdsMargin_pct.toFixed(1)}%
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边单管有效值电流 I_rms,1
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.iRmsSingle_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    低压最大 {result.corners.min.iRmsSingle_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边绕组总电流 (Pk / Val / RMS)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.iPkPri_A.toFixed(2)} / {result.nominal.iValPri_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-cyan-700 dark:text-cyan-300">
                    RMS {result.nominal.iRmsPri_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    副边绕组电流 (Pk / RMS)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.iPkSec_A.toFixed(2)} A
                  </td>
                  <td className="py-2 pl-2 text-right text-emerald-600 dark:text-emerald-400">
                    RMS {result.nominal.iRmsSec_A.toFixed(2)} A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    副边整流管最大反向耐压
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.vSecReverse_V.toFixed(1)} V
                  </td>
                  <td className="py-2 pl-2 text-right text-amber-600 dark:text-amber-300">
                    最高输入 {result.vSecReverseMax_V.toFixed(1)} V
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边导通损耗 (单管 / 阵列总计)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.losses.priConductionSingle_W.toFixed(2)} W
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    总计 {result.nominal.losses.priConductionTotal_W.toFixed(2)} W ({result.totalPriSwitches}管)
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    原边开关损耗 (开通/关断/C_oss)
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.losses.priSwitchingTotal_W.toFixed(2)} W
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    {result.nominal.losses.priTurnOnOverlap_W.toFixed(1)} / {result.nominal.losses.priTurnOffOverlap_W.toFixed(1)} / {result.nominal.losses.priCoss_W.toFixed(1)} W
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    RCD 钳位损耗 / 漏感 L_lk
                  </td>
                  <td className="py-2 px-2 text-right text-amber-600 dark:text-amber-300">
                    {result.nominal.losses.rcdClamp_W.toFixed(2)} W
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    L_lk {result.lLk_uH.toFixed(1)} µH · V_cl {params.vClamp_V}V
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                    临界电感 L_crit / 当前 L_m
                  </td>
                  <td className="py-2 px-2 text-right text-slate-900 dark:text-slate-100">
                    {result.nominal.lCrit_uH.toFixed(1)} µH
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500 dark:text-slate-400">
                    L_m {params.lm_uH} µH ({result.nominal.mode})
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </CollapsibleSection>
      </div>

      {/* Multi-Condition Input Voltage Comparison (V_in_min / V_in_nom / V_in_max) */}
      <CollapsibleSection
        title={
          <>
            <BarChart3 className="h-4 w-4 text-cyan-500" />
            <span>全输入电压范围多工况对比 (V_in_min / V_in_nom / V_in_max)</span>
          </>
        }
        subtitle="直观对比低压满载、额定输入与高压轻/重载下的模式切换 (CCM/BCM/DCM)、分项损耗构成与整机效率变化"
      >
        <div className="space-y-4">
          <EChartBox option={cornerCompareOption} className="h-[260px] w-full" />

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">工况点</th>
                  <th className="py-2 px-2 text-center font-semibold">模式</th>
                  <th className="py-2 px-2 text-right font-semibold">占空比 D</th>
                  <th className="py-2 px-2 text-right font-semibold">I_pk,p (A)</th>
                  <th className="py-2 px-2 text-right font-semibold">单管 I_rms (A)</th>
                  <th className="py-2 px-2 text-right font-semibold">单管 V_ds (V)</th>
                  <th className="py-2 px-2 text-right font-semibold">总损耗 (W)</th>
                  <th className="py-2 px-2 text-right font-semibold">效率 η</th>
                  <th className="py-2 pl-2 text-right font-semibold">单管 T_j</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
                {(
                  [
                    { label: `低压 V_in_min (${params.vInMin_V}V)`, pt: result.corners.min },
                    { label: `额定 V_in_nom (${params.vInNom_V}V)`, pt: result.corners.nom },
                    { label: `高压 V_in_max (${params.vInMax_V}V)`, pt: result.corners.max },
                  ] as const
                ).map((row) => (
                  <tr key={row.label}>
                    <td className="py-2 pr-2 font-sans font-medium text-slate-700 dark:text-slate-200">
                      {row.label}
                    </td>
                    <td className="py-2 px-2 text-center">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${modeBadgeClasses(row.pt.mode)}`}
                      >
                        {row.pt.mode}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right">{(row.pt.dutyCycle * 100).toFixed(1)}%</td>
                    <td className="py-2 px-2 text-right">{row.pt.iPkPri_A.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right">{row.pt.iRmsSingle_A.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right">{row.pt.vdsSingleNominal_V.toFixed(1)}</td>
                    <td className="py-2 px-2 text-right">{row.pt.losses.totalLoss_W.toFixed(2)}</td>
                    <td className="py-2 px-2 text-right font-bold text-cyan-700 dark:text-cyan-300">
                      {row.pt.losses.efficiency_pct.toFixed(2)}%
                    </td>
                    <td
                      className={`py-2 pl-2 text-right ${
                        row.pt.losses.tjEst_C > 125
                          ? 'font-bold text-rose-500 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {row.pt.losses.tjEst_C.toFixed(1)} °C
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
}
