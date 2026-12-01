import { AlertOctagon, AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { SimulationResult } from '../../types/engine';

interface AlertBannerProps {
  result: SimulationResult;
}

export function AlertBanner({ result }: AlertBannerProps) {
  const { stress, thermal, switches } = result;
  const overVoltageSwitches = switches.filter((s) => s.vdsOverRated);

  return (
    <div className="space-y-2">
      {!stress.valid && stress.validationError ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div>
            <span className="font-bold">输入参数异常：</span>
            {stress.validationError}
          </div>
        </div>
      ) : null}

      {stress.valid && thermal.overTempRunaway175 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/60 bg-rose-500/15 px-4 py-3 text-xs text-rose-800 shadow-sm dark:text-rose-200">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 animate-pulse text-rose-500" />
          <div>
            <span className="font-bold">
              严重过温 / 热失控告警 ({thermal.maxTj_C.toFixed(1)} °C &gt; 175 °C)：
            </span>
            <span>
              {thermal.hottestSwitchLabel} 结温已超过硅/碳化硅器件极限结温，存在正反馈热失控风险！请降低热阻、增加并联管数或降低工作频率/功率。
            </span>
          </div>
        </div>
      ) : stress.valid && thermal.overTempCritical150 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-orange-500/50 bg-orange-500/15 px-4 py-2.5 text-xs text-orange-800 dark:text-orange-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
          <div>
            <span className="font-bold">
              结温超限告警 ({thermal.maxTj_C.toFixed(1)} °C &gt; 150 °C)：
            </span>
            <span>
              {thermal.hottestSwitchLabel} 温度已突破 150°C 安全红线，建议加强散热或优化选型。
            </span>
          </div>
        </div>
      ) : stress.valid && thermal.overTempWarning125 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div>
            <span className="font-bold">
              热降额警戒 ({thermal.maxTj_C.toFixed(1)} °C &gt; 125 °C)：
            </span>
            <span>
              {thermal.hottestSwitchLabel} 已进入高温降额区间，请注意环境温度裕量。
            </span>
          </div>
        </div>
      ) : null}

      {stress.valid && overVoltageSwitches.length > 0 ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/45 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <div>
            <span className="font-bold">器件耐压越限：</span>
            {overVoltageSwitches
              .map(
                (s) =>
                  `${s.label} 承受电压 V_ds = ${stress.switches.find((x) => x.id === s.id)?.vds_V ?? 0} V 超过预设额定耐压 ${s.vdsMax_V} V`,
              )
              .join('；')}
            。
          </div>
        </div>
      ) : null}

      {stress.valid &&
      (stress.conductionMode === 'FCCM' || stress.conductionMode === 'DCM') ? (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-2.5 text-xs ${
            stress.conductionMode === 'DCM'
              ? 'border-violet-500/35 bg-violet-500/10 text-violet-800 dark:text-violet-200'
              : 'border-cyan-500/35 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200'
          }`}
        >
          <Info
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              stress.conductionMode === 'DCM'
                ? 'text-violet-500'
                : 'text-cyan-500'
            }`}
          />
          <div>{stress.conductionDetail}</div>
        </div>
      ) : null}

      {stress.valid && stress.warnings.length > 0
        ? stress.warnings.map((w, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>{w}</div>
            </div>
          ))
        : null}
    </div>
  );
}
