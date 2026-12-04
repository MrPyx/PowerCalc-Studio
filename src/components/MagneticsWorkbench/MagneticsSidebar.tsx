import { useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  Cpu,
  Flame,
  Layers,
  Ruler,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  CORE_CATALOG,
  CORE_MATERIALS,
  CORE_SERIES,
  POWER_MATERIALS,
  findCore,
} from '../../data/magneticsData';
import {
  DEFAULT_BOBBIN_GEOMETRY,
  solveInductanceFromBmax_uH,
  type InductorDesignInput,
  type InductorDesignResult,
} from '../../engine/magneticsDesigner';
import type {
  BobbinGeometrySpec,
  CenterLegShape,
  CoreSpec,
  FlatWindingOrientation,
  InductorDesignOperatingSpec,
  OperatingCurrentMode,
  ParallelLayout,
  WindingSpec,
} from '../../types/magnetics';
import { CompactNumericInput } from '../Sidebar/CompactNumericInput';
import { CalcRevealBox } from './MagneticsCalcReveal';
import type { MagneticsCalcDetailSet } from './magneticsCalcDetails';

interface MagneticsSidebarProps {
  input: InductorDesignInput;
  result: InductorDesignResult;
  calcDetails: MagneticsCalcDetailSet;
  expandedCalcIds: ReadonlySet<string>;
  onToggleCalc: (id: string) => void;
  onChange: (next: InductorDesignInput) => void;
  onNotify?: (kind: 'success' | 'error', text: string) => void;
}

const selectCls =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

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
          className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
            value === o.value
              ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function MagneticsSidebar({
  input,
  result,
  calcDetails,
  expandedCalcIds,
  onToggleCalc,
  onChange,
  onNotify,
}: MagneticsSidebarProps) {
  const [coreSeries, setCoreSeries] = useState<string>('all');
  const [coreSearch, setCoreSearch] = useState('');
  const [lastManualSolveText, setLastManualSolveText] = useState<string | null>(
    null,
  );
  const [openSec, setOpenSec] = useState({
    core: true,
    winding: true,
    bobbin: false,
    operating: true,
  });

  const { core, winding, bobbin, operating } = input;

  const updateCore = (patch: Partial<CoreSpec>) =>
    onChange({ ...input, core: { ...core, ...patch } });
  const updateWinding = (patch: Partial<WindingSpec>) =>
    onChange({ ...input, winding: { ...winding, ...patch } });
  const updateBobbin = (patch: Partial<BobbinGeometrySpec>) =>
    onChange({ ...input, bobbin: { ...bobbin, ...patch } });
  const updateOperating = (patch: Partial<InductorDesignOperatingSpec>) =>
    onChange({ ...input, operating: { ...operating, ...patch } });

  const filteredCores = useMemo(() => {
    const q = coreSearch.trim().toLowerCase();
    const list = CORE_CATALOG.filter(
      (c) =>
        (coreSeries === 'all' || c.series === coreSeries) &&
        (!q ||
          c.type.toLowerCase().includes(q) ||
          c.series.toLowerCase().includes(q)),
    ).slice(0, 300);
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
  const selectedMat = CORE_MATERIALS.find((m) => m.id === core.materialId);

  const pickCatalogCore = (id: string) => {
    const c = findCore(id);
    if (!c) {
      updateCore({ catalogId: null });
      return;
    }
    const ae = c.ae_mm2;
    const le = c.le_mm ?? (c.c1_mm_inv ? c.c1_mm_inv * ae : core.le_mm);
    const ve = c.ve_mm3 ?? ae * le;
    onChange({
      ...input,
      core: { ...core, catalogId: id, ae_mm2: ae, le_mm: le, ve_mm3: ve },
      // 切换目录磁芯时清除手动窗口覆盖，避免旧磁芯覆盖尺寸残留
      bobbin: {
        ...bobbin,
        windowWidthOverride_mm: null,
        windowHeightOverride_mm: null,
        centerLegShapeOverride: null,
        centerLegAOverride_mm: null,
        centerLegBOverride_mm: null,
      },
    });
  };

  const hasGeometryOverride = Boolean(
    bobbin.windowWidthOverride_mm ||
      bobbin.windowHeightOverride_mm ||
      bobbin.centerLegShapeOverride ||
      bobbin.centerLegAOverride_mm ||
      bobbin.centerLegBOverride_mm,
  );

  return (
    <div className="space-y-3">
      {/* 1. 磁芯尺寸库与材料库 */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSec((s) => ({ ...s, core: !s.core }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              1. 磁芯选型与材料库
            </span>
          </div>
          {openSec.core ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSec.core ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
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
                    placeholder="搜索型号，如 PQ26、EE33…"
                    aria-label="搜索磁芯型号"
                    className={`${selectCls} min-w-0 flex-1`}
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
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <CompactNumericInput
                  label="截面积 A_e"
                  value={core.ae_mm2}
                  unit="mm²"
                  step={5}
                  min={0.5}
                  onChange={(v) =>
                    updateCore({ ae_mm2: v, ve_mm3: v * core.le_mm })
                  }
                />
                <CompactNumericInput
                  label="磁路长 L_e"
                  value={core.le_mm}
                  unit="mm"
                  step={1}
                  min={1}
                  onChange={(v) =>
                    updateCore({ le_mm: v, ve_mm3: core.ae_mm2 * v })
                  }
                />
                <CompactNumericInput
                  label="体积 V_e"
                  value={core.ve_mm3}
                  unit="mm³"
                  step={100}
                  min={10}
                  onChange={(v) => updateCore({ ve_mm3: v })}
                />
              </div>
            )}

            <CalcRevealBox
              detail={calcDetails.coreGeometrySummary}
              title="磁芯几何与未开隙 AL₀"
              expanded={expandedCalcIds.has('sb-core-geo')}
              onToggle={() => onToggleCalc('sb-core-geo')}
              floatingTrigger
            >
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:bg-slate-900/80 dark:text-slate-300">
                <span>Ae = {core.ae_mm2.toFixed(1)} mm²</span>
                <span>Le = {core.le_mm.toFixed(1)} mm</span>
                <span>Ve = {(core.ve_mm3 / 1000).toFixed(2)} cm³</span>
                <span>
                  窗口 = {result.coreWindowWidth_mm.toFixed(1)}×
                  {result.coreWindowHeight_mm.toFixed(1)} mm
                </span>
                <span>
                  中柱 ={' '}
                  {result.effectiveCenterLegShape === 'round'
                    ? `Ø${result.effectiveCenterLegA_mm.toFixed(1)}mm`
                    : `${result.effectiveCenterLegA_mm.toFixed(1)}×${result.effectiveCenterLegB_mm.toFixed(1)}mm`}
                </span>
                <span>
                  {result.coreWeight_g !== null
                    ? `磁芯重 = ${result.coreWeight_g} g`
                    : `AL(未隙) = ${result.ungappedAl_nH.toFixed(0)} nH`}
                </span>
              </div>
            </CalcRevealBox>

            {result.geometryNote ? (
              <p className="text-[10px] leading-snug text-amber-600 dark:text-amber-400">
                {result.geometryNote}
              </p>
            ) : null}

            <label className="block space-y-1">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                磁芯材料（佰磁 BP 材料库）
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
                      {m.equivalents.TDK ? ` (≈TDK ${m.equivalents.TDK})` : ''}
                      {m.equivalents.EPCOS ? ` / ${m.equivalents.EPCOS}` : ''}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="高导磁（非功率）">
                  {CORE_MATERIALS.filter((m) => m.class === 'high_mu').map(
                    (m) => (
                      <option key={m.id} value={m.id}>
                        {m.id} (μi={m.mu_i})
                      </option>
                    ),
                  )}
                </optgroup>
              </select>
            </label>

            {selectedMat ? (
              <div className="rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
                μi={selectedMat.mu_i} · Bs={selectedMat.bs_mT['25']}/
                {selectedMat.bs_mT['100']}mT(25/100°C) · Pcv@100kHz,200mT,100°C=
                {selectedMat.pcv_kW_per_m3['100'] ?? '—'}kW/m³
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* 2. 线圈与绕组设计 */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSec((s) => ({ ...s, winding: !s.winding }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              2. 线圈与绕组参数
            </span>
          </div>
          {openSec.winding ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSec.winding ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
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
                className={`${selectCls} w-auto`}
              >
                <option value="copper">纯铜线</option>
                <option value="cca">铜包铝</option>
                <option value="aluminum">纯铝线</option>
              </select>
            </div>

            {winding.material === 'cca' ? (
              <CompactNumericInput
                label="铜包铝·铜重量占比"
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

            {winding.type === 'flat' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <CompactNumericInput
                    label="扁线裸铜宽"
                    value={winding.flatWidth_mm}
                    unit="mm"
                    step={0.1}
                    min={0.1}
                    onChange={(v) => updateWinding({ flatWidth_mm: v })}
                  />
                  <CompactNumericInput
                    label="扁线裸铜厚"
                    value={winding.flatThickness_mm}
                    unit="mm"
                    step={0.05}
                    min={0.05}
                    onChange={(v) => updateWinding({ flatThickness_mm: v })}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    扁线绕法
                  </span>
                  <Segmented<FlatWindingOrientation>
                    value={winding.flatOrientation ?? 'flatwise'}
                    options={[
                      { value: 'flatwise', label: '平绕 (宽贴骨架)' },
                      { value: 'edgewise', label: '立绕 (窄贴骨架)' },
                    ]}
                    onChange={(v) => updateWinding({ flatOrientation: v })}
                  />
                </div>
                <CompactNumericInput
                  label="双边漆膜绝缘增厚"
                  value={winding.flatInsulation_mm ?? 0.1}
                  unit="mm"
                  step={0.02}
                  min={0}
                  onChange={(v) => updateWinding({ flatInsulation_mm: v })}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <CompactNumericInput
                    label="利兹单股直径"
                    value={winding.litzStrandDiameter_mm}
                    unit="mm"
                    step={0.01}
                    min={0.02}
                    onChange={(v) => updateWinding({ litzStrandDiameter_mm: v })}
                  />
                  <CompactNumericInput
                    label="利兹股数"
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
                  <CompactNumericInput
                    label="绞合包覆系数 k"
                    value={winding.litzPackingFactor ?? 1.22}
                    step={0.02}
                    min={1.0}
                    max={1.8}
                    onChange={(v) => updateWinding({ litzPackingFactor: v })}
                  />
                  <label className="block space-y-1">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      实测外径覆盖 (选填)
                    </span>
                    <div className="relative flex items-center">
                      <input
                        type="number"
                        step={0.05}
                        min={0}
                        placeholder={
                          result.litzEstimatedOd_mm
                            ? `自动 ${result.litzEstimatedOd_mm.toFixed(2)}`
                            : '自动'
                        }
                        value={winding.litzOuterDiameterOverride_mm ?? ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (!raw) {
                            updateWinding({ litzOuterDiameterOverride_mm: null });
                          } else {
                            const num = Number(raw);
                            if (Number.isFinite(num) && num > 0) {
                              updateWinding({ litzOuterDiameterOverride_mm: num });
                            }
                          }
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 pr-9 font-mono text-xs font-semibold text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <span className="pointer-events-none absolute right-2 font-mono text-[10px] text-slate-400">
                        mm
                      </span>
                    </div>
                  </label>
                </div>
                <CalcRevealBox
                  detail={calcDetails.litzOuterDiameter}
                  title="利兹线单根估算外径"
                  expanded={expandedCalcIds.has('sb-litz-od')}
                  onToggle={() => onToggleCalc('sb-litz-od')}
                  floatingTrigger
                >
                  <div className="rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
                    单根估算外径 Ø ={' '}
                    {(result.litzEstimatedOd_mm ?? 0).toFixed(2)} mm
                    {winding.litzOuterDiameterOverride_mm
                      ? ` · 当前采用实测 Ø ${winding.litzOuterDiameterOverride_mm.toFixed(2)} mm`
                      : ''}
                  </div>
                </CalcRevealBox>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <CompactNumericInput
                label="线圈匝数 N"
                value={core.turns}
                unit="Ts"
                step={1}
                min={1}
                onChange={(v) =>
                  updateCore({ turns: Math.max(1, Math.round(v)) })
                }
              />
              <CompactNumericInput
                label="绕线层数 M"
                value={winding.layers}
                unit="层"
                step={1}
                min={1}
                onChange={(v) =>
                  updateWinding({ layers: Math.max(1, Math.round(v)) })
                }
              />
              <CompactNumericInput
                label="并绕根数"
                value={winding.parallel}
                unit="根"
                step={1}
                min={1}
                onChange={(v) =>
                  updateWinding({ parallel: Math.max(1, Math.round(v)) })
                }
              />
            </div>

            {winding.parallel > 1 ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  多根并绕排布
                </span>
                <Segmented<ParallelLayout>
                  value={winding.parallelLayout ?? 'width'}
                  options={[
                    { value: 'width', label: '沿幅宽并排' },
                    { value: 'height', label: '沿层高叠绕' },
                  ]}
                  onChange={(v) => updateWinding({ parallelLayout: v })}
                />
              </div>
            ) : null}

            <CalcRevealBox
              detail={calcDetails.windowCapacity}
              title="窗口容纳上限与最少层数"
              expanded={expandedCalcIds.has('sb-win-cap')}
              onToggle={() => onToggleCalc('sb-win-cap')}
            >
              {(trigger) => (
                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[10px] dark:bg-slate-900/70">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      单层最多 {result.maxTurnsPerLayer} 匝 · 最多{' '}
                      {result.maxLayersFit} 层
                    </span>
                    {trigger}
                  </div>
                  {Number.isFinite(result.minRequiredLayers) &&
                  result.minRequiredLayers !== winding.layers ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateWinding({ layers: result.minRequiredLayers })
                      }
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.5 font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      套用最少 {result.minRequiredLayers} 层
                    </button>
                  ) : null}
                </div>
              )}
            </CalcRevealBox>
          </div>
        ) : null}
      </section>

      {/* 3. 骨架与窗口余量 */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSec((s) => ({ ...s, bobbin: !s.bobbin }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Ruler className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              3. 骨架、绝缘与窗口余量
            </span>
          </div>
          {openSec.bobbin ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSec.bobbin ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  updateBobbin({
                    bobbinWall_mm: DEFAULT_BOBBIN_GEOMETRY.bobbinWall_mm,
                    marginSide_mm: DEFAULT_BOBBIN_GEOMETRY.marginSide_mm,
                    interLayerTape_mm: DEFAULT_BOBBIN_GEOMETRY.interLayerTape_mm,
                    outerClearance_mm: DEFAULT_BOBBIN_GEOMETRY.outerClearance_mm,
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:border-cyan-500/50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                常规骨架默认
              </button>
              <button
                type="button"
                onClick={() =>
                  updateBobbin({
                    bobbinWall_mm: 0.2,
                    marginSide_mm: 0.4,
                    interLayerTape_mm: 0,
                    outerClearance_mm: 0.3,
                  })
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-semibold text-slate-600 transition hover:border-cyan-500/50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                无骨架 / 紧凑立绕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <CompactNumericInput
                label="骨架筒壁厚"
                value={bobbin.bobbinWall_mm}
                unit="mm"
                step={0.1}
                min={0}
                onChange={(v) => updateBobbin({ bobbinWall_mm: v })}
              />
              <CompactNumericInput
                label="单侧挡墙/边距"
                value={bobbin.marginSide_mm}
                unit="mm"
                step={0.1}
                min={0}
                onChange={(v) => updateBobbin({ marginSide_mm: v })}
              />
              <CompactNumericInput
                label="层间胶带厚"
                value={bobbin.interLayerTape_mm}
                unit="mm"
                step={0.02}
                min={0}
                onChange={(v) => updateBobbin({ interLayerTape_mm: v })}
              />
              <CompactNumericInput
                label="外层安全间隙"
                value={bobbin.outerClearance_mm}
                unit="mm"
                step={0.1}
                min={0}
                onChange={(v) => updateBobbin({ outerClearance_mm: v })}
              />
              <CompactNumericInput
                label="引出线总长"
                value={bobbin.leadLength_mm}
                unit="mm"
                step={5}
                min={0}
                onChange={(v) => updateBobbin({ leadLength_mm: v })}
              />
            </div>

            {/* Optional Manual Window / Center Leg Override */}
            <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  非标骨架/窗口尺寸覆盖（留空用目录值）
                </span>
                {hasGeometryOverride ? (
                  <button
                    type="button"
                    onClick={() =>
                      updateBobbin({
                        windowWidthOverride_mm: null,
                        windowHeightOverride_mm: null,
                        centerLegShapeOverride: null,
                        centerLegAOverride_mm: null,
                        centerLegBOverride_mm: null,
                      })
                    }
                    className="text-[10px] font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    恢复目录值
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    裸窗口幅宽 (mm)
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.5}
                    placeholder={result.autoCoreGeometry.windowWidth_mm.toFixed(1)}
                    value={bobbin.windowWidthOverride_mm ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      updateBobbin({
                        windowWidthOverride_mm:
                          raw && Number(raw) > 0 ? Number(raw) : null,
                      });
                    }}
                    className={`${selectCls} font-mono`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    裸窗口高度 (mm)
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.5}
                    placeholder={result.autoCoreGeometry.windowHeight_mm.toFixed(1)}
                    value={bobbin.windowHeightOverride_mm ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      updateBobbin({
                        windowHeightOverride_mm:
                          raw && Number(raw) > 0 ? Number(raw) : null,
                      });
                    }}
                    className={`${selectCls} font-mono`}
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  中柱截面形状
                </span>
                <Segmented<CenterLegShape>
                  value={result.effectiveCenterLegShape}
                  options={[
                    { value: 'round', label: '圆柱' },
                    { value: 'rectangular', label: '方/矩形柱' },
                  ]}
                  onChange={(v) => updateBobbin({ centerLegShapeOverride: v })}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                    {result.effectiveCenterLegShape === 'round'
                      ? '中柱直径 Ø (mm)'
                      : '中柱宽 A (mm)'}
                  </span>
                  <input
                    type="number"
                    step={0.1}
                    min={0.5}
                    placeholder={result.autoCoreGeometry.centerLegA_mm.toFixed(1)}
                    value={bobbin.centerLegAOverride_mm ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      updateBobbin({
                        centerLegAOverride_mm:
                          raw && Number(raw) > 0 ? Number(raw) : null,
                      });
                    }}
                    className={`${selectCls} font-mono`}
                  />
                </label>
                {result.effectiveCenterLegShape === 'rectangular' ? (
                  <label className="block space-y-1">
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      中柱厚 B (mm)
                    </span>
                    <input
                      type="number"
                      step={0.1}
                      min={0.5}
                      placeholder={result.autoCoreGeometry.centerLegB_mm.toFixed(1)}
                      value={bobbin.centerLegBOverride_mm ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        updateBobbin({
                          centerLegBOverride_mm:
                            raw && Number(raw) > 0 ? Number(raw) : null,
                        });
                      }}
                      className={`${selectCls} font-mono`}
                    />
                  </label>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* 4. 电气工况与热参数 */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSec((s) => ({ ...s, operating: !s.operating }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Flame className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              4. 目标感量、工况与热参数
            </span>
          </div>
          {openSec.operating ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSec.operating ? (
          <div className="space-y-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <div className="grid grid-cols-2 gap-2">
              <CompactNumericInput
                label="目标电感量 L"
                value={input.targetInductance_uH}
                unit="µH"
                step={0.5}
                min={0.1}
                onChange={(v) => onChange({ ...input, targetInductance_uH: v })}
              />
              <CompactNumericInput
                label="开关频率 f_sw"
                value={operating.fsw_kHz}
                unit="kHz"
                step={5}
                min={1}
                onChange={(v) => updateOperating({ fsw_kHz: v })}
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                电流波形类型
              </span>
              <Segmented<OperatingCurrentMode>
                value={operating.currentMode}
                options={[
                  { value: 'dc_ripple', label: '直流+纹波' },
                  { value: 'ac_ripple', label: '工频+纹波' },
                  { value: 'hf_ac', label: '纯高频交流' },
                ]}
                onChange={(mode) => updateOperating({ currentMode: mode })}
              />
            </div>

            {operating.currentMode === 'dc_ripple' ? (
              <div className="grid grid-cols-2 gap-2">
                <CompactNumericInput
                  label="直流电流 I_dc"
                  value={operating.iDc_A}
                  unit="A"
                  step={1}
                  min={0}
                  onChange={(v) => updateOperating({ iDc_A: v })}
                />
                <CompactNumericInput
                  label="峰峰值纹波 ΔI"
                  value={operating.deltaI_A}
                  unit="A"
                  step={0.5}
                  min={0}
                  onChange={(v) => updateOperating({ deltaI_A: v })}
                />
              </div>
            ) : operating.currentMode === 'ac_ripple' ? (
              <div className="grid grid-cols-3 gap-2">
                <CompactNumericInput
                  label="工频有效值"
                  value={operating.iRms_A}
                  unit="A"
                  step={0.5}
                  min={0}
                  onChange={(v) =>
                    updateOperating({
                      iRms_A: v,
                      iPeak_A: Number(
                        (v * Math.SQRT2 + operating.deltaI_A / 2).toFixed(2),
                      ),
                    })
                  }
                />
                <CompactNumericInput
                  label="高频纹波 ΔI"
                  value={operating.deltaI_A}
                  unit="A"
                  step={0.5}
                  min={0}
                  onChange={(v) =>
                    updateOperating({
                      deltaI_A: v,
                      iPeak_A: Number(
                        (operating.iRms_A * Math.SQRT2 + v / 2).toFixed(2),
                      ),
                    })
                  }
                />
                <CompactNumericInput
                  label="峰值 I_pk"
                  value={operating.iPeak_A}
                  unit="A"
                  step={0.5}
                  min={0}
                  onChange={(v) => updateOperating({ iPeak_A: v })}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <CompactNumericInput
                  label="高频有效值 I_rms"
                  value={operating.iRms_A}
                  unit="A"
                  step={1}
                  min={0}
                  onChange={(v) =>
                    updateOperating({
                      iRms_A: v,
                      iPeak_A: Number((v * Math.SQRT2).toFixed(2)),
                    })
                  }
                />
                <CompactNumericInput
                  label="高频峰值 I_pk"
                  value={operating.iPeak_A}
                  unit="A"
                  step={1}
                  min={0}
                  onChange={(v) => updateOperating({ iPeak_A: v })}
                />
              </div>
            )}

            <CalcRevealBox
              detail={calcDetails.operatingCurrents}
              title="有效值与峰值电流计算"
              expanded={expandedCalcIds.has('sb-op-curr')}
              onToggle={() => onToggleCalc('sb-op-curr')}
              floatingTrigger
            >
              <div className="rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-500 dark:bg-slate-900/70 dark:text-slate-400">
                计算电流：I_rms = {result.effectiveIRms_A.toFixed(2)} A · I_pk ={' '}
                {result.effectiveIPeak_A.toFixed(2)} A · ΔI ={' '}
                {result.effectiveDeltaI_A.toFixed(2)} A
              </div>
            </CalcRevealBox>

            {/* 过流保护电流 I_ocp 与手动 B_max 反解电感量 */}
            <div className="space-y-2 rounded-lg border border-violet-500/25 bg-violet-500/5 p-2.5 dark:border-violet-500/25 dark:bg-violet-950/20">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-[11px] font-semibold text-violet-800 dark:text-violet-300">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  过流保护电流与 B_max 反解
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateOperating({
                      iOcp_A: Number((result.effectiveIPeak_A * 1.3).toFixed(1)),
                    })
                  }
                  className="text-[10px] font-semibold text-violet-600 hover:underline dark:text-violet-400"
                >
                  设为 1.3×I_pk
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <CompactNumericInput
                  label="过流保护电流 I_ocp"
                  value={operating.iOcp_A ?? result.effectiveIOcp_A}
                  unit="A"
                  step={1}
                  min={0}
                  onChange={(v) => updateOperating({ iOcp_A: v })}
                />
                <CompactNumericInput
                  label="设定 B_max (反解用)"
                  value={operating.bMaxTarget_mT ?? 320}
                  unit="mT"
                  step={10}
                  min={10}
                  onChange={(v) => updateOperating({ bMaxTarget_mT: v })}
                />
              </div>

              <CalcRevealBox
                detail={calcDetails.bmaxReverseSolve}
                title="B_max 反解电感量 L"
                expanded={expandedCalcIds.has('sb-bmax-solve')}
                onToggle={() => onToggleCalc('sb-bmax-solve')}
              >
                {(trigger) => (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 rounded px-1 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono">
                        参考 B_sat@{operating.operatingTemp_C}°C ={' '}
                        {result.bsat_mT.toFixed(0)} mT
                      </span>
                      {trigger}
                    </div>
                    <span className="font-mono">
                      当前 N={result.turns}Ts · Ae={core.ae_mm2.toFixed(1)}mm²
                    </span>
                  </div>
                )}
              </CalcRevealBox>

              <button
                type="button"
                onClick={() => {
                  const bMax = operating.bMaxTarget_mT ?? 320;
                  const iOcp = operating.iOcp_A ?? result.effectiveIOcp_A;
                  const solved_uH = solveInductanceFromBmax_uH(
                    bMax,
                    iOcp,
                    core.turns,
                    core.ae_mm2,
                  );
                  if (solved_uH === null) {
                    const msg =
                      '反解失败：请确保设定 B_max、过流保护电流 I_ocp、匝数 N 与 Ae 均大于 0';
                    setLastManualSolveText(msg);
                    onNotify?.('error', msg);
                    return;
                  }
                  const rounded_uH = Number(solved_uH.toFixed(3));
                  onChange({
                    ...input,
                    targetInductance_uH: rounded_uH,
                    operating: {
                      ...operating,
                      iOcp_A: iOcp,
                      bMaxTarget_mT: bMax,
                    },
                  });
                  const summary = `已手动反解：L = ${rounded_uH.toFixed(2)} µH（B_max ${bMax}mT · I_ocp ${iOcp}A · ${Math.round(core.turns)}Ts）`;
                  setLastManualSolveText(summary);
                  onNotify?.('success', summary);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-violet-500"
              >
                <Calculator className="h-3.5 w-3.5" />
                手动按 B_max、I_ocp、匝数反解电感量 L
              </button>

              {lastManualSolveText ? (
                <p className="rounded bg-white/80 px-2 py-1 font-mono text-[10px] text-violet-700 dark:bg-slate-950/70 dark:text-violet-300">
                  {lastManualSolveText}
                </p>
              ) : (
                <p className="text-[10px] text-slate-400 dark:text-slate-500">
                  仅点击上方按钮时按 L = B_max·N·Ae / I_ocp 反解并更新目标电感量，平时不自动改写 L。
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <CompactNumericInput
                label="环境 T_amb"
                value={operating.tAmb_C}
                unit="°C"
                step={5}
                min={-40}
                max={125}
                onChange={(v) => updateOperating({ tAmb_C: v })}
              />
              <CompactNumericInput
                label="评估温度 T"
                value={operating.operatingTemp_C}
                unit="°C"
                step={5}
                min={20}
                max={180}
                onChange={(v) => updateOperating({ operatingTemp_C: v })}
              />
              <CompactNumericInput
                label="热阻 R_th"
                value={input.rth_CPerW}
                unit="°C/W"
                step={0.5}
                min={0.5}
                onChange={(v) => onChange({ ...input, rth_CPerW: v })}
              />
            </div>

            <CalcRevealBox
              detail={calcDetails.estimatedRth}
              title="磁芯体积经验热阻"
              expanded={expandedCalcIds.has('sb-est-rth')}
              onToggle={() => onToggleCalc('sb-est-rth')}
            >
              {(trigger) => (
                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded px-1 py-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono">
                      磁芯体积经验热阻 ≈ {result.estimatedRth_CPerW.toFixed(1)}{' '}
                      °C/W
                    </span>
                    {trigger}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...input,
                        rth_CPerW: Number(
                          result.estimatedRth_CPerW.toFixed(1),
                        ),
                      })
                    }
                    className="font-semibold text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    套用估算热阻
                  </button>
                </div>
              )}
            </CalcRevealBox>
          </div>
        ) : null}
      </section>
    </div>
  );
}
