import { useEffect, useRef, useState } from 'react';
import {
  ChevronUp,
  CircuitBoard,
  Magnet,
  Sigma,
  Timer,
  Zap,
} from 'lucide-react';
import { CollapsibleSection } from '../../components/Dashboard/CollapsibleSection';
import type { CalcDetail } from '../../components/Dashboard/lossCalcDetails';
import type { CycloconverterDabParams, CycloconverterResult } from './engine';

interface CycloconverterDetailedLossBreakdownProps {
  params: CycloconverterDabParams;
  result: CycloconverterResult;
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const a = Math.abs(n);
  if (a === 0) return '0';
  if (a >= 100) return n.toFixed(1);
  if (a >= 10) return n.toFixed(2);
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
            {fmt(v)}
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
            {fmt(total_W)} W
          </div>
          <div className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
            占 {share.toFixed(1)}%
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

export function CycloconverterDetailedLossBreakdown({
  params,
  result,
}: CycloconverterDetailedLossBreakdownProps) {
  if (!result.valid) return null;

  const { losses, stress, thermal } = result;
  const totalLoss_W = losses.totalLoss_W;
  const share = (w: number) => (totalLoss_W > 0 ? (w / totalLoss_W) * 100 : 0);

  const nParPri = Math.max(1, Math.round(params.nParallelPri ?? 1));
  const nParSec = Math.max(1, Math.round(params.nParallelSec ?? 1));
  const priFetCount = 4 * nParPri;
  const secFetCount = 8 * nParSec;

  const rdsPriHot_mOhm = thermal.rdsOnPriHot_mOhm;
  const rdsSecHot_mOhm = thermal.rdsOnSecHot_mOhm;
  const rdsPriEff_mOhm = rdsPriHot_mOhm / nParPri;
  const rdsSecEff_mOhm = rdsSecHot_mOhm / nParSec;
  const alphaPriPct = params.alphaPri_pctPerC ?? 0.35;
  const alphaSecPct = params.alphaSec_pctPerC ?? 0.35;
  const tRefLabel = thermal.model === 'ambient' ? 'T_a' : 'T_sink';
  const rthLabel = thermal.model === 'ambient' ? 'R_thJA' : 'R_thJC+R_thCS';
  const cossPriEff_pF = params.cossPri_pF * nParPri;
  const cossSecEff_pF = params.cossSec_pF * nParSec;
  const fSw_kHz = params.fSw_kHz;
  const alphaPri = params.alphaPri_deg ?? 0;
  const alphaSec = params.alphaSec_deg ?? 0;

  interface LossRowItem {
    key: string;
    name: string;
    sub?: string;
    color: string;
    total: number;
    detail: CalcDetail;
    isSummary?: boolean;
  }

  const priGatePerFet_W = losses.priGate_W / priFetCount;
  const priTotalPerFet_W = losses.priTotal_W / priFetCount;
  const secGatePerFet_W = losses.secGate_W / secFetCount;
  const secTotalPerFet_W = losses.secTotal_W / secFetCount;

  const priRows: LossRowItem[] = [
    {
      key: 'pri-total',
      name: '单管总损耗',
      sub: `结温热耗散 ${fmt(thermal.priDieLossPerFet_W)} W + 栅极驱动 ${fmt(priGatePerFet_W)} W`,
      color: '#10b981',
      total: losses.priTotal_W,
      isSummary: true,
      detail: {
        formula:
          'P_dev,p = (P_cond,p + P_off,p + P_on,hard,p + P_gate,p) / (4 × N_par,p)',
        steps: [
          {
            label: '单管芯片热耗散（计入结温 T_j,p）',
            expr: `P_die,p = ${fmt(losses.priConduction_W / priFetCount)} + ${fmt(losses.priTurnOff_W / priFetCount)} + ${fmt(losses.priHardOn_W / priFetCount)} = ${fmt(thermal.priDieLossPerFet_W)} W`,
          },
          {
            label: '单管总损耗（含栅极驱动损耗）',
            expr: `P_dev,p = ${fmt(thermal.priDieLossPerFet_W)} W + ${fmt(priGatePerFet_W)} W = ${fmt(priTotalPerFet_W)} W`,
          },
          {
            label: `乘以原边总管数 (${priFetCount} 颗)`,
            expr: `P_合计,p = ${fmt(priTotalPerFet_W)} W × ${priFetCount} = ${fmt(losses.priTotal_W)} W`,
          },
        ],
        note: '芯片热耗散 P_die,p 决定原边 MOSFET 结温温升；栅极驱动损耗 P_gate,p 主要耗散于驱动器与外部栅极电阻，不计入结温，但计入单管与系统总损耗。',
      },
    },
    {
      key: 'pri-cond',
      name: '导通损耗',
      sub: `I_p,rms ${fmt(stress.iPriRmsTotal_A)} A · 热态 R_ds(T_j=${thermal.tjPri_C.toFixed(1)}°C) ${fmt(rdsPriEff_mOhm)} mΩ`,
      color: '#22d3ee',
      total: losses.priConduction_W,
      detail: {
        formula: 'P_cond,p = 2 × I_p,rms² × [ R_ds(on),25°C × (1 + α_p·(T_j,p − 25)) / N_par,p ]',
        steps: [
          {
            label: `热态导通电阻修正 (T_j,p = ${thermal.tjPri_C.toFixed(1)} °C, α_p = ${alphaPriPct} %/°C)`,
            expr: `R_ds(on),p(T_j) = ${fmt(params.rdsOnPri_mOhm)} mΩ × [1 + ${alphaPriPct}%/°C × (${thermal.tjPri_C.toFixed(1)} − 25)] = ${fmt(rdsPriHot_mOhm)} mΩ (×${thermal.priTempFactor.toFixed(3)})`,
          },
          {
            label: '等效单开关位导通电阻',
            expr: `R_eff,p = ${fmt(rdsPriHot_mOhm)} mΩ / ${nParPri} = ${fmt(rdsPriEff_mOhm)} mΩ`,
          },
          {
            label: '任意时刻全桥两管串联导通',
            expr: `P_cond,p = 2 × (${fmt(stress.iPriRmsTotal_A)} A)² × ${fmt(rdsPriEff_mOhm)} mΩ = ${fmt(losses.priConduction_W)} W（单颗 ${fmt(losses.priConduction_W / priFetCount)} W）`,
          },
          {
            label: `电热耦合稳态结温 (${tRefLabel} = ${thermal.tRef_C}°C, ${rthLabel} = ${fmt(thermal.rthEffPri_CPerW)} °C/W)`,
            expr: `P_die,p = (${fmt(losses.priConduction_W)} + ${fmt(losses.priSwitching_W)}) / ${priFetCount} = ${fmt(thermal.priDieLossPerFet_W)} W → T_j,p = ${thermal.tRef_C} + ${fmt(thermal.priDieLossPerFet_W)} × ${fmt(thermal.rthEffPri_CPerW)} = ${thermal.tjPri_C.toFixed(1)} °C`,
          },
        ],
        note: '原边全桥 4 个开关位（每桥臂 2 位），任意时刻 2 个开关位串联导通，流过原边总电流 i_p = n·i_Lr + i_Lm；R_ds(on) 随结温升高按温度系数 α_p 电热耦合迭代修正（栅极驱动损耗主要耗散于驱动电阻，不计入芯片结温）。',
      } satisfies CalcDetail,
    },
    {
      key: 'pri-turnoff',
      name: '关断交叠损耗',
      sub: `V_dc ${fmt(params.vDc_V)} V · t_sw,p ${fmt(params.tSwPri_ns)} ns · f_s ${fmt(fSw_kHz)} kHz`,
      color: '#0284c7',
      total: losses.priTurnOff_W,
      detail: {
        formula: 'P_off,p = (1/N) Σ [ 2 × (1/6) × V_dc × (|i_p,lead| + |i_p,lag|) × t_sw,p × f_s ]',
        steps: [
          {
            label: '工频半周期 180 点准稳态积分',
            expr: `对超前臂 (τ = +α_p/2) 与滞后臂 (τ = -α_p/2) 各自关断电流加权平均，α_p = ${alphaPri.toFixed(1)}°`,
          },
          {
            label: '原边 4 开关位总关断损耗',
            expr: `P_off,p = ${fmt(losses.priTurnOff_W)} W（单颗平均 ${fmt(losses.priTurnOff_W / priFetCount)} W）`,
          },
        ],
        note: '采用线性 V-I 关断交叠模型（1/6 系数对应感性关断软化缓冲），并联均流后总交叠损耗与单管数无关。',
      } satisfies CalcDetail,
    },
    {
      key: 'pri-hardon',
      name: '硬开通损耗 (含 C_oss)',
      sub: `原边 ZVS 覆盖 ${result.priZvsCoverage_pct.toFixed(1)}% · 等效 C_oss ${fmt(cossPriEff_pF)} pF`,
      color: '#f97316',
      total: losses.priHardOn_W,
      detail: {
        formula: 'P_on,hard = (1/N) Σ [ 2 × (0.5·V_dc·|i_p|·t_sw,p + 0.5·C_oss,eff·V_dc²) × f_s ] (仅非 ZVS 切片)',
        steps: [
          {
            label: '等效单开关位输出电容',
            expr: `C_oss,eff,p = ${fmt(params.cossPri_pF)} pF × ${nParPri} = ${fmt(cossPriEff_pF)} pF`,
          },
          {
            label: 'ZVS 充放电判据',
            expr: `要求开通电流 i_p ≤ -max(0.05 A, 2·C_oss,eff,p·V_dc / t_d)，当前全桥 ZVS 覆盖率 ${result.priZvsCoverage_pct.toFixed(1)}%`,
          },
          {
            label: '非 ZVS 区间硬开通总损耗',
            expr: `P_on,hard = ${fmt(losses.priHardOn_W)} W（单颗平均 ${fmt(losses.priHardOn_W / priFetCount)} W）`,
          },
        ],
        note: '当超前臂与滞后臂均满足 ZVS 充放电条件时，硬开通损耗为 0 W；增加并联数会增大等效 C_oss，略微提高 ZVS 电流门槛。',
      } satisfies CalcDetail,
    },
    {
      key: 'pri-gate',
      name: '栅极驱动损耗',
      sub: `${priFetCount} 颗 · Q_g ${fmt(params.qgPri_nC)} nC · V_gs ${fmt(params.vgsPri_V)} V`,
      color: '#38bdf8',
      total: losses.priGate_W,
      detail: {
        formula: 'P_gate,p = (4 × N_par,p) × Q_g,p × V_gs,p × f_s',
        steps: [
          {
            label: '单颗驱动损耗',
            expr: `P_gate,single = ${fmt(params.qgPri_nC)} nC × ${fmt(params.vgsPri_V)} V × ${fmt(fSw_kHz)} kHz = ${fmt(losses.priGate_W / priFetCount)} W`,
          },
          {
            label: `乘以原边总管数 (${priFetCount} 颗)`,
            expr: `P_gate,p = ${priFetCount} × ${fmt(losses.priGate_W / priFetCount)} W = ${fmt(losses.priGate_W)} W`,
          },
        ],
        note: '由驱动芯片电源提供，随并联管数 N_par,p 线性增加。',
      } satisfies CalcDetail,
    },
  ];

  const secRows: LossRowItem[] = [
    {
      key: 'sec-total',
      name: '单管总损耗',
      sub: `结温热耗散 ${fmt(thermal.secDieLossPerFet_W)} W + 栅极驱动 ${fmt(secGatePerFet_W)} W`,
      color: '#10b981',
      total: losses.secTotal_W,
      isSummary: true,
      detail: {
        formula:
          'P_dev,s = (P_cond,s + P_dt,s + P_off,s + P_on,hard,s + P_gate,s) / (8 × N_par,s)',
        steps: [
          {
            label: '单管芯片热耗散（计入结温 T_j,s）',
            expr: `P_die,s = ${fmt(losses.secConduction_W / secFetCount)} + ${fmt(losses.secDeadTime_W / secFetCount)} + ${fmt(losses.secTurnOff_W / secFetCount)} + ${fmt(losses.secHardOn_W / secFetCount)} = ${fmt(thermal.secDieLossPerFet_W)} W`,
          },
          {
            label: '单管总损耗（含栅极驱动损耗）',
            expr: `P_dev,s = ${fmt(thermal.secDieLossPerFet_W)} W + ${fmt(secGatePerFet_W)} W = ${fmt(secTotalPerFet_W)} W`,
          },
          {
            label: `乘以副边总管数 (${secFetCount} 颗)`,
            expr: `P_合计,s = ${fmt(secTotalPerFet_W)} W × ${secFetCount} = ${fmt(losses.secTotal_W)} W`,
          },
        ],
        note: '芯片热耗散 P_die,s 决定副边 MOSFET 结温温升；栅极驱动损耗 P_gate,s 主要耗散于驱动器与外部栅极电阻，不计入结温，但计入单管与系统总损耗。',
      },
    },
    {
      key: 'sec-cond',
      name: '双向串联导通损耗',
      sub: `I_Lr,rms ${fmt(stress.iLrRmsTotal_A)} A · 热态 2×R_ds(T_j=${thermal.tjSec_C.toFixed(1)}°C)/N_par = ${fmt(2 * rdsSecEff_mOhm)} mΩ/臂`,
      color: '#34d399',
      total: losses.secConduction_W,
      detail: {
        formula: 'P_cond,s = 4 × I_Lr,rms² × [ R_ds(on),25°C × (1 + α_s·(T_j,s − 25)) / N_par,s ]',
        steps: [
          {
            label: `热态导通电阻修正 (T_j,s = ${thermal.tjSec_C.toFixed(1)} °C, α_s = ${alphaSecPct} %/°C)`,
            expr: `R_ds(on),s(T_j) = ${fmt(params.rdsOnSec_mOhm)} mΩ × [1 + ${alphaSecPct}%/°C × (${thermal.tjSec_C.toFixed(1)} − 25)] = ${fmt(rdsSecHot_mOhm)} mΩ (×${thermal.secTempFactor.toFixed(3)})`,
          },
          {
            label: '单开关位等效导通电阻',
            expr: `R_eff,s = ${fmt(rdsSecHot_mOhm)} mΩ / ${nParSec} = ${fmt(rdsSecEff_mOhm)} mΩ（每双向桥臂串联 2 组 = ${fmt(2 * rdsSecEff_mOhm)} mΩ）`,
          },
          {
            label: '副边对顶全桥总导通损耗',
            expr: `P_cond,s = 4 × (${fmt(stress.iLrRmsTotal_A)} A)² × ${fmt(rdsSecEff_mOhm)} mΩ = ${fmt(losses.secConduction_W)} W（单颗 ${fmt(losses.secConduction_W / secFetCount)} W）`,
          },
          {
            label: `电热耦合稳态结温 (${tRefLabel} = ${thermal.tRef_C}°C, ${rthLabel} = ${fmt(thermal.rthEffSec_CPerW)} °C/W)`,
            expr: `P_die,s = (${fmt(losses.secConduction_W)} + ${fmt(losses.secDeadTime_W)} + ${fmt(losses.secSwitching_W)}) / ${secFetCount} = ${fmt(thermal.secDieLossPerFet_W)} W → T_j,s = ${thermal.tRef_C} + ${fmt(thermal.secDieLossPerFet_W)} × ${fmt(thermal.rthEffSec_CPerW)} = ${thermal.tjSec_C.toFixed(1)} °C`,
          },
        ],
        note: '副边采用共源极对顶双向全桥（8 个开关位），任意时刻电流流经 2 个双向桥臂共 4 级开关串联路径；R_ds(on) 按温度系数 α_s 电热耦合迭代修正。',
      } satisfies CalcDetail,
    },
    {
      key: 'sec-dt',
      name: '死区体二极管损耗',
      sub: `V_f ${fmt(params.vfSec_V)} V · t_d ${fmt(params.tDead_ns)} ns · f_s ${fmt(fSw_kHz)} kHz`,
      color: '#fbbf24',
      total: losses.secDeadTime_W,
      detail: {
        formula: 'P_dt,s = (1/N) Σ [ 2 × V_f × (|i_s,lead| + |i_s,lag|) × t_d × f_s ]',
        steps: [
          {
            label: '换流死区压降积分',
            expr: `每周期超前/滞后桥臂换流期间由体二极管续流，V_f = ${fmt(params.vfSec_V)} V，t_d = ${fmt(params.tDead_ns)} ns`,
          },
          {
            label: '全周期平均死区损耗',
            expr: `P_dt,s = ${fmt(losses.secDeadTime_W)} W（单颗平均 ${fmt(losses.secDeadTime_W / secFetCount)} W）`,
          },
        ],
        note: 'SiC MOSFET 体二极管压降 V_f 较高（3~4.5 V），合理缩短死区时间 t_d 可显著降低此项损耗。',
      } satisfies CalcDetail,
    },
    {
      key: 'sec-turnoff',
      name: '关断交叠损耗',
      sub: `V_g,pk ${fmt(stress.vGridPeak_V)} V · t_sw,s ${fmt(params.tSwSec_ns)} ns · α_s ${alphaSec.toFixed(1)}°`,
      color: '#10b981',
      total: losses.secTurnOff_W,
      detail: {
        formula: 'P_off,s = (1/N) Σ [ 2 × (1/6) × v_g(θ) × (|i_s,lead| + |i_s,lag|) × t_sw,s × f_s ]',
        steps: [
          {
            label: '工频半周期瞬时电压加权积分',
            expr: `在每个工频切片按瞬时电网电压 v_g(θ) 与超前/滞后臂关断电流计算关断损耗，α_s = ${alphaSec.toFixed(1)}°`,
          },
          {
            label: '副边总关断损耗',
            expr: `P_off,s = ${fmt(losses.secTurnOff_W)} W（单颗平均 ${fmt(losses.secTurnOff_W / secFetCount)} W）`,
          },
        ],
      } satisfies CalcDetail,
    },
    {
      key: 'sec-hardon',
      name: '硬开通损耗 (含 C_oss)',
      sub: `副边 ZVS 覆盖 ${result.secZvsCoverage_pct.toFixed(1)}% · 等效 C_oss ${fmt(cossSecEff_pF)} pF`,
      color: '#fb7185',
      total: losses.secHardOn_W,
      detail: {
        formula: 'P_on,hard,s = (1/N) Σ [ 2 × (0.5·v_g(θ)·|i_s|·t_sw,s + 0.5·C_oss,eff,s·v_g(θ)²) × f_s ]',
        steps: [
          {
            label: '等效单开关位输出电容',
            expr: `C_oss,eff,s = ${fmt(params.cossSec_pF)} pF × ${nParSec} = ${fmt(cossSecEff_pF)} pF`,
          },
          {
            label: '副边 ZVS 覆盖率',
            expr: `全桥 ZVS 覆盖率 ${result.secZvsCoverage_pct.toFixed(1)}%，仅在非 ZVS 切片计入硬开通与 C_oss 耗散`,
          },
          {
            label: '副边非 ZVS 硬开通总损耗',
            expr: `P_on,hard,s = ${fmt(losses.secHardOn_W)} W（单颗平均 ${fmt(losses.secHardOn_W / secFetCount)} W）`,
          },
        ],
      } satisfies CalcDetail,
    },
    {
      key: 'sec-gate',
      name: '栅极驱动损耗',
      sub: `${secFetCount} 颗 · Q_g ${fmt(params.qgSec_nC)} nC · V_gs ${fmt(params.vgsSec_V)} V`,
      color: '#0ea5e9',
      total: losses.secGate_W,
      detail: {
        formula: 'P_gate,s = (8 × N_par,s) × Q_g,s × V_gs,s × f_s',
        steps: [
          {
            label: '单颗驱动损耗',
            expr: `P_gate,single = ${fmt(params.qgSec_nC)} nC × ${fmt(params.vgsSec_V)} V × ${fmt(fSw_kHz)} kHz = ${fmt(losses.secGate_W / secFetCount)} W`,
          },
          {
            label: `乘以副边总管数 (${secFetCount} 颗)`,
            expr: `P_gate,s = ${secFetCount} × ${fmt(losses.secGate_W / secFetCount)} W = ${fmt(losses.secGate_W)} W`,
          },
        ],
      } satisfies CalcDetail,
    },
  ];

  const magRows = [
    {
      key: 'tank-esr',
      name: '谐振腔 / 绕组 ESR 铜损',
      sub: `I_Lr,rms ${fmt(stress.iLrRmsTotal_A)} A · R_tank ${fmt(params.tankEsr_mOhm)} mΩ`,
      color: '#a78bfa',
      total: losses.tankEsr_W,
      detail: {
        formula: 'P_ESR = I_Lr,rms² × R_tank',
        steps: [
          {
            label: '代入全周期谐振腔有效值电流与等效串联电阻',
            expr: `P_ESR = (${fmt(stress.iLrRmsTotal_A)} A)² × ${fmt(params.tankEsr_mOhm)} mΩ = ${fmt(losses.tankEsr_W)} W`,
          },
        ],
        note: 'R_tank 包含谐振电感 L_r 绕组交流电阻、高频变压器原副边折算绕组电阻与谐振电容 C_r ESR。',
      } satisfies CalcDetail,
    },
    {
      key: 'mag-core',
      name: '磁性元件铁损 (变压器 + 谐振电感)',
      sub: `手动设定铁损 P_core = ${fmt(params.magCoreLoss_W)} W`,
      color: '#e11d48',
      total: losses.magCore_W,
      detail: {
        formula: 'P_core = P_core,T_hf + P_core,L_r (用户设定值)',
        steps: [
          {
            label: '直接采用侧边栏设定值',
            expr: `P_core = ${fmt(losses.magCore_W)} W（占总损耗 ${share(losses.magCore_W).toFixed(1)}%）`,
          },
        ],
        note: '可在左侧「谐振腔与磁性元件损耗」面板中根据磁芯材质与磁通摆幅（Steinmetz 估算）调整 P_core。',
      } satisfies CalcDetail,
    },
  ];

  return (
    <CollapsibleSection
      title={
        <>
          <CircuitBoard className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          详细损耗分解
        </>
      }
      subtitle={
        <span className="inline-flex items-center gap-1">
          <Timer className="h-3 w-3" />
          鼠标悬停损耗项 0.2 秒，点击「展开计算过程」查看公式与逐步代入
        </span>
      }
      actions={
        <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
          Σ 总损耗 {fmt(totalLoss_W)} W
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {/* 1. Primary Full Bridge */}
        <GroupCard
          icon={
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-cyan-500/15">
              <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            </span>
          }
          title="原边 DC 全桥 MOSFET (Q1~Q4)"
          badges={[
            `4×${nParPri}=${priFetCount} 颗`,
            `T_j ${thermal.tjPri_C.toFixed(1)}°C`,
            `R_ds(T_j) ${fmt(rdsPriEff_mOhm)} mΩ`,
            `I_p,rms ${fmt(stress.iPriRmsTotal_A)} A`,
            `ZVS ${result.priZvsCoverage_pct.toFixed(1)}%`,
            ...(alphaPri > 0 ? [`α_p ${alphaPri.toFixed(1)}°`] : []),
          ]}
          total_W={losses.priTotal_W}
          totalLoss_W={totalLoss_W}
        >
          <ColumnHeader labels={['单管 (W)', '合计 (W)']} />
          <div className="mt-1 space-y-0.5">
            {priRows.map((row) => (
              <LossRow
                key={row.key}
                name={row.name}
                sub={row.sub}
                color={row.color}
                values={[row.total / priFetCount, row.total]}
                sharePct={share(row.total)}
                detail={row.detail}
                isSummary={row.isSummary}
              />
            ))}
          </div>
        </GroupCard>

        {/* 2. Secondary Back-to-Back Bidirectional Full Bridge */}
        <GroupCard
          icon={
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/15">
              <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </span>
          }
          title="副边对顶双向全桥 MOSFET (S11~S14)"
          badges={[
            `8×${nParSec}=${secFetCount} 颗`,
            `T_j ${thermal.tjSec_C.toFixed(1)}°C`,
            `R_ds(T_j) ${fmt(rdsSecEff_mOhm)} mΩ`,
            `I_Lr,rms ${fmt(stress.iLrRmsTotal_A)} A`,
            `ZVS ${result.secZvsCoverage_pct.toFixed(1)}%`,
            ...(alphaSec > 0 ? [`α_s ${alphaSec.toFixed(1)}°`] : []),
          ]}
          total_W={losses.secTotal_W}
          totalLoss_W={totalLoss_W}
        >
          <ColumnHeader labels={['单管 (W)', '合计 (W)']} />
          <div className="mt-1 space-y-0.5">
            {secRows.map((row) => (
              <LossRow
                key={row.key}
                name={row.name}
                sub={row.sub}
                color={row.color}
                values={[row.total / secFetCount, row.total]}
                sharePct={share(row.total)}
                detail={row.detail}
                isSummary={row.isSummary}
              />
            ))}
          </div>
        </GroupCard>

        {/* 3. Resonant Tank & Magnetics */}
        <GroupCard
          icon={
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-rose-500/15">
              <Magnet className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            </span>
          }
          title="谐振腔与磁性元件 (L_r / C_r / T_hf)"
          badges={[
            `f_r ${result.fRes_kHz.toFixed(2)} kHz`,
            `R_tank ${fmt(params.tankEsr_mOhm)} mΩ`,
            `I_Lr,rms ${fmt(stress.iLrRmsTotal_A)} A`,
            `f_s ${fmt(fSw_kHz)} kHz`,
          ]}
          total_W={losses.magTankTotal_W}
          totalLoss_W={totalLoss_W}
          className="xl:col-span-2"
        >
          <ColumnHeader labels={['合计 (W)']} />
          <div className="mt-1 space-y-0.5">
            {magRows.map((row) => (
              <LossRow
                key={row.key}
                name={row.name}
                sub={row.sub}
                color={row.color}
                values={[row.total]}
                sharePct={share(row.total)}
                detail={row.detail}
              />
            ))}
          </div>
        </GroupCard>
      </div>
    </CollapsibleSection>
  );
}
