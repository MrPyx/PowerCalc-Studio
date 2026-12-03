import { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Cable,
  ChevronUp,
  CircuitBoard,
  Magnet,
  Sigma,
  Timer,
  Zap,
} from 'lucide-react';
import type { ComponentConfig } from '../../types/components';
import { CollapsibleSection } from './CollapsibleSection';
import type { SimulationResult, SwitchLossResult } from '../../types/engine';
import type { SwitchPositionStress } from '../../types/topology';
import {
  buildCapacitorDetail,
  buildInductorDetails,
  buildLineResistanceDetail,
  buildMosfetDetails,
  f,
  resolveMosfetFor,
  type CalcDetail,
} from './lossCalcDetails';

interface DetailedLossBreakdownProps {
  result: SimulationResult;
  components: ComponentConfig;
}

function CalcPanel({ detail }: { detail: CalcDetail }) {
  return (
    <div className="lab-rise mx-2 mb-2 mt-1 rounded-lg border border-cyan-500/25 bg-slate-50/90 p-3 dark:border-cyan-500/20 dark:bg-[#0a1220]">
      <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
        <Sigma className="h-3 w-3" />
        计算方法与计算过程
      </div>
      <div className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700/70 dark:bg-slate-900 dark:text-cyan-200">
        {detail.formula}
      </div>
      <ol className="mt-2.5 space-y-2">
        {detail.steps.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {s.label}
              </div>
              <div className="break-words font-mono text-[11px] tabular-nums leading-relaxed text-slate-800 dark:text-slate-200">
                {s.expr}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {detail.note ? (
        <p className="mt-2.5 border-t border-slate-200/80 pt-2 text-[10px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {detail.note}
        </p>
      ) : null}
    </div>
  );
}

interface LossRowProps {
  name: string;
  sub?: string;
  color: string;
  values: number[];
  sharePct: number;
  detail: CalcDetail;
  isSummary?: boolean;
}

function LossRow({
  name,
  sub,
  color,
  values,
  sharePct,
  detail,
  isSummary = false,
}: LossRowProps) {
  const [hovering, setHovering] = useState(false);
  const [armed, setArmed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const timer = useRef<number | null>(null);

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handleEnter = () => {
    setHovering(true);
    if (!expanded && timer.current === null) {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setArmed(true);
      }, 200);
    }
  };

  const handleLeave = () => {
    setHovering(false);
    clearTimer();
    setArmed(false);
  };

  const toggle = () => {
    clearTimer();
    setArmed(false);
    setExpanded((e) => !e);
  };

  return (
    <div
      className={`relative ${
        isSummary
          ? 'mb-1 border-b border-slate-200/80 pb-1 dark:border-slate-800'
          : ''
      }`}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <div
        className={`flex min-h-[44px] items-center gap-2 rounded-lg px-2 py-1.5 transition ${
          expanded
            ? 'bg-cyan-500/5 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10'
            : isSummary
              ? 'bg-slate-50/80 hover:bg-slate-100/80 dark:bg-slate-800/35 dark:hover:bg-slate-800/60'
              : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
        }`}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-sm"
          style={{ background: color }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-h-[18px] flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              className={`text-xs leading-[18px] ${
                isSummary
                  ? 'font-semibold text-slate-900 dark:text-slate-100'
                  : 'font-medium text-slate-700 dark:text-slate-200'
              }`}
            >
              {name}
            </span>
            {armed && !expanded ? (
              <button
                type="button"
                onClick={toggle}
                className="lab-rise flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] leading-none font-bold text-cyan-700 transition hover:bg-cyan-500/25 dark:border-cyan-400/50 dark:text-cyan-300"
              >
                <Sigma className="h-3 w-3" />
                展开计算过程
              </button>
            ) : null}
            {expanded ? (
              <button
                type="button"
                onClick={toggle}
                className="flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] leading-none font-semibold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200"
              >
                <ChevronUp className="h-3 w-3" />
                收起
              </button>
            ) : null}
          </div>
          {sub ? (
            <div className="truncate text-[10px] leading-[14px] text-slate-400 dark:text-slate-500">
              {sub}
            </div>
          ) : null}
        </div>
        {values.map((v, i) => (
          <div
            key={i}
            className={`w-[56px] shrink-0 text-right font-mono text-xs tabular-nums sm:w-[72px] ${
              i === values.length - 1
                ? 'font-bold text-slate-800 dark:text-slate-100'
                : isSummary && i === 0
                  ? 'font-semibold text-slate-700 dark:text-slate-200'
                  : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {f(v)}
          </div>
        ))}
        <div
          className="hidden w-14 shrink-0 flex-col items-end gap-0.5 sm:flex"
          title={`占总损耗 ${sharePct.toFixed(1)}%`}
        >
          <div className="h-1 w-12 overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-700/60">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.max(0, sharePct))}%`,
                background: color,
              }}
            />
          </div>
          <span className="font-mono text-[9px] tabular-nums text-slate-400 dark:text-slate-500">
            {sharePct.toFixed(1)}%
          </span>
        </div>
      </div>
      {hovering && !armed && !expanded ? (
        <span className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] overflow-hidden rounded-full bg-cyan-500/15">
          <span className="lab-hover-fill block h-full rounded-full bg-cyan-500/80 dark:bg-cyan-400/80" />
        </span>
      ) : null}
      {expanded ? <CalcPanel detail={detail} /> : null}
    </div>
  );
}

function ColumnHeader({ labels }: { labels: string[] }) {
  return (
    <div className="flex items-center gap-2 border-b border-slate-100 px-2 pb-1.5 dark:border-slate-800/80">
      <span className="h-2 w-2 shrink-0" />
      <span className="flex-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        损耗项
      </span>
      {labels.map((l) => (
        <span
          key={l}
          className="w-[56px] shrink-0 text-right text-[10px] font-semibold text-slate-400 dark:text-slate-500 sm:w-[72px]"
        >
          {l}
        </span>
      ))}
      <span className="hidden w-14 shrink-0 text-right text-[10px] font-semibold text-slate-400 dark:text-slate-500 sm:block">
        占比
      </span>
    </div>
  );
}

interface GroupCardProps {
  icon: React.ReactNode;
  title: string;
  badges: string[];
  total_W: number;
  totalLoss_W: number;
  className?: string;
  children: React.ReactNode;
}

function GroupCard({
  icon,
  title,
  badges,
  total_W,
  totalLoss_W,
  className = '',
  children,
}: GroupCardProps) {
  const share = totalLoss_W > 0 ? (total_W / totalLoss_W) * 100 : 0;
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-[#0e1726] ${className}`}
    >
      <div className="mb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon}
            <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
              {title}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {badges.map((b) => (
              <span
                key={b}
                className="rounded bg-slate-100 px-1.5 py-px font-mono text-[10px] text-slate-500 dark:bg-slate-800/90 dark:text-slate-400"
              >
                {b}
              </span>
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {f(total_W)} W
          </div>
          <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
            占总损耗 {share.toFixed(1)}%
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

function MosfetGroup({
  stress,
  loss,
  components,
  result,
}: {
  stress: SwitchPositionStress;
  loss: SwitchLossResult;
  components: ComponentConfig;
  result: SimulationResult;
}) {
  const fet = resolveMosfetFor(stress.role, stress.id, components);
  const otherStress = result.stress.switches.find((s) => s.id !== stress.id);
  const complement = otherStress
    ? {
        fet: resolveMosfetFor(otherStress.role, otherStress.id, components),
        stress: otherStress,
      }
    : undefined;
  const details = buildMosfetDetails(stress, loss, fet, complement);
  const nPar = loss.nParallel;
  const phases = loss.phaseCount;
  const totalDevices = nPar * phases;
  const totalLoss = result.totalLoss_W;

  const labels =
    nPar > 1
      ? ['单管 (W)', `并联×${nPar} (W)`, `全部×${phases}相 (W)`]
      : phases > 1
        ? ['单管 (W)', `全部×${phases}相 (W)`]
        : ['损耗 (W)'];

  const items: {
    key: keyof typeof details;
    name: string;
    color: string;
    total: number;
    sub?: string;
    isSummary?: boolean;
  }[] = [
    {
      key: 'perDeviceTotal',
      name: '单管总损耗',
      color: '#10b981',
      total: loss.total_W,
      sub: `结温热耗散 ${f(loss.perDeviceDieLoss_W)} W + 栅极驱动 ${f(loss.gateDrive_W / totalDevices)} W`,
      isSummary: true,
    },
    {
      key: 'turnOn',
      name: '开通损耗',
      color: '#0ea5e9',
      total: loss.turnOn_W,
      sub: stress.iOn_A <= 0 ? 'ZVS 零电压开通 · 无硬开关交叠' : undefined,
    },
    { key: 'turnOff', name: '关断损耗', color: '#6366f1', total: loss.turnOff_W },
    { key: 'cond', name: '导通损耗', color: '#22d3ee', total: loss.conduction_W },
    {
      key: 'rr',
      name: '二极管反向恢复损耗',
      color: '#f97316',
      total: loss.reverseRecovery_W,
      sub:
        stress.iOn_A > 0 && complement
          ? `对管 ${complement.fet.name} 体二极管 Q_rr = ${f(complement.fet.qrr_nC ?? 0)} nC`
          : 'ZVS 开通 · 无二极管硬换流',
    },
    { key: 'dt', name: '死区体二极管导通', color: '#fbbf24', total: loss.deadTime_W },
    { key: 'coss', name: 'C_oss 输出电容损耗', color: '#f472b6', total: loss.coss_W },
    {
      key: 'gate',
      name: '栅极驱动损耗',
      color: '#a78bfa',
      total: loss.gateDrive_W,
      sub: '耗散于驱动器与栅极电阻，不计入结温',
    },
  ];

  return (
    <GroupCard
      icon={
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/15">
          <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
        </span>
      }
      title={stress.label}
      badges={[
        fet.name,
        `并联 N=${nPar}`,
        `${phases} 相`,
        `T_j ${loss.tj_C.toFixed(1)}°C`,
        `R_ds(on) ${loss.rdsOnHot_mOhm.toFixed(2)}mΩ`,
      ]}
      total_W={loss.total_W}
      totalLoss_W={totalLoss}
    >
      <ColumnHeader labels={labels} />
      <div className="mt-1 space-y-0.5">
        {items.map((it) => {
          const perDev = it.total / totalDevices;
          const values =
            nPar > 1
              ? [perDev, perDev * nPar, it.total]
              : phases > 1
                ? [perDev, it.total]
                : [it.total];
          return (
            <LossRow
              key={it.key}
              name={it.name}
              sub={it.sub}
              color={it.color}
              values={values}
              sharePct={totalLoss > 0 ? (it.total / totalLoss) * 100 : 0}
              detail={details[it.key]}
              isSummary={it.isSummary}
            />
          );
        })}
      </div>
    </GroupCard>
  );
}

export function DetailedLossBreakdown({
  result,
  components,
}: DetailedLossBreakdownProps) {
  const { stress, switches, inductor, capacitors, lineResistances, totalLoss_W } =
    result;
  if (!stress.valid) return null;

  const indDetails = buildInductorDetails(
    stress.inductor,
    components.inductor,
    inductor,
  );
  const phases = inductor.phaseCount;
  const indLabels = phases > 1 ? ['单相 (W)', `全部×${phases}相 (W)`] : ['损耗 (W)'];
  const copperSub =
    inductor.copperDc_W !== undefined && inductor.copperAc_W !== undefined
      ? `每相 DC ${f(inductor.copperDc_W / phases)} W + AC ${f(inductor.copperAc_W / phases)} W · F_r = ${f(inductor.racOverRdc ?? 1)}`
      : `热态 DCR ${f(inductor.dcrHot_mOhm)} mΩ @ ${inductor.temp_C.toFixed(1)}°C`;
  const coreModeLabel =
    components.inductor.coreLossMode === 'manual'
      ? '手动估算'
      : components.inductor.coreLossMode === 'material'
        ? `材料库 ${components.inductor.core?.materialId ?? ''}`
        : 'Steinmetz';
  const coreSub =
    inductor.bac_mT !== undefined
      ? `${coreModeLabel} · B_ac ${f(inductor.bac_mT)} mT${inductor.bpk_mT !== undefined ? ` · B_pk ${f(inductor.bpk_mT)} mT` : ''}`
      : coreModeLabel;

  const indItems = [
    {
      key: 'copper' as const,
      name: '铜损（绕组）',
      color: '#fb7185',
      total: inductor.copper_W,
      sub: copperSub,
    },
    {
      key: 'core' as const,
      name: '铁损（磁芯）',
      color: '#e11d48',
      total: inductor.core_W,
      sub: coreSub,
    },
  ];

  const capItems = stress.capacitors.map((cap) => {
    const esr =
      cap.id === 'high-side'
        ? components.capacitors.highSideEsr_mOhm
        : components.capacitors.lowSideEsr_mOhm;
    const loss_W =
      cap.id === 'high-side' ? capacitors.highSide_W : capacitors.lowSide_W;
    return {
      id: cap.id,
      name: cap.portRole === 'input' ? '输入电容 C_in' : '输出电容 C_out',
      color: cap.portRole === 'input' ? '#14b8a6' : '#818cf8',
      total: loss_W,
      sub: `${cap.voltage_V} V 母线 · ESR ${f(esr)} mΩ · I_rms ${f(cap.iRms_A)} A`,
      detail: buildCapacitorDetail(cap, esr, loss_W),
    };
  });

  const lineItems = (stress.lineResistances ?? []).map((line) => {
    const loss_W =
      line.portRole === 'input'
        ? lineResistances.input_W
        : lineResistances.output_W;
    const busTag = line.side === 'high-side' ? '高压侧 V_H' : '低压侧 V_L';
    return {
      id: line.id,
      name:
        line.portRole === 'input'
          ? '输入线路电阻 R_in'
          : '输出线路电阻 R_out',
      color: line.portRole === 'input' ? '#0d9488' : '#f59e0b',
      total: loss_W,
      sub: `${busTag} · R ${f(line.resistance_mOhm)} mΩ · I_rms ${f(line.iRms_A)} A (DC ${f(line.iDc_A)} A + 纹波 ${f(line.iRippleRms_A)} A)`,
      detail: buildLineResistanceDetail(line, loss_W),
    };
  });

  return (
    <CollapsibleSection
      title={
        <>
          <CircuitBoard className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          详细损耗分解
        </>
      }
      subtitle={
        <>
          <Timer className="h-3 w-3" />
          点击「展开计算过程」查看公式与逐步代入
        </>
      }
      actions={
        <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
          Σ 总损耗 {f(totalLoss_W)} W
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {switches.map((loss) => {
          const swStress = stress.switches.find((s) => s.id === loss.id);
          if (!swStress) return null;
          return (
            <MosfetGroup
              key={loss.id}
              stress={swStress}
              loss={loss}
              components={components}
              result={result}
            />
          );
        })}

        <GroupCard
          icon={
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-rose-500/15">
              <Magnet className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            </span>
          }
          title={`功率电感 ${components.inductor.name ?? ''}`}
          badges={[
            `${stress.inductor.inductance_uH} µH`,
            `${phases} 相`,
            `T_L ${inductor.temp_C.toFixed(1)}°C`,
            `ΔI ${f(stress.inductor.deltaI_A)} A`,
          ]}
          total_W={inductor.total_W}
          totalLoss_W={totalLoss_W}
        >
          <ColumnHeader labels={indLabels} />
          <div className="mt-1 space-y-0.5">
            {indItems.map((it) => (
              <LossRow
                key={it.key}
                name={it.name}
                sub={it.sub}
                color={it.color}
                values={phases > 1 ? [it.total / phases, it.total] : [it.total]}
                sharePct={totalLoss_W > 0 ? (it.total / totalLoss_W) * 100 : 0}
                detail={indDetails[it.key]}
              />
            ))}
          </div>
        </GroupCard>

        <GroupCard
          icon={
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-teal-500/15">
              <BatteryCharging className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            </span>
          }
          title="输入 / 输出母线电容"
          badges={[
            stress.operatingModeLabel,
            `f_sw ${stress.fsw_kHz} kHz`,
            'ESR 损耗模型',
          ]}
          total_W={capacitors.total_W}
          totalLoss_W={totalLoss_W}
        >
          <ColumnHeader labels={['损耗 (W)']} />
          <div className="mt-1 space-y-0.5">
            {capItems.map((it) => (
              <LossRow
                key={it.id}
                name={it.name}
                sub={it.sub}
                color={it.color}
                values={[it.total]}
                sharePct={totalLoss_W > 0 ? (it.total / totalLoss_W) * 100 : 0}
                detail={it.detail}
              />
            ))}
          </div>
        </GroupCard>

        {lineItems.length > 0 ? (
          <GroupCard
            icon={
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-500/15">
                <Cable className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              </span>
            }
            title="输入 / 输出线路电阻"
            badges={[
              '位于同步半桥与输入/输出电容之间',
              '含开关纹波电流 I_rms',
            ]}
            total_W={lineResistances.total_W}
            totalLoss_W={totalLoss_W}
            className="xl:col-span-2"
          >
            <ColumnHeader labels={['损耗 (W)']} />
            <div className="mt-1 space-y-0.5">
              {lineItems.map((it) => (
                <LossRow
                  key={it.id}
                  name={it.name}
                  sub={it.sub}
                  color={it.color}
                  values={[it.total]}
                  sharePct={
                    totalLoss_W > 0 ? (it.total / totalLoss_W) * 100 : 0
                  }
                  detail={it.detail}
                />
              ))}
            </div>
          </GroupCard>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}