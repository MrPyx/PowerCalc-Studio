import type { SimulationResult } from '../../types/engine';
import { CollapsibleSection } from './CollapsibleSection';

interface StressSummaryTableProps {
  result: SimulationResult;
}

export function StressSummaryTable({ result }: StressSummaryTableProps) {
  const { stress, switches, inductor } = result;
  if (!stress.valid) return null;

  const hsStress = stress.switches.find((s) => s.id === 'hs');
  const lsStress = stress.switches.find((s) => s.id === 'ls');
  const hsLoss = switches.find((s) => s.id === 'hs');
  const lsLoss = switches.find((s) => s.id === 'ls');
  const highCap = stress.capacitors.find((c) => c.id === 'high-side');
  const lowCap = stress.capacitors.find((c) => c.id === 'low-side');
  const inLine = stress.lineResistances?.find((l) => l.portRole === 'input');
  const outLine = stress.lineResistances?.find((l) => l.portRole === 'output');

  const metrics = [
    {
      label: '占空比 D_HS / D_LS',
      value: `${(stress.dutyCycleHS * 100).toFixed(2)}% / ${(stress.dutyCycleLS * 100).toFixed(2)}%`,
    },
    {
      label: '单相电感均值 I_L,avg',
      value: `${stress.inductor.iAvg_A.toFixed(2)} A`,
    },
    {
      label: '单相电感有效值 I_L,rms',
      value: `${stress.inductor.iRms_A.toFixed(2)} A`,
    },
    {
      label: '单相峰/谷值 I_pk / I_val',
      value: `${stress.inductor.iPeak_A.toFixed(2)} / ${stress.inductor.iValley_A.toFixed(2)} A`,
    },
    {
      label: '上管单相有效值 I_HS,rms',
      value: `${(hsStress?.iRms_A ?? 0).toFixed(2)} A`,
    },
    {
      label: '下管单相有效值 I_LS,rms',
      value: `${(lsStress?.iRms_A ?? 0).toFixed(2)} A`,
    },
    {
      label: '高压侧电容纹波 I_CH,rms',
      value: `${(highCap?.iRms_A ?? 0).toFixed(2)} A`,
    },
    {
      label: '低压侧电容纹波 I_CL,rms',
      value: `${(lowCap?.iRms_A ?? 0).toFixed(2)} A`,
    },
    ...(inLine && outLine
      ? [
          {
            label: '输入线路有效值 I_Rin,rms',
            value: `${inLine.iRms_A.toFixed(2)} A`,
          },
          {
            label: '输出线路有效值 I_Rout,rms',
            value: `${outLine.iRms_A.toFixed(2)} A`,
          },
        ]
      : []),
    {
      label: '热态上管 R_ds(on)(T_j)',
      value: `${(hsLoss?.rdsOnHot_mOhm ?? 0).toFixed(2)} mΩ`,
    },
    {
      label: '热态下管 R_ds(on)(T_j)',
      value: `${(lsLoss?.rdsOnHot_mOhm ?? 0).toFixed(2)} mΩ`,
    },
    {
      label: '热态单相 DCR(T_L)',
      value: `${inductor.dcrHot_mOhm.toFixed(2)} mΩ`,
    },
    {
      label: '总输出/输入平均电流',
      value: `${stress.iOutAvg_A.toFixed(2)} A / ${stress.iInAvg_A.toFixed(2)} A`,
    },
  ];

  return (
    <CollapsibleSection
      title="电气应力与热态参数遥测明细"
      actions={
        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
          {stress.phaseCount} 相交错 · V_ds = {hsStress?.vds_V ?? 0} V
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800/90 dark:bg-slate-900/70"
          >
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {m.label}
            </div>
            <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-slate-800 dark:text-slate-100">
              {m.value}
            </div>
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}
