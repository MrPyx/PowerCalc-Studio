import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Grid2x2,
  Layers,
  Plus,
  Settings2,
  Shield,
  Star,
  Trash2,
  Wand2,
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
import {
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../../presets/presetLibrary';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import type { MosfetParams } from '../../types/components';
import {
  buildWindingsPatch,
  calculateFlyback,
  estimateMlt_mm,
  parseSecondaryWindings,
  type FlybackParams,
  type FlybackSecondaryWinding,
  type FlybackSecRectMode,
} from './engine';

interface FlybackDevicePanelProps {
  params: FlybackParams;
  onChangeParams: (patch: Partial<FlybackParams>) => void;
}

function presetToPriPatch(preset: MosfetPreset): Partial<FlybackParams> {
  const p = preset.params;
  return {
    priMosfetPresetId: preset.id,
    vdsRated_V: p.vdsMax_V ?? 650,
    rdsOn_mOhm: p.rdsOn25_mOhm,
    tr_ns: p.tr_ns,
    tf_ns: p.tf_ns,
    coss_pF: p.coss_pF,
    qg_nC: p.qg_nC,
    vgs_V: p.vgs_V,
    rth_CPerW: p.rthJA_CPerW,
  };
}

const ARRAY_COUNTS = [1, 2, 3, 4] as const;
const MAX_WINDINGS = 6;
const selectCls =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

export function FlybackDevicePanel({
  params,
  onChangeParams,
}: FlybackDevicePanelProps) {
  const [openSection, setOpenSection] = useState({
    windings: true,
    transformer: true,
    array: true,
    mosfet: false,
    clamp: true,
  });

  const [coreSeries, setCoreSeries] = useState<string>('all');
  const [coreSearch, setCoreSearch] = useState('');
  const [primaryTurnsFocused, setPrimaryTurnsFocused] = useState(false);
  const [primaryTurnsDraft, setPrimaryTurnsDraft] = useState(() =>
    String(Number.isFinite(params.xfmrPrimaryTurns) ? params.xfmrPrimaryTurns : 1),
  );

  useEffect(() => {
    if (!primaryTurnsFocused) {
      setPrimaryTurnsDraft(
        String(Number.isFinite(params.xfmrPrimaryTurns) ? params.xfmrPrimaryTurns : 1),
      );
    }
  }, [params.xfmrPrimaryTurns, primaryTurnsFocused]);

  const commitPrimaryTurns = () => {
    const trimmed = primaryTurnsDraft.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed)) {
      const clamped = Math.max(1, Math.round(parsed));
      onChangeParams({ xfmrPrimaryTurns: clamped });
      setPrimaryTurnsDraft(String(clamped));
    } else {
      setPrimaryTurnsDraft(
        String(Number.isFinite(params.xfmrPrimaryTurns) ? params.xfmrPrimaryTurns : 1),
      );
    }
  };

  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);

  const liveCalc = useMemo(() => calculateFlyback(params), [params]);
  const xfmr = liveCalc.nominal.transformer;

  const isCatalogCore = Boolean(params.xfmrCoreCatalogId);
  const selectedCore = useMemo(
    () => findCore(params.xfmrCoreCatalogId || undefined),
    [params.xfmrCoreCatalogId],
  );
  const selectedMat = useMemo(
    () => CORE_MATERIALS.find((m) => m.id === params.xfmrMaterialId),
    [params.xfmrMaterialId],
  );
  const catalogMissingVe =
    isCatalogCore &&
    selectedCore &&
    (selectedCore.ve_mm3 === null || selectedCore.le_mm === null);

  const filteredCores = useMemo(() => {
    const q = coreSearch.trim().toLowerCase();
    const list = CORE_CATALOG.filter(
      (c) =>
        (coreSeries === 'all' || c.series === coreSeries) &&
        (!q ||
          c.type.toLowerCase().includes(q) ||
          c.series.toLowerCase().includes(q)),
    ).slice(0, 300);
    if (
      params.xfmrCoreCatalogId &&
      !list.some((c) => c.id === params.xfmrCoreCatalogId)
    ) {
      const sel = findCore(params.xfmrCoreCatalogId);
      if (sel) list.unshift(sel);
    }
    return list;
  }, [coreSeries, coreSearch, params.xfmrCoreCatalogId]);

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
      onChangeParams({ xfmrCoreCatalogId: '' });
      return;
    }
    const ae = c.ae_mm2;
    const le = c.le_mm ?? (c.c1_mm_inv ? c.c1_mm_inv * ae : params.xfmrLe_mm);
    const ve = c.ve_mm3 ?? ae * le;
    onChangeParams({
      xfmrCoreCatalogId: id,
      xfmrAe_mm2: ae,
      xfmrLe_mm: le,
      xfmrVe_mm3: ve,
      xfmrMlt_mm: estimateMlt_mm(ae),
    });
  };

  useEffect(() => {
    saveMosfetPresetLibrary(presets);
  }, [presets]);

  useEffect(() => {
    const sync = () => setPresets(loadMosfetPresetLibrary());
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, []);

  const windings = useMemo(() => parseSecondaryWindings(params), [params]);
  const mainFbWinding =
    windings.find((w) => w.isMainFeedback) ?? windings[0];

  const nS = Math.max(1, Math.min(4, Math.round(params.nSeries || 1)));
  const nP = Math.max(1, Math.min(4, Math.round(params.nParallel || 1)));
  const pOutTotal_W = windings.reduce(
    (s, w) => s + Math.max(0, w.vOut_V * w.iOut_A),
    0,
  );
  const vfMainEff =
    mainFbWinding.rectMode === 'diode' ? Math.max(0, mainFbWinding.vf_V) : 0;
  const vOr_V = mainFbWinding.turnsRatio_n * (mainFbWinding.vOut_V + vfMainEff);
  const lLk_uH = (Math.max(0, params.kLk_pct) / 100) * params.lm_uH;
  const clampInvalid = params.vClamp_V <= vOr_V;

  const activePriPreset = presets.find((p) => p.id === params.priMosfetPresetId);

  const commitWindings = (next: FlybackSecondaryWinding[]) => {
    onChangeParams(buildWindingsPatch(next));
  };

  const updateWinding = (
    id: string,
    patch: Partial<FlybackSecondaryWinding>,
  ) => {
    const next = windings.map((w) => (w.id === id ? { ...w, ...patch } : w));
    commitWindings(next);
  };

  const setMainFeedback = (id: string) => {
    const next = windings.map((w) => ({
      ...w,
      isMainFeedback: w.id === id,
    }));
    commitWindings(next);
  };

  const addWinding = () => {
    if (windings.length >= MAX_WINDINGS) return;
    const defaultV = windings.length === 1 ? 15 : windings.length === 2 ? 5 : 12;
    const defaultVf = 0.65;
    const matchedN =
      vOr_V > 0
        ? Number((vOr_V / (defaultV + defaultVf)).toFixed(2))
        : 15;
    const newWinding: FlybackSecondaryWinding = {
      id: `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: `辅助输出 +${defaultV}V`,
      vOut_V: defaultV,
      iOut_A: 2,
      turnsRatio_n: Math.max(0.5, matchedN),
      rectMode: 'diode',
      vf_V: defaultVf,
      rdsOn_mOhm: 5.0,
      qg_nC: 60,
      vgs_V: 10,
      isMainFeedback: false,
    };
    commitWindings([...windings, newWinding]);
  };

  const removeWinding = (id: string) => {
    if (windings.length <= 1) return;
    const next = windings.filter((w) => w.id !== id);
    commitWindings(next);
  };

  const applyPriPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    onChangeParams(presetToPriPatch(preset));
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    if (params.priMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.priMosfetPresetId);
      if (!p) onChangeParams({ priMosfetPresetId: 'custom' });
      else onChangeParams(presetToPriPatch(p));
    }
  };

  const seedFromCurrent: MosfetParams = activePriPreset
    ? { ...activePriPreset.params }
    : {
        ...cloneMosfetPreset('c3m0032120d'),
        presetId: 'custom',
        name: '自定义原边 MOSFET',
        vdsMax_V: params.vdsRated_V,
        rdsOn25_mOhm: params.rdsOn_mOhm,
        tr_ns: params.tr_ns,
        tf_ns: params.tf_ns,
        coss_pF: params.coss_pF,
        qg_nC: params.qg_nC,
        vgs_V: params.vgs_V,
        rthJA_CPerW: params.rth_CPerW,
      };

  return (
    <div className="space-y-3">
      {/* Live Derived Quantities Banner */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-center shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">总输出 P_out</div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-cyan-700 dark:text-cyan-300">
            {pOutTotal_W.toFixed(1)} W
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">主反馈 V_or</div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-violet-700 dark:text-violet-300">
            {vOr_V.toFixed(1)} V
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">原边漏感 L_lk</div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {lLk_uH.toFixed(1)} µH
          </div>
        </div>
      </div>

      {/* 1. Secondary Multi-Winding Outputs */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, windings: !s.windings }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              副边多绕组输出配置
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              {windings.length} 路绕组
            </span>
            {openSection.windings ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </div>
        </button>

        {openSection.windings ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3 dark:border-slate-800/80">
            {windings.map((w, idx) => {
              const vfEff = w.rectMode === 'diode' ? Math.max(0, w.vf_V) : 0;
              const vOrOwn = w.turnsRatio_n * (w.vOut_V + vfEff);
              const idealN =
                w.vOut_V + vfEff > 1e-6 ? vOr_V / (w.vOut_V + vfEff) : w.turnsRatio_n;
              const mismatchPct =
                vOr_V > 1e-6 ? (Math.abs(vOrOwn - vOr_V) / vOr_V) * 100 : 0;
              const pW = Math.max(0, w.vOut_V * w.iOut_A);

              return (
                <div
                  key={w.id}
                  className={`space-y-2 rounded-lg border p-2.5 transition ${
                    w.isMainFeedback
                      ? 'border-amber-500/45 bg-amber-500/5 dark:border-amber-400/40 dark:bg-amber-950/15'
                      : 'border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/50'
                  }`}
                >
                  {/* Winding Header: Custom Name + Main FB Selector + Delete */}
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={w.name}
                      aria-label={`绕组 ${idx + 1} 名称`}
                      onChange={(e) => updateWinding(w.id, { name: e.target.value })}
                      placeholder="输入输出名称"
                      className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setMainFeedback(w.id)}
                      title={
                        w.isMainFeedback
                          ? '当前主反馈稳压绕组'
                          : '设为主反馈绕组（决定 V_or 与占空比）'
                      }
                      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-bold transition ${
                        w.isMainFeedback
                          ? 'border-amber-500/60 bg-amber-500/20 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 bg-white text-slate-500 hover:border-amber-400/50 hover:text-amber-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                      }`}
                    >
                      <Star
                        className={`h-3 w-3 ${w.isMainFeedback ? 'fill-amber-500 text-amber-500' : ''}`}
                      />
                      {w.isMainFeedback ? '主反馈' : '设为主反馈'}
                    </button>
                    {windings.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeWinding(w.id)}
                        title="删除该输出绕组"
                        aria-label={`删除绕组 ${w.name}`}
                        className="rounded-md p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  {/* V_out, I_out, turnsRatio_n */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <CompactNumericInput
                      label="V_out"
                      value={w.vOut_V}
                      unit="V"
                      step={0.5}
                      min={0.5}
                      onChange={(v) => updateWinding(w.id, { vOut_V: v })}
                    />
                    <CompactNumericInput
                      label="I_out"
                      value={w.iOut_A}
                      unit="A"
                      step={0.5}
                      min={0}
                      onChange={(v) => updateWinding(w.id, { iOut_A: v })}
                    />
                    <CompactNumericInput
                      label="匝比 n"
                      value={w.turnsRatio_n}
                      step={0.1}
                      min={0.2}
                      onChange={(v) => updateWinding(w.id, { turnsRatio_n: v })}
                    />
                  </div>

                  {/* Per-winding Rectifier Mode + Params */}
                  <div className="flex items-center gap-1.5">
                    <div className="grid w-[124px] shrink-0 grid-cols-2 gap-0.5 rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                      {(
                        [
                          { value: 'diode', label: '二极管' },
                          { value: 'sr', label: 'SR' },
                        ] as { value: FlybackSecRectMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateWinding(w.id, { rectMode: opt.value })}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                            w.rectMode === opt.value
                              ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {w.rectMode === 'diode' ? (
                      <div className="flex-1">
                        <CompactNumericInput
                          label="压降 V_f"
                          value={w.vf_V}
                          unit="V"
                          step={0.05}
                          min={0.1}
                          onChange={(v) => updateWinding(w.id, { vf_V: v })}
                        />
                      </div>
                    ) : (
                      <div className="grid flex-1 grid-cols-2 gap-1">
                        <CompactNumericInput
                          label="R_ds(on)"
                          value={w.rdsOn_mOhm}
                          unit="mΩ"
                          step={0.5}
                          min={0.2}
                          onChange={(v) => updateWinding(w.id, { rdsOn_mOhm: v })}
                        />
                        <CompactNumericInput
                          label="Q_g"
                          value={w.qg_nC}
                          unit="nC"
                          step={5}
                          min={1}
                          onChange={(v) => updateWinding(w.id, { qg_nC: v })}
                        />
                      </div>
                    )}
                  </div>

                  {/* Per-winding derived strip + Auto-Match Turns Ratio Button */}
                  <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    <span>
                      P={pW.toFixed(1)}W · V_or={vOrOwn.toFixed(1)}V
                    </span>
                    {!w.isMainFeedback && mismatchPct > 2 ? (
                      <button
                        type="button"
                        onClick={() =>
                          updateWinding(w.id, {
                            turnsRatio_n: Number(Math.max(0.2, idealN).toFixed(2)),
                          })
                        }
                        className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
                      >
                        <Wand2 className="h-2.5 w-2.5" />
                        匹配主反馈 (n={idealN.toFixed(2)})
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {windings.length < MAX_WINDINGS ? (
              <button
                type="button"
                onClick={addWinding}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-emerald-500/45 bg-emerald-500/5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-500/15 dark:text-emerald-300"
              >
                <Plus className="h-3.5 w-3.5" />
                新增副边输出绕组 ({windings.length}/{MAX_WINDINGS})
              </button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 1.5 Transformer Magnetics & Shared Core Catalog */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, transformer: !s.transformer }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-violet-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              变压器磁件与磁芯库选型
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-violet-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-violet-700 dark:text-violet-300">
              {selectedCore ? selectedCore.type : '自定义'} · {params.xfmrMaterialId}
            </span>
            {openSection.transformer ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </div>
        </button>

        {openSection.transformer ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3 dark:border-slate-800/80">
            {/* Core Source Toggle */}
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                磁芯尺寸来源（复用佰磁磁芯库）
              </span>
              <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                {(
                  [
                    { value: 'catalog', label: '佰磁磁芯库' },
                    { value: 'custom', label: '自定义' },
                  ] as const
                ).map((opt) => {
                  const active =
                    (opt.value === 'catalog' && isCatalogCore) ||
                    (opt.value === 'custom' && !isCatalogCore);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        if (opt.value === 'custom') {
                          onChangeParams({ xfmrCoreCatalogId: '' });
                        } else {
                          pickCatalogCore(selectedCore?.id ?? 'PQ1/PQ35/35');
                        }
                      }}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                        active
                          ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {isCatalogCore ? (
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  <select
                    aria-label="变压器磁芯系列筛选"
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
                    placeholder="搜索型号，如 PQ35、EE25…"
                    aria-label="搜索变压器磁芯型号"
                    className={`${selectCls} min-w-0 flex-1`}
                  />
                </div>
                <select
                  aria-label="选择变压器磁芯型号"
                  value={params.xfmrCoreCatalogId}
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
                          {c.type}
                          {c.variant ? ` (版本${c.variant})` : ''} · Ae {c.ae_mm2}mm²
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {selectedCore ? (
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <span>Ae {params.xfmrAe_mm2}mm²</span>
                    <span>Le {params.xfmrLe_mm.toFixed(1)}mm</span>
                    <span>Ve {(params.xfmrVe_mm3 / 1000).toFixed(2)}cm³</span>
                    {selectedCore.weight_g_per_set ? (
                      <span>磁芯 {selectedCore.weight_g_per_set}g</span>
                    ) : null}
                    {selectedCore.al_nH_per_N2[params.xfmrMaterialId] ? (
                      <span>
                        AL(无隙) {selectedCore.al_nH_per_N2[params.xfmrMaterialId]}nH/N²
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {catalogMissingVe ? (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400">
                    源目录该型号缺 Le/Ve，已按 Ae·Le 近似，请核对
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                <CompactNumericInput
                  label="截面积 A_e"
                  value={params.xfmrAe_mm2}
                  unit="mm²"
                  step={5}
                  min={1}
                  onChange={(v) =>
                    onChangeParams({
                      xfmrAe_mm2: v,
                      xfmrVe_mm3: v * params.xfmrLe_mm,
                      xfmrMlt_mm: estimateMlt_mm(v),
                    })
                  }
                />
                <CompactNumericInput
                  label="磁路长 L_e"
                  value={params.xfmrLe_mm}
                  unit="mm"
                  step={1}
                  min={5}
                  onChange={(v) =>
                    onChangeParams({
                      xfmrLe_mm: v,
                      xfmrVe_mm3: params.xfmrAe_mm2 * v,
                    })
                  }
                />
                <CompactNumericInput
                  label="体积 V_e"
                  value={params.xfmrVe_mm3}
                  unit="mm³"
                  step={100}
                  min={0}
                  onChange={(v) => onChangeParams({ xfmrVe_mm3: v })}
                />
              </div>
            )}

            {/* Core Material & Primary Turns */}
            <div className="grid grid-cols-2 items-end gap-2">
              <label className="block space-y-1">
                <span className="flex h-5 items-center text-[11px] text-slate-500 dark:text-slate-400">
                  磁芯材料
                </span>
                <select
                  aria-label="变压器磁芯材料"
                  value={params.xfmrMaterialId}
                  onChange={(e) =>
                    onChangeParams({ xfmrMaterialId: e.target.value })
                  }
                  className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <optgroup label="功率铁氧体">
                    {POWER_MATERIALS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.id}
                        {m.equivalents.TDK ? ` (≈${m.equivalents.TDK})` : ''}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="高导磁（非功率）">
                    {CORE_MATERIALS.filter((m) => m.class === 'high_mu').map(
                      (m) => (
                        <option key={m.id} value={m.id}>
                          {m.id}
                        </option>
                      ),
                    )}
                  </optgroup>
                </select>
              </label>

              <div className="space-y-1">
                <div className="flex h-5 items-center justify-between gap-1 text-[11px]">
                  <span className="truncate text-slate-500 dark:text-slate-400">
                    原边匝数 N_p
                  </span>
                  {liveCalc.valid ? (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeParams({
                          xfmrPrimaryTurns: liveCalc.transformerRecPrimaryTurns,
                        })
                      }
                      title="按最恶劣输入下 70% B_sat 推荐最小原边匝数"
                      className="shrink-0 rounded border border-violet-500/35 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-semibold text-violet-700 hover:bg-violet-500/20 dark:text-violet-300"
                    >
                      推荐 {liveCalc.transformerRecPrimaryTurns}Ts
                    </button>
                  ) : null}
                </div>
                <div className="flex h-8 items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500/30 dark:border-slate-700/80 dark:bg-slate-900">
                  <input
                    type="number"
                    aria-label="原边匝数 N_p"
                    value={primaryTurnsDraft}
                    min={1}
                    step={1}
                    onFocus={() => setPrimaryTurnsFocused(true)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPrimaryTurnsDraft(raw);
                      const trimmed = raw.trim();
                      const v = Number(trimmed);
                      if (trimmed !== '' && Number.isFinite(v) && v >= 1) {
                        onChangeParams({
                          xfmrPrimaryTurns: Math.round(v),
                        });
                      }
                    }}
                    onBlur={() => {
                      setPrimaryTurnsFocused(false);
                      commitPrimaryTurns();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full min-w-0 bg-transparent font-mono text-xs font-semibold tabular-nums text-slate-900 outline-none dark:text-slate-100"
                  />
                  <span className="ml-1 shrink-0 font-mono text-[10px] text-slate-400 dark:text-slate-500">
                    Ts
                  </span>
                </div>
              </div>
            </div>

            {selectedMat ? (
              <p className="text-[10px] text-slate-400 dark:text-slate-500">
                {selectedMat.id}: Bs {selectedMat.bs_mT['25']}/
                {selectedMat.bs_mT['100']}mT (25/100°C) · Pcv@100kHz,200mT,100°C ={' '}
                {selectedMat.pcv_kW_per_m3['100'] ?? '—'}kW/m³
              </p>
            ) : null}

            {/* Winding Design Parameters */}
            <div className="grid grid-cols-2 gap-2">
              <CompactNumericInput
                label="磁件温度 T_core"
                value={params.xfmrTemp_C}
                unit="°C"
                step={5}
                min={20}
                onChange={(v) => onChangeParams({ xfmrTemp_C: v })}
              />
              <CompactNumericInput
                label="平均匝长 MLT"
                value={params.xfmrMlt_mm}
                unit="mm"
                step={1}
                min={5}
                onChange={(v) => onChangeParams({ xfmrMlt_mm: v })}
              />
              <CompactNumericInput
                label="电流密度 J"
                value={params.xfmrCurrentDensity_A_mm2}
                unit="A/mm²"
                step={0.5}
                min={1}
                onChange={(v) =>
                  onChangeParams({ xfmrCurrentDensity_A_mm2: v })
                }
              />
              <CompactNumericInput
                label="交流系数 R_ac/R_dc"
                value={params.xfmrRacRdc}
                step={0.1}
                min={1}
                onChange={(v) => onChangeParams({ xfmrRacRdc: Math.max(1, v) })}
              />
            </div>

            {/* Live Magnetics Telemetry Strip */}
            {liveCalc.valid ? (
              <div className="space-y-1.5 rounded-lg bg-slate-50 px-2.5 py-2 dark:bg-slate-950">
                <div className="flex items-center justify-between font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
                  <span>B_ac {xfmr.bac_mT.toFixed(1)}mT</span>
                  <span>
                    B_pk {liveCalc.transformerWorstBpk_mT.toFixed(0)} /{' '}
                    {xfmr.bsat_mT.toFixed(0)}mT
                  </span>
                  <span className="text-violet-700 dark:text-violet-300">
                    气隙 {xfmr.airGap_mm.toFixed(2)}mm
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      liveCalc.transformerWorstSatRatio >= 1
                        ? 'bg-rose-500'
                        : liveCalc.transformerWorstSatRatio >= 0.8
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{
                      width: `${Math.min(100, liveCalc.transformerWorstSatRatio * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  <span>铁损 {xfmr.coreLoss_W.toFixed(2)}W</span>
                  <span>铜损 {xfmr.copperLossTotal_W.toFixed(2)}W</span>
                  <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                    总损 {xfmr.totalLoss_W.toFixed(2)}W
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 2. Primary Switch Array (N_s x N_p) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, array: !s.array }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Grid2x2 className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              原边开关管串并联阵列
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-700 dark:text-cyan-300">
              {nS}S{nP}P ({nS * nP}管)
            </span>
            {openSection.array ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </div>
        </button>

        {openSection.array ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  串联管数 N_s (高压分压)
                </span>
                <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400">
                  单管分压 1/{nS}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ARRAY_COUNTS.map((cnt) => (
                  <button
                    key={`ns-${cnt}`}
                    type="button"
                    onClick={() => onChangeParams({ nSeries: cnt })}
                    className={`flex flex-col items-center rounded-lg border py-1.5 transition ${
                      nS === cnt
                        ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:border-cyan-400/60 dark:bg-cyan-500/15 dark:text-cyan-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    <span className="font-mono text-xs font-bold">{cnt} 串</span>
                    <span className="font-mono text-[9px] opacity-75">
                      {cnt === 1 ? '单管' : `V/${cnt}`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  并联管数 N_p (大电流分流)
                </span>
                <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                  单管分流 1/{nP}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {ARRAY_COUNTS.map((cnt) => (
                  <button
                    key={`np-${cnt}`}
                    type="button"
                    onClick={() => onChangeParams({ nParallel: cnt })}
                    className={`flex flex-col items-center rounded-lg border py-1.5 transition ${
                      nP === cnt
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/60 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    <span className="font-mono text-xs font-bold">{cnt} 并</span>
                    <span className="font-mono text-[9px] opacity-75">
                      {cnt === 1 ? '单路' : `I/${cnt}`}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <CompactNumericInput
                label="串联均压系数 k_v"
                value={params.kvUnbal}
                step={0.02}
                min={1.0}
                onChange={(v) => onChangeParams({ kvUnbal: v })}
              />
              <CompactNumericInput
                label="并联均流系数 k_i"
                value={params.kiUnbal}
                step={0.02}
                min={1.0}
                onChange={(v) => onChangeParams({ kiUnbal: v })}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Primary Single MOSFET Parameters */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              原边单管器件参数
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
              {params.vdsRated_V}V / {params.rdsOn_mOhm}mΩ
            </span>
            {openSection.mosfet ? (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-slate-400" />
            )}
          </div>
        </button>

        {openSection.mosfet ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>原边 MOSFET 预设</span>
                <button
                  type="button"
                  onClick={() => setManagerOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-600 hover:underline dark:text-cyan-400"
                >
                  <Settings2 className="h-3 w-3" />
                  管理预设
                </button>
              </div>
              <select
                value={activePriPreset ? activePriPreset.id : 'custom'}
                onChange={(e) => {
                  if (e.target.value !== 'custom') applyPriPreset(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                {!activePriPreset ? <option value="custom">自定义器件参数</option> : null}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <CompactNumericInput
                label="额定耐压 V_ds,rated"
                value={params.vdsRated_V}
                unit="V"
                step={50}
                min={30}
                onChange={(v) =>
                  onChangeParams({ vdsRated_V: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="导通电阻 R_ds(on)"
                value={params.rdsOn_mOhm}
                unit="mΩ"
                step={1}
                min={0.5}
                onChange={(v) =>
                  onChangeParams({ rdsOn_mOhm: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="上升时间 t_r"
                value={params.tr_ns}
                unit="ns"
                step={1}
                min={1}
                onChange={(v) =>
                  onChangeParams({ tr_ns: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="下降时间 t_f"
                value={params.tf_ns}
                unit="ns"
                step={1}
                min={1}
                onChange={(v) =>
                  onChangeParams({ tf_ns: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="输出电容 C_oss"
                value={params.coss_pF}
                unit="pF"
                step={10}
                min={1}
                onChange={(v) =>
                  onChangeParams({ coss_pF: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="栅极电荷 Q_g"
                value={params.qg_nC}
                unit="nC"
                step={5}
                min={1}
                onChange={(v) =>
                  onChangeParams({ qg_nC: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="驱动电压 V_gs"
                value={params.vgs_V}
                unit="V"
                step={1}
                min={4}
                onChange={(v) =>
                  onChangeParams({ vgs_V: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="热阻 R_th (J-A/C)"
                value={params.rth_CPerW}
                unit="°C/W"
                step={0.5}
                min={0.2}
                onChange={(v) =>
                  onChangeParams({ rth_CPerW: v, priMosfetPresetId: 'custom' })
                }
              />
              <CompactNumericInput
                label="环境温度 T_amb"
                value={params.tAmb_C}
                unit="°C"
                step={5}
                min={-40}
                onChange={(v) => onChangeParams({ tAmb_C: v })}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* 4. RCD Clamp Configuration */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, clamp: !s.clamp }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              RCD 钳位吸收配置
            </span>
          </div>
          {openSection.clamp ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.clamp ? (
          <div className="space-y-2 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-500 dark:text-slate-400">
                推荐 {(1.3 * vOr_V).toFixed(0)}~{(1.5 * vOr_V).toFixed(0)} V
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeParams({ vClamp_V: Math.round(vOr_V * 1.4) })
                }
                className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
              >
                设为 1.4×V_or
              </button>
            </div>
            <CompactNumericInput
              label="RCD 钳位电压 V_clamp"
              value={params.vClamp_V}
              unit="V"
              step={5}
              min={10}
              onChange={(v) => onChangeParams({ vClamp_V: v })}
            />
            {clampInvalid ? (
              <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-300">
                V_clamp 必须大于主反馈反射电压 V_or ({vOr_V.toFixed(1)} V)
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {managerOpen ? (
        <PresetManagerModal
          presets={presets}
          currentPresetId={params.priMosfetPresetId}
          seedParams={seedFromCurrent}
          onChange={handleLibraryChange}
          onApply={(id) => {
            applyPriPreset(id);
            setManagerOpen(false);
          }}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}
    </div>
  );
}
