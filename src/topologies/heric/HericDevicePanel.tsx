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
  CORE_MATERIALS,
  CORE_SERIES,
  POWER_MATERIALS,
  findCore,
} from '../../data/magneticsData';
import {
  cloneMosfetPreset,
  type MosfetPreset,
} from '../../presets/devicePresets';
import { loadInductorPresetLibrary } from '../../presets/inductorPresetLibrary';
import {
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../../presets/presetLibrary';
import type { InductorParams, MosfetParams } from '../../types/components';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import { applyInductorPresetToTopologyParams } from '../../utils/topologyMagneticsBridge';
import type { HericInductorLossMode, HericParams } from './engine';

interface HericDevicePanelProps {
  params: HericParams;
  onChangeParams: (patch: Partial<HericParams>) => void;
  onOpenMagneticsDesigner?: (seed?: {
    presetId?: string;
    inductor?: InductorParams;
  }) => void;
}

function presetToMainPatch(preset: MosfetPreset): Partial<HericParams> {
  const p = preset.params;
  return {
    mainMosfetPresetId: preset.id,
    vdsMaxMain_V: p.vdsMax_V ?? 650,
    rdsOnMain_mOhm: p.rdsOn25_mOhm,
    alphaMain_pctPerC: p.alpha_pctPerC,
    trMain_ns: p.tr_ns,
    tfMain_ns: p.tf_ns,
    cossMain_pF: p.coss_pF,
    qgMain_nC: p.qg_nC,
    vgsMain_V: p.vgs_V,
    vsdMain_V: p.vsd_V,
    rthMain_CPerW: p.rthJA_CPerW,
  };
}

function presetToBypassPatch(preset: MosfetPreset): Partial<HericParams> {
  const p = preset.params;
  return {
    bypassMosfetPresetId: preset.id,
    vdsMaxBypass_V: p.vdsMax_V ?? 650,
    rdsOnBypass_mOhm: p.rdsOn25_mOhm,
    alphaBypass_pctPerC: p.alpha_pctPerC,
    cossBypass_pF: p.coss_pF,
    qgBypass_nC: p.qg_nC,
    vgsBypass_V: p.vgs_V,
    vsdBypass_V: p.vsd_V,
    rthBypass_CPerW: p.rthJA_CPerW,
  };
}

const selectCls =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

export function HericDevicePanel({
  params,
  onChangeParams,
  onOpenMagneticsDesigner,
}: HericDevicePanelProps) {
  const [openSection, setOpenSection] = useState({
    mosfet: true,
    magnetics: true,
    filterCap: false,
  });
  const [activeGroup, setActiveGroup] = useState<'main' | 'bypass'>('main');
  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [inductorPresets, setInductorPresets] = useState(() =>
    loadInductorPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);
  const [coreSeries, setCoreSeries] = useState<string>('all');
  const [coreSearch, setCoreSearch] = useState('');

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

  const activePresetId =
    activeGroup === 'main'
      ? params.mainMosfetPresetId
      : params.bypassMosfetPresetId;
  const activePreset = presets.find((p) => p.id === activePresetId);
  const nParMain = Math.max(1, Math.round(params.nParallelMain || 1));
  const nParBypass = Math.max(1, Math.round(params.nParallelBypass || 1));

  const selectedCore = useMemo(
    () => findCore(params.lfCoreCatalogId || undefined),
    [params.lfCoreCatalogId],
  );
  const selectedMat = useMemo(
    () => CORE_MATERIALS.find((m) => m.id === params.lfMaterialId),
    [params.lfMaterialId],
  );

  const filteredCores = useMemo(() => {
    const q = coreSearch.trim().toLowerCase();
    const list = CORE_CATALOG.filter(
      (c) =>
        (coreSeries === 'all' || c.series === coreSeries) &&
        (!q ||
          c.type.toLowerCase().includes(q) ||
          c.series.toLowerCase().includes(q)),
    ).slice(0, 250);
    if (
      params.lfCoreCatalogId &&
      !list.some((c) => c.id === params.lfCoreCatalogId)
    ) {
      const sel = findCore(params.lfCoreCatalogId);
      if (sel) list.unshift(sel);
    }
    return list;
  }, [coreSeries, coreSearch, params.lfCoreCatalogId]);

  const groupedCores = useMemo(() => {
    const map = new Map<string, typeof filteredCores>();
    for (const c of filteredCores) {
      const arr = map.get(c.series) ?? [];
      arr.push(c);
      map.set(c.series, arr);
    }
    return [...map.entries()];
  }, [filteredCores]);

  const pickCatalogCore = (id: string) => {
    const c = findCore(id);
    if (!c) {
      onChangeParams({ lfCoreCatalogId: '' });
      return;
    }
    const ae = c.ae_mm2;
    const le = c.le_mm ?? (c.c1_mm_inv ? c.c1_mm_inv * ae : params.lfLe_mm);
    const ve = c.ve_mm3 ?? ae * le;
    onChangeParams({
      lfCoreCatalogId: id,
      lfAe_mm2: ae,
      lfLe_mm: le,
      lfVe_mm3: ve,
    });
  };

  const applyInductorPreset = (presetId: string) => {
    const found = inductorPresets.find((p) => p.id === presetId);
    if (!found) return;
    const patch = applyInductorPresetToTopologyParams('heric', found);
    if (patch) {
      onChangeParams(patch as Partial<HericParams>);
    }
  };

  const applyMosfetPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    if (activeGroup === 'main') {
      onChangeParams(presetToMainPatch(preset));
    } else {
      onChangeParams(presetToBypassPatch(preset));
    }
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    const patch: Partial<HericParams> = {};
    if (params.mainMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.mainMosfetPresetId);
      if (!p) patch.mainMosfetPresetId = 'custom';
      else Object.assign(patch, presetToMainPatch(p));
    }
    if (params.bypassMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.bypassMosfetPresetId);
      if (!p) patch.bypassMosfetPresetId = 'custom';
      else Object.assign(patch, presetToBypassPatch(p));
    }
    if (Object.keys(patch).length > 0) {
      onChangeParams(patch);
    }
  };

  const seedFromCurrent: MosfetParams = activePreset
    ? { ...activePreset.params }
    : {
        ...cloneMosfetPreset('imza65r027m1h'),
        presetId: 'custom',
        name: activeGroup === 'main' ? '自定义主桥 MOSFET' : '自定义旁路 MOSFET',
        vdsMax_V:
          activeGroup === 'main' ? params.vdsMaxMain_V : params.vdsMaxBypass_V,
        rdsOn25_mOhm:
          activeGroup === 'main'
            ? params.rdsOnMain_mOhm
            : params.rdsOnBypass_mOhm,
        coss_pF:
          activeGroup === 'main' ? params.cossMain_pF : params.cossBypass_pF,
        tr_ns: activeGroup === 'main' ? params.trMain_ns : 15,
        tf_ns: activeGroup === 'main' ? params.tfMain_ns : 15,
        qg_nC: activeGroup === 'main' ? params.qgMain_nC : params.qgBypass_nC,
        vgs_V: activeGroup === 'main' ? params.vgsMain_V : params.vgsBypass_V,
        vsd_V: activeGroup === 'main' ? params.vsdMain_V : params.vsdBypass_V,
        rthJA_CPerW:
          activeGroup === 'main' ? params.rthMain_CPerW : params.rthBypass_CPerW,
        nParallel: activeGroup === 'main' ? nParMain : nParBypass,
      };

  const mIndex =
    params.vDc_V > 0 ? (Math.SQRT2 * params.vGridRms_V) / params.vDc_V : 0;

  return (
    <div className="space-y-3">
      {/* Derived Quick Strip */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-center shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            调制度 M
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              mIndex > 1
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-cyan-700 dark:text-cyan-300'
            }`}
          >
            {mIndex.toFixed(3)}
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            总电感 L_tot
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {(params.lfSingle_uH * 2).toFixed(0)} µH
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            共模电压 V_CM
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {(params.vDc_V / 2).toFixed(0)} V
          </div>
        </div>
      </div>

      {/* 1. MOSFET Device Presets (Main Bridge Q1-Q4 & AC Bypass Q5-Q6) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              功率 MOSFET 分组选型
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
                onClick={() => setActiveGroup('main')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeGroup === 'main'
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                主全桥 Q1~Q4
              </button>
              <button
                type="button"
                onClick={() => setActiveGroup('bypass')}
                className={`rounded-md py-1 text-xs font-semibold transition ${
                  activeGroup === 'bypass'
                    ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                交流旁路 Q5~Q6
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>复用 MOSFET 预设库</span>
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
                      activeGroup === 'main'
                        ? { mainMosfetPresetId: 'custom' }
                        : { bypassMosfetPresetId: 'custom' },
                    );
                  } else {
                    applyMosfetPreset(v);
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

            {activeGroup === 'main' ? (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="R_ds(on) @25°C"
                  value={params.rdsOnMain_mOhm}
                  unit="mΩ"
                  step={1}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnMain_mOhm: v,
                      mainMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="额定耐压 V_ds"
                  value={params.vdsMaxMain_V}
                  unit="V"
                  step={50}
                  min={100}
                  onChange={(v) =>
                    onChangeParams({
                      vdsMaxMain_V: v,
                      mainMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="开通时间 t_r"
                  value={params.trMain_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      trMain_ns: v,
                      mainMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="关断时间 t_f"
                  value={params.tfMain_ns}
                  unit="ns"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      tfMain_ns: v,
                      mainMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="结到环境 R_thJA"
                  value={params.rthMain_CPerW}
                  unit="°C/W"
                  step={0.5}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({
                      rthMain_CPerW: v,
                      mainMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="单管并联 N_par"
                  value={nParMain}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      nParallelMain: Math.max(1, Math.round(v)),
                    })
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <CompactNumericInput
                  label="R_ds(on) @25°C"
                  value={params.rdsOnBypass_mOhm}
                  unit="mΩ"
                  step={1}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({
                      rdsOnBypass_mOhm: v,
                      bypassMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="额定耐压 V_ds"
                  value={params.vdsMaxBypass_V}
                  unit="V"
                  step={50}
                  min={100}
                  onChange={(v) =>
                    onChangeParams({
                      vdsMaxBypass_V: v,
                      bypassMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="体二极管 V_sd"
                  value={params.vsdBypass_V}
                  unit="V"
                  step={0.1}
                  min={0.3}
                  onChange={(v) =>
                    onChangeParams({
                      vsdBypass_V: v,
                      bypassMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="结到环境 R_thJA"
                  value={params.rthBypass_CPerW}
                  unit="°C/W"
                  step={0.5}
                  min={0.5}
                  onChange={(v) =>
                    onChangeParams({
                      rthBypass_CPerW: v,
                      bypassMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="栅极电荷 Q_g"
                  value={params.qgBypass_nC}
                  unit="nC"
                  step={5}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      qgBypass_nC: v,
                      bypassMosfetPresetId: 'custom',
                    })
                  }
                />
                <CompactNumericInput
                  label="单管并联 N_par"
                  value={nParBypass}
                  unit="颗"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      nParallelBypass: Math.max(1, Math.round(v)),
                    })
                  }
                />
              </div>
            )}

            <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
              {activeGroup === 'main' ? (
                <>
                  主全桥 Q1~Q4（共 {4 * nParMain} 颗）承担高频 PWM 斩波与能量传输；每半周期两管串联导通。
                </>
              ) : (
                <>
                  交流旁路 Q5~Q6（共 {2 * nParBypass} 颗）共源极背靠背连接于 A/B 之间，在零矢量期间续流并阻断直流母线共模回路。
                </>
              )}
            </div>
          </div>
        ) : null}
      </section>

      {/* 2. Symmetric Output Filter Inductors Lf1 / Lf2 (Reusing Magnetics Catalog & Inductor Presets) */}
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
              对称滤波电感 L_f1 / L_f2（×2 颗）
            </span>
          </div>
          {openSection.magnetics ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.magnetics ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            {/* Quick import from shared inductor preset library */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>复用电感预设库（单颗磁件）</span>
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
                aria-label="从电感预设库载入"
                value=""
                onChange={(e) => {
                  if (e.target.value) applyInductorPreset(e.target.value);
                }}
                className={selectCls}
              >
                <option value="">选择已有电感预设载入参数…</option>
                {inductorPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Loss mode toggle */}
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                铁损计算模式
              </span>
              <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                {(
                  [
                    { value: 'catalog', label: '磁芯库 Steinmetz' },
                    { value: 'manual', label: '手动单颗铁损' },
                  ] as { value: HericInductorLossMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeParams({ lfLossMode: opt.value })}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                      params.lfLossMode === opt.value
                        ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {params.lfLossMode === 'catalog' ? (
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  <select
                    aria-label="电感磁芯系列"
                    value={coreSeries}
                    onChange={(e) => setCoreSeries(e.target.value)}
                    className={`${selectCls} w-24 shrink-0`}
                  >
                    <option value="all">全部系列</option>
                    {CORE_SERIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={coreSearch}
                    onChange={(e) => setCoreSearch(e.target.value)}
                    placeholder="搜索磁芯，如 PQ40、EE42…"
                    className={`${selectCls} min-w-0 flex-1`}
                  />
                </div>
                <select
                  aria-label="选择滤波电感磁芯"
                  value={params.lfCoreCatalogId}
                  onChange={(e) => pickCatalogCore(e.target.value)}
                  className={selectCls}
                >
                  <option value="" disabled>
                    选择磁芯型号（{filteredCores.length} 个匹配）
                  </option>
                  {groupedCores.map(([series, cores]) => (
                    <optgroup key={series} label={series}>
                      {cores.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.type} · Ae {c.ae_mm2}mm²
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {selectedCore ? (
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <span>Ae {params.lfAe_mm2}mm²</span>
                    <span>Ve {(params.lfVe_mm3 / 1000).toFixed(2)}cm³</span>
                    {selectedMat ? (
                      <span>
                        {selectedMat.id} Bs {selectedMat.bs_mT['100']}mT@100°C
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      磁芯材料
                    </span>
                    <select
                      aria-label="滤波电感磁芯材料"
                      value={params.lfMaterialId}
                      onChange={(e) =>
                        onChangeParams({ lfMaterialId: e.target.value })
                      }
                      className={selectCls}
                    >
                      {POWER_MATERIALS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id}
                          {m.equivalents.TDK ? ` (≈${m.equivalents.TDK})` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <CompactNumericInput
                    label="单颗匝数 N"
                    value={params.lfTurns}
                    unit="Ts"
                    step={1}
                    min={1}
                    onChange={(v) =>
                      onChangeParams({ lfTurns: Math.max(1, Math.round(v)) })
                    }
                  />
                </div>
              </div>
            ) : (
              <CompactNumericInput
                label="单颗铁损 P_core (×2统计)"
                value={params.lfCoreLossManual_W}
                unit="W"
                step={0.2}
                min={0}
                onChange={(v) => onChangeParams({ lfCoreLossManual_W: v })}
              />
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <CompactNumericInput
                label="单颗 DCR @25°C"
                value={params.lfDcr25_mOhm}
                unit="mΩ"
                step={1}
                min={0.5}
                onChange={(v) => onChangeParams({ lfDcr25_mOhm: v })}
              />
              <CompactNumericInput
                label="导线股径 d"
                value={params.lfWireDia_mm}
                unit="mm"
                step={0.05}
                min={0.05}
                onChange={(v) => onChangeParams({ lfWireDia_mm: v })}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Output Filter Capacitor Cf & Thermal */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, filterCap: !s.filterCap }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              滤波电容 C_f 与环境温度
            </span>
          </div>
          {openSection.filterCap ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.filterCap ? (
          <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <CompactNumericInput
              label="滤波电容 C_f"
              value={params.cf_uF}
              unit="µF"
              step={0.5}
              min={0.1}
              onChange={(v) => onChangeParams({ cf_uF: v })}
            />
            <CompactNumericInput
              label="C_f ESR"
              value={params.cfEsr_mOhm}
              unit="mΩ"
              step={1}
              min={0}
              onChange={(v) => onChangeParams({ cfEsr_mOhm: v })}
            />
            <CompactNumericInput
              label="环境温度 T_amb"
              value={params.tAmb_C}
              unit="°C"
              step={5}
              min={-20}
              onChange={(v) => onChangeParams({ tAmb_C: v })}
            />
            <CompactNumericInput
              label="电感热阻 R_th"
              value={params.lfRth_CPerW}
              unit="°C/W"
              step={1}
              min={1}
              onChange={(v) => onChangeParams({ lfRth_CPerW: v })}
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
            applyMosfetPreset(id);
            setManagerOpen(false);
          }}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}
    </div>
  );
}
