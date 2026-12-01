import { useEffect, useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  Check,
  GitCompare,
  Layers,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import type { SliderRange } from '../../utils/sliderRanges';
import type { CycloconverterDabParams } from './engine';
import {
  getOptimizationStrategy,
  OPTIMIZATION_OBJECTIVES,
  OPTIMIZATION_STRATEGIES,
  type OptimizationBounds,
  type OptimizationObjective,
  type OptimizationRunResult,
  type OptimizationStrategyId,
  type StrategyConfig,
} from './optimization';
import { useCycloconverterOptimizer } from './optimization/useCycloconverterOptimizer';

interface MultiStrategyOptimizerPanelProps {
  params: CycloconverterDabParams;
  isDark: boolean;
  ranges?: Record<string, SliderRange>;
  appliedResult: OptimizationRunResult | null;
  onApplyResult: (result: OptimizationRunResult | null) => void;
  onSelectTheta?: (thetaDeg: number) => void;
}

type OverlayMetricKey = 'fs' | 'D1' | 'D2' | 'phi' | 'I_rms' | 'loss_total' | 'power';

const OVERLAY_METRICS: Array<{
  key: OverlayMetricKey;
  label: string;
  unit: string;
}> = [
  { key: 'fs', label: '开关频率 f_s(θ)', unit: 'kHz' },
  { key: 'D1', label: '原边内移相 D1(θ)', unit: '°' },
  { key: 'D2', label: '副边内移相 D2(θ)', unit: '°' },
  { key: 'phi', label: '外移相角 φ(θ)', unit: '°' },
  { key: 'I_rms', label: '电感电流 I_rms(θ)', unit: 'A' },
  { key: 'loss_total', label: '瞬时损耗 P_loss(θ)', unit: 'W' },
  { key: 'power', label: '功率跟踪 p(θ)', unit: 'kW' },
];

const STRATEGY_COLORS: Record<OptimizationStrategyId, string> = {
  legacy_default: '#94a3b8',
  fixed_freq_kkt: '#38bdf8',
  pfm_tps_decoupled: '#34d399',
  adaptive_grid_coord: '#f59e0b',
  coupled_pso: '#c084fc',
};

const OBJECTIVE_SHORT_MAP: Record<OptimizationObjective, string> = {
  min_loss: '最低损耗',
  min_current: '最小电流',
  zvs_priority: 'ZVS优先',
};

export function MultiStrategyOptimizerPanel({
  params,
  isDark,
  ranges,
  appliedResult,
  onApplyResult,
  onSelectTheta,
}: MultiStrategyOptimizerPanelProps) {
  const [strategyId, setStrategyId] = useState<OptimizationStrategyId>('pfm_tps_decoupled');
  const [objective, setObjective] = useState<OptimizationObjective>('min_loss');
  const [overlayMetric, setOverlayMetric] = useState<OverlayMetricKey>('fs');
  const [showConstraints, setShowConstraints] = useState(false);

  const [boundsOverride, setBoundsOverride] = useState<OptimizationBounds>({
    fSwMin_kHz: ranges?.fSw_kHz?.min ?? 20,
    fSwMax_kHz: ranges?.fSw_kHz?.max ?? 250,
    alphaPriMin_deg: ranges?.alphaPri_deg?.min ?? 0,
    alphaPriMax_deg: ranges?.alphaPri_deg?.max ?? 150,
    alphaSecMin_deg: ranges?.alphaSec_deg?.min ?? 0,
    alphaSecMax_deg: ranges?.alphaSec_deg?.max ?? 150,
    phiMax_deg: 90,
  });

  const [strategyConfig, setStrategyConfig] = useState<StrategyConfig>({
    zeroCrossingThresholdPct: 4,
    smoothnessWeight: 0.15,
    gainThresholdLow: 0.65,
    gainThresholdHigh: 0.92,
    maxFreqSlope_kHzPerDeg: 2.5,
    gridDensity: 'standard',
    psoPreset: 'fast',
    psoParticles: 20,
    psoIterations: 24,
    zvsPenalty_W: 35,
  });

  const {
    activeResult,
    comparisonResults,
    running,
    runningMode,
    progress,
    error,
    runSingle,
    runCompareAll,
    addToComparison,
    clearComparison,
    cancel,
  } = useCycloconverterOptimizer();

  // Keep default bounds aligned when sidebar slider ranges change if user hasn't customized
  useEffect(() => {
    setBoundsOverride((prev) => ({
      ...prev,
      fSwMin_kHz: ranges?.fSw_kHz?.min ?? prev.fSwMin_kHz ?? 20,
      fSwMax_kHz: ranges?.fSw_kHz?.max ?? prev.fSwMax_kHz ?? 250,
      alphaPriMin_deg: ranges?.alphaPri_deg?.min ?? prev.alphaPriMin_deg ?? 0,
      alphaPriMax_deg: ranges?.alphaPri_deg?.max ?? prev.alphaPriMax_deg ?? 150,
      alphaSecMin_deg: ranges?.alphaSec_deg?.min ?? prev.alphaSecMin_deg ?? 0,
      alphaSecMax_deg: ranges?.alphaSec_deg?.max ?? prev.alphaSecMax_deg ?? 150,
    }));
  }, [ranges]);

  const currentStrategy = useMemo(() => getOptimizationStrategy(strategyId), [strategyId]);

  const handleRunCurrent = () => {
    runSingle({
      strategyId,
      params,
      bounds: boundsOverride,
      objective,
      samplePoints: 180,
      strategyConfig,
    });
  };

  const handleCompareAll = () => {
    runCompareAll({
      strategyIds: OPTIMIZATION_STRATEGIES.map((s) => s.id),
      params,
      bounds: boundsOverride,
      objective,
      samplePoints: 180,
      strategyConfig,
    });
  };

  const handlePsoPresetChange = (preset: 'fast' | 'fine') => {
    setStrategyConfig((prev) => ({
      ...prev,
      psoPreset: preset,
      psoParticles: preset === 'fine' ? 32 : 20,
      psoIterations: preset === 'fine' ? 36 : 24,
    }));
  };

  // Curves to display in the comparison overlay chart:
  // Show comparisonResults if non-empty, otherwise show activeResult
  const plottedResults = useMemo(() => {
    if (comparisonResults.length > 0) return comparisonResults;
    if (activeResult && activeResult.valid) return [activeResult];
    return [];
  }, [comparisonResults, activeResult]);

  const bestEffId = useMemo(() => {
    if (comparisonResults.length < 2) return null;
    let best = comparisonResults[0];
    for (const r of comparisonResults) {
      if (r.summary.avgEfficiency > best.summary.avgEfficiency) best = r;
    }
    return `${best.strategyId}:${best.objective}`;
  }, [comparisonResults]);

  const overlayChartOption = useMemo<echarts.EChartsCoreOption>(() => {
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    if (plottedResults.length === 0) {
      return {
        title: {
          text: '点击「运行当前方案」或「一键对比全部方案」生成工频寻优曲线',
          left: 'center',
          top: 'middle',
          textStyle: { color: textColor, fontSize: 12 },
        },
      };
    }

    const metricMeta = OVERLAY_METRICS.find((m) => m.key === overlayMetric) ?? OVERLAY_METRICS[0];
    const series: echarts.SeriesOption[] = plottedResults.map((res) => {
      const strat = getOptimizationStrategy(res.strategyId);
      const color = STRATEGY_COLORS[res.strategyId] ?? '#22d3ee';
      const data = res.trajectory.map((pt) => {
        let y = pt.fs;
        if (overlayMetric === 'D1') y = pt.D1;
        else if (overlayMetric === 'D2') y = pt.D2;
        else if (overlayMetric === 'phi') y = pt.phi;
        else if (overlayMetric === 'I_rms') y = pt.I_rms;
        else if (overlayMetric === 'loss_total') y = pt.loss_total;
        else if (overlayMetric === 'power') y = pt.p_actual / 1000;
        return [Number(pt.theta.toFixed(1)), Number(y.toFixed(3))];
      });

      return {
        name: `${strat.shortName} (${OBJECTIVE_SHORT_MAP[res.objective]})`,
        type: 'line',
        showSymbol: false,
        smooth: overlayMetric !== 'fs',
        lineStyle: {
          width: res.strategyId === strategyId ? 2.6 : 1.8,
          color,
          type: res.strategyId === 'legacy_default' ? 'dashed' : 'solid',
        },
        itemStyle: { color },
        data,
      };
    });

    // When viewing power tracking, overlay exact reference P_ref(theta) = 2*P_avg*sin^2(theta)
    if (overlayMetric === 'power' && plottedResults[0]?.trajectory.length > 0) {
      series.push({
        name: '目标功率 P_ref(θ)',
        type: 'line',
        showSymbol: false,
        lineStyle: { width: 1.6, type: 'dotted', color: '#f43f5e' },
        itemStyle: { color: '#f43f5e' },
        data: plottedResults[0].trajectory.map((pt) => [
          Number(pt.theta.toFixed(1)),
          Number((pt.p_ref / 1000).toFixed(3)),
        ]),
      });
    }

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
      grid: { left: 58, right: 24, top: 40, bottom: 34 },
      xAxis: {
        type: 'value',
        name: '工频相位 θ (°)',
        nameLocation: 'middle',
        nameGap: 22,
        min: 0,
        max: 180,
        interval: 30,
        nameTextStyle: { color: textColor, fontSize: 11 },
        axisLabel: { color: textColor, fontSize: 10, formatter: '{value}°' },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: {
        type: 'value',
        name: `${metricMeta.label} (${metricMeta.unit})`,
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
        splitLine: { lineStyle: { color: gridColor } },
      },
      series,
    };
  }, [plottedResults, overlayMetric, isDark, strategyId]);

  const progressPct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  return (
    <CollapsibleSection
      title={
        <>
          <Layers className="h-4 w-4 text-emerald-500" />
          <span>多方案移相角与开关频率寻优中心（策略模式 + 横向对比）</span>
        </>
      }
      subtitle="支持 5 套寻优算法可选（保留原版默认）、目标函数配置、1/4 周期对称加速、功率等式降维与过零点安全钳位"
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          {appliedResult ? (
            <button
              type="button"
              onClick={() => onApplyResult(null)}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-500/25 dark:text-emerald-300"
              title="点击退出当前策略覆盖，恢复左侧手动或默认追踪参数"
            >
              <Check className="h-3 w-3" />
              <span>已应用：{getOptimizationStrategy(appliedResult.strategyId).shortName}</span>
              <RotateCcw className="ml-0.5 h-3 w-3 opacity-75" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setShowConstraints((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
              showConstraints
                ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>寻优约束边界</span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Top Row: Strategy Selector + Objective Selector */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Strategy Selector */}
          <div className="space-y-1.5 lg:col-span-7">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <span>寻优方案选择</span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {currentStrategy.badge}
              </span>
            </div>
            <select
              aria-label="选择周波变换器寻优方案"
              value={strategyId}
              onChange={(e) => setStrategyId(e.target.value as OptimizationStrategyId)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm outline-none transition focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              {OPTIMIZATION_STRATEGIES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} [{s.badge}]
                </option>
              ))}
            </select>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {currentStrategy.description}
            </p>
          </div>

          {/* Objective Selector */}
          <div className="space-y-1.5 lg:col-span-5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              <span>优化目标预设</span>
              {!currentStrategy.supportsObjective ? (
                <span className="text-[10px] font-normal text-amber-600 dark:text-amber-400">
                  默认原版固定采用最小损耗
                </span>
              ) : null}
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700 dark:bg-slate-950/70">
              {OPTIMIZATION_OBJECTIVES.map((obj) => {
                const active = objective === obj.id;
                return (
                  <button
                    key={obj.id}
                    type="button"
                    disabled={!currentStrategy.supportsObjective}
                    onClick={() => setObjective(obj.id)}
                    title={obj.description}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                      active
                        ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {obj.shortLabel}
                  </button>
                );
              })}
            </div>
            <p className="text-[10.5px] leading-relaxed text-slate-500 dark:text-slate-400">
              {OPTIMIZATION_OBJECTIVES.find((o) => o.id === objective)?.description}
            </p>
          </div>
        </div>

        {/* Collapsible Common Constraints Panel */}
        {showConstraints ? (
          <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3 dark:border-cyan-500/20 dark:bg-cyan-950/15">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-bold text-cyan-800 dark:text-cyan-200">
                通用寻优边界与工程护栏（所有方案共用）
              </span>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                1/4 周期对称加速 · 功率等式降维 · 过零安全钳位
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
              <CompactNumericInput
                label="f_s,min"
                value={boundsOverride.fSwMin_kHz ?? 20}
                unit="kHz"
                min={10}
                max={300}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, fSwMin_kHz: v }))}
              />
              <CompactNumericInput
                label="f_s,max"
                value={boundsOverride.fSwMax_kHz ?? 250}
                unit="kHz"
                min={20}
                max={500}
                step={5}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, fSwMax_kHz: v }))}
              />
              <CompactNumericInput
                label="D1,min (α_p)"
                value={boundsOverride.alphaPriMin_deg ?? 0}
                unit="°"
                min={0}
                max={150}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, alphaPriMin_deg: v }))}
              />
              <CompactNumericInput
                label="D1,max (α_p)"
                value={boundsOverride.alphaPriMax_deg ?? 150}
                unit="°"
                min={0}
                max={150}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, alphaPriMax_deg: v }))}
              />
              <CompactNumericInput
                label="D2,min (α_s)"
                value={boundsOverride.alphaSecMin_deg ?? 0}
                unit="°"
                min={0}
                max={150}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, alphaSecMin_deg: v }))}
              />
              <CompactNumericInput
                label="D2,max (α_s)"
                value={boundsOverride.alphaSecMax_deg ?? 150}
                unit="°"
                min={0}
                max={150}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, alphaSecMax_deg: v }))}
              />
              <CompactNumericInput
                label="外移相 φ_max"
                value={boundsOverride.phiMax_deg ?? 90}
                unit="°"
                min={30}
                max={90}
                step={1}
                onChange={(v) => setBoundsOverride((b) => ({ ...b, phiMax_deg: v }))}
              />
              <CompactNumericInput
                label="过零钳位阈值"
                value={strategyConfig.zeroCrossingThresholdPct ?? 4}
                unit="%Vpk"
                min={1}
                max={12}
                step={0.5}
                onChange={(v) =>
                  setStrategyConfig((c) => ({ ...c, zeroCrossingThresholdPct: v }))
                }
              />
            </div>
          </div>
        ) : null}

        {/* Dynamic Strategy-Specific Parameter Configuration */}
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              方案专属参数配置
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {strategyId === 'fixed_freq_kkt'
                ? `锁定当前左侧开关频率 f_s = ${params.fSw_kHz.toFixed(1)} kHz`
                : strategyId === 'pfm_tps_decoupled'
                  ? '调节电压增益 M(θ) 分区阈值与频率变化斜率上限'
                  : strategyId === 'adaptive_grid_coord'
                    ? '选择粗精网格密度与相邻相位轨迹平滑权重 γ'
                    : strategyId === 'coupled_pso'
                      ? '选择快速/精细档位或微调粒子数、迭代次数与 ZVS 惩罚'
                      : '保持原有 45 分箱 3D 粗精搜索配置'}
            </span>
          </div>

          {strategyId === 'pfm_tps_decoupled' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <CompactNumericInput
                label="低压区阈值 M_low"
                value={strategyConfig.gainThresholdLow ?? 0.65}
                unit=""
                min={0.2}
                max={1.0}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, gainThresholdLow: v }))}
              />
              <CompactNumericInput
                label="高压区阈值 M_high"
                value={strategyConfig.gainThresholdHigh ?? 0.92}
                unit=""
                min={0.5}
                max={1.4}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, gainThresholdHigh: v }))}
              />
              <CompactNumericInput
                label="频率斜率上限"
                value={strategyConfig.maxFreqSlope_kHzPerDeg ?? 2.5}
                unit="kHz/°"
                min={0.3}
                max={15}
                step={0.2}
                onChange={(v) =>
                  setStrategyConfig((c) => ({ ...c, maxFreqSlope_kHzPerDeg: v }))
                }
              />
              <CompactNumericInput
                label="平滑权重 γ"
                value={strategyConfig.smoothnessWeight ?? 0.15}
                unit=""
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, smoothnessWeight: v }))}
              />
            </div>
          ) : strategyId === 'adaptive_grid_coord' ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <div className="mb-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  网格精度档位
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  {(['standard', 'fine'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setStrategyConfig((c) => ({ ...c, gridDensity: mode }))}
                      className={`rounded-md py-1 text-[11px] font-semibold transition ${
                        (strategyConfig.gridDensity ?? 'standard') === mode
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {mode === 'standard' ? '标准 (45分箱)' : '精细 (90分箱)'}
                    </button>
                  ))}
                </div>
              </div>
              <CompactNumericInput
                label="平滑权重 γ"
                value={strategyConfig.smoothnessWeight ?? 0.12}
                unit=""
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, smoothnessWeight: v }))}
              />
              <CompactNumericInput
                label="ZVS 丢失惩罚"
                value={strategyConfig.zvsPenalty_W ?? 35}
                unit="W"
                min={5}
                max={200}
                step={5}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, zvsPenalty_W: v }))}
              />
            </div>
          ) : strategyId === 'coupled_pso' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div>
                <div className="mb-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  PSO 档位预设
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  {(['fast', 'fine'] as const).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handlePsoPresetChange(preset)}
                      className={`rounded-md py-1 text-[11px] font-semibold transition ${
                        (strategyConfig.psoPreset ?? 'fast') === preset
                          ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {preset === 'fast' ? '快速档' : '精细档'}
                    </button>
                  ))}
                </div>
              </div>
              <CompactNumericInput
                label="粒子数"
                value={strategyConfig.psoParticles ?? 20}
                unit="个"
                min={8}
                max={64}
                step={2}
                onChange={(v) =>
                  setStrategyConfig((c) => ({ ...c, psoParticles: Math.round(v) }))
                }
              />
              <CompactNumericInput
                label="迭代次数"
                value={strategyConfig.psoIterations ?? 24}
                unit="次"
                min={8}
                max={80}
                step={2}
                onChange={(v) =>
                  setStrategyConfig((c) => ({ ...c, psoIterations: Math.round(v) }))
                }
              />
              <CompactNumericInput
                label="ZVS 丢失惩罚"
                value={strategyConfig.zvsPenalty_W ?? 40}
                unit="W"
                min={5}
                max={200}
                step={5}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, zvsPenalty_W: v }))}
              />
              <CompactNumericInput
                label="平滑权重 γ"
                value={strategyConfig.smoothnessWeight ?? 0.16}
                unit=""
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, smoothnessWeight: v }))}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <CompactNumericInput
                label="平滑权重 γ"
                value={strategyConfig.smoothnessWeight ?? 0.08}
                unit=""
                min={0}
                max={2}
                step={0.05}
                onChange={(v) => setStrategyConfig((c) => ({ ...c, smoothnessWeight: v }))}
              />
              <CompactNumericInput
                label="过零钳位阈值"
                value={strategyConfig.zeroCrossingThresholdPct ?? 4}
                unit="%Vpk"
                min={1}
                max={12}
                step={0.5}
                onChange={(v) =>
                  setStrategyConfig((c) => ({ ...c, zeroCrossingThresholdPct: v }))
                }
              />
            </div>
          )}
        </div>

        {/* Action Bar + Async Progress Feedback */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={running}
              onClick={handleRunCurrent}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              <span>运行当前方案</span>
            </button>

            <button
              type="button"
              disabled={running}
              onClick={handleCompareAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-700 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-60 dark:text-emerald-300"
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>一键运行全部 5 套方案对比</span>
            </button>

            {activeResult && activeResult.valid ? (
              <>
                <button
                  type="button"
                  onClick={() => addToComparison(activeResult)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-cyan-400 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>加入对比</span>
                </button>
                <button
                  type="button"
                  onClick={() => onApplyResult(activeResult)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-2 text-xs font-semibold text-violet-700 transition hover:bg-violet-500/25 dark:text-violet-300"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>应用至主视图波形</span>
                </button>
              </>
            ) : null}
          </div>

          {running ? (
            <div className="flex items-center gap-2.5">
              <div className="w-40">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  <span>
                    {runningMode === 'compare'
                      ? `对比中: ${getOptimizationStrategy(progress?.strategyId ?? strategyId).shortName}`
                      : '后台计算中'}
                  </span>
                  <span>{progressPct}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-cyan-500 transition-all duration-150"
                    style={{ width: `${Math.max(6, progressPct)}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={cancel}
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-500/20 dark:text-rose-300"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>取消计算</span>
              </button>
            </div>
          ) : null}
        </div>

        {error ? (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300">
            寻优计算失败：{error}
          </div>
        ) : null}

        {/* Comparison Summary Table */}
        {comparisonResults.length > 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/50">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                多方案横向对比摘要（共 {comparisonResults.length} 组）
              </span>
              <button
                type="button"
                onClick={clearComparison}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Trash2 className="h-3 w-3" />
                <span>清空对比</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10.5px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-1.5 pr-2 font-semibold">方案名称</th>
                    <th className="py-1.5 px-2 text-right font-semibold">平均效率</th>
                    <th className="py-1.5 px-2 text-right font-semibold">平均损耗</th>
                    <th className="py-1.5 px-2 text-right font-semibold">最大 RMS 电流</th>
                    <th className="py-1.5 px-2 text-right font-semibold">峰值电流</th>
                    <th className="py-1.5 px-2 text-right font-semibold">原 / 副边 ZVS</th>
                    <th className="py-1.5 px-2 text-right font-semibold">求解耗时</th>
                    <th className="py-1.5 pl-2 text-right font-semibold">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px] tabular-nums dark:divide-slate-800/70">
                  {comparisonResults.map((res) => {
                    const rowKey = `${res.strategyId}:${res.objective}`;
                    const isBest = bestEffId === rowKey;
                    const isApplied =
                      appliedResult?.strategyId === res.strategyId &&
                      appliedResult?.objective === res.objective;
                    const strat = getOptimizationStrategy(res.strategyId);
                    return (
                      <tr
                        key={rowKey}
                        className={isBest ? 'bg-emerald-500/5' : undefined}
                      >
                        <td className="py-2 pr-2 font-sans">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: STRATEGY_COLORS[res.strategyId] }}
                            />
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {strat.shortName}
                            </span>
                            <span className="rounded bg-slate-100 px-1 py-0.5 text-[9.5px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                              {OBJECTIVE_SHORT_MAP[res.objective]}
                            </span>
                            {isBest ? (
                              <span className="rounded bg-emerald-500/15 px-1 py-0.5 text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400">
                                最高效率
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-emerald-600 dark:text-emerald-400">
                          {res.summary.avgEfficiency.toFixed(2)}%
                        </td>
                        <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-200">
                          {res.summary.totalLoss_W.toFixed(1)} W
                        </td>
                        <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-200">
                          {res.summary.maxIrms.toFixed(2)} A
                        </td>
                        <td className="py-2 px-2 text-right text-amber-600 dark:text-amber-300">
                          {res.summary.maxIpeak.toFixed(2)} A
                        </td>
                        <td className="py-2 px-2 text-right text-slate-700 dark:text-slate-200">
                          {res.summary.zvsCoveragePri.toFixed(0)}% / {res.summary.zvsCoverageSec.toFixed(0)}%
                        </td>
                        <td className="py-2 px-2 text-right text-slate-500 dark:text-slate-400">
                          {res.summary.solveTimeMs.toFixed(1)} ms
                        </td>
                        <td className="py-2 pl-2 text-right font-sans">
                          <button
                            type="button"
                            onClick={() => onApplyResult(isApplied ? null : res)}
                            className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition ${
                              isApplied
                                ? 'bg-emerald-500 text-white'
                                : 'border border-slate-200 bg-white text-slate-700 hover:border-cyan-400 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                            }`}
                          >
                            {isApplied ? '已应用' : '应用'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {/* Multi-Strategy Curve Overlay Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950/50">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              工频轨迹多方案叠加对比图 (0° ~ 180°)
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {OVERLAY_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setOverlayMetric(m.key)}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold transition ${
                    overlayMetric === m.key
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <EChartBox
            option={overlayChartOption}
            className="h-[260px] w-full"
            onClick={(ev) => {
              if (
                onSelectTheta &&
                Array.isArray(ev.value) &&
                typeof ev.value[0] === 'number'
              ) {
                onSelectTheta(Math.max(1, Math.min(179, Math.round(ev.value[0]))));
              }
            }}
          />
        </div>
      </div>
    </CollapsibleSection>
  );
}
