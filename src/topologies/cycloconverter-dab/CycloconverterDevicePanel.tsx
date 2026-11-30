import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Layers,
  Settings2,
  Zap,
} from 'lucide-react';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import { PresetManagerModal } from '../../components/Sidebar/PresetManagerModal';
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
    cossPri_pF: p.coss_pF,
    tSwPri_ns: Math.max(1, Math.round(p.tr_ns + p.tf_ns)),
    qgPri_nC: p.qg_nC,
    vgsPri_V: p.vgs_V,
  };
}

function presetToSecPatch(preset: MosfetPreset): Partial<CycloconverterDabParams> {
  const p = preset.params;
  return {
    secMosfetPresetId: preset.id,
    vdsMaxSec_V: p.vdsMax_V ?? 650,
    rdsOnSec_mOhm: p.rdsOn25_mOhm,
    cossSec_pF: p.coss_pF,
    vfSec_V: p.vsd_V,
    tSwSec_ns: Math.max(1, Math.round(p.tr_ns + p.tf_ns)),
    qgSec_nC: p.qg_nC,
    vgsSec_V: p.vgs_V,
  };
}

export function CycloconverterDevicePanel({
  params,
  onChangeParams,
}: CycloconverterDevicePanelProps) {
  const [openSection, setOpenSection] = useState<{
    mosfet: boolean;
    magnetics: boolean;
  }>({
    mosfet: true,
    magnetics: true,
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

  const isSynced = Boolean(params.syncSameMosfet);
  const effectiveSide: 'pri' | 'sec' = isSynced ? 'pri' : activeSide;
  const activePresetId =
    effectiveSide === 'pri' ? params.priMosfetPresetId : params.secMosfetPresetId;
  const activePreset = presets.find((p) => p.id === activePresetId);

  const applyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    if (isSynced) {
      onChangeParams({
        ...presetToPriPatch(preset),
        ...presetToSecPatch(preset),
      });
    } else if (effectiveSide === 'pri') {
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
        rdsOn25_mOhm:
          effectiveSide === 'pri' ? params.rdsOnPri_mOhm : params.rdsOnSec_mOhm,
        coss_pF: params.cossPri_pF,
        tr_ns: Math.round(
          (effectiveSide === 'pri' ? params.tSwPri_ns : params.tSwSec_ns) / 2,
        ),
        tf_ns: Math.round(
          (effectiveSide === 'pri' ? params.tSwPri_ns : params.tSwSec_ns) / 2,
        ),
        vsd_V: params.vfSec_V,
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
            {/* Sync Checkbox */}
            <label className="flex cursor-pointer items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-slate-900/80">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                原副边同型号 (同步联动)
              </span>
              <input
                type="checkbox"
                checked={isSynced}
                onChange={(e) => {
                  const checked = e.target.checked;
                  if (checked) {
                    const priPreset = presets.find(
                      (p) => p.id === params.priMosfetPresetId,
                    );
                    onChangeParams({
                      syncSameMosfet: 1,
                      ...(priPreset
                        ? presetToSecPatch(priPreset)
                        : {
                            secMosfetPresetId: params.priMosfetPresetId,
                            rdsOnSec_mOhm: params.rdsOnPri_mOhm,
                            tSwSec_ns: params.tSwPri_ns,
                          }),
                    });
                  } else {
                    onChangeParams({ syncSameMosfet: 0 });
                  }
                }}
                className="h-3.5 w-3.5 accent-cyan-500"
              />
            </label>

            {/* Primary / Secondary Tabs when independent */}
            {!isSynced ? (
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
            ) : null}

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
                      isSynced
                        ? { priMosfetPresetId: 'custom', secMosfetPresetId: 'custom' }
                        : effectiveSide === 'pri'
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
            {isSynced ? (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="单管 R_ds(on)"
                  value={params.rdsOnPri_mOhm}
                  unit="mΩ"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnPri_mOhm: v,
                      rdsOnSec_mOhm: v,
                      priMosfetPresetId: 'custom',
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="输出电容 C_oss"
                  value={params.cossPri_pF}
                  unit="pF"
                  step={10}
                  min={10}
                  onChange={(v) =>
                    onChangeParams({
                      cossPri_pF: v,
                      cossSec_pF: v,
                      priMosfetPresetId: 'custom',
                      secMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="开关时间 t_sw"
                  value={params.tSwPri_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      tSwPri_ns: v,
                      tSwSec_ns: v,
                      priMosfetPresetId: 'custom',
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
                      priMosfetPresetId: 'custom',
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
              </div>
            ) : effectiveSide === 'pri' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="原边 R_ds(on),p"
                  value={params.rdsOnPri_mOhm}
                  unit="mΩ"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnPri_mOhm: v,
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
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="副边单管 R_ds(on),s"
                  value={params.rdsOnSec_mOhm}
                  unit="mΩ"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnSec_mOhm: v,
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
              </div>
            )}

            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
              副边对顶双向全桥共 8 颗管子，每桥臂按 <span className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">2 × R_ds(on),s</span> 串联导通计算。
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
