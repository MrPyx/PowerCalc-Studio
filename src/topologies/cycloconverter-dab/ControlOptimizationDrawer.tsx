import { useEffect, useMemo, useState } from 'react';
import type * as echarts from 'echarts';
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Gauge,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sigma,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { EChartBox } from '../../components/Dashboard/EChartBox';
import {
  analyzePhaseOptimization,
  type CycloconverterDabParams,
  type EfficiencyOptimizationBounds,
  type SensitivitySweepPoint,
} from './engine';

interface ControlOptimizationDrawerProps {
  open: boolean;
  onClose: () => void;
  params: CycloconverterDabParams;
  thetaDeg: number;
  onChangeThetaDeg: (theta: number) => void;
  isDark: boolean;
  bounds: EfficiencyOptimizationBounds;
  activeControl?: {
    fSw_kHz: number;
    alphaPri_deg: number;
    alphaSec_deg: number;
  };
  thermalContext?: {
    tjPri_C: number;
    tjSec_C: number;
  };
  trackUpdateCycles: number;
  trackUpdateCount: number;
  initialTab?: 'calc' | 'optimality';
}

const QUICK_THETAS = [
  { label: '15° 过零低压', value: 15 },
  { label: '45°', value: 45 },
  { label: '90° 峰值', value: 90 },
  { label: '135°', value: 135 },
  { label: '165°', value: 165 },
];

type SweepAxisKey = 'fSw' | 'alphaPri' | 'alphaSec';

export function ControlOptimizationDrawer({
  open,
  onClose,
  params,
  thetaDeg,
  onChangeThetaDeg,
  isDark,
  bounds,
  activeControl,
  thermalContext,
  trackUpdateCycles,
  trackUpdateCount,
  initialTab = 'calc',
}: ControlOptimizationDrawerProps) {
  const [activeTab, setActiveTab] = useState<'calc' | 'optimality'>(initialTab);
  const [sweepAxis, setSweepAxis] = useState<SweepAxisKey>('fSw');

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const analysis = useMemo(() => {
    if (!open) return null;
    return analyzePhaseOptimization(
      params,
      thetaDeg,
      bounds,
      activeControl,
      thermalContext,
    );
  }, [open, params, thetaDeg, bounds, activeControl, thermalContext]);

  const sensitivityChartOption = useMemo<echarts.EChartsCoreOption>(() => {
    if (!analysis) return {};
    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(51, 65, 85, 0.45)' : 'rgba(203, 213, 225, 0.7)';
    const tooltipBg = isDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.96)';

    const ref = analysis.isDynamicTracking ? analysis.active : analysis.optimal;
    let points: SensitivitySweepPoint[] = analysis.fSwSweep;
    let xName = '开关频率 f_s (kHz)';
    let xUnit = 'kHz';
    let refX = ref.fSw_kHz;

    if (sweepAxis === 'alphaPri') {
      points = analysis.alphaPriSweep;
      xName = '原边内移相角 α_p (°)';
      xUnit = '°';
      refX = ref.alphaPri_deg;
    } else if (sweepAxis === 'alphaSec') {
      points = analysis.alphaSecSweep;
      xName = '副边内移相角 α_s (°)';
      xUnit = '°';
      refX = ref.alphaSec_deg;
    }

    const totalLossData = points.map((p) => [p.x, p.totalLoss_W]);
    const condData = points.map((p) => [p.x, p.conduction_W]);
    const swGateData = points.map((p) => [p.x, p.switchingAndGate_W]);
    const hardData = points.map((p) => [p.x, p.hardSwitching_W]);
    const effData = points.map((p) => [p.x, p.efficiency_pct]);

    const effValues = points.map((p) => p.efficiency_pct).filter((v) => v > 0);
    const minEff =
      effValues.length > 0 ? Math.max(0, Math.floor((Math.min(...effValues) - 2) / 5) * 5) : 0;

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
          const pt = points[first.dataIndex];
          if (!pt) return '';
          const zvsLabel =
            pt.priZvs && pt.secZvs
              ? '<span style="color:#34d399">原/副边全 ZVS</span>'
              : `<span style="color:#fb7185">硬开关 (${!pt.priZvs ? '原' : ''}${!pt.priZvs && !pt.secZvs ? '+' : ''}${!pt.secZvs ? '副' : ''})</span>`;
          const limLabel = pt.powerLimited
            ? ' · <span style="color:#fbbf24">⚠ 功率超限</span>'
            : '';
          return [
            `<b>${xName.split(' ')[0]} = ${pt.x.toFixed(1)} ${xUnit}</b> · ${zvsLabel}${limLabel}`,
            `瞬时总损耗: <b style="color:#f43f5e">${pt.totalLoss_W.toFixed(2)} W</b> (η = <b style="color:#34d399">${pt.efficiency_pct.toFixed(2)}%</b>)`,
            `├ 导通+ESR: ${pt.conduction_W.toFixed(2)} W`,
            `├ 关断+死区+驱动: ${pt.switchingAndGate_W.toFixed(2)} W`,
            `├ 硬开关开通: ${pt.hardSwitching_W.toFixed(2)} W`,
            `└ 磁性铁损: ${pt.core_W.toFixed(2)} W`,
          ].join('<br/>');
        },
      },
      legend: {
        top: 0,
        textStyle: { color: textColor, fontSize: 10.5 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: {
        left: 48,
        right: 52,
        top: 44,
        bottom: 34,
      },
      xAxis: {
        type: 'value',
        name: xName,
        nameLocation: 'middle',
        nameGap: 22,
        min: points.length > 0 ? points[0].x : 0,
        max: points.length > 0 ? points[points.length - 1].x : 100,
        nameTextStyle: { color: textColor, fontSize: 10.5 },
        axisLabel: {
          color: textColor,
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        splitLine: { lineStyle: { color: gridColor, type: 'dashed' } },
      },
      yAxis: [
        {
          type: 'value',
          name: '瞬时损耗 (W)',
          nameTextStyle: { color: textColor, fontSize: 10 },
          axisLabel: { color: textColor, fontSize: 10, fontFamily: 'JetBrains Mono, monospace' },
          splitLine: { lineStyle: { color: gridColor } },
        },
        {
          type: 'value',
          name: 'η (%)',
          position: 'right',
          min: minEff,
          max: 100,
          nameTextStyle: { color: '#34d399', fontSize: 10 },
          axisLabel: {
            color: '#34d399',
            fontSize: 10,
            fontFamily: 'JetBrains Mono, monospace',
            formatter: '{value}%',
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: '瞬时总损耗',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2.5, color: '#f43f5e' },
          itemStyle: { color: '#f43f5e' },
          data: totalLossData,
          markLine: {
            silent: true,
            symbol: ['none', 'none'],
            lineStyle: { color: '#10b981', width: 2, type: 'dashed' },
            label: {
              formatter: `最优点 ${refX.toFixed(1)}${xUnit}`,
              color: '#10b981',
              fontSize: 10,
              fontFamily: 'JetBrains Mono, monospace',
              position: 'insideEndTop',
            },
            data: [{ xAxis: refX }],
          },
          markPoint: {
            symbol: 'circle',
            symbolSize: 9,
            itemStyle: {
              color: '#10b981',
              borderColor: isDark ? '#0b1220' : '#ffffff',
              borderWidth: 2,
            },
            label: { show: false },
            data: [{ coord: [refX, Number(ref.totalLoss_W.toFixed(2))] }],
          },
        },
        {
          name: '导通+ESR',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#22d3ee' },
          itemStyle: { color: '#22d3ee' },
          data: condData,
        },
        {
          name: '关断+驱动+死区',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#a78bfa' },
          itemStyle: { color: '#a78bfa' },
          data: swGateData,
        },
        {
          name: '硬开关开通',
          type: 'line',
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' },
          data: hardData,
        },
        {
          name: '瞬时效率 η',
          type: 'line',
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.8, type: 'dashed', color: '#34d399' },
          itemStyle: { color: '#34d399' },
          data: effData,
        },
      ],
    };
  }, [analysis, isDark, sweepAxis]);

  if (!open) return null;

  const ref = analysis
    ? analysis.isDynamicTracking
      ? analysis.active
      : analysis.optimal
    : null;
  const active = analysis?.active ?? null;
  const sps = analysis?.baselineSps ?? null;
  const iGridPeak_A =
    params.vGridRms_V > 0 ? (2 * params.pRated_W) / (Math.SQRT2 * params.vGridRms_V) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="周波变换器调控与最优效率解析"
    >
      <div
        className="flex h-full w-full max-w-[660px] flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0b1220]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                <Sigma className="h-3.5 w-3.5" />
              </span>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                调控算法与最优效率解析
              </h2>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  params.autoTrackEfficiency
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {params.autoTrackEfficiency ? '动态追踪模式' : '手动定参模式'}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              实时联动工频相位 θ，透明展示 φ / f_s / α_p / α_s 的解析推导、3D 寻优机制与损耗谷底验证
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭解析抽屉"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Linked Phase Selector Bar */}
        <div className="border-b border-slate-200/80 bg-slate-50/80 px-5 py-2.5 dark:border-slate-800/80 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                检视工频相位
              </span>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-bold text-cyan-700 dark:text-cyan-300">
                θ = {thetaDeg}°
              </span>
              {analysis ? (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  v_g={analysis.vGrid_V.toFixed(1)}V · M={analysis.voltageRatio.toFixed(2)}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {QUICK_THETAS.map((qt) => (
                <button
                  key={qt.value}
                  type="button"
                  onClick={() => onChangeThetaDeg(qt.value)}
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                    thetaDeg === qt.value
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                  }`}
                >
                  {qt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2.5">
            <span className="font-mono text-[10px] text-slate-400">1°</span>
            <input
              type="range"
              min={1}
              max={179}
              step={1}
              value={thetaDeg}
              aria-label="解析抽屉工频相位滑块"
              onChange={(e) => onChangeThetaDeg(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
            />
            <span className="font-mono text-[10px] text-slate-400">179°</span>
          </div>

          {/* Tabs */}
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-800 dark:bg-slate-950/70">
            <button
              type="button"
              onClick={() => setActiveTab('calc')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'calc'
                  ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              <span>参数计算与动态调节</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('optimality')}
              className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'optimality'
                  ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>为何此参数效率最优</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!analysis || !active || !ref || !sps ? (
            <div className="rounded-xl border border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              当前参数无效，请先在左侧配置有效的系统与谐振腔参数。
            </div>
          ) : activeTab === 'calc' ? (
            <>
              {/* Section 1: Four Control Variables Role Summary */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    一、四个控制自由度的分工（当前 θ = {thetaDeg}°）
                  </div>
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    f_r = {analysis.fRes_kHz.toFixed(1)} kHz
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-violet-500/25 bg-white p-2.5 dark:bg-slate-950/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                        外移相角 φ(θ)
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {active.phiDeg.toFixed(1)}°
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      解析锁定目标正弦并网电流 i_g(θ)，决定瞬时有功功率方向与大小。
                    </p>
                  </div>
                  <div className="rounded-lg border border-cyan-500/25 bg-white p-2.5 dark:bg-slate-950/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                        开关频率 f_s(θ)
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {active.fSw_kHz.toFixed(1)} kHz
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      调节谐振感抗 X_r={active.xr_Ohm.toFixed(1)}Ω（{active.freqRatio.toFixed(2)}×f_r），平衡环流与开关/驱动损耗。
                    </p>
                  </div>
                  <div className="rounded-lg border border-amber-500/25 bg-white p-2.5 dark:bg-slate-950/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        原边内移相 α_p(θ)
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {active.alphaPri_deg.toFixed(0)}°
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      基波折减 cos(α_p/2)={active.cosHalfAlphaPri.toFixed(2)}，低压段匹配 v_g 削减环流；60° 附近消 3 次谐波。
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-500/25 bg-white p-2.5 dark:bg-slate-950/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        副边内移相 α_s(θ)
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {active.alphaSec_deg.toFixed(0)}°
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                      基波折减 cos(α_s/2)={active.cosHalfAlphaSec.toFixed(2)}，与 α_p 协同实现 TPS 调制并微调副边 ZVS 电流。
                    </p>
                  </div>
                </div>
              </div>

              {/* Section 2: Analytical formula & live substitution for phi(theta) */}
              <div className="rounded-xl border border-cyan-500/25 bg-slate-50/90 p-3.5 dark:border-cyan-500/20 dark:bg-[#0a1220]">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                  <Sigma className="h-3.5 w-3.5" />
                  二、外移相角 φ(θ) 的实时解析推导
                </div>
                <div className="rounded-md border border-slate-200 bg-white px-3 py-2 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700/70 dark:bg-slate-900 dark:text-cyan-200">
                  sin φ(θ) = [ π² · X_r(f_s) · I_g,pk / (8 · n · V_dc · cos(α_p/2) · cos(α_s/2)) ] · sin θ
                </div>
                <ol className="mt-2.5 space-y-2 text-[11px]">
                  <li className="flex gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
                      1
                    </span>
                    <div className="min-w-0 font-mono leading-relaxed text-slate-700 dark:text-slate-300">
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400">
                        计算基波串联谐振阻抗：
                      </span>
                      <br />
                      X_r = ω_s·L_r - 1/(ω_s·C_r) ={' '}
                      <b className="text-slate-900 dark:text-slate-100">
                        {active.xr_Ohm.toFixed(2)} Ω
                      </b>{' '}
                      (@ f_s = {active.fSw_kHz.toFixed(1)} kHz)
                    </div>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
                      2
                    </span>
                    <div className="min-w-0 font-mono leading-relaxed text-slate-700 dark:text-slate-300">
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400">
                        内移相基波增益因子（三电平准方波傅里叶基波幅值）：
                      </span>
                      <br />
                      G_in = cos({(active.alphaPri_deg / 2).toFixed(1)}°)·cos({(active.alphaSec_deg / 2).toFixed(1)}°) ={' '}
                      <b className="text-slate-900 dark:text-slate-100">
                        {active.innerGain.toFixed(3)}
                      </b>
                    </div>
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
                      3
                    </span>
                    <div className="min-w-0 font-mono leading-relaxed text-slate-700 dark:text-slate-300">
                      <span className="font-sans text-[10px] text-slate-500 dark:text-slate-400">
                        代入 I_g,pk = {iGridPeak_A.toFixed(2)} A、n·V_dc = {analysis.vPriRef_V.toFixed(0)} V、sin({thetaDeg}°) = {Math.sin((thetaDeg * Math.PI) / 180).toFixed(3)}：
                      </span>
                      <br />
                      sin φ_raw = {active.sinPhiRaw.toFixed(3)} → φ({thetaDeg}°) ={' '}
                      <b className="text-violet-600 dark:text-violet-300">
                        {active.phiDeg.toFixed(2)}°
                      </b>
                      {active.powerLimited ? (
                        <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                          已触及 ±90° 功率限幅
                        </span>
                      ) : null}
                    </div>
                  </li>
                </ol>
              </div>

              {/* Section 3: How f_s, alpha_p, alpha_s are dynamically regulated */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
                    三、f_s / α_p / α_s 的动态逐相位寻优流程
                  </div>
                  {analysis.isDynamicTracking ? (
                    <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                      每 {trackUpdateCycles} 周期更新 · 半周期 {trackUpdateCount} 块
                    </span>
                  ) : null}
                </div>

                <div className="space-y-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950/60">
                    <span className="mt-0.5 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      步骤 1
                    </span>
                    <div>
                      <b className="text-slate-800 dark:text-slate-100">工频分块与对称分箱：</b>
                      将半个工频周期按每 <code className="font-mono">n</code> 个开关周期切分为控制块（利用 0°~90° 与 90°~180° 对称性构建 45 个相位分箱），每块内保持同一组 <code className="font-mono">(f_s, α_p, α_s)</code>。
                    </div>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950/60">
                    <span className="mt-0.5 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      步骤 2
                    </span>
                    <div>
                      <b className="text-slate-800 dark:text-slate-100">硬约束过滤：</b>
                      搜索空间严格限定在左侧滑块上下限内（f_s: {analysis.bounds.fLo.toFixed(1)}~{analysis.bounds.fHi.toFixed(1)} kHz，α_p: {analysis.bounds.aPriLo.toFixed(0)}~{analysis.bounds.aPriHi.toFixed(0)}°，α_s: {analysis.bounds.aSecLo.toFixed(0)}~{analysis.bounds.aSecHi.toFixed(0)}°），并强制满足：① 感性区 <code className="font-mono">f_s ≥ 1.05·f_r</code>；② 块内峰值相位不发生 <code className="font-mono">|sin φ| &gt; 1</code> 平顶失真。
                    </div>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950/60">
                    <span className="mt-0.5 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      步骤 3
                    </span>
                    <div>
                      <b className="text-slate-800 dark:text-slate-100">两阶段 3D 寻优：</b>
                      因 ZVS 开通/丢失存在阶跃断崖，先执行 <b>12×7×5 三维粗网格全局扫描</b> 保留前 2 个不同局部域种子，再执行 <b>坐标 + 耦合对角线多步长精搜</b>（收敛至 0.5 kHz / 1° 精度），以 1/3/5 次奇次谐波完整损耗模型最小化瞬时总损耗。
                    </div>
                  </div>
                </div>

                {!analysis.isDynamicTracking ? (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                    <span>
                      当前为手动模式；本相位点理论最优为{' '}
                      <b className="font-mono">
                        f_s={analysis.optimal.fSw_kHz.toFixed(1)}kHz, α_p={analysis.optimal.alphaPri_deg.toFixed(0)}°, α_s={analysis.optimal.alphaSec_deg.toFixed(0)}°
                      </b>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('optimality')}
                      className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-800 hover:bg-amber-500/30 dark:text-amber-200"
                    >
                      <span>查看对比</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                ) : null}
              </div>

              {/* Section 4: ZVS Criteria Live Check */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                  四、当前相位点 ZVS 软开关判据验算
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div
                    className={`rounded-lg border p-2.5 ${
                      active.priZvs
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-rose-500/35 bg-rose-500/5'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-800 dark:text-slate-100">原边全桥 (Q1~Q4)</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          active.priZvs
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {active.priZvs ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        {active.priZvs ? 'ZVS 达成' : '硬开关'}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                      最劣桥臂开通电流: <b>{active.iPriTurnOn_A.toFixed(2)} A</b>
                      <br />
                      ZVS 判据: i_p,on ≤ -{active.iPriZvsThresh_A.toFixed(2)} A
                    </div>
                  </div>
                  <div
                    className={`rounded-lg border p-2.5 ${
                      active.secZvs
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-rose-500/35 bg-rose-500/5'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-slate-800 dark:text-slate-100">副边双向桥 (8 管)</span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          active.secZvs
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {active.secZvs ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        {active.secZvs ? 'ZVS 达成' : '硬开关'}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                      最劣桥臂开通电流: <b>{active.iSecTurnOn_A.toFixed(2)} A</b>
                      <br />
                      ZVS 判据: i_s,on ≥ +{active.iSecZvsThresh_A.toFixed(2)} A
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* TAB 2: WHY OPTIMAL */}
              {/* 1. Counterfactual Comparison Table */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="mb-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                    <Gauge className="h-3.5 w-3.5 text-emerald-500" />
                    一、同相位点（θ = {thetaDeg}°）方案量化对比
                  </div>
                  <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                    瞬时损耗差 {(sps.totalLoss_W - ref.totalLoss_W) >= 0 ? '-' : '+'}
                    {Math.abs(sps.totalLoss_W - ref.totalLoss_W).toFixed(1)} W
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <th className="py-1.5 pr-2 font-semibold">对比项</th>
                        <th className="py-1.5 px-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {analysis.isDynamicTracking ? '当前动态最优' : '理论最优点'}
                        </th>
                        {!analysis.isDynamicTracking ? (
                          <th className="py-1.5 px-2 text-right font-semibold text-cyan-600 dark:text-cyan-400">
                            当前手动点
                          </th>
                        ) : null}
                        <th className="py-1.5 pl-2 text-right font-semibold">
                          定频 SPS 基准
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums dark:divide-slate-800/70">
                      <tr>
                        <td className="py-1.5 pr-2 font-sans text-slate-600 dark:text-slate-300">
                          控制量 (f_s / α_p / α_s)
                        </td>
                        <td className="py-1.5 px-2 text-right font-semibold text-emerald-700 dark:text-emerald-300">
                          {ref.fSw_kHz.toFixed(1)}k / {ref.alphaPri_deg.toFixed(0)}° / {ref.alphaSec_deg.toFixed(0)}°
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-1.5 px-2 text-right text-cyan-700 dark:text-cyan-300">
                            {active.fSw_kHz.toFixed(1)}k / {active.alphaPri_deg.toFixed(0)}° / {active.alphaSec_deg.toFixed(0)}°
                          </td>
                        ) : null}
                        <td className="py-1.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {sps.fSw_kHz.toFixed(1)}k / 0° / 0°
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-2 font-sans text-slate-600 dark:text-slate-300">
                          谐振电流 RMS / 峰值
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 dark:text-slate-100">
                          {ref.iLrRms_A.toFixed(1)}A / {ref.iLrPeak_A.toFixed(1)}A
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                            {active.iLrRms_A.toFixed(1)}A / {active.iLrPeak_A.toFixed(1)}A
                          </td>
                        ) : null}
                        <td className="py-1.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {sps.iLrRms_A.toFixed(1)}A / {sps.iLrPeak_A.toFixed(1)}A
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-2 font-sans text-slate-600 dark:text-slate-300">
                          导通 + 谐振腔 ESR
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 dark:text-slate-100">
                          {ref.conduction_W.toFixed(2)} W
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                            {active.conduction_W.toFixed(2)} W
                          </td>
                        ) : null}
                        <td className="py-1.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {sps.conduction_W.toFixed(2)} W
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-2 font-sans text-slate-600 dark:text-slate-300">
                          关断 + 死区 + 12管驱动
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 dark:text-slate-100">
                          {ref.switchingAndGate_W.toFixed(2)} W
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                            {active.switchingAndGate_W.toFixed(2)} W
                          </td>
                        ) : null}
                        <td className="py-1.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {sps.switchingAndGate_W.toFixed(2)} W
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 pr-2 font-sans text-slate-600 dark:text-slate-300">
                          硬开关开通损耗 (丢失 ZVS)
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 dark:text-slate-100">
                          {ref.hardSwitching_W.toFixed(2)} W
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                            {active.hardSwitching_W.toFixed(2)} W
                          </td>
                        ) : null}
                        <td className="py-1.5 pl-2 text-right text-slate-500 dark:text-slate-400">
                          {sps.hardSwitching_W.toFixed(2)} W
                        </td>
                      </tr>
                      <tr className="bg-emerald-500/5 font-bold">
                        <td className="py-2 pr-2 font-sans text-slate-800 dark:text-slate-100">
                          瞬时总损耗 / 瞬时效率 η(θ)
                        </td>
                        <td className="py-2 px-2 text-right text-emerald-700 dark:text-emerald-300">
                          {ref.totalLoss_W.toFixed(1)}W · {ref.efficiency_pct.toFixed(2)}%
                        </td>
                        {!analysis.isDynamicTracking ? (
                          <td className="py-2 px-2 text-right text-cyan-700 dark:text-cyan-300">
                            {active.totalLoss_W.toFixed(1)}W · {active.efficiency_pct.toFixed(2)}%
                          </td>
                        ) : null}
                        <td className="py-2 pl-2 text-right text-slate-600 dark:text-slate-400">
                          {sps.totalLoss_W.toFixed(1)}W · {sps.efficiency_pct.toFixed(2)}%
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2. 1D Local Sensitivity Valley Verification Chart */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      二、单变量「损耗谷底」敏感度验证（θ = {thetaDeg}°）
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                      固定其余两个控制量，扫描单变量可直观看到绿色虚线正好位于总损耗谷底与效率峰顶
                    </div>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[10.5px] dark:border-slate-700 dark:bg-slate-900">
                    {(
                      [
                        { id: 'fSw', label: '扫 f_s' },
                        { id: 'alphaPri', label: '扫 α_p' },
                        { id: 'alphaSec', label: '扫 α_s' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSweepAxis(opt.id)}
                        className={`rounded-md px-2 py-0.5 font-mono font-semibold transition ${
                          sweepAxis === opt.id
                            ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-2.5">
                  <EChartBox option={sensitivityChartOption} className="h-[250px] w-full" />
                </div>
              </div>

              {/* 3. Physics-Based Optimality Insights */}
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 dark:border-emerald-500/20 dark:bg-emerald-950/20">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  三、为什么在此参数下效率达到最优（物理权衡归因）
                </div>
                <ul className="space-y-2">
                  {analysis.insights.map((text, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200"
                    >
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
