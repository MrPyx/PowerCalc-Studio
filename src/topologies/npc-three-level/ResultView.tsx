import { useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Flame,
  Gauge,
  GitCompareArrows,
  Microscope,
  Sliders,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  calculateNpc,
  compareNpcVariants,
  NPC_VARIANT_LABELS,
  sweepNpcLoadPower,
  synthesizeNpcHfWaveforms,
  type NpcParams,
  type NpcVariant,
} from './engine';
import {
  buildNpcHfOption,
  buildNpcLineWaveOption,
  buildNpcLoadSweepOption,
  buildNpcLossChartOption,
  buildNpcLossItems,
  buildNpcThermalBarOption,
} from './chartOptions';
import { NpcDetailedLossBreakdown } from './NpcDetailedLossBreakdown';
import { buildVariantSwitchPatch } from './variantSwitch';
import { NpcSchematicSvg, type NpcSwitchingState } from './SchematicSvg';

interface NpcResultViewProps {
  params: NpcParams;
  isDark: boolean;
  onChangeParams?: (patch: Partial<NpcParams>) => void;
}

const STATE_OPTIONS: { id: NpcSwitchingState; label: string }[] = [
  { id: 'P', label: '正电平 P (+Vdc/2)' },
  { id: 'O', label: '零电平 O (0V)' },
  { id: 'N', label: '负电平 N (-Vdc/2)' },
];

const QUICK_THETAS = [
  { label: '15° 过零', value: 15 },
  { label: '30°', value: 30 },
  { label: '60°', value: 60 },
  { label: '90° 正峰', value: 90 },
  { label: '135°', value: 135 },
  { label: '210°', value: 210 },
  { label: '270° 负峰', value: 270 },
];

export function NpcResultView({
  params,
  isDark,
  onChangeParams,
}: NpcResultViewProps) {
  const [svgState, setSvgState] = useState<NpcSwitchingState>('P');
  const [thetaDeg, setThetaDeg] = useState<number>(90);
  const [lineTab, setLineTab] = useState<'ac' | 'bus'>('ac');
  const [hfTab, setHfTab] = useState<'leg' | 'bus'>('leg');
  const [lossChartType, setLossChartType] = useState<'pie' | 'bar'>('pie');

  const result = useMemo(() => calculateNpc(params), [params]);

  const hfWaveforms = useMemo(
    () =>
      result.valid
        ? synthesizeNpcHfWaveforms(params, thetaDeg, 2, 160)
        : null,
    [params, thetaDeg, result.valid],
  );

  const loadSweep = useMemo(
    () => (result.valid ? sweepNpcLoadPower(params, 10) : []),
    [params, result.valid],
  );

  const variantComparison = useMemo(
    () => (result.valid ? compareNpcVariants(params) : []),
    [params, result.valid],
  );

  const handleSelectVariant = (v: NpcVariant) => {
    if (!onChangeParams || v === params.npcVariant) return;
    onChangeParams(buildVariantSwitchPatch(params, v));
  };

  const handleLineChartClick = (event: echarts.ECElementEvent) => {
    if (Array.isArray(event.value) && typeof event.value[0] === 'number') {
      setThetaDeg(Math.min(359, Math.max(1, Math.round(event.value[0]))));
    } else if (typeof event.dataIndex === 'number') {
      const sl = result.lineSlices[event.dataIndex];
      if (sl) setThetaDeg(Math.min(359, Math.max(1, Math.round(sl.theta_deg))));
    }
  };

  const lineWaveOption = useMemo<echarts.EChartsCoreOption>(
    () => buildNpcLineWaveOption(result, lineTab, thetaDeg, isDark),
    [result, lineTab, thetaDeg, isDark],
  );

  const hfOption = useMemo<echarts.EChartsCoreOption>(
    () => buildNpcHfOption(hfWaveforms, hfTab, result.phaseCount, isDark),
    [hfWaveforms, hfTab, result.phaseCount, isDark],
  );

  const lossItems = useMemo(
    () => buildNpcLossItems(result.losses, params.npcVariant),
    [result.losses, params.npcVariant],
  );

  const lossChartOption = useMemo<echarts.EChartsCoreOption>(
    () => buildNpcLossChartOption(lossItems, lossChartType, isDark),
    [lossItems, lossChartType, isDark],
  );

  const thermalBarOption = useMemo<echarts.EChartsCoreOption>(
    () => buildNpcThermalBarOption(result, params.npcVariant, params.tAmb_C, isDark),
    [result, params.npcVariant, params.tAmb_C, isDark],
  );

  const loadSweepOption = useMemo<echarts.EChartsCoreOption>(
    () => buildNpcLoadSweepOption(loadSweep, result.valid, isDark),
    [loadSweep, result.valid, isDark],
  );

  const variantInfo = NPC_VARIANT_LABELS[params.npcVariant];

  return (
    <div className="space-y-4">
      {/* Validation / Engineering Warnings */}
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
              <span className="leading-relaxed">{w.message}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Dynamic SVG Schematic with Topology Switcher & P/O/N State Selector */}
      <CollapsibleSection
        title={
          <>
            <Cpu className="h-4 w-4 text-cyan-500" />
            <span>动态电路原理图 · {variantInfo.full}</span>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-2xs font-bold ${
                result.direction === 'rectifier'
                  ? 'border-violet-500/40 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                  : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {result.direction === 'rectifier' ? '双向整流 AC→DC' : '双向逆变 DC→AC'}
            </span>
          </>
        }
        subtitle={`${variantInfo.subtitle} · ${result.phaseCount === 3 ? '三相三线 3Φ' : '单相半桥 1Φ'} (${result.effectiveModulation.toUpperCase()})`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick TNPC / INPC / ANPC switcher */}
            <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(['tnpc', 'inpc', 'anpc'] as NpcVariant[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => handleSelectVariant(v)}
                  className={`rounded-md px-2 py-0.5 font-mono text-2xs font-bold transition ${
                    params.npcVariant === v
                      ? 'bg-cyan-500 text-white shadow-sm dark:bg-cyan-500/25 dark:text-cyan-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {v.toUpperCase()}
                </button>
              ))}
            </div>

            {/* P / O / N level selector */}
            <div className="flex flex-wrap items-center gap-1">
              {STATE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSvgState(opt.id)}
                  className={`rounded-md border px-2 py-0.5 text-2xs font-semibold transition ${
                    svgState === opt.id
                      ? opt.id === 'O'
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-surface-canvas/70">
          <NpcSchematicSvg
            isDark={isDark}
            params={params}
            result={result}
            state={svgState}
          />
        </div>
      </CollapsibleSection>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* 1. Efficiency */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              {result.direction === 'rectifier' ? '整机整流效率 η' : '整机逆变效率 η'}
            </span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `P_in ${(result.pIn_W / 1000).toFixed(2)}kW · |P| ${(result.pOutAbs_W / 1000).toFixed(2)}kW`
              : '--'}
          </div>
        </div>

        {/* 2. Total Loss */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>系统总损耗</span>
            <Zap className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.losses.totalLoss_W.toFixed(1)} W` : '--'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-2xs leading-snug tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid ? (
              <>
                <span className="whitespace-nowrap">
                  半导体 {result.losses.semiconductorTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  电感 {result.losses.lfTotal_W.toFixed(1)}W
                </span>
                <span className="whitespace-nowrap">
                  电容 {result.losses.capacitorTotal_W.toFixed(1)}W
                </span>
              </>
            ) : (
              '--'
            )}
          </div>
        </div>

        {/* 3. Max Junction Temperature */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最高器件结温 T_j</span>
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
            {result.valid ? `${result.thermal.maxSemiconductorTj_C.toFixed(1)} °C` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `外 ${result.thermal.tjOuter_C.toFixed(0)}° · 内 ${result.thermal.tjInner_C.toFixed(0)}°${result.thermal.tjClamp_C !== null ? ` · 钳 ${result.thermal.tjClamp_C.toFixed(0)}°` : ''} (Δ${result.thermal.tjSpread_C.toFixed(0)}°)`
              : '--'}
          </div>
        </div>

        {/* 4. Inductor Ripple & Magnetics */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>最大电感纹波 ΔI_L</span>
            <Activity className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {result.valid ? `${result.magnetics.deltaILMax_A.toFixed(2)} A` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_ph ${result.iPhaseRms_A.toFixed(1)}A · B_pk ${result.magnetics.bpk_mT.toFixed(0)}mT (${(result.magnetics.saturationRatio * 100).toFixed(0)}%)`
              : '--'}
          </div>
        </div>

        {/* 5. DC-Link Bus & Neutral Ripple Current */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>母线电容纹波 I_Cdc</span>
            <Waves className="h-4 w-4 text-orange-400" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-orange-300">
            {result.valid ? `${result.busRipple.iCdcPosRms_A.toFixed(2)} A` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `I_NP ${result.busRipple.iNpRms_A.toFixed(1)}A · ΔV_NP ${result.busRipple.deltaVnpPp_V.toFixed(1)}Vpp`
              : '--'}
          </div>
        </div>

        {/* 6. Modulation & Voltage Stress */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>调制度 M / 换流压</span>
            <Sliders className="h-4 w-4 text-violet-400" />
          </div>
          <div
            className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${
              result.modulationIndex > result.modulationLimit
                ? 'text-rose-500 dark:text-rose-400'
                : 'text-slate-900 dark:text-violet-300'
            }`}
          >
            {result.valid ? result.modulationIndex.toFixed(3) : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `上限 ${result.modulationLimit.toFixed(2)} · V_sw ${(params.vDc_V / 2).toFixed(0)}V`
              : '--'}
          </div>
        </div>
      </div>

      {/* Dual-Timescale Linked Waveforms (Line-Cycle + High-Frequency Microscope) */}
      <CollapsibleSection
        title={
          <>
            <Waves className="h-4 w-4 text-cyan-500" />
            <span>双时间尺度联动波形 · 工频全周期 (0°~360°) 与高频显微镜</span>
          </>
        }
        subtitle="主视图支持切换交流电压/电感电流与母线/中点纹波电流；点击主图任意相位或拖动滑块，下方高频显微镜实时展开 2 个 PD-PWM 开关周期的精确波形"
        actions={
          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                { id: 'ac', label: '交流电压与电感电流' },
                { id: 'bus', label: '母线与中点纹波电流' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLineTab(tab.id)}
                className={`rounded-md px-2.5 py-0.5 text-2xs font-semibold transition ${
                  lineTab === tab.id
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="space-y-4">
          {/* Main Line-Cycle Chart */}
          <EChartBox
            option={lineWaveOption}
            className="h-[300px] w-full"
            onClick={handleLineChartClick}
          />

          {/* High-Frequency Microscope Panel (matching Cycloconverter-DAB UX) */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Microscope className="h-4 w-4 text-cyan-500" />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  高频显微镜 (2 × T_s = {hfWaveforms ? (2 * hfWaveforms.period_us).toFixed(1) : '--'} µs)
                </span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                  θ = {thetaDeg}°
                </span>

                {/* Microscope sub-view switcher */}
                <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                  {(
                    [
                      { id: 'leg', label: '桥臂电压与电流' },
                      { id: 'bus', label: '母线高频纹波电流' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHfTab(tab.id)}
                      className={`rounded px-2 py-0.5 text-2xs font-semibold transition ${
                        hfTab === tab.id
                          ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick-jump phase buttons */}
              <div className="flex flex-wrap items-center gap-1">
                {QUICK_THETAS.map((qt) => (
                  <button
                    key={qt.value}
                    type="button"
                    onClick={() => setThetaDeg(qt.value)}
                    className={`rounded-md border px-2 py-0.5 font-mono text-2xs font-semibold transition ${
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

            {/* Phase Angle Slider 1° ~ 359° */}
            <div className="mt-3 flex items-center gap-3">
              <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">1°</span>
              <input
                type="range"
                min={1}
                max={359}
                step={1}
                value={thetaDeg}
                aria-label="工频相位角滑块"
                onChange={(e) => setThetaDeg(Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
              />
              <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">359°</span>
            </div>

            {/* Instantaneous Microscope Telemetry Strip */}
            {hfWaveforms ? (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 font-mono text-2xs">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  v_gA = {hfWaveforms.vGridA_V.toFixed(1)} V
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                  d = {(hfWaveforms.dutyActive * 100).toFixed(1)}%
                </span>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                  i_LA,avg = {hfWaveforms.iLAvgA_A.toFixed(2)} A · Δi_L = {hfWaveforms.deltaILA_A.toFixed(2)} A
                </span>
                <span className="rounded border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-orange-700 dark:text-orange-300">
                  局部 I_Cdc+ = {hfWaveforms.iCdcPosRmsLocal_A.toFixed(2)} A · I_NP = {hfWaveforms.iNpRmsLocal_A.toFixed(2)} A
                </span>
                <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-sans font-semibold text-cyan-700 dark:text-cyan-300">
                  {hfWaveforms.commutationDesc}
                </span>
              </div>
            ) : null}

            {/* HF Microscope Chart */}
            <div className="mt-3">
              <EChartBox option={hfOption} className="h-[275px] w-full" />
            </div>
          </div>
        </div>
      </CollapsibleSection>

      {/* Loss Distribution & Thermal Balance Comparison */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollapsibleSection
          title="MOS 管与电感损耗分布"
          subtitle={`整机总损耗 ${result.losses.totalLoss_W.toFixed(2)} W · 半导体 ${result.losses.semiconductorTotal_W.toFixed(1)} W · 滤波电感 ${result.losses.lfTotal_W.toFixed(1)} W`}
          actions={
            <div className="flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
              {(['pie', 'bar'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setLossChartType(t)}
                  className={`rounded px-2 py-0.5 text-2xs font-semibold ${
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
          title="各器件分组结温与热均衡对比"
          subtitle={`环境温度 T_amb = ${params.tAmb_C}°C · 器件间温差 ΔT_j = ${result.thermal.tjSpread_C.toFixed(1)}°C`}
        >
          <EChartBox option={thermalBarOption} className="h-72 w-full" />
        </CollapsibleSection>
      </div>

      {/* Load Efficiency Sweep & TNPC / INPC / ANPC 3-Topology Comparison */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <CollapsibleSection
          title={
            <>
              <TrendingUp className="h-4 w-4 text-cyan-500" />
              <span>负载效率曲线扫描 (10% ~ 100%)</span>
            </>
          }
          subtitle={`当前方向：${result.direction === 'rectifier' ? '双向整流 AC→DC' : '双向逆变 DC→AC'} · 满载 ${Math.abs(params.pOut_W).toFixed(0)} W`}
        >
          <EChartBox option={loadSweepOption} className="h-64 w-full" />
        </CollapsibleSection>

        <CollapsibleSection
          title={
            <>
              <GitCompareArrows className="h-4 w-4 text-emerald-500" />
              <span>TNPC / INPC / ANPC 同工况横向对比</span>
            </>
          }
          subtitle="基于当前母线/电网/功率/电感参数自动对比三种三电平拓扑的效率与热均衡特性，点击可一键切换"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-2xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">拓扑</th>
                  <th className="py-2 px-2 text-right font-semibold">效率 η</th>
                  <th className="py-2 px-2 text-right font-semibold">总损耗</th>
                  <th className="py-2 px-2 text-right font-semibold">半导体</th>
                  <th className="py-2 px-2 text-right font-semibold">最高 T_j</th>
                  <th className="py-2 pl-2 text-right font-semibold">温差 ΔT_j</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-2xs dark:divide-slate-800/70">
                {variantComparison.map((item) => {
                  const isCurrent = item.variant === params.npcVariant;
                  return (
                    <tr
                      key={item.variant}
                      onClick={() => handleSelectVariant(item.variant)}
                      className={`cursor-pointer transition ${
                        isCurrent
                          ? 'bg-cyan-500/10 dark:bg-cyan-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-sans">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-2xs font-bold ${
                              isCurrent
                                ? 'bg-cyan-500 text-white dark:bg-cyan-500/30 dark:text-cyan-200'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {item.label}
                          </span>
                          {isCurrent ? (
                            <span className="text-2xs font-semibold text-cyan-600 dark:text-cyan-400">
                              当前
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-2xs text-slate-400">
                          {item.note}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
                        {item.efficiency_pct.toFixed(2)}%
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums">
                        {item.totalLoss_W.toFixed(1)} W
                      </td>
                      <td className="py-2.5 px-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {item.semiconductorLoss_W.toFixed(1)} W
                      </td>
                      <td
                        className={`py-2.5 px-2 text-right font-semibold tabular-nums ${
                          item.maxTj_C >= 150
                            ? 'text-rose-500'
                            : item.maxTj_C >= 125
                              ? 'text-amber-500'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {item.maxTj_C.toFixed(1)}°C
                      </td>
                      <td className="py-2.5 pl-2 text-right tabular-nums text-slate-500 dark:text-slate-400">
                        {item.tjSpread_C.toFixed(1)}°C
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-2xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
            <b>选型参考：</b>TNPC 有效态仅单管导通，中低频效率最高（需外管耐压 V_dc）；INPC 全器件仅需 V_dc/2，适合高压母线但钳位二极管有 V_F 压降且内管偏热；ANPC 用有源开关替代钳位二极管并双路并联续流，兼具全 V_dc/2 耐压与最佳热均衡性。
          </div>
        </CollapsibleSection>
      </div>

      {/* Expandable Detailed Loss Breakdown with Formula Derivations */}
      <NpcDetailedLossBreakdown params={params} result={result} />
    </div>
  );
}
