import { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  CircuitBoard,
  Layers,
  Magnet,
  Sigma,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import type { CalcDetail } from '../../components/Dashboard/lossCalcDetails';
import type {
  NpcDeviceGroupLoss,
  NpcParams,
  NpcResult,
} from './engine';

interface NpcDetailedLossBreakdownProps {
  params: NpcParams;
  result: NpcResult;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a === 0) return '0';
  if (a >= 100) return n.toFixed(1);
  if (a >= 1) return n.toFixed(2);
  if (a >= 0.01) return n.toFixed(3);
  return n.toExponential(2);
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
  perUnit_W: number;
  total_W: number;
  sharePct: number;
  detail: CalcDetail;
}

function LossRow({
  name,
  sub,
  color,
  perUnit_W,
  total_W,
  sharePct,
  detail,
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
      }, 180);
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
      className="relative"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <div
        className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition ${
          expanded
            ? 'bg-cyan-500/5 ring-1 ring-cyan-500/30 dark:bg-cyan-500/10'
            : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
        }`}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-sm"
          style={{ background: color }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              {name}
            </span>
            {armed && !expanded ? (
              <button
                type="button"
                onClick={toggle}
                className="lab-rise flex items-center gap-1 rounded-md border border-cyan-500/50 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700 transition hover:bg-cyan-500/25 dark:border-cyan-400/50 dark:text-cyan-300"
              >
                <Sigma className="h-3 w-3" />
                展开计算过程
              </button>
            ) : null}
            {expanded ? (
              <button
                type="button"
                onClick={toggle}
                className="flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200"
              >
                <ChevronUp className="h-3 w-3" />
                收起
              </button>
            ) : null}
          </div>
          {sub ? (
            <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
              {sub}
            </div>
          ) : null}
        </div>

        <div className="w-[56px] shrink-0 text-right font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 sm:w-[68px]">
          {fmt(perUnit_W)}
        </div>
        <div className="w-[56px] shrink-0 text-right font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100 sm:w-[68px]">
          {fmt(total_W)}
        </div>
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

function GroupCard({
  icon,
  title,
  badges,
  total_W,
  totalLoss_W,
  col1Label,
  col2Label,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  badges: string[];
  total_W: number;
  totalLoss_W: number;
  col1Label: string;
  col2Label: string;
  children: React.ReactNode;
}) {
  const share = totalLoss_W > 0 ? (total_W / totalLoss_W) * 100 : 0;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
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
        <div className="shrink-0 text-right font-mono">
          <div className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {fmt(total_W)} W
          </div>
          <div className="text-[10px] tabular-nums text-slate-400">
            {share.toFixed(1)}%
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-slate-100 px-2 pb-1.5 dark:border-slate-800/80">
        <span className="h-2 w-2 shrink-0" />
        <span className="flex-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          损耗分项
        </span>
        <span className="w-[56px] shrink-0 text-right text-[10px] font-semibold text-slate-400 dark:text-slate-500 sm:w-[68px]">
          {col1Label}
        </span>
        <span className="w-[56px] shrink-0 text-right text-[10px] font-semibold text-slate-400 dark:text-slate-500 sm:w-[68px]">
          {col2Label}
        </span>
        <span className="hidden w-14 shrink-0 text-right text-[10px] font-semibold text-slate-400 dark:text-slate-500 sm:block">
          占比
        </span>
      </div>

      <div className="mt-1 space-y-0.5">{children}</div>
    </div>
  );
}

function renderMosfetGroupCard(
  grp: NpcDeviceGroupLoss,
  totalLoss_W: number,
  params: NpcParams,
  phaseCount: number,
  isDiode: boolean,
  iconColor: string,
) {
  const nDev = Math.max(1, grp.deviceCountTotal);
  const pct = (w: number) => (totalLoss_W > 0 ? (w / totalLoss_W) * 100 : 0);

  return (
    <GroupCard
      key={grp.label}
      icon={<Zap className={`h-3.5 w-3.5 ${iconColor}`} />}
      title={grp.label}
      badges={[
        `共 ${nDev} 颗 (${phaseCount}相×2×${grp.nParallel}并)`,
        `T_j ${grp.tj_C.toFixed(1)}°C`,
        `V_blk ${grp.vBlock_V.toFixed(0)}V / V_sw ${grp.vSw_V.toFixed(0)}V`,
        isDiode
          ? `V_F ${params.diodeVf_V}V · R_d ${grp.rdsHot_mOhm.toFixed(1)}mΩ`
          : `R_ds(hot) ${grp.rdsHot_mOhm.toFixed(1)}mΩ`,
      ]}
      total_W={grp.total_W}
      totalLoss_W={totalLoss_W}
      col1Label="单颗 (W)"
      col2Label="整机 (W)"
    >
      <LossRow
        name={isDiode ? '二极管正向导通损耗' : '沟道导通损耗 P_cond'}
        sub={
          isDiode
            ? `P = N_ph · (V_F · I_avg + R_d · I_rms²)`
            : `单管位 I_rms = ${grp.iRmsPerPos_A.toFixed(2)} A · 热态 R_ds = ${grp.rdsHot_mOhm.toFixed(1)} mΩ`
        }
        color="#22d3ee"
        perUnit_W={grp.cond_W / nDev}
        total_W={grp.cond_W}
        sharePct={pct(grp.cond_W)}
        detail={{
          formula: isDiode
            ? 'P_cond,D = N_ph · (V_F · ⟨|i_D(θ)|⟩ + (R_d / N_par) · ⟨i_D²(θ)⟩)'
            : 'P_cond = N_ph · (R_ds(on)(T_j) / N_par) · (1 / 2π) ∫ i²_sw(θ) dθ',
          steps: [
            {
              label: isDiode ? '器件压降与内阻' : '电-热耦合热态导通电阻',
              expr: isDiode
                ? `V_F = ${params.diodeVf_V} V, R_d,eff = ${(grp.rdsHot_mOhm / grp.nParallel).toFixed(2)} mΩ`
                : `T_j = ${grp.tj_C.toFixed(1)} °C → 单颗 R_ds(hot) = ${grp.rdsHot_mOhm.toFixed(2)} mΩ, 并联等效 = ${(grp.rdsHot_mOhm / grp.nParallel).toFixed(2)} mΩ`,
            },
            {
              label: '全工频周期分段线性精确积分',
              expr: `单管位有效电流 I_rms = ${grp.iRmsPerPos_A.toFixed(2)} A → 整机导通损耗 = ${fmt(grp.cond_W)} W（单颗 ${fmt(grp.cond_W / nDev)} W）`,
            },
          ],
          note: isDiode
            ? 'INPC 钳位二极管在零电平 O 期间承载全额相电流，存在固定压降 V_F·|i| 损耗。'
            : '采用全周期 [0, 2π] PD-PWM 分段线性精确电流积分，完整计入高频三角纹波电流有效值贡献。',
        }}
      />

      {!isDiode ? (
        <>
          <LossRow
            name="开通与关断交叠开关损耗 P_sw"
            sub={`换流电压 V_sw = V_dc/2 = ${grp.vSw_V.toFixed(0)} V · f_sw = ${params.fSw_kHz} kHz`}
            color="#0284c7"
            perUnit_W={(grp.swOn_W + grp.swOff_W) / nDev}
            total_W={grp.swOn_W + grp.swOff_W}
            sharePct={pct(grp.swOn_W + grp.swOff_W)}
            detail={{
              formula:
                'P_sw = N_ph · ½ · (V_dc/2) · f_sw · (⟨I_on(θ)⟩ · t_r + ⟨I_off(θ)⟩ · t_f)',
              steps: [
                {
                  label: '三电平半母线换流步进电压',
                  expr: `V_sw = V_dc / 2 = ${params.vDc_V} / 2 = ${grp.vSw_V.toFixed(0)} V`,
                },
                {
                  label: '开通 / 关断损耗拆分',
                  expr: `P_on = ${fmt(grp.swOn_W)} W, P_off = ${fmt(grp.swOff_W)} W → 合计 = ${fmt(grp.swOn_W + grp.swOff_W)} W`,
                },
              ],
              note: '逆变象限下主要由外管 Q1/Q4 承担硬开关；双向整流或无功回馈象限下硬开关转移至中点/内管/有源钳位管。',
            }}
          />

          <LossRow
            name="结电容 Coss 与反向恢复 Q_rr"
            sub={`Coss ${fmt(grp.coss_W)} W + Q_rr ${fmt(grp.qrr_W)} W`}
            color="#f97316"
            perUnit_W={(grp.coss_W + grp.qrr_W) / nDev}
            total_W={grp.coss_W + grp.qrr_W}
            sharePct={pct(grp.coss_W + grp.qrr_W)}
            detail={{
              formula:
                'P_coss+rr = N_ph · [½ (C_oss,on + C_oss,comp) · V_sw² + Q_rr,comp · V_sw] · f_sw · γ_hard',
              steps: [
                {
                  label: '输出电容充放电能量损耗',
                  expr: `P_coss = ${fmt(grp.coss_W)} W（V_sw = ${grp.vSw_V.toFixed(0)} V）`,
                },
                {
                  label: '换流对管体二极管 / 钳位管反向恢复',
                  expr: `P_rr = ${fmt(grp.qrr_W)} W → 合计 = ${fmt(grp.coss_W + grp.qrr_W)} W`,
                },
              ],
              note: '三电平将换流电压减半至 V_dc/2，使 C_oss 损耗相比两电平下降至 1/4，反向恢复损耗下降至 1/2。',
            }}
          />

          <LossRow
            name="死区体二极管导通损耗 P_dt"
            sub={`死区时间 t_dead = ${params.tDead_ns} ns`}
            color="#fbbf24"
            perUnit_W={grp.deadTime_W / nDev}
            total_W={grp.deadTime_W}
            sharePct={pct(grp.deadTime_W)}
            detail={{
              formula: 'P_dt = N_ph · V_sd · 2 · t_dead · f_sw · ⟨|i_freewheel(θ)|⟩',
              steps: [
                {
                  label: '死区占空比占比',
                  expr: `2 · t_dead · f_sw = 2 × ${params.tDead_ns} ns × ${params.fSw_kHz} kHz = ${(2 * params.tDead_ns * 1e-9 * params.fSw_kHz * 1e3 * 100).toFixed(2)}%`,
                },
                {
                  label: '死区体二极管压降损耗',
                  expr: `整机 P_dt = ${fmt(grp.deadTime_W)} W（单颗 ${fmt(grp.deadTime_W / nDev)} W）`,
                },
              ],
              note: 'SiC MOSFET 体二极管压降 V_sd 较高（3~4V），适当缩短死区时间可显著降低死区损耗。',
            }}
          />

          <LossRow
            name="栅极驱动损耗 P_gate（不计入管芯结温）"
            sub={`f_sw = ${params.fSw_kHz} kHz`}
            color="#38bdf8"
            perUnit_W={grp.gate_W / nDev}
            total_W={grp.gate_W}
            sharePct={pct(grp.gate_W)}
            detail={{
              formula: 'P_gate = N_ph · Q_g · N_par · V_gs · f_eff',
              steps: [
                {
                  label: '整机栅极驱动功耗',
                  expr: `P_gate = ${fmt(grp.gate_W)} W（单颗平均 ${fmt(grp.gate_W / nDev)} W）`,
                },
              ],
              note: '栅极驱动能量主要耗散于外部驱动电阻与驱动芯片，不计入 MOSFET 管芯温升，但计入整机系统总损耗。',
            }}
          />
        </>
      ) : null}
    </GroupCard>
  );
}

export function NpcDetailedLossBreakdown({
  params,
  result,
}: NpcDetailedLossBreakdownProps) {
  if (!result.valid) return null;

  const { losses, thermal, magnetics, busRipple, phaseCount } = result;
  const totalLoss = losses.totalLoss_W;
  const pct = (w: number) => (totalLoss > 0 ? (w / totalLoss) * 100 : 0);

  return (
    <CollapsibleSection
      title={
        <>
          <CircuitBoard className="h-4 w-4 text-cyan-500" />
          <span>MOSFET、滤波电感与母线电容详细损耗拆解</span>
        </>
      }
      subtitle="悬停任意损耗项即可点击「展开计算过程」查看物理公式与代入数值 · 所有器件均已完成电-热耦合迭代收敛"
      defaultOpen={true}
    >
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {renderMosfetGroupCard(
          losses.outer,
          totalLoss,
          params,
          phaseCount,
          false,
          'text-cyan-500',
        )}
        {renderMosfetGroupCard(
          losses.inner,
          totalLoss,
          params,
          phaseCount,
          false,
          'text-emerald-500',
        )}
        {losses.clamp
          ? renderMosfetGroupCard(
              losses.clamp,
              totalLoss,
              params,
              phaseCount,
              params.npcVariant === 'inpc',
              'text-amber-500',
            )
          : null}

        {/* Filter Inductor Lf Card */}
        <GroupCard
          icon={<Magnet className="h-3.5 w-3.5 text-violet-500" />}
          title={`交流滤波电感 L_f（${phaseCount} 颗 · ${params.lf_uH} µH/相）`}
          badges={[
            `温升至 ${thermal.tInductor_C.toFixed(1)}°C`,
            `DCR(hot) ${thermal.dcrHot_mOhm.toFixed(1)}mΩ`,
            `Fr ${magnetics.racOverRdc.toFixed(2)}×`,
            `B_pk ${magnetics.bpk_mT.toFixed(0)}/${magnetics.bsat_mT.toFixed(0)}mT`,
          ]}
          total_W={losses.lfTotal_W}
          totalLoss_W={totalLoss}
          col1Label="单相 (W)"
          col2Label="整机 (W)"
        >
          <LossRow
            name="基波工频绕组铜损 P_cu,LF"
            sub={`I_ph,rms = ${result.iPhaseRms_A.toFixed(2)} A · 热态 DCR = ${thermal.dcrHot_mOhm.toFixed(1)} mΩ`}
            color="#a78bfa"
            perUnit_W={losses.lfCopperDc_W / phaseCount}
            total_W={losses.lfCopperDc_W}
            sharePct={pct(losses.lfCopperDc_W)}
            detail={{
              formula: 'P_cu,LF = N_ph · I_ph,rms² · DCR(T_L)',
              steps: [
                {
                  label: '铜导线热态直流电阻',
                  expr: `DCR(${thermal.tInductor_C.toFixed(1)}°C) = ${params.lfDcr25_mOhm} mΩ × [1 + 0.00393×(${thermal.tInductor_C.toFixed(1)}−25)] = ${thermal.dcrHot_mOhm.toFixed(2)} mΩ`,
                },
                {
                  label: `${phaseCount} 相工频基波铜损`,
                  expr: `${phaseCount} × (${result.iPhaseRms_A.toFixed(2)} A)² × ${thermal.dcrHot_mOhm.toFixed(2)} mΩ = ${fmt(losses.lfCopperDc_W)} W`,
                },
              ],
            }}
          />
          <LossRow
            name="高频纹波趋肤铜损 P_cu,HF"
            sub={`I_HF,rms = ${magnetics.iLHfRms_A.toFixed(2)} A · F_r = ${magnetics.racOverRdc.toFixed(2)}×`}
            color="#c084fc"
            perUnit_W={losses.lfCopperAc_W / phaseCount}
            total_W={losses.lfCopperAc_W}
            sharePct={pct(losses.lfCopperAc_W)}
            detail={{
              formula: 'P_cu,HF = N_ph · I_L,HF,rms² · DCR(T_L) · F_r(d, δ)',
              steps: [
                {
                  label: '导线股径趋肤效应系数',
                  expr: `d = ${params.lfWireDia_mm} mm @ f_sw = ${params.fSw_kHz} kHz → F_r = R_ac / R_dc = ${magnetics.racOverRdc.toFixed(3)}×`,
                },
                {
                  label: `${phaseCount} 相高频纹波铜损`,
                  expr: `${phaseCount} × (${magnetics.iLHfRms_A.toFixed(2)} A)² × ${thermal.dcrHot_mOhm.toFixed(2)} mΩ × ${magnetics.racOverRdc.toFixed(2)} = ${fmt(losses.lfCopperAc_W)} W`,
                },
              ],
              note: '三电平逆变器使滤波电感纹波电压减半，高频纹波电流有效值 I_L,HF,rms 相比两电平大幅降低。',
            }}
          />
          <LossRow
            name="磁芯 Steinmetz 铁损 P_core"
            sub={
              params.lfLossMode === 'catalog'
                ? `${params.lfCoreCatalogId || '自定义磁芯'} · ${params.lfMaterialId} · ΔB_max = ${magnetics.bacMax_mT.toFixed(1)} mT`
                : `手动单相铁损 ${params.lfCoreLossManual_W} W × ${phaseCount}`
            }
            color="#fb7185"
            perUnit_W={losses.lfCore_W / phaseCount}
            total_W={losses.lfCore_W}
            sharePct={pct(losses.lfCore_W)}
            detail={{
              formula:
                params.lfLossMode === 'catalog'
                  ? 'P_core = N_ph · V_e · (1 / 2π) ∫ k(T_L) · f_sw^α · [ΔB(θ)]^β dθ'
                  : 'P_core = N_ph · P_core,manual',
              steps: [
                {
                  label: '磁通摆幅与饱和校核',
                  expr: `ΔB_max = ${magnetics.bacMax_mT.toFixed(1)} mT, B_pk = ${magnetics.bpk_mT.toFixed(0)} mT (饱和比 ${(magnetics.saturationRatio * 100).toFixed(1)}% / B_sat = ${magnetics.bsat_mT.toFixed(0)} mT)`,
                },
                {
                  label: '工频全周期铁损积分',
                  expr: `单相 ${fmt(losses.lfCore_W / phaseCount)} W × ${phaseCount} 相 = ${fmt(losses.lfCore_W)} W`,
                },
              ],
            }}
          />
        </GroupCard>

        {/* Capacitors (DC-link split bank + AC filter) Card */}
        <GroupCard
          icon={<Layers className="h-3.5 w-3.5 text-emerald-500" />}
          title="母线分裂电容 C_dc± 与交流滤波电容 C_f"
          badges={[
            `I_Cdc,rms ${busRipple.iCdcPosRms_A.toFixed(1)} A`,
            `I_NP,rms ${busRipple.iNpRms_A.toFixed(1)} A`,
            `ΔV_NP ${busRipple.deltaVnpPp_V.toFixed(1)} Vpp`,
          ]}
          total_W={losses.capacitorTotal_W}
          totalLoss_W={totalLoss}
          col1Label="单组 (W)"
          col2Label="整机 (W)"
        >
          <LossRow
            name="分裂直流母线电容 C_dc+ / C_dc- ESR 损耗"
            sub={`2 × ${params.cDcHalf_uF} µF · ESR ${params.cDcEsr_mOhm} mΩ · I_rms = ${busRipple.iCdcPosRms_A.toFixed(2)} A`}
            color="#10b981"
            perUnit_W={losses.cDcEsr_W / 2}
            total_W={losses.cDcEsr_W}
            sharePct={pct(losses.cDcEsr_W)}
            detail={{
              formula: 'P_Cdc = (I²_Cdc+,rms + I²_Cdc-,rms) · ESR_Cdc',
              steps: [
                {
                  label: '精确 PD-PWM 母线电容纹波电流分解',
                  expr: `I_Cdc+,rms = ${busRipple.iCdcPosRms_A.toFixed(2)} A（高频 ${busRipple.iCdcPosHfRms_A.toFixed(2)} A · 低频 ${busRipple.iCdcPosLfRms_A.toFixed(2)} A）`,
                },
                {
                  label: '上下半母线电容 ESR 损耗',
                  expr: `(${busRipple.iCdcPosRms_A.toFixed(2)}² + ${busRipple.iCdcNegRms_A.toFixed(2)}²) × ${params.cDcEsr_mOhm} mΩ = ${fmt(losses.cDcEsr_W)} W`,
                },
              ],
              note: '母线纹波电流基于多相 PD-PWM 精确开关状态叠加计算，同时包含中点三次谐波低频纹波与开关频率高频脉动。',
            }}
          />
          <LossRow
            name="交流滤波电容 C_f ESR 损耗"
            sub={`${phaseCount} × ${params.cf_uF} µF · ESR ${params.cfEsr_mOhm} mΩ`}
            color="#94a3b8"
            perUnit_W={losses.cfEsr_W / phaseCount}
            total_W={losses.cfEsr_W}
            sharePct={pct(losses.cfEsr_W)}
            detail={{
              formula: 'P_Cf = N_ph · (I²_Cf,fund + I²_L,HF,rms) · ESR_Cf',
              steps: [
                {
                  label: '滤波电容总 ESR 损耗',
                  expr: `单相 ${fmt(losses.cfEsr_W / phaseCount)} W × ${phaseCount} 相 = ${fmt(losses.cfEsr_W)} W`,
                },
              ],
            }}
          />
        </GroupCard>
      </div>
    </CollapsibleSection>
  );
}
