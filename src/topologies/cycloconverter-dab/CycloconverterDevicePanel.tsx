import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Flame,
  Layers,
  Settings2,
  Zap,
} from 'lucide-react';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import { PresetManagerModal } from '../../components/Sidebar/PresetManagerModal';
import { SliderNumberInput } from '../../components/Sidebar/SliderNumberInput';
import {
  cloneMosfetPreset,
  type MosfetPreset,
} from '../../presets/devicePresets';
import {
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../../presets/presetLibrary';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import type { MosfetParams } from '../../types/components';
import type { CycloconverterDabParams } from './engine';

interface CycloconverterDevicePanelProps {
  params: CycloconverterDabParams;
  onChangeParams: (patch: Partial<CycloconverterDabParams>) => void;
}

function presetToPriPatch(preset: MosfetPreset): Partial<CycloconverterDabParams> {
  const p = preset.params;
  return {
    priMosfetPresetId: preset.id,
    vdsMaxPri_V: p.vdsMax_V ?? 650,
    rdsOnPri_mOhm: p.rdsOn25_mOhm,
    alphaPri_pctPerC: p.alpha_pctPerC,
    cossPri_pF: p.coss_pF,
    tSwPri_ns: Math.max(1, Math.round(p.tr_ns + p.tf_ns)),
    qgPri_nC: p.qg_nC,
    vgsPri_V: p.vgs_V,
    rthJaPri_CPerW: p.rthJA_CPerW,
    rthJcPri_CPerW: p.rthJC_CPerW,
    rthCsPri_CPerW: p.rthCS_CPerW,
  };
}

function presetToSecPatch(preset: MosfetPreset): Partial<CycloconverterDabParams> {
  const p = preset.params;
  return {
    secMosfetPresetId: preset.id,
    vdsMaxSec_V: p.vdsMax_V ?? 650,
    rdsOnSec_mOhm: p.rdsOn25_mOhm,
    alphaSec_pctPerC: p.alpha_pctPerC,
    cossSec_pF: p.coss_pF,
    vfSec_V: p.vsd_V,
    tSwSec_ns: Math.max(1, Math.round(p.tr_ns + p.tf_ns)),
    qgSec_nC: p.qg_nC,
    vgsSec_V: p.vgs_V,
    rthJaSec_CPerW: p.rthJA_CPerW,
    rthJcSec_CPerW: p.rthJC_CPerW,
    rthCsSec_CPerW: p.rthCS_CPerW,
  };
}

export function CycloconverterDevicePanel({
  params,
  onChangeParams,
}: CycloconverterDevicePanelProps) {
  const [openSection, setOpenSection] = useState<{
    mosfet: boolean;
    magnetics: boolean;
    thermal: boolean;
  }>({
    mosfet: true,
    magnetics: true,
    thermal: true,
  });

  const [activeSide, setActiveSide] = useState<'pri' | 'sec'>('pri');
  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);

  useEffect(() => {
    saveMosfetPresetLibrary(presets);
  }, [presets]);

  useEffect(() => {
    const sync = () => {
      setPresets(loadMosfetPresetLibrary());
    };
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, []);

  const activePresetId =
    activeSide === 'pri' ? params.priMosfetPresetId : params.secMosfetPresetId;
  const activePreset = presets.find((p) => p.id === activePresetId);
  const nParallelPri = Math.max(1, Math.round(params.nParallelPri ?? 1));
  const nParallelSec = Math.max(1, Math.round(params.nParallelSec ?? 1));
  const thermalModel = params.thermalModel === 'ambient' ? 'ambient' : 'heatsink';
  const tRef_C = Number.isFinite(Number(params.tRef_C)) ? Number(params.tRef_C) : 55;

  const applyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    if (activeSide === 'pri') {
      onChangeParams(presetToPriPatch(preset));
    } else {
      onChangeParams(presetToSecPatch(preset));
    }
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    const patch: Partial<CycloconverterDabParams> = {};
    if (params.priMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.priMosfetPresetId);
      if (!p) {
        patch.priMosfetPresetId = 'custom';
      } else {
        Object.assign(patch, presetToPriPatch(p));
      }
    }
    if (params.secMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.secMosfetPresetId);
      if (!p) {
        patch.secMosfetPresetId = 'custom';
      } else {
        Object.assign(patch, presetToSecPatch(p));
      }
    }
    if (Object.keys(patch).length > 0) {
      onChangeParams(patch);
    }
  };

  // Seed parameters when user clicks "新增预设" inside PresetManagerModal
  const seedFromCurrent: MosfetParams = activePreset
    ? { ...activePreset.params }
    : {
        ...cloneMosfetPreset('imza65r027m1h'),
        presetId: 'custom',
        name: '自定义 MOSFET',
        vdsMax_V: activeSide === 'pri' ? params.vdsMaxPri_V : params.vdsMaxSec_V,
        rdsOn25_mOhm:
          activeSide === 'pri' ? params.rdsOnPri_mOhm : params.rdsOnSec_mOhm,
        alpha_pctPerC:
          activeSide === 'pri'
            ? (params.alphaPri_pctPerC ?? 0.35)
            : (params.alphaSec_pctPerC ?? 0.35),
        coss_pF: activeSide === 'pri' ? params.cossPri_pF : params.cossSec_pF,
        tr_ns: Math.round(
          (activeSide === 'pri' ? params.tSwPri_ns : params.tSwSec_ns) / 2,
        ),
        tf_ns: Math.round(
          (activeSide === 'pri' ? params.tSwPri_ns : params.tSwSec_ns) / 2,
        ),
        qg_nC: activeSide === 'pri' ? params.qgPri_nC : params.qgSec_nC,
        vgs_V: activeSide === 'pri' ? params.vgsPri_V : params.vgsSec_V,
        vsd_V: params.vfSec_V,
        rthJA_CPerW:
          activeSide === 'pri'
            ? (params.rthJaPri_CPerW ?? 10)
            : (params.rthJaSec_CPerW ?? 10),
        rthJC_CPerW:
          activeSide === 'pri'
            ? (params.rthJcPri_CPerW ?? 0.55)
            : (params.rthJcSec_CPerW ?? 0.55),
        rthCS_CPerW:
          activeSide === 'pri'
            ? (params.rthCsPri_CPerW ?? 0.5)
            : (params.rthCsSec_CPerW ?? 0.5),
        nParallel: activeSide === 'pri' ? nParallelPri : nParallelSec,
      };

  return (
    <div className="space-y-3">
      {/* 1. MOSFET Device Presets & Parameters */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              MOSFET 器件参数
            </span>
          </div>
          {openSection.mosfet ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.mosfet ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            {/* Primary / Secondary Independent Tabs */}
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setActiveSide('pri')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeSide === 'pri'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                原边全桥 Q1~Q4
              </button>
              <button
                type="button"
                onClick={() => setActiveSide('sec')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeSide === 'sec'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                副边对顶 8 管
              </button>
            </div>

            {/* Preset Dropdown + Manager Button */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>典型功率器件预设</span>
                <div className="flex items-center gap-2">
                  {activePreset?.params.vdsMax_V ? (
                    <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400">
                      耐压 {activePreset.params.vdsMax_V}V
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setManagerOpen(true)}
                    className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-cyan-500/60 hover:text-cyan-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-cyan-400/60 dark:hover:text-cyan-300"
                  >
                    <Settings2 className="h-3 w-3" />
                    管理预设
                  </button>
                </div>
              </div>
              <select
                aria-label="选择 MOSFET 预设型号"
                value={
                  presets.some((p) => p.id === activePresetId)
                    ? activePresetId
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'custom') {
                    onChangeParams(
                      activeSide === 'pri'
                        ? { priMosfetPresetId: 'custom' }
                        : { secMosfetPresetId: 'custom' },
                    );
                  } else {
                    applyPreset(v);
                  }
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {!presets.some((p) => p.id === activePresetId) ? (
                  <option value="custom">自定义器件参数</option>
                ) : null}
              </select>
            </div>

            {/* Parameter Inputs Grid */}
            {activeSide === 'pri' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="R_ds(on),25°C"
                  value={params.rdsOnPri_mOhm}
                  unit="mΩ"
                  step={0.5}
                  min={0.1}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnPri_mOhm: v,
                      priMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="温度系数 α_p"
                  value={params.alphaPri_pctPerC ?? 0.35}
                  unit="%/°C"
                  step={0.05}
                  min={0}
                  onChange={(v) =>
                    onChangeParams({
                      alphaPri_pctPerC: v,
                      priMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="原边 C_oss,p"
                  value={params.cossPri_pF}
                  unit="pF"
                  step={10}
                  min={10}
                  onChange={(v) =>
                    onChangeParams({
                      cossPri_pF: v,
                      priMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="原边开关时间 t_sw,p"
                  value={params.tSwPri_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      tSwPri_ns: v,
                      priMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="死区时间 t_d"
                  value={params.tDead_ns}
                  unit="ns"
                  step={5}
                  min={10}
                  onChange={(v) => onChangeParams({ tDead_ns: v })}
                />
                {thermalModel === 'ambient' ? (
                  <CompactNumericInput
                    label="热阻 R_thJA,p"
                    value={params.rthJaPri_CPerW ?? 10}
                    unit="°C/W"
                    step={0.5}
                    min={0.1}
                    onChange={(v) => onChangeParams({ rthJaPri_CPerW: v })}
                  />
                ) : (
                  <>
                    <CompactNumericInput
                      label="结壳 R_thJC,p"
                      value={params.rthJcPri_CPerW ?? 0.55}
                      unit="°C/W"
                      step={0.05}
                      min={0.05}
                      onChange={(v) => onChangeParams({ rthJcPri_CPerW: v })}
                    />
                    <CompactNumericInput
                      label="接触 R_thCS,p"
                      value={params.rthCsPri_CPerW ?? 0.5}
                      unit="°C/W"
                      step={0.05}
                      min={0}
                      onChange={(v) => onChangeParams({ rthCsPri_CPerW: v })}
                    />
                  </>
                )}
                <CompactNumericInput
                  label="单管并联 N_par,p"
                  value={nParallelPri}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      nParallelPri: Math.max(1, Math.round(v)),
                    })
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="R_ds(on),25°C"
                  value={params.rdsOnSec_mOhm}
                  unit="mΩ"
                  step={0.5}
                  min={0.1}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnSec_mOhm: v,
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="温度系数 α_s"
                  value={params.alphaSec_pctPerC ?? 0.35}
                  unit="%/°C"
                  step={0.05}
                  min={0}
                  onChange={(v) =>
                    onChangeParams({
                      alphaSec_pctPerC: v,
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="副边 C_oss,s"
                  value={params.cossSec_pF}
                  unit="pF"
                  step={10}
                  min={10}
                  onChange={(v) =>
                    onChangeParams({
                      cossSec_pF: v,
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="体二极管 V_f"
                  value={params.vfSec_V}
                  unit="V"
                  step={0.1}
                  min={0.2}
                  onChange={(v) =>
                    onChangeParams({
                      vfSec_V: v,
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="副边开关时间 t_sw,s"
                  value={params.tSwSec_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      tSwSec_ns: v,
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="死区时间 t_d"
                  value={params.tDead_ns}
                  unit="ns"
                  step={5}
                  min={10}
                  onChange={(v) => onChangeParams({ tDead_ns: v })}
                />
                {thermalModel === 'ambient' ? (
                  <CompactNumericInput
                    label="热阻 R_thJA,s"
                    value={params.rthJaSec_CPerW ?? 10}
                    unit="°C/W"
                    step={0.5}
                    min={0.1}
                    onChange={(v) => onChangeParams({ rthJaSec_CPerW: v })}
                  />
                ) : (
                  <>
                    <CompactNumericInput
                      label="结壳 R_thJC,s"
                      value={params.rthJcSec_CPerW ?? 0.55}
                      unit="°C/W"
                      step={0.05}
                      min={0.05}
                      onChange={(v) => onChangeParams({ rthJcSec_CPerW: v })}
                    />
                    <CompactNumericInput
                      label="接触 R_thCS,s"
                      value={params.rthCsSec_CPerW ?? 0.5}
                      unit="°C/W"
                      step={0.05}
                      min={0}
                      onChange={(v) => onChangeParams({ rthCsSec_CPerW: v })}
                    />
                  </>
                )}
                <CompactNumericInput
                  label="单管并联 N_par,s"
                  value={nParallelSec}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      nParallelSec: Math.max(1, Math.round(v)),
                    })
                  }
                />
              </div>
            )}

            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
              {activeSide === 'pri' ? (
                <>
                  原边全桥 4 开关位（共{' '}
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                    {4 * nParallelPri}
                  </span>{' '}
                  颗），每开关位 {nParallelPri} 管并联，等效{' '}
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                    R_ds(on)(T_j,p) / {nParallelPri}
                  </span>
                  ，C_oss 与 Q_g 按 {nParallelPri}× 计，电热迭代实时耦合结温 T_j,p。
                </>
              ) : (
                <>
                  副边对顶双向全桥 8 开关位（共{' '}
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                    {8 * nParallelSec}
                  </span>{' '}
                  颗），每桥臂按{' '}
                  <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                    {nParallelSec > 1
                      ? `2 × R_ds(on)(T_j,s) / ${nParallelSec}`
                      : '2 × R_ds(on)(T_j,s)'}
                  </span>{' '}
                  串联导通计算，C_oss 与 Q_g 按 {nParallelSec}× 计，电热迭代实时耦合结温 T_j,s。
                </>
              )}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Resonant Tank & Magnetics Losses */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, magnetics: !s.magnetics }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              谐振腔与磁性元件损耗
            </span>
          </div>
          {openSection.magnetics ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.magnetics ? (
          <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <CompactNumericInput
              label="谐振腔等效电阻 R_tank"
              value={params.tankEsr_mOhm}
              unit="mΩ"
              step={5}
              min={0}
              onChange={(v) => onChangeParams({ tankEsr_mOhm: v })}
            />
            <CompactNumericInput
              label="磁性元件铁损 P_core"
              value={params.magCoreLoss_W}
              unit="W"
              step={1}
              min={0}
              onChange={(v) => onChangeParams({ magCoreLoss_W: v })}
            />
          </div>
        ) : null}
      </section>

      {/* 3. Ambient & Heatsink Thermal Resistance Model (matching Synchronous Half-Bridge) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, thermal: !s.thermal }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              环境与散热热阻模型
            </span>
          </div>
          {openSection.thermal ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.thermal ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => onChangeParams({ thermalModel: 'ambient' })}
                className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                  thermalModel === 'ambient'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                自然环境 R_thJA
              </button>
              <button
                type="button"
                onClick={() => onChangeParams({ thermalModel: 'heatsink' })}
                className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                  thermalModel === 'heatsink'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                散热器 T_sink 模型
              </button>
            </div>

            <SliderNumberInput
              label={
                thermalModel === 'ambient'
                  ? '环境温度 T_a'
                  : '散热器温度 T_sink'
              }
              value={tRef_C}
              min={-20}
              max={125}
              step={1}
              precision={0}
              unit="°C"
              onChange={(v) => onChangeParams({ tRef_C: v })}
            />
          </div>
        ) : null}
      </section>

      {managerOpen ? (
        <PresetManagerModal
          presets={presets}
          currentPresetId={activePresetId}
          seedParams={seedFromCurrent}
          onChange={handleLibraryChange}
          onApply={(id) => {
            applyPreset(id);
            setManagerOpen(false);
          }}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}
    </div>
  );
}
