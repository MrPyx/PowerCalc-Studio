import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Gauge,
  ShieldCheck,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  calculateSrdab,
  type SrdabParams,
  type SrdabZvsInfo,
} from './engine';
import { SrdabSchematicSvg, type SrdabSubMode } from './SchematicSvg';

interface SrdabResultViewProps {
  params: SrdabParams;
  isDark: boolean;
}

const LOSS_COLORS = [
  '#22d3ee', // 原边 MOS 导通
  '#0284c7', // 原边 MOS 开关+死区+驱动
  '#34d399', // 副边 MOS 导通
  '#059669', // 副边 MOS 开关+死区+驱动
  '#fbbf24', // 谐振电容 Cr ESR
  '#a78bfa', // 谐振电感 Lr (铜损+铁损)
  '#f97316', // 变压器 Tr 铜损
  '#fb7185', // 变压器 Tr 铁损
];

const SUBMODE_OPTIONS: { id: SrdabSubMode; label: string }[] = [
  { id: 'interval-1', label: '区间 I [0, t_φ]' },
  { id: 'interval-2', label: '区间 II [t_φ, Ts/2]' },
  { id: 'interval-3', label: '区间 III [Ts/2, Ts/2+t_φ]' },
  { id: 'interval-4', label: '区间 IV [Ts/2+t_φ, Ts]' },
];

function zvsBadgeClasses(zvs: SrdabZvsInfo): string {
  if (zvs.state === 'zvs') {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
  }
  if (zvs.state === 'partial') {
    return 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
  return 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-300';
}

export function SrdabResultView({ params, isDark }: SrdabResultViewProps) {
  const [subMode, setSubMode] = useState<SrdabSubMode>('interval-2');
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');

  const result = useMemo(() => calculateSrdab(params), [params]);

  // 1. Bridge Voltages v_AB/n & v_CD + Resonant Current i_Lr (with ZVS markers)
  const mainWaveOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark
      ? 'rgba(51, 65, 85, 0.45)'
      : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    const wf = result.waveforms;
    if (!result.valid || !wf) {
      return {
        title: {
          text: '暂无有效谐振波形数据',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const vAbData = wf.time_us.map((t, i) => [Number(t.toFixed(3)), Number(wf.vAbReflected_V[i].toFixed(2))]);
    const vCdData = wf.time_us.map((t, i) => [Number(t.toFixed(3)), Number(wf.vCd_V[i].toFixed(2))]);
    const iLrData = wf.time_us.map((t, i) => [Number(t.toFixed(3)), Number(wf.iLr_A[i].toFixed(2))]);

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
        type: 'value',
        name: 't (µs)',
        min: 0,
        max: Number((wf.period_us * wf.cycles).toFixed(2)),
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '桥臂电压 (V)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
        },
        {
          type: 'value',
          name: '谐振电流 i_Lr (A)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10 },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '原边折算电压 v_AB/n (V)',
          type: 'line',
          step: 'end',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, color: '#38bdf8' },
          data: vAbData,
        },
        {
          name: '副边桥臂电压 v_CD (V)',
          type: 'line',
          step: 'end',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#f59e0b' },
          data: vCdData,
        },
        {
          name: '副边谐振电流 i_Lr (A)',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 2.4, color: '#10b981' },
          data: iLrData,
          markPoint: {
            symbol: 'circle',
            symbolSize: 8,
            label: {
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              color: isDark ? '#f8fafc' : '#0f172a',
              position: 'top',
            },
            data: [
              {
                name: '原边换流点',
                coord: [
                  Number(wf.zvsPriMarker.time_us.toFixed(3)),
                  Number(wf.zvsPriMarker.iLr_A.toFixed(2)),
                ],
                itemStyle: { color: '#38bdf8' },
                label: { formatter: `Pri: ${wf.zvsPriMarker.iLr_A.toFixed(1)}A` },
              },
              {
                name: '副边换流点',
                coord: [
                  Number(wf.zvsSecMarker.time_us.toFixed(3)),
                  Number(wf.zvsSecMarker.iLr_A.toFixed(2)),
                ],
                itemStyle: { color: '#f59e0b' },
                label: { formatter: `Sec: ${wf.zvsSecMarker.iLr_A.toFixed(1)}A` },
              },
            ],
          },
        },
      ],
    };
  }, [result, isDark]);

  // 2. Resonant Capacitor Voltage v_Cr(t)
  const vCrWaveOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark
      ? 'rgba(51, 65, 85, 0.45)'
      : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark
      ? 'rgba(15, 23, 42, 0.96)'
      : 'rgba(255, 255, 255, 0.96)';

    const wf = result.waveforms;
    if (!result.valid || !wf) {
      return {
        title: {
          text: '暂无谐振电容电压波形',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 13 },
        },
      };
    }

    const vCrData = wf.time_us.map((t, i) => [
      Number(t.toFixed(3)),
      Number(wf.vCr_V[i].toFixed(2)),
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
      },
      legend: {
        top: 0,
        textStyle: { color: textColor, fontSize: 11 },
      },
      grid: { left: 58, right: 32, top: 34, bottom: 28 },
      xAxis: {
        type: 'value',
        name: 't (µs)',
        min: 0,
        max: Number((wf.period_us * wf.cycles).toFixed(2)),
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        name: 'v_Cr (V)',
        nameTextStyle: { color: textColor, fontSize: 10 },
        axisLabel: { color: textColor, fontSize: 10 },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      series: [
        {
          name: `副边谐振电容电压 v_Cr (峰值 ±${result.vCrPeak_V.toFixed(1)} V)`,
          type: 'line',
          showSymbol: false,
          lineStyle: { width: 2.3, color: '#a78bfa' },
          areaStyle: { color: 'rgba(167, 139, 250, 0.14)' },
          data: vCrData,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: 'dashed', color: '#f59e0b', width: 1.2 },
            label: {
              formatter: `±${result.vCrPeak_V.toFixed(1)}V`,
              color: '#f59e0b',
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
            },
            data: [
              { yAxis: Number(result.vCrPeak_V.toFixed(2)) },
              { yAxis: Number((-result.vCrPeak_V).toFixed(2)) },
            ],
          },
        },
      ],
    };
  }, [result, isDark]);

  // 3. Loss breakdown chart
  const lossItems = useMemo(() => {
    const l = result.losses;
    return [
      { name: '原边 MOS 导通', value: l.priCond_W },
      { name: '原边开关+死区+驱动', value: l.priSwOn_W + l.priSwOff_W + l.priDeadtime_W + l.priGate_W },
      { name: '副边 MOS 导通', value: l.secCond_W },
      { name: '副边开关+死区+驱动', value: l.secSwOn_W + l.secSwOff_W + l.secDeadtime_W + l.secGate_W },
      { name: '谐振电容 Cr ESR', value: l.crEsr_W },
      { name: '谐振电感 Lr (铜+铁)', value: l.lrCopper_W + l.lrCore_W },
      { name: '变压器 Tr 铜损', value: l.trCopper_W },
      { name: '变压器 Tr 铁损', value: l.trCore_W },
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
            itemStyle: {
              color: LOSS_COLORS[idx % LOSS_COLORS.length],
              borderRadius: [0, 4, 4, 0],
            },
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

      {/* Dynamic SVG Schematic */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>动态电路原理图 · 副边串联谐振双有源桥 (SRDAB)</span>
          </>
        }
        subtitle={`V1=${params.v1_V}V ↔ V2=${params.v2_V}V · n=${params.turnsRatio_n}:1 · 副边串联谐振腔 Tr → Lr(左) → Cr(右) → 副边全桥`}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            {SUBMODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSubMode(opt.id)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                  subMode === opt.id
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-[#080d16]/70">
          <SrdabSchematicSvg
            isDark={isDark}
            params={params}
            result={result}
            subMode={subMode}
          />
        </div>
      </CollapsibleSection>

      {/* KPI Cards + ZVS Status Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>变换效率 η</span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `P_exact ${result.pActual_W.toFixed(0)} W · FHA ${result.pFha_W.toFixed(0)} W`
              : '--'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>移相角 φ / 系统总损耗</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.phi_deg.toFixed(2)}°` : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  总损耗 {result.losses.totalLoss_W.toFixed(2)}W
                </span>
                <span className="whitespace-nowrap">
                  P_max {result.pMax_W.toFixed(0)}W
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>谐振电容峰值 V_Cr,pk</span>
            <Activity className="h-4 w-4 text-violet-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-violet-300">
            {result.valid ? `${result.vCrPeak_V.toFixed(1)} V` : '--'}
          </div>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_Lr,rms ${result.iLrRms_A.toFixed(2)} A · I_pk ${result.iLrPeak_A.toFixed(1)} A`
              : '--'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>原/副边 ZVS 软开关状态</span>
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span
              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${zvsBadgeClasses(result.zvsPri)}`}
            >
              原边: {result.zvsPri.label}
            </span>
            <span
              className={`rounded-md border px-2 py-0.5 text-[10.5px] font-bold ${zvsBadgeClasses(result.zvsSec)}`}
            >
              副边: {result.zvsSec.label}
            </span>
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            T_j: Pri {result.thermal.tjPri_C.toFixed(1)}°C / Sec{' '}
            {result.thermal.tjSec_C.toFixed(1)}°C
          </div>
        </div>
      </div>

      {/* Waveforms */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-emerald-500" />
            <span>桥臂电压 (v_AB/n, v_CD) 与副边谐振电流 i_Lr(t)</span>
          </>
        }
        subtitle={`分段正弦时域解析解（2 个开关周期）· 移相角 φ = ${result.phi_deg.toFixed(2)}° · 标注原/副边 ZVS 换流点电流`}
      >
        <EChartBox option={mainWaveOption} className="h-72 w-full" />
      </CollapsibleSection>

      <CollapsibleSection
        title={
          <>
            <Activity className="h-4 w-4 text-violet-500" />
            <span>副边谐振电容电压波形 v_Cr(t)</span>
          </>
        }
        subtitle={`峰值电压 V_Cr,peak = ±${result.vCrPeak_V.toFixed(1)} V · f_r = ${result.fr_kHz.toFixed(2)} kHz · F = ${result.normFreq_F.toFixed(3)} · Z_0 = ${result.z0_Ohm.toFixed(3)} Ω`}
      >
        <EChartBox option={vCrWaveOption} className="h-64 w-full" />
      </CollapsibleSection>

      {/* Loss Breakdown + Stress & ZVS Table */}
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
          title="电气应力、ZVS 裕量与损耗明细"
          subtitle={`原边 I_p,rms = ${result.iPriRms_A.toFixed(2)} A · 副边 I_Lr,rms = ${result.iLrRms_A.toFixed(2)} A`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">分项</th>
                  <th className="py-2 px-2 text-right font-semibold">损耗 (W)</th>
                  <th className="py-2 pl-2 text-right font-semibold">关键应力 / ZVS 判据</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11.5px] dark:divide-slate-800/70">
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    原边全桥 Q1~Q4
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.priTotal_W.toFixed(2)}
                  </td>
                  <td className="py-2 pl-2 text-right text-cyan-700 dark:text-cyan-300">
                    I_zvs {result.zvsPri.iTurnOn_A.toFixed(2)}A / 需{' '}
                    {result.zvsPri.iRequired_A.toFixed(2)}A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    副边全桥 Q5~Q8
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.secTotal_W.toFixed(2)}
                  </td>
                  <td className="py-2 pl-2 text-right text-emerald-700 dark:text-emerald-300">
                    I_zvs {result.zvsSec.iTurnOn_A.toFixed(2)}A / 需{' '}
                    {result.zvsSec.iRequired_A.toFixed(2)}A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    谐振电容 C_r ESR
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {result.losses.crEsr_W.toFixed(2)}
                  </td>
                  <td className="py-2 pl-2 text-right text-violet-700 dark:text-violet-300">
                    V_Cr,pk {result.vCrPeak_V.toFixed(1)}V
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    谐振电感 L_r（铜+铁）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {(result.losses.lrCopper_W + result.losses.lrCore_W).toFixed(2)}
                  </td>
                  <td className="py-2 pl-2 text-right text-amber-700 dark:text-amber-300">
                    I_pk {result.iLrPeak_A.toFixed(1)}A / RMS {result.iLrRms_A.toFixed(1)}A
                  </td>
                </tr>
                <tr>
                  <td className="py-2 pr-2 font-sans font-medium text-slate-800 dark:text-slate-200">
                    变压器 T_r（铜+铁）
                  </td>
                  <td className="py-2 px-2 text-right tabular-nums">
                    {(result.losses.trCopper_W + result.losses.trCore_W).toFixed(2)}
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-500">
                    铜 {result.losses.trCopper_W.toFixed(2)}W · 铁{' '}
                    {result.losses.trCore_W.toFixed(2)}W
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
