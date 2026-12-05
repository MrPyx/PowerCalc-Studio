import { Activity, Flame, Gauge, Waves, Zap } from 'lucide-react';
import type { SimulationResult } from '../../types/engine';
import { Badge, Card, type BadgeTone } from '../ui';

interface KpiCardsProps {
  result: SimulationResult;
}

export function KpiCards({ result }: KpiCardsProps) {
  const { stress, efficiency_pct, totalLoss_W, pIn_W, thermal, breakdown } =
    result;
  const valid = stress.valid;

  const fetLossTotal =
    breakdown.hsConduction_W +
    breakdown.hsSwitching_W +
    breakdown.lsConduction_W +
    breakdown.lsSwitching_W +
    breakdown.reverseRecovery_W +
    breakdown.deadTime_W +
    breakdown.gateDrive_W +
    breakdown.coss_W;

  const tempToneClass = !valid
    ? 'text-slate-400'
    : thermal.overTempRunaway175
      ? 'text-rose-500 dark:text-rose-400'
      : thermal.overTempCritical150
        ? 'text-orange-500 dark:text-orange-400'
        : thermal.overTempWarning125
          ? 'text-amber-500 dark:text-amber-400'
          : 'text-emerald-600 dark:text-emerald-400';

  const thermalStatusBadge: { text: string; tone: BadgeTone } = !valid
    ? { text: '参数待修正', tone: 'rose' }
    : thermal.overTempRunaway175
      ? { text: '过温失控告警', tone: 'rose' }
      : thermal.overTempCritical150
        ? { text: '结温超红线', tone: 'orange' }
        : thermal.overTempWarning125
          ? { text: '高温降额', tone: 'amber' }
          : { text: '热态安全', tone: 'emerald' };

  const conductionBadgeTone: BadgeTone =
    stress.conductionMode === 'CCM'
      ? 'emerald'
      : stress.conductionMode === 'BCM'
        ? 'amber'
        : stress.conductionMode === 'DCM'
          ? 'violet'
          : 'cyan';

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      {/* 1. Efficiency */}
      <Card padding="sm">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>预估整机效率</span>
          <Gauge className="h-4 w-4 text-cyan-500" />
        </div>
        <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-cyan-300">
          {valid ? `${efficiency_pct.toFixed(2)}%` : '--'}
        </div>
        <div className="mt-1 font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
          {valid
            ? `P_in ${pIn_W.toFixed(1)} W → P_out ${stress.pOut_W.toFixed(0)} W`
            : '请检查电压或功率参数'}
        </div>
      </Card>

      {/* 2. Total Loss */}
      <Card padding="sm">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>系统总损耗</span>
          <Zap className="h-4 w-4 text-amber-500" />
        </div>
        <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
          {valid ? `${totalLoss_W.toFixed(2)} W` : '--'}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-2xs leading-snug tabular-nums text-slate-500 dark:text-slate-400">
          {valid ? (
            <>
              <span className="whitespace-nowrap">
                FET {fetLossTotal.toFixed(1)}W
              </span>
              <span className="whitespace-nowrap">
                电感 {breakdown.inductorTotal_W.toFixed(1)}W
              </span>
              <span className="whitespace-nowrap">
                电容 {breakdown.capacitorEsr_W.toFixed(2)}W
              </span>
              <span className="whitespace-nowrap">
                线路 {breakdown.lineResistance_W.toFixed(2)}W
              </span>
            </>
          ) : (
            '--'
          )}
        </div>
      </Card>

      {/* 3. Max Tj */}
      <Card padding="sm">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>最高 MOSFET 结温</span>
          <Flame className="h-4 w-4 text-orange-500" />
        </div>
        <div
          className={`mt-1.5 font-mono text-2xl font-bold tabular-nums tracking-tight ${tempToneClass}`}
        >
          {valid ? `${thermal.maxTj_C.toFixed(1)} °C` : '--'}
        </div>
        <div className="mt-1 truncate font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
          {valid
            ? thermal.thermalRunaway
              ? `未收敛 · 触发热失控保护 (${thermal.iterations}次)`
              : `电感 ${thermal.inductorTemp_C.toFixed(1)}°C · ${thermal.iterations}步收敛`
            : '--'}
        </div>
      </Card>

      {/* 4. Ripple Cancellation */}
      <Card padding="sm">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>纹波抵消对比</span>
          <Waves className="h-4 w-4 text-indigo-500" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="font-mono text-xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-slate-100">
            {valid ? `${stress.inductor.totalDeltaI_A.toFixed(2)} A` : '--'}
          </span>
          {valid ? (
            <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-mono text-2xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
              抵消 {stress.inductor.rippleCancelPct.toFixed(1)}%
            </span>
          ) : null}
        </div>
        <div className="mt-1 font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
          {valid
            ? `单相 ΔI_L ${stress.inductor.deltaI_A.toFixed(2)} A (较同相降 ${stress.inductor.rippleCancelVsInPhasePct.toFixed(1)}%)`
            : '--'}
        </div>
      </Card>

      {/* 5. Operating Status */}
      <Card padding="sm">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>工作状态标签</span>
          <Activity className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" mono>
            {stress.operatingModeLabel.includes('Buck') ? 'BUCK' : 'BOOST'} ·{' '}
            {stress.phaseCount}PH
          </Badge>
          <Badge tone={conductionBadgeTone} mono>
            {stress.conductionMode}
          </Badge>
          <Badge tone={thermalStatusBadge.tone}>
            {thermalStatusBadge.text}
          </Badge>
        </div>
        <div className="mt-1.5 font-mono text-2xs tabular-nums text-slate-500 dark:text-slate-400">
          {valid
            ? `占空比 D_HS ${(stress.dutyCycleHS * 100).toFixed(1)}% · ${stress.fsw_kHz} kHz`
            : '请检查拓扑输入约束'}
        </div>
      </Card>
    </div>
  );
}
