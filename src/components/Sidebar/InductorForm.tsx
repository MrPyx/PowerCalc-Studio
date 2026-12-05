import { useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  CORE_CATALOG,
  CORE_SERIES,
  POWER_MATERIALS,
  CORE_MATERIALS,
  findCore,
} from '../../data/magneticsData';
import { calcWindingDc } from '../../engine/magnetics';
import { DEFAULT_CORE, DEFAULT_WINDING } from '../../presets/inductorPresets';
import type { InductorParams } from '../../types/components';
import type { InductorLossResult } from '../../types/engine';
import type { CoreSpec, WindingSpec } from '../../types/magnetics';
import { CompactNumericInput } from './CompactNumericInput';

interface InductorFormProps {
  params: InductorParams;
  onChange: (next: InductorParams) => void;
  loss?: InductorLossResult;
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded px-2 py-0.5 text-2xs font-medium transition ${
            value === o.value
              ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const selectBaseCls =
  'rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const selectCls = `w-full ${selectBaseCls}`;

export function InductorForm({ params, onChange, loss }: InductorFormProps) {
  const [coreSeries, setCoreSeries] = useState<string>('all');
  const [coreSearch, setCoreSearch] = useState('');

  const update = (patch: Partial<InductorParams>) => {
    onChange({ ...params, ...patch, presetId: patch.presetId ?? 'custom' });
  };

  const copperMode = params.copperLossMode ?? 'manual';
  const winding: WindingSpec = params.winding ?? DEFAULT_WINDING;
  const core: CoreSpec = params.core ?? DEFAULT_CORE;

  const updateWinding = (patch: Partial<WindingSpec>) => {
    update({ winding: { ...winding, ...patch } });
  };
  const updateCore = (patch: Partial<CoreSpec>) => {
    update({ core: { ...core, ...patch } });
  };

  const windingDc = useMemo(
    () => (copperMode === 'winding' ? calcWindingDc(winding) : null),
    [copperMode, winding],
  );

  const filteredCores = useMemo(() => {
    const q = coreSearch.trim().toLowerCase();
    const list = CORE_CATALOG.filter(
      (c) =>
        (coreSeries === 'all' || c.series === coreSeries) &&
        (!q || c.type.toLowerCase().includes(q) || c.series.toLowerCase().includes(q)),
    ).slice(0, 300);
    // 截断后仍要保证当前选中项在列表里，否则 select 会错误显示第一项
    if (core.catalogId && !list.some((c) => c.id === core.catalogId)) {
      const sel = findCore(core.catalogId);
      if (sel) list.unshift(sel);
    }
    return list;
  }, [coreSeries, coreSearch, core.catalogId]);

  const groupedCores = useMemo(() => {
    const map = new Map<string, typeof filteredCores>();
    for (const c of filteredCores) {
      const arr = map.get(c.series) ?? [];
      arr.push(c);
      map.set(c.series, arr);
    }
    return [...map.entries()];
  }, [filteredCores]);

  const selectedCore = findCore(core.catalogId);
  const catalogMissingVe =
    core.catalogId !== null && selectedCore && (selectedCore.ve_mm3 === null || selectedCore.le_mm === null);

  const pickCatalogCore = (id: string) => {
    const c = findCore(id);
    if (!c) {
      updateCore({ catalogId: null });
      return;
    }
    const ae = c.ae_mm2;
    const le = c.le_mm ?? (c.c1_mm_inv ? c.c1_mm_inv * ae : core.le_mm);
    const ve = c.ve_mm3 ?? ae * le;
    updateCore({ catalogId: id, ae_mm2: ae, le_mm: le, ve_mm3: ve });
  };

  const matOptions = CORE_MATERIALS;
  const selectedMat = matOptions.find((m) => m.id === core.materialId);

  return (
    <div className="space-y-3">
      {/* 铜损模型 */}
      <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center justify-between">
          <span className="text-2xs font-medium text-slate-600 dark:text-slate-300">
            单相铜损模型
          </span>
          <Segmented
            value={copperMode}
            options={[
              { value: 'manual', label: '手动 DCR' },
              { value: 'winding', label: '绕组计算' },
            ]}
            onChange={(v) =>
              update({
                copperLossMode: v,
                winding: params.winding ?? { ...DEFAULT_WINDING },
              })
            }
          />
        </div>

        {copperMode === 'manual' ? (
          <CompactNumericInput
            label="单相电感 DCR_25"
            value={params.dcr25_mOhm}
            unit="mΩ"
            step={0.1}
            min={0}
            onChange={(v) => update({ dcr25_mOhm: v })}
          />
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Segmented
                value={winding.type}
                options={[
                  { value: 'flat', label: '铜扁线' },
                  { value: 'litz', label: '利兹线' },
                ]}
                onChange={(v) => updateWinding({ type: v })}
              />
              <select
                aria-label="导体材料"
                value={winding.material}
                onChange={(e) =>
                  updateWinding({
                    material: e.target.value as WindingSpec['material'],
                  })
                }
                className={`${selectBaseCls} w-auto`}
              >
                <option value="copper">纯铜线</option>
                <option value="cca">铜包铝</option>
                <option value="aluminum">纯铝线</option>
              </select>
            </div>

            {winding.material === 'cca' ? (
              <CompactNumericInput
                label="铜重量占比"
                value={winding.ccaCopperWeightPct}
                unit="%"
                step={1}
                min={0}
                max={100}
                onChange={(v) =>
                  updateWinding({ ccaCopperWeightPct: Math.min(100, v) })
                }
              />
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              {winding.type === 'flat' ? (
                <>
                  <CompactNumericInput
                    label="扁线宽度"
                    value={winding.flatWidth_mm}
                    unit="mm"
                    step={0.1}
                    min={0.1}
                    onChange={(v) => updateWinding({ flatWidth_mm: v })}
                  />
                  <CompactNumericInput
                    label="扁线厚度"
                    value={winding.flatThickness_mm}
                    unit="mm"
                    step={0.05}
                    min={0.05}
                    onChange={(v) => updateWinding({ flatThickness_mm: v })}
                  />
                  <CompactNumericInput
                    label="绕组层数 (Dowell)"
                    value={winding.layers}
                    unit="层"
                    step={1}
                    min={1}
                    onChange={(v) =>
                      updateWinding({ layers: Math.max(1, Math.round(v)) })
                    }
                  />
                </>
              ) : (
                <>
                  <CompactNumericInput
                    label="单股直径"
                    value={winding.litzStrandDiameter_mm}
                    unit="mm"
                    step={0.01}
                    min={0.01}
                    onChange={(v) => updateWinding({ litzStrandDiameter_mm: v })}
                  />
                  <CompactNumericInput
                    label="股数"
                    value={winding.litzStrandCount}
                    unit="股"
                    step={10}
                    min={1}
                    onChange={(v) =>
                      updateWinding({
                        litzStrandCount: Math.max(1, Math.round(v)),
                      })
                    }
                  />
                </>
              )}
              <CompactNumericInput
                label="导线总长 (每相)"
                value={winding.length_m}
                unit="m"
                step={0.05}
                min={0.01}
                onChange={(v) => updateWinding({ length_m: v })}
              />
              <CompactNumericInput
                label="并联根数"
                value={winding.parallel}
                unit="根"
                step={1}
                min={1}
                onChange={(v) =>
                  updateWinding({ parallel: Math.max(1, Math.round(v)) })
                }
              />
            </div>

            {windingDc ? (
              <div className="grid grid-cols-2 gap-1 rounded bg-white px-2 py-1.5 font-mono text-2xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                <span>DCR₂₅ = {windingDc.dcr25_Ohm * 1e3 < 0.01 ? (windingDc.dcr25_Ohm * 1e6).toFixed(1) + ' µΩ' : (windingDc.dcr25_Ohm * 1e3).toFixed(2) + ' mΩ'}</span>
                <span>铜重 = {(windingDc.weight_kg * 1e3).toFixed(1)} g</span>
                {loss?.racOverRdc !== undefined ? (
                  <>
                    <span>R_ac/R_dc = {loss.racOverRdc.toFixed(3)}</span>
                    <span>
                      P_cu = {((loss.copperDc_W ?? 0) / Math.max(1, loss.phaseCount)).toFixed(2)}(DC)+{((loss.copperAc_W ?? 0) / Math.max(1, loss.phaseCount)).toFixed(2)}(AC) W
                    </span>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* 铁损模型 */}
      <div className="space-y-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <div className="flex items-center justify-between">
          <span className="text-2xs font-medium text-slate-600 dark:text-slate-300">
            单相铁损模型
          </span>
          <Segmented
            value={params.coreLossMode}
            options={[
              { value: 'manual', label: '手动' },
              { value: 'steinmetz', label: 'Steinmetz' },
              { value: 'material', label: '材料库' },
            ]}
            onChange={(v) =>
              update({
                coreLossMode: v,
                core: params.core ?? { ...DEFAULT_CORE },
              })
            }
          />
        </div>

        {params.coreLossMode === 'manual' ? (
          <CompactNumericInput
            label="单相磁芯铁损估算 P_core"
            value={params.coreLossManual_W}
            unit="W/相"
            step={0.1}
            min={0}
            onChange={(v) => update({ coreLossManual_W: v })}
          />
        ) : params.coreLossMode === 'steinmetz' ? (
          <div className="grid grid-cols-3 gap-2">
            <CompactNumericInput
              label="系数 k"
              value={params.steinmetz.k}
              step={5}
              min={0}
              onChange={(v) =>
                update({ steinmetz: { ...params.steinmetz, k: v } })
              }
            />
            <CompactNumericInput
              label="指数 α"
              value={params.steinmetz.alpha}
              step={0.05}
              min={0.5}
              onChange={(v) =>
                update({ steinmetz: { ...params.steinmetz, alpha: v } })
              }
            />
            <CompactNumericInput
              label="指数 β"
              value={params.steinmetz.beta}
              step={0.05}
              min={0.5}
              onChange={(v) =>
                update({ steinmetz: { ...params.steinmetz, beta: v } })
              }
            />
            <CompactNumericInput
              label="体积 V_e"
              value={params.steinmetz.ve_cm3}
              unit="cm³"
              step={0.5}
              min={0.1}
              onChange={(v) =>
                update({ steinmetz: { ...params.steinmetz, ve_cm3: v } })
              }
            />
            <CompactNumericInput
              label="截面积 A_e"
              value={params.steinmetz.ae_mm2}
              unit="mm²"
              step={5}
              min={1}
              onChange={(v) =>
                update({ steinmetz: { ...params.steinmetz, ae_mm2: v } })
              }
            />
            <CompactNumericInput
              label="绕组匝数 N_t"
              value={params.steinmetz.turns}
              unit="Ts"
              step={1}
              min={1}
              onChange={(v) =>
                update({
                  steinmetz: {
                    ...params.steinmetz,
                    turns: Math.max(1, Math.round(v)),
                  },
                })
              }
            />
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-2xs text-slate-500 dark:text-slate-400">
                磁芯尺寸来源
              </span>
              <Segmented
                value={core.catalogId !== null ? 'catalog' : 'custom'}
                options={[
                  { value: 'catalog', label: '佰磁磁芯库' },
                  { value: 'custom', label: '自定义' },
                ]}
                onChange={(v) => {
                  if (v === 'custom') {
                    updateCore({ catalogId: null });
                  } else {
                    pickCatalogCore(selectedCore?.id ?? 'PQ1/PQ26/25');
                  }
                }}
              />
            </div>

            {core.catalogId !== null ? (
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  <select
                    aria-label="磁芯系列筛选"
                    value={coreSeries}
                    onChange={(e) => setCoreSeries(e.target.value)}
                    className={`${selectBaseCls} w-24 shrink-0`}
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
                    placeholder="搜索型号，如 PQ26、EE25…"
                    aria-label="搜索磁芯型号"
                    className={`${selectBaseCls} min-w-0 flex-1`}
                  />
                </div>
                <select
                  aria-label="选择磁芯型号"
                  value={core.catalogId ?? ''}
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
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 rounded bg-white px-2 py-1 font-mono text-2xs text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                    <span>Ae {core.ae_mm2}mm²</span>
                    <span>Le {core.le_mm.toFixed(1)}mm</span>
                    <span>Ve {(core.ve_mm3 / 1000).toFixed(2)}cm³</span>
                    {selectedCore.weight_g_per_set ? (
                      <span>磁芯重 {selectedCore.weight_g_per_set}g</span>
                    ) : null}
                    {selectedCore.al_nH_per_N2[core.materialId] ? (
                      <span>
                        AL(未开隙) {selectedCore.al_nH_per_N2[core.materialId]}nH/N²
                      </span>
                    ) : null}
                  </div>
                ) : null}
                {catalogMissingVe ? (
                  <p className="text-2xs text-amber-600 dark:text-amber-400">
                    源目录该型号缺 Le/Ve，已按 Ae·Le 近似，请核对
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <CompactNumericInput
                  label="截面积 A_e"
                  value={core.ae_mm2}
                  unit="mm²"
                  step={5}
                  min={0.1}
                  onChange={(v) =>
                    updateCore({ ae_mm2: v, ve_mm3: v * core.le_mm })
                  }
                />
                <CompactNumericInput
                  label="磁路长 L_e"
                  value={core.le_mm}
                  unit="mm"
                  step={1}
                  min={0.1}
                  onChange={(v) =>
                    updateCore({ le_mm: v, ve_mm3: core.ae_mm2 * v })
                  }
                />
                <CompactNumericInput
                  label="体积 V_e"
                  value={core.ve_mm3}
                  unit="mm³"
                  step={100}
                  min={0}
                  onChange={(v) => updateCore({ ve_mm3: v })}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="block text-2xs text-slate-500 dark:text-slate-400">
                  磁芯材料
                </span>
                <select
                  aria-label="磁芯材料"
                  value={core.materialId}
                  onChange={(e) => updateCore({ materialId: e.target.value })}
                  className={selectCls}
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
                    {matOptions
                      .filter((m) => m.class === 'high_mu')
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id}
                        </option>
                      ))}
                  </optgroup>
                </select>
              </label>
              <CompactNumericInput
                label="绕组匝数 N_t"
                value={core.turns}
                unit="Ts"
                step={1}
                min={1}
                onChange={(v) =>
                  updateCore({ turns: Math.max(1, Math.round(v)) })
                }
              />
            </div>

            {selectedMat ? (
              <p className="text-2xs text-slate-400 dark:text-slate-500">
                {selectedMat.id}: Bs {selectedMat.bs_mT['25']}/{selectedMat.bs_mT['100']}mT
                (25/100°C) · Pcv@100kHz,200mT,100°C ={' '}
                {selectedMat.pcv_kW_per_m3['100'] ?? '—'}kW/m³ · 铁损按厂家单点锚定
              </p>
            ) : null}

            {loss?.bpk_mT !== undefined ? (
              <div className="space-y-1 rounded bg-white px-2 py-1.5 dark:bg-slate-950">
                <div className="flex items-center justify-between font-mono text-2xs text-slate-600 dark:text-slate-300">
                  <span>B_ac = {(loss.bac_mT ?? 0).toFixed(1)} mT</span>
                  <span>
                    B_pk {loss.bpk_mT.toFixed(0)} / B_sat{' '}
                    {(loss.bsat_mT ?? 0).toFixed(0)} mT
                  </span>
                  <span className="text-cyan-700 dark:text-cyan-300">
                    P_core ={' '}
                    {(loss.core_W / Math.max(1, loss.phaseCount)).toFixed(2)} W
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      (loss.saturationRatio ?? 0) >= 1
                        ? 'bg-rose-500'
                        : (loss.saturationRatio ?? 0) >= 0.8
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{
                      width: `${Math.min(100, (loss.saturationRatio ?? 0) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>
        )}

        {params.coreLossMode === 'steinmetz' && loss?.bac_mT !== undefined ? (
          <div className="flex items-center justify-between rounded bg-white px-2 py-1 font-mono text-2xs text-slate-600 dark:bg-slate-950 dark:text-slate-300">
            <span>B_ac = {loss.bac_mT.toFixed(1)} mT</span>
            <span className="text-cyan-700 dark:text-cyan-300">
              单相 P_core ={' '}
              {(loss.core_W / Math.max(1, loss.phaseCount)).toFixed(2)} W
            </span>
          </div>
        ) : null}
      </div>

      <CompactNumericInput
        label="电感热阻 R_th,L"
        value={params.rth_CPerW}
        unit="°C/W"
        step={0.5}
        min={0.5}
        onChange={(v) => update({ rth_CPerW: v })}
      />

      {loss?.warnings && loss.warnings.length > 0 ? (
        <div className="space-y-1 rounded-lg border border-amber-300/60 bg-amber-500/10 p-2 dark:border-amber-500/40">
          {loss.warnings.map((w, i) => (
            <p
              key={i}
              className="flex items-start gap-1.5 text-2xs font-medium leading-snug text-amber-700 dark:text-amber-300"
            >
              <AlertTriangle className="mt-px h-3 w-3 shrink-0" />
              {w}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}