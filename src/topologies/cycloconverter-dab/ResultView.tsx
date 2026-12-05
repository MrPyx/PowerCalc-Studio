import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  buildHfWaveformOption,
  buildLineCycleOption,
  buildLoadSweepOption,
  buildLossBreakdownOption,
  buildThermalChartOption,
  buildTrackingTrajectoryOption,
} from './chartOptions';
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
  const lineCycleLegendSelectedRef = useRef<Record<string, boolean>>({});
  const hfLegendSelectedRef = useRef<Record<string, boolean>>({});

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

  // Load sweep is the most expensive calculation here (~16 ms default, ~70 ms with
  // auto-tracking); defer it so slider drags keep the main results responsive.
  const deferredCalcParams = useDeferredValue(calcParams);
  const isLoadSweepStale = deferredCalcParams !== calcParams;

  const loadSweep = useMemo(
    () =>
      result.valid
        ? sweepLoadPower(
            deferredCalcParams,
            deferredCalcParams.autoTrackEfficiency ? 11 : 19,
            trackingBounds,
          )
        : [],
    [deferredCalcParams, result.valid, trackingBounds],
  );

  const lineCycleOption = useMemo<echarts.EChartsCoreOption>(
    () => buildLineCycleOption(result, isDark, thetaDeg),
    [result, isDark, thetaDeg],
  );

  const trackingTrajectoryOption = useMemo<echarts.EChartsCoreOption>(
    () => buildTrackingTrajectoryOption(result, isDark),
    [result, isDark],
  );

  const hfOption = useMemo<echarts.EChartsCoreOption>(
    () => buildHfWaveformOption(hfWaveforms, isDark),
    [hfWaveforms, isDark],
  );

  const lossOption = useMemo<echarts.EChartsCoreOption>(
    () =>
      buildLossBreakdownOption(
        result,
        isDark,
        lossChartType,
        params.nParallelPri,
        params.nParallelSec,
      ),
    [result, isDark, lossChartType, params.nParallelPri, params.nParallelSec],
  );

  const loadSweepOption = useMemo<echarts.EChartsCoreOption>(
    () => buildLoadSweepOption(result.valid, loadSweep, isDark),
    [result.valid, loadSweep, isDark],
  );

  const thermalChartOption = useMemo<echarts.EChartsCoreOption>(
    () => buildThermalChartOption(result, isDark),
    [result, isDark],
  );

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
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-2xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            内置矢量 SVG · 支持本地精修版替换
          </span>
        }
      >
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-surface-canvas/70">
          <SchematicSvg isDark={isDark} params={params} result={result} />
        </div>
      </CollapsibleSection>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {/* 1. Efficiency */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{result.isDynamicTracking ? '整机加权效率 η' : '整机估算效率 η'}</span>
            <Gauge className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
            {result.valid ? `${result.losses.efficiency_pct.toFixed(2)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? result.isDynamicTracking
                ? `每 ${result.trackUpdateCycles} 周期追踪 · ${result.trackUpdateCount} 次更新`
                : result.operatingModeLabel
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
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-2xs leading-snug tabular-nums text-slate-500 dark:text-slate-400">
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
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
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
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? result.thermal.thermalRunaway
                ? `未收敛 · 热失控保护 (${result.thermal.iterations}次)`
                : `原边 ${result.thermal.tjPri_C.toFixed(1)}°C · 副边 ${result.thermal.tjSec_C.toFixed(1)}°C`
              : '--'}
          </div>
        </div>

        {/* 3. Resonant Tank */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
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
              className={`rounded border px-1.5 py-0.5 text-2xs font-semibold ${
                result.isInductiveRegion
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-500 dark:text-rose-300'
              }`}
            >
              {result.isInductiveRegion ? '感性区' : '非感性区!'}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `f_r ${result.fRes_kHz.toFixed(1)} kHz · X_r ${result.xr_Ohm.toFixed(2)} Ω`
              : '--'}
          </div>
        </div>

        {/* 4. ZVS Coverage */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>ZVS 软开关覆盖率</span>
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-emerald-300">
            {result.valid ? `${result.fullZvsCoverage_pct.toFixed(1)}%` : '--'}
          </div>
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
            {result.valid
              ? `原边 ${result.priZvsCoverage_pct.toFixed(1)}% · 副边 ${result.secZvsCoverage_pct.toFixed(1)}%`
              : '--'}
          </div>
        </div>

        {/* 5. Max Phase Shift & Power Headroom */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card">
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
          <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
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
          <div className="flex items-center gap-2 text-2xs">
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
            defaultLegendSelected={lineCycleLegendSelectedRef.current}
            onLegendSelectChanged={(selected) => {
              lineCycleLegendSelectedRef.current = selected;
            }}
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
                  className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-2xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:border-cyan-400/35 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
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
                    className={`rounded-md border px-2 py-1 font-mono text-2xs font-semibold transition ${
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
              <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">1°</span>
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
              <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">179°</span>
            </div>

            {/* Instantaneous Microscope Telemetry Strip */}
            {hfWaveforms ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-2xs font-mono">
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
              <EChartBox
                option={hfOption}
                className="h-[270px] w-full"
                defaultLegendSelected={hfLegendSelectedRef.current}
                onLegendSelectChanged={(selected) => {
                  hfLegendSelectedRef.current = selected;
                }}
              />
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
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-2xs">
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
                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-sans text-2xs font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:border-emerald-400/40 dark:text-emerald-300"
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
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-2xs dark:border-slate-700 dark:bg-slate-900">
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
                <tr className="border-b border-slate-200 text-2xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-2 font-semibold">器件 / 指标</th>
                  <th className="py-2 px-2 text-right font-semibold">RMS / 均值</th>
                  <th className="py-2 pl-2 text-right font-semibold">峰值 / 备注</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-2xs tabular-nums dark:divide-slate-800/70">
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
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-2xs text-slate-600 dark:bg-slate-900 dark:text-slate-300">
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
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-2xs tabular-nums text-slate-600 dark:text-slate-400">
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
              <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-2xs tabular-nums text-slate-600 dark:text-slate-400">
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
            <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-2xs font-semibold text-cyan-700 dark:text-cyan-300">
              峰值效率 {peakSweepPoint.efficiency_pct.toFixed(2)}% @ {peakSweepPoint.loadPct.toFixed(0)}% 负载
            </span>
          ) : null
        }
      >
        <div
          aria-busy={isLoadSweepStale}
          className={`transition-opacity duration-150 ${isLoadSweepStale ? 'opacity-60' : ''}`}
        >
          <EChartBox option={loadSweepOption} className="h-[280px] w-full" />
        </div>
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
