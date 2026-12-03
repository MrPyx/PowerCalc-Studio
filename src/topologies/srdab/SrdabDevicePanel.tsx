import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Layers,
  Magnet,
  Settings2,
  Zap,
} from 'lucide-react';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import { PresetManagerModal } from '../../components/Sidebar/PresetManagerModal';
import {
  CORE_CATALOG,
  POWER_MATERIALS,
  findCore,
} from '../../data/magneticsData';
import {
  cloneMosfetPreset,
  type MosfetPreset,
} from '../../presets/devicePresets';
import {
  loadInductorPresetLibrary,
  type InductorPreset,
} from '../../presets/inductorPresetLibrary';
import {
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../../presets/presetLibrary';
import type { InductorParams, MosfetParams } from '../../types/components';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import { applyInductorPresetToTopologyParams } from '../../utils/topologyMagneticsBridge';
import type { SrdabMagLossMode, SrdabParams } from './engine';

interface SrdabDevicePanelProps {
  params: SrdabParams;
  onChangeParams: (patch: Partial<SrdabParams>) => void;
  onOpenMagneticsDesigner?: (seed?: {
    presetId?: string;
    inductor?: InductorParams;
  }) => void;
}

function presetToPriPatch(preset: MosfetPreset): Partial<SrdabParams> {
  const p = preset.params;
  return {
    priMosfetPresetId: preset.id,
    vdsMaxPri_V: p.vdsMax_V ?? 650,
    rdsOnPri_mOhm: p.rdsOn25_mOhm,
    alphaPri_pctPerC: p.alpha_pctPerC,
    trPri_ns: p.tr_ns,
    tfPri_ns: p.tf_ns,
    cossPri_pF: p.coss_pF,
    qgPri_nC: p.qg_nC,
    vgsPri_V: p.vgs_V,
    vsdPri_V: p.vsd_V,
    rthPri_CPerW: p.rthJA_CPerW,
  };
}

function presetToSecPatch(preset: MosfetPreset): Partial<SrdabParams> {
  const p = preset.params;
  return {
    secMosfetPresetId: preset.id,
    vdsMaxSec_V: p.vdsMax_V ?? 100,
    rdsOnSec_mOhm: p.rdsOn25_mOhm,
    alphaSec_pctPerC: p.alpha_pctPerC,
    trSec_ns: p.tr_ns,
    tfSec_ns: p.tf_ns,
    cossSec_pF: p.coss_pF,
    qgSec_nC: p.qg_nC,
    vgsSec_V: p.vgs_V,
    vsdSec_V: p.vsd_V,
    rthSec_CPerW: p.rthJA_CPerW,
  };
}

const selectCls =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

export function SrdabDevicePanel({
  params,
  onChangeParams,
  onOpenMagneticsDesigner,
}: SrdabDevicePanelProps) {
  const [openSection, setOpenSection] = useState({
    mosfet: true,
    magnetics: true,
  });
  const [activeSide, setActiveSide] = useState<'pri' | 'sec'>('pri');
  const [activeMag, setActiveMag] = useState<'tr' | 'lr'>('tr');
  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [inductorPresets, setInductorPresets] = useState<InductorPreset[]>(() =>
    loadInductorPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);

  useEffect(() => {
    saveMosfetPresetLibrary(presets);
  }, [presets]);

  useEffect(() => {
    const sync = () => {
      setPresets(loadMosfetPresetLibrary());
      setInductorPresets(loadInductorPresetLibrary());
    };
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, []);

  const applyInductorPreset = (presetId: string) => {
    const found = inductorPresets.find((p) => p.id === presetId);
    if (!found) return;
    const patch = applyInductorPresetToTopologyParams('srdab', found);
    if (patch) {
      onChangeParams(patch as Partial<SrdabParams>);
    }
  };

  // Derived resonant tank quantities
  const derived = useMemo(() => {
    const lr = Math.max(1e-9, Number(params.lr_uH) * 1e-6);
    const cr = Math.max(1e-12, Number(params.cr_uF) * 1e-6);
    const fr_kHz = 1 / (2 * Math.PI * Math.sqrt(lr * cr)) / 1e3;
    const F = fr_kHz > 0 ? Number(params.fSw_kHz) / fr_kHz : 0;
    const z0 = Math.sqrt(lr / cr);
    const M =
      Number(params.v1_V) > 0
        ? (Number(params.turnsRatio_n) * Number(params.v2_V)) / Number(params.v1_V)
        : 0;
    return { fr_kHz, F, z0, M };
  }, [params.lr_uH, params.cr_uF, params.fSw_kHz, params.turnsRatio_n, params.v1_V, params.v2_V]);

  const activePresetId =
    activeSide === 'pri' ? params.priMosfetPresetId : params.secMosfetPresetId;
  const activePreset = presets.find((p) => p.id === activePresetId);
  const nParPri = Math.max(1, Math.round(params.nParallelPri || 1));
  const nParSec = Math.max(1, Math.round(params.nParallelSec || 1));

  const powerCores = useMemo(() => {
    const list = CORE_CATALOG.slice(0, 160);
    for (const id of [params.trCoreCatalogId, params.lrCoreCatalogId]) {
      if (id && !list.some((c) => c.id === id)) {
        const found = findCore(id);
        if (found) list.unshift(found);
      }
    }
    return list;
  }, [params.trCoreCatalogId, params.lrCoreCatalogId]);

  const applyPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    onChangeParams(
      activeSide === 'pri' ? presetToPriPatch(preset) : presetToSecPatch(preset),
    );
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    const patch: Partial<SrdabParams> = {};
    if (params.priMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.priMosfetPresetId);
      if (!p) patch.priMosfetPresetId = 'custom';
      else Object.assign(patch, presetToPriPatch(p));
    }
    if (params.secMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.secMosfetPresetId);
      if (!p) patch.secMosfetPresetId = 'custom';
      else Object.assign(patch, presetToSecPatch(p));
    }
    if (Object.keys(patch).length > 0) onChangeParams(patch);
  };

  const seedFromCurrent: MosfetParams = activePreset
    ? { ...activePreset.params }
    : {
        ...cloneMosfetPreset(activeSide === 'pri' ? 'imza65r027m1h' : 'ipt015n10n5'),
        presetId: 'custom',
        name: activeSide === 'pri' ? '自定义原边 MOSFET' : '自定义副边 MOSFET',
        vdsMax_V: activeSide === 'pri' ? params.vdsMaxPri_V : params.vdsMaxSec_V,
        rdsOn25_mOhm:
          activeSide === 'pri' ? params.rdsOnPri_mOhm : params.rdsOnSec_mOhm,
        coss_pF: activeSide === 'pri' ? params.cossPri_pF : params.cossSec_pF,
        tr_ns: activeSide === 'pri' ? params.trPri_ns : params.trSec_ns,
        tf_ns: activeSide === 'pri' ? params.tfPri_ns : params.tfSec_ns,
        qg_nC: activeSide === 'pri' ? params.qgPri_nC : params.qgSec_nC,
        vgs_V: activeSide === 'pri' ? params.vgsPri_V : params.vgsSec_V,
        vsd_V: activeSide === 'pri' ? params.vsdPri_V : params.vsdSec_V,
        rthJA_CPerW: activeSide === 'pri' ? params.rthPri_CPerW : params.rthSec_CPerW,
        nParallel: activeSide === 'pri' ? nParPri : nParSec,
      };

  const pickCore = (target: 'tr' | 'lr', id: string) => {
    const c = findCore(id);
    if (!c) return;
    const ae = c.ae_mm2;
    const le = c.le_mm ?? (c.c1_mm_inv ? c.c1_mm_inv * ae : 60);
    const ve = c.ve_mm3 ?? ae * le;
    if (target === 'tr') {
      onChangeParams({ trCoreCatalogId: id, trAe_mm2: ae, trVe_mm3: ve });
    } else {
      onChangeParams({ lrCoreCatalogId: id, lrAe_mm2: ae, lrVe_mm3: ve });
    }
  };

  return (
    <div className="space-y-3">
      {/* Live Derived Resonant Tank Banner */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-center shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            谐振频率 f_r
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
            {derived.fr_kHz.toFixed(2)} kHz
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            归一化频率 F = f_sw/f_r
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              derived.F > 1.03
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {derived.F.toFixed(3)} {derived.F > 1.03 ? '(感性区)' : '(非感性)'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            特征阻抗 Z_0
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {derived.z0.toFixed(3)} Ω
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            电压增益比 M = nV2/V1
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-violet-700 dark:text-violet-300">
            {derived.M.toFixed(3)}
          </div>
        </div>
      </div>

      {/* 1. Primary (Q1-Q4) & Secondary (Q5-Q8) MOSFET Presets */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              原/副边 MOSFET 分组选型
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
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                副边全桥 Q5~Q8
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>复用 MOSFET 预设库</span>
                <button
                  type="button"
                  onClick={() => setManagerOpen(true)}
                  className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-cyan-500/60 hover:text-cyan-700 dark:border-slate-700 dark:text-slate-300"
                >
                  <Settings2 className="h-3 w-3" />
                  管理预设
                </button>
              </div>
              <select
                aria-label="选择 MOSFET 预设"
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
                className={selectCls}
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

            {activeSide === 'pri' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="原边 R_ds(on)"
                  value={params.rdsOnPri_mOhm}
                  unit="mΩ"
                  step={1}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({ rdsOnPri_mOhm: v, priMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="原边 C_oss"
                  value={params.cossPri_pF}
                  unit="pF"
                  step={10}
                  min={10}
                  onChange={(v) =>
                    onChangeParams({ cossPri_pF: v, priMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="原边耐压 V_ds"
                  value={params.vdsMaxPri_V}
                  unit="V"
                  step={50}
                  min={60}
                  onChange={(v) =>
                    onChangeParams({ vdsMaxPri_V: v, priMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="关断时间 t_f"
                  value={params.tfPri_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({ tfPri_ns: v, priMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="热阻 R_thJA"
                  value={params.rthPri_CPerW}
                  unit="°C/W"
                  step={0.5}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({ rthPri_CPerW: v, priMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="单管并联 N_par,p"
                  value={nParPri}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({ nParallelPri: Math.max(1, Math.round(v)) })
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="副边 R_ds(on)"
                  value={params.rdsOnSec_mOhm}
                  unit="mΩ"
                  step={0.2}
                  min={0.2}
                  onChange={(v) =>
                    onChangeParams({ rdsOnSec_mOhm: v, secMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="副边 C_oss"
                  value={params.cossSec_pF}
                  unit="pF"
                  step={20}
                  min={10}
                  onChange={(v) =>
                    onChangeParams({ cossSec_pF: v, secMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="副边耐压 V_ds"
                  value={params.vdsMaxSec_V}
                  unit="V"
                  step={10}
                  min={20}
                  onChange={(v) =>
                    onChangeParams({ vdsMaxSec_V: v, secMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="关断时间 t_f"
                  value={params.tfSec_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({ tfSec_ns: v, secMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="热阻 R_thJA"
                  value={params.rthSec_CPerW}
                  unit="°C/W"
                  step={0.5}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({ rthSec_CPerW: v, secMosfetPresetId: 'custom' })
                  }
                />
                <CompactNumericInput
                  label="单管并联 N_par,s"
                  value={nParSec}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({ nParallelSec: Math.max(1, Math.round(v)) })
                  }
                />
              </div>
            )}
          </div>
        ) : null}
      </section>

      {/* 2. Transformer Tr & Resonant Inductor Lr Magnetics */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, magnetics: !s.magnetics }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-violet-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              变压器 T_r 与谐振电感 L_r 磁件
            </span>
          </div>
          {openSection.magnetics ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.magnetics ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setActiveMag('tr')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeMag === 'tr'
                    ? 'bg-white text-violet-700 shadow-sm dark:bg-violet-500/20 dark:text-violet-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                高频变压器 T_r
              </button>
              <button
                type="button"
                onClick={() => setActiveMag('lr')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeMag === 'lr'
                    ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                谐振电感 L_r
              </button>
            </div>

            {activeMag === 'tr' ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    铁损模式
                  </span>
                  <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                    {(
                      [
                        { value: 'catalog', label: '磁芯库' },
                        { value: 'manual', label: '手动铁损' },
                      ] as { value: SrdabMagLossMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeParams({ trLossMode: opt.value })}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          params.trLossMode === opt.value
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {params.trLossMode === 'catalog' ? (
                  <div className="space-y-2">
                    <select
                      aria-label="变压器磁芯"
                      value={params.trCoreCatalogId}
                      onChange={(e) => pickCore('tr', e.target.value)}
                      className={selectCls}
                    >
                      {powerCores.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.type} · Ae {c.ae_mm2}mm²
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="变压器磁芯材料"
                        value={params.trMaterialId}
                        onChange={(e) =>
                          onChangeParams({ trMaterialId: e.target.value })
                        }
                        className={selectCls}
                      >
                        {POWER_MATERIALS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>
                      <CompactNumericInput
                        label="原边匝数 N_p"
                        value={params.trPrimaryTurns}
                        unit="Ts"
                        step={1}
                        min={1}
                        onChange={(v) =>
                          onChangeParams({
                            trPrimaryTurns: Math.max(1, Math.round(v)),
                          })
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <CompactNumericInput
                    label="变压器铁损 P_core,Tr"
                    value={params.trCoreLossManual_W}
                    unit="W"
                    step={0.5}
                    min={0}
                    onChange={(v) => onChangeParams({ trCoreLossManual_W: v })}
                  />
                )}

                <CompactNumericInput
                  label="折算副边等效绕阻 R_tr"
                  value={params.trReqSec_mOhm}
                  unit="mΩ"
                  step={0.5}
                  min={0}
                  onChange={(v) => onChangeParams({ trReqSec_mOhm: v })}
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>复用电感预设库（谐振电感 L_r）</span>
                    <button
                      type="button"
                      onClick={() => onOpenMagneticsDesigner?.()}
                      title="在独立磁件工作台中设计或编辑电感预设"
                      className="flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:border-indigo-400/40 dark:text-indigo-300"
                    >
                      <Magnet className="h-3 w-3" />
                      设计 / 管理
                    </button>
                  </div>
                  <select
                    aria-label="从电感预设库载入谐振电感"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) applyInductorPreset(e.target.value);
                    }}
                    className={selectCls}
                  >
                    <option value="">选择已有电感预设载入 L_r 参数…</option>
                    {inductorPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    铁损模式
                  </span>
                  <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                    {(
                      [
                        { value: 'catalog', label: '磁芯库' },
                        { value: 'manual', label: '手动铁损' },
                      ] as { value: SrdabMagLossMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChangeParams({ lrLossMode: opt.value })}
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          params.lrLossMode === opt.value
                            ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {params.lrLossMode === 'catalog' ? (
                  <div className="space-y-2">
                    <select
                      aria-label="谐振电感磁芯"
                      value={params.lrCoreCatalogId}
                      onChange={(e) => pickCore('lr', e.target.value)}
                      className={selectCls}
                    >
                      {powerCores.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.type} · Ae {c.ae_mm2}mm²
                        </option>
                      ))}
                    </select>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="谐振电感磁芯材料"
                        value={params.lrMaterialId}
                        onChange={(e) =>
                          onChangeParams({ lrMaterialId: e.target.value })
                        }
                        className={selectCls}
                      >
                        {POWER_MATERIALS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                      </select>
                      <CompactNumericInput
                        label="谐振电感匝数"
                        value={params.lrTurns}
                        unit="Ts"
                        step={1}
                        min={1}
                        onChange={(v) =>
                          onChangeParams({ lrTurns: Math.max(1, Math.round(v)) })
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <CompactNumericInput
                    label="电感铁损 P_core,Lr"
                    value={params.lrCoreLossManual_W}
                    unit="W"
                    step={0.5}
                    min={0}
                    onChange={(v) => onChangeParams({ lrCoreLossManual_W: v })}
                  />
                )}

                <div className="grid grid-cols-2 gap-2">
                  <CompactNumericInput
                    label="L_r DCR"
                    value={params.lrDcr_mOhm}
                    unit="mΩ"
                    step={0.5}
                    min={0}
                    onChange={(v) => onChangeParams({ lrDcr_mOhm: v })}
                  />
                  <CompactNumericInput
                    label="利兹股径 d"
                    value={params.lrWireDia_mm}
                    unit="mm"
                    step={0.05}
                    min={0.05}
                    onChange={(v) => onChangeParams({ lrWireDia_mm: v })}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <Layers className="h-3.5 w-3.5 text-emerald-500" />
                <span>C_r ESR & 环境</span>
              </div>
              <div />
              <CompactNumericInput
                label="C_r ESR"
                value={params.crEsr_mOhm}
                unit="mΩ"
                step={0.5}
                min={0}
                onChange={(v) => onChangeParams({ crEsr_mOhm: v })}
              />
              <CompactNumericInput
                label="环境温度 T_amb"
                value={params.tAmb_C}
                unit="°C"
                step={5}
                min={-20}
                onChange={(v) => onChangeParams({ tAmb_C: v })}
              />
            </div>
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
