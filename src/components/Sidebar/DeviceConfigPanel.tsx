import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Flame,
  Layers,
  Settings2,
  Zap,
} from 'lucide-react';
import {
  cloneMosfetPreset,
  type MosfetPreset,
} from '../../presets/devicePresets';
import {
  cloneInductorParams,
  type InductorPreset,
} from '../../presets/inductorPresets';
import {
  loadInductorPresetLibrary,
  saveInductorPresetLibrary,
} from '../../presets/inductorPresetLibrary';
import {
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../../presets/presetLibrary';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import type {
  ComponentConfig,
  MosfetParams,
} from '../../types/components';
import type { InductorLossResult } from '../../types/engine';
import { CompactNumericInput } from './CompactNumericInput';
import { InductorForm } from './InductorForm';
import { InductorPresetModal } from './InductorPresetModal';
import { PresetManagerModal } from './PresetManagerModal';
import { SliderNumberInput } from './SliderNumberInput';

const MOSFET_VALUE_KEYS: (keyof MosfetParams)[] = [
  'presetId',
  'name',
  'vdsMax_V',
  'rdsOn25_mOhm',
  'alpha_pctPerC',
  'tr_ns',
  'tf_ns',
  'qg_nC',
  'vgs_V',
  'vsd_V',
  'qrr_nC',
  'coss_pF',
  'rthJA_CPerW',
  'rthJC_CPerW',
  'rthCS_CPerW',
  'nParallel',
];

function mosfetParamsEqual(a: MosfetParams, b: MosfetParams): boolean {
  return MOSFET_VALUE_KEYS.every((k) => a[k] === b[k]);
}

interface DeviceConfigPanelProps {
  components: ComponentConfig;
  inductorLoss?: InductorLossResult;
  onChange: (next: ComponentConfig) => void;
}

export function DeviceConfigPanel({
  components,
  inductorLoss,
  onChange,
}: DeviceConfigPanelProps) {
  const [openSection, setOpenSection] = useState<{
    mosfet: boolean;
    passives: boolean;
    thermal: boolean;
  }>({
    mosfet: true,
    passives: true,
    thermal: true,
  });

  const [activeFetTab, setActiveFetTab] = useState<'hs' | 'ls'>('hs');
  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);
  const [indPresets, setIndPresets] = useState<InductorPreset[]>(() =>
    loadInductorPresetLibrary(),
  );
  const [indManagerOpen, setIndManagerOpen] = useState(false);

  useEffect(() => {
    saveMosfetPresetLibrary(presets);
  }, [presets]);

  useEffect(() => {
    saveInductorPresetLibrary(indPresets);
  }, [indPresets]);

  useEffect(() => {
    const sync = () => {
      setPresets(loadMosfetPresetLibrary());
      setIndPresets(loadInductorPresetLibrary());
    };
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, []);

  const activeFetKey: 'hsMosfet' | 'lsMosfet' =
    components.syncSameMosfet || activeFetTab === 'hs' ? 'hsMosfet' : 'lsMosfet';
  const activeFet = components[activeFetKey];

  const updateMosfet = (patch: Partial<MosfetParams>) => {
    const updated: MosfetParams = { ...activeFet, ...patch };
    if (components.syncSameMosfet) {
      onChange({
        ...components,
        hsMosfet: updated,
        lsMosfet: { ...updated },
      });
    } else {
      onChange({
        ...components,
        [activeFetKey]: updated,
      });
    }
  };

  const applyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const cloned: MosfetParams = found
      ? { ...found.params }
      : cloneMosfetPreset(presetId);
    if (components.syncSameMosfet) {
      onChange({
        ...components,
        hsMosfet: cloned,
        lsMosfet: { ...cloned },
      });
    } else {
      onChange({
        ...components,
        [activeFetKey]: cloned,
      });
    }
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    const reconcile = (fet: MosfetParams): MosfetParams => {
      if (fet.presetId === 'custom') return fet;
      const p = next.find((x) => x.id === fet.presetId);
      if (!p) return { ...fet, presetId: 'custom' };
      const refreshed: MosfetParams = {
        ...p.params,
        nParallel: fet.nParallel,
      };
      return mosfetParamsEqual(refreshed, fet) ? fet : refreshed;
    };
    const hs = reconcile(components.hsMosfet);
    const ls = reconcile(components.lsMosfet);
    if (hs !== components.hsMosfet || ls !== components.lsMosfet) {
      onChange({ ...components, hsMosfet: hs, lsMosfet: ls });
    }
  };

  const applyInductorPreset = (presetId: string) => {
    const found = indPresets.find((p) => p.id === presetId);
    if (!found) return;
    onChange({
      ...components,
      inductor: cloneInductorParams(found.params),
    });
  };

  const handleInductorLibraryChange = (next: InductorPreset[]) => {
    setIndPresets(next);
    const cur = components.inductor;
    const pid = cur.presetId ?? 'custom';
    if (pid !== 'custom' && !next.some((p) => p.id === pid)) {
      onChange({
        ...components,
        inductor: { ...cur, presetId: 'custom' },
      });
    }
  };

  const indPresetId = components.inductor.presetId ?? 'custom';

  return (
    <div className="space-y-3">
      {/* MOSFET Section */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))
          }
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
                上下管同型号 (同步联动)
              </span>
              <input
                type="checkbox"
                checked={components.syncSameMosfet}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onChange({
                    ...components,
                    syncSameMosfet: checked,
                    lsMosfet: checked
                      ? { ...components.hsMosfet }
                      : { ...components.lsMosfet },
                  });
                }}
                className="h-3.5 w-3.5 accent-cyan-500"
              />
            </label>

            {/* HS / LS Tabs when independent */}
            {!components.syncSameMosfet ? (
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setActiveFetTab('hs')}
                  className={`rounded-md py-1 text-xs font-semibold transition ${
                    activeFetTab === 'hs'
                      ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  上管 Q_HS
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFetTab('ls')}
                  className={`rounded-md py-1 text-xs font-semibold transition ${
                    activeFetTab === 'ls'
                      ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  下管 Q_LS
                </button>
              </div>
            ) : null}

            {/* Preset Dropdown */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>典型功率器件预设</span>
                <div className="flex items-center gap-2">
                  {activeFet.vdsMax_V ? (
                    <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400">
                      耐压 {activeFet.vdsMax_V}V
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
                  presets.some((p) => p.id === activeFet.presetId)
                    ? activeFet.presetId
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'custom') {
                    updateMosfet({ presetId: 'custom' });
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
                {!presets.some((p) => p.id === activeFet.presetId) ? (
                  <option value="custom">自定义器件参数</option>
                ) : null}
              </select>
            </div>

            {/* MOSFET Parameters Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <CompactNumericInput
                label="R_ds(on),25°C"
                value={activeFet.rdsOn25_mOhm}
                unit="mΩ"
                step={0.05}
                min={0.1}
                onChange={(v) =>
                  updateMosfet({ rdsOn25_mOhm: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="温度系数 α"
                value={activeFet.alpha_pctPerC}
                unit="%/°C"
                step={0.05}
                min={0}
                onChange={(v) =>
                  updateMosfet({ alpha_pctPerC: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="开通上升 t_r"
                value={activeFet.tr_ns}
                unit="ns"
                step={1}
                min={0}
                onChange={(v) =>
                  updateMosfet({ tr_ns: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="关断下降 t_f"
                value={activeFet.tf_ns}
                unit="ns"
                step={1}
                min={0}
                onChange={(v) =>
                  updateMosfet({ tf_ns: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="栅极电荷 Q_g"
                value={activeFet.qg_nC}
                unit="nC"
                step={1}
                min={0}
                onChange={(v) =>
                  updateMosfet({ qg_nC: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="驱动电压 V_gs"
                value={activeFet.vgs_V}
                unit="V"
                step={0.5}
                min={1}
                onChange={(v) =>
                  updateMosfet({ vgs_V: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="体二极管 V_sd"
                value={activeFet.vsd_V}
                unit="V"
                step={0.05}
                min={0}
                onChange={(v) =>
                  updateMosfet({ vsd_V: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="反向恢复电荷 Q_rr"
                value={activeFet.qrr_nC ?? 0}
                unit="nC"
                step={5}
                min={0}
                onChange={(v) =>
                  updateMosfet({ qrr_nC: v, presetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="输出电容 C_oss"
                value={activeFet.coss_pF}
                unit="pF"
                step={10}
                min={0}
                onChange={(v) =>
                  updateMosfet({ coss_pF: v, presetId: 'custom' })
                }
              />
              {components.thermal.model === 'ambient' ? (
                <CompactNumericInput
                  label="热阻 R_thJA"
                  value={activeFet.rthJA_CPerW}
                  unit="°C/W"
                  step={0.5}
                  min={0.1}
                  onChange={(v) => updateMosfet({ rthJA_CPerW: v })}
                />
              ) : (
                <>
                  <CompactNumericInput
                    label="结壳 R_thJC"
                    value={activeFet.rthJC_CPerW}
                    unit="°C/W"
                    step={0.05}
                    min={0.05}
                    onChange={(v) => updateMosfet({ rthJC_CPerW: v })}
                  />
                  <CompactNumericInput
                    label="接触 R_thCS"
                    value={activeFet.rthCS_CPerW}
                    unit="°C/W"
                    step={0.05}
                    min={0}
                    onChange={(v) => updateMosfet({ rthCS_CPerW: v })}
                  />
                </>
              )}
              <CompactNumericInput
                label="每相并联 N_par"
                value={activeFet.nParallel}
                unit="颗"
                step={1}
                min={1}
                onChange={(v) =>
                  updateMosfet({ nParallel: Math.max(1, Math.round(v)) })
                }
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* Inductor & Capacitor Section */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, passives: !s.passives }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              电感与母线电容寄生参数
            </span>
          </div>
          {openSection.passives ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.passives ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            {/* Inductor Preset Dropdown */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>电感预设（磁芯 + 绕组）</span>
                <button
                  type="button"
                  onClick={() => setIndManagerOpen(true)}
                  className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-indigo-500/60 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-indigo-400/60 dark:hover:text-indigo-300"
                >
                  <Settings2 className="h-3 w-3" />
                  管理预设
                </button>
              </div>
              <select
                aria-label="选择电感预设"
                value={
                  indPresets.some((p) => p.id === indPresetId)
                    ? indPresetId
                    : 'custom'
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === 'custom') {
                    onChange({
                      ...components,
                      inductor: { ...components.inductor, presetId: 'custom' },
                    });
                  } else {
                    applyInductorPreset(v);
                  }
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {indPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {!indPresets.some((p) => p.id === indPresetId) ? (
                  <option value="custom">自定义电感参数</option>
                ) : null}
              </select>
            </div>

            <InductorForm
              params={components.inductor}
              onChange={(p) => onChange({ ...components, inductor: p })}
              loss={inductorLoss}
            />

            <div className="grid grid-cols-2 gap-2.5">
              <CompactNumericInput
                label="高压侧母线 ESR_H"
                value={components.capacitors.highSideEsr_mOhm}
                unit="mΩ"
                step={0.5}
                min={0}
                onChange={(v) =>
                  onChange({
                    ...components,
                    capacitors: { ...components.capacitors, highSideEsr_mOhm: v },
                  })
                }
              />
              <CompactNumericInput
                label="低压侧母线 ESR_L"
                value={components.capacitors.lowSideEsr_mOhm}
                unit="mΩ"
                step={0.5}
                min={0}
                onChange={(v) =>
                  onChange({
                    ...components,
                    capacitors: { ...components.capacitors, lowSideEsr_mOhm: v },
                  })
                }
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* Thermal Boundary Section */}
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
                onClick={() =>
                  onChange({
                    ...components,
                    thermal: { ...components.thermal, model: 'ambient' },
                  })
                }
                className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                  components.thermal.model === 'ambient'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                自然环境 R_thJA
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...components,
                    thermal: { ...components.thermal, model: 'heatsink' },
                  })
                }
                className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                  components.thermal.model === 'heatsink'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                散热器 T_sink 模型
              </button>
            </div>

            <SliderNumberInput
              label={
                components.thermal.model === 'ambient'
                  ? '环境温度 T_a'
                  : '散热器温度 T_sink'
              }
              value={components.thermal.tRef_C}
              min={-20}
              max={125}
              step={1}
              precision={0}
              unit="°C"
              onChange={(v) =>
                onChange({
                  ...components,
                  thermal: { ...components.thermal, tRef_C: v },
                })
              }
            />
          </div>
        ) : null}
      </section>

      {managerOpen ? (
        <PresetManagerModal
          presets={presets}
          currentPresetId={activeFet.presetId}
          seedParams={activeFet}
          onChange={handleLibraryChange}
          onApply={(id) => {
            applyPreset(id);
            setManagerOpen(false);
          }}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}

      {indManagerOpen ? (
        <InductorPresetModal
          presets={indPresets}
          currentPresetId={indPresetId}
          seedParams={components.inductor}
          onChange={handleInductorLibraryChange}
          onApply={(id) => {
            applyInductorPreset(id);
            setIndManagerOpen(false);
          }}
          onClose={() => setIndManagerOpen(false)}
        />
      ) : null}
    </div>
  );
}
