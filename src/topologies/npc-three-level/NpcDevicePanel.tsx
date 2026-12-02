import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CopyCheck,
  Cpu,
  Layers,
  Settings2,
  Zap,
} from 'lucide-react';
import { CompactNumericInput } from '../../components/Sidebar/CompactNumericInput';
import { InductorPresetModal } from '../../components/Sidebar/InductorPresetModal';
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
  DEFAULT_CORE,
  DEFAULT_WINDING,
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
import type { InductorParams, MosfetParams } from '../../types/components';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import type { NpcInductorLossMode, NpcParams } from './engine';

interface NpcDevicePanelProps {
  params: NpcParams;
  onChangeParams: (patch: Partial<NpcParams>) => void;
}

type MosGroupKey = 'outer' | 'inner' | 'clamp';

function presetToGroupPatch(
  group: MosGroupKey,
  preset: MosfetPreset,
): Partial<NpcParams> {
  const p = preset.params;
  if (group === 'outer') {
    return {
      outerMosfetPresetId: preset.id,
      vdsMaxOuter_V: p.vdsMax_V ?? 650,
      rdsOnOuter_mOhm: p.rdsOn25_mOhm,
      alphaOuter_pctPerC: p.alpha_pctPerC,
      trOuter_ns: p.tr_ns,
      tfOuter_ns: p.tf_ns,
      cossOuter_pF: p.coss_pF,
      qgOuter_nC: p.qg_nC,
      vgsOuter_V: p.vgs_V,
      vsdOuter_V: p.vsd_V,
      qrrOuter_nC: p.qrr_nC ?? 100,
      rthOuter_CPerW: p.rthJA_CPerW,
    };
  }
  if (group === 'inner') {
    return {
      innerMosfetPresetId: preset.id,
      vdsMaxInner_V: p.vdsMax_V ?? 650,
      rdsOnInner_mOhm: p.rdsOn25_mOhm,
      alphaInner_pctPerC: p.alpha_pctPerC,
      trInner_ns: p.tr_ns,
      tfInner_ns: p.tf_ns,
      cossInner_pF: p.coss_pF,
      qgInner_nC: p.qg_nC,
      vgsInner_V: p.vgs_V,
      vsdInner_V: p.vsd_V,
      qrrInner_nC: p.qrr_nC ?? 100,
      rthInner_CPerW: p.rthJA_CPerW,
    };
  }
  return {
    clampMosfetPresetId: preset.id,
    vdsMaxClamp_V: p.vdsMax_V ?? 650,
    rdsOnClamp_mOhm: p.rdsOn25_mOhm,
    alphaClamp_pctPerC: p.alpha_pctPerC,
    trClamp_ns: p.tr_ns,
    tfClamp_ns: p.tf_ns,
    cossClamp_pF: p.coss_pF,
    qgClamp_nC: p.qg_nC,
    vgsClamp_V: p.vgs_V,
    vsdClamp_V: p.vsd_V,
    qrrClamp_nC: p.qrr_nC ?? 100,
    rthClamp_CPerW: p.rthJA_CPerW,
  };
}

const selectCls =
  'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';

export function NpcDevicePanel({ params, onChangeParams }: NpcDevicePanelProps) {
  const [openSection, setOpenSection] = useState({
    mosfet: true,
    magnetics: true,
    capacitors: false,
  });
  const [activeGroup, setActiveGroup] = useState<MosGroupKey>('outer');
  const [presets, setPresets] = useState<MosfetPreset[]>(() =>
    loadMosfetPresetLibrary(),
  );
  const [inductorPresets, setInductorPresets] = useState<InductorPreset[]>(() =>
    loadInductorPresetLibrary(),
  );
  const [managerOpen, setManagerOpen] = useState(false);
  const [indManagerOpen, setIndManagerOpen] = useState(false);
  const [coreSeries, setCoreSeries] = useState<string>('all');
  const [coreSearch, setCoreSearch] = useState('');

  // Keep activeGroup valid when switching from INPC/ANPC to TNPC (which has no clamp group)
  useEffect(() => {
    if (params.npcVariant === 'tnpc' && activeGroup === 'clamp') {
      setActiveGroup('inner');
    }
  }, [params.npcVariant, activeGroup]);

  useEffect(() => {
    saveMosfetPresetLibrary(presets);
  }, [presets]);

  useEffect(() => {
    saveInductorPresetLibrary(inductorPresets);
  }, [inductorPresets]);

  useEffect(() => {
    const sync = () => {
      setPresets(loadMosfetPresetLibrary());
      setInductorPresets(loadInductorPresetLibrary());
    };
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
    return () => window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, sync);
  }, []);

  const phaseCount = params.phaseMode === 'single-phase' ? 1 : 3;
  const effMod =
    phaseCount === 1
      ? 'spwm'
      : params.modulationMode === 'spwm'
        ? 'spwm'
        : 'svpwm';
  const vPhaseRms =
    phaseCount === 3 ? params.vGridRms_V / Math.sqrt(3) : params.vGridRms_V;
  const mIndex =
    params.vDc_V > 0 ? (Math.SQRT2 * vPhaseRms) / (params.vDc_V / 2) : 0;
  const modLimit = effMod === 'svpwm' ? 2 / Math.sqrt(3) : 1.0;

  const isDiodeTab = params.npcVariant === 'inpc' && activeGroup === 'clamp';

  const activePresetId =
    activeGroup === 'outer'
      ? params.outerMosfetPresetId
      : activeGroup === 'inner'
        ? params.innerMosfetPresetId
        : params.clampMosfetPresetId;
  const activePreset = presets.find((p) => p.id === activePresetId);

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
    const p = found.params;
    onChangeParams({
      lfLossMode: p.coreLossMode === 'manual' ? 'manual' : 'catalog',
      lfDcr25_mOhm: p.dcr25_mOhm,
      lfCoreLossManual_W: p.coreLossManual_W,
      lfRth_CPerW: p.rth_CPerW,
      ...(p.winding?.type === 'litz'
        ? { lfWireDia_mm: p.winding.litzStrandDiameter_mm }
        : {}),
      ...(p.core
        ? {
            lfCoreCatalogId: p.core.catalogId ?? '',
            lfMaterialId: p.core.materialId,
            lfAe_mm2: p.core.ae_mm2,
            lfLe_mm: p.core.le_mm,
            lfVe_mm3: p.core.ve_mm3,
            lfTurns: p.core.turns,
          }
        : {}),
    });
  };

  const applyMosfetPreset = (presetId: string) => {
    const found = presets.find((p) => p.id === presetId);
    const preset: MosfetPreset = found ?? {
      id: presetId,
      label: presetId,
      subtitle: '',
      params: cloneMosfetPreset(presetId),
    };
    onChangeParams(presetToGroupPatch(activeGroup, preset));
  };

  const syncAllMosfetsFromActive = () => {
    const src =
      activeGroup === 'outer'
        ? {
            id: params.outerMosfetPresetId,
            vds: params.vdsMaxOuter_V,
            rds: params.rdsOnOuter_mOhm,
            alpha: params.alphaOuter_pctPerC,
            tr: params.trOuter_ns,
            tf: params.tfOuter_ns,
            coss: params.cossOuter_pF,
            qg: params.qgOuter_nC,
            vgs: params.vgsOuter_V,
            vsd: params.vsdOuter_V,
            qrr: params.qrrOuter_nC,
            rth: params.rthOuter_CPerW,
            nPar: params.nParallelOuter,
          }
        : activeGroup === 'inner'
          ? {
              id: params.innerMosfetPresetId,
              vds: params.vdsMaxInner_V,
              rds: params.rdsOnInner_mOhm,
              alpha: params.alphaInner_pctPerC,
              tr: params.trInner_ns,
              tf: params.tfInner_ns,
              coss: params.cossInner_pF,
              qg: params.qgInner_nC,
              vgs: params.vgsInner_V,
              vsd: params.vsdInner_V,
              qrr: params.qrrInner_nC,
              rth: params.rthInner_CPerW,
              nPar: params.nParallelInner,
            }
          : {
              id: params.clampMosfetPresetId,
              vds: params.vdsMaxClamp_V,
              rds: params.rdsOnClamp_mOhm,
              alpha: params.alphaClamp_pctPerC,
              tr: params.trClamp_ns,
              tf: params.tfClamp_ns,
              coss: params.cossClamp_pF,
              qg: params.qgClamp_nC,
              vgs: params.vgsClamp_V,
              vsd: params.vsdClamp_V,
              qrr: params.qrrClamp_nC,
              rth: params.rthClamp_CPerW,
              nPar: params.nParallelClamp,
            };

    const patch: Partial<NpcParams> = {
      outerMosfetPresetId: src.id,
      vdsMaxOuter_V: src.vds,
      rdsOnOuter_mOhm: src.rds,
      alphaOuter_pctPerC: src.alpha,
      trOuter_ns: src.tr,
      tfOuter_ns: src.tf,
      cossOuter_pF: src.coss,
      qgOuter_nC: src.qg,
      vgsOuter_V: src.vgs,
      vsdOuter_V: src.vsd,
      qrrOuter_nC: src.qrr,
      rthOuter_CPerW: src.rth,
      nParallelOuter: src.nPar,

      innerMosfetPresetId: src.id,
      vdsMaxInner_V: src.vds,
      rdsOnInner_mOhm: src.rds,
      alphaInner_pctPerC: src.alpha,
      trInner_ns: src.tr,
      tfInner_ns: src.tf,
      cossInner_pF: src.coss,
      qgInner_nC: src.qg,
      vgsInner_V: src.vgs,
      vsdInner_V: src.vsd,
      qrrInner_nC: src.qrr,
      rthInner_CPerW: src.rth,
      nParallelInner: src.nPar,
    };

    if (params.npcVariant === 'anpc') {
      Object.assign(patch, {
        clampMosfetPresetId: src.id,
        vdsMaxClamp_V: src.vds,
        rdsOnClamp_mOhm: src.rds,
        alphaClamp_pctPerC: src.alpha,
        trClamp_ns: src.tr,
        tfClamp_ns: src.tf,
        cossClamp_pF: src.coss,
        qgClamp_nC: src.qg,
        vgsClamp_V: src.vgs,
        vsdClamp_V: src.vsd,
        qrrClamp_nC: src.qrr,
        rthClamp_CPerW: src.rth,
        nParallelClamp: src.nPar,
      });
    }
    onChangeParams(patch);
  };

  const handleLibraryChange = (next: MosfetPreset[]) => {
    setPresets(next);
    const patch: Partial<NpcParams> = {};
    if (params.outerMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.outerMosfetPresetId);
      if (!p) patch.outerMosfetPresetId = 'custom';
      else Object.assign(patch, presetToGroupPatch('outer', p));
    }
    if (params.innerMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.innerMosfetPresetId);
      if (!p) patch.innerMosfetPresetId = 'custom';
      else Object.assign(patch, presetToGroupPatch('inner', p));
    }
    if (params.clampMosfetPresetId !== 'custom') {
      const p = next.find((x) => x.id === params.clampMosfetPresetId);
      if (!p) patch.clampMosfetPresetId = 'custom';
      else Object.assign(patch, presetToGroupPatch('clamp', p));
    }
    if (Object.keys(patch).length > 0) {
      onChangeParams(patch);
    }
  };

  const seedFromCurrentMosfet: MosfetParams = activePreset
    ? { ...activePreset.params }
    : {
        ...cloneMosfetPreset('imza65r027m1h'),
        presetId: 'custom',
        name:
          activeGroup === 'outer'
            ? '自定义外管 MOSFET'
            : activeGroup === 'inner'
              ? '自定义内管 MOSFET'
              : '自定义钳位 MOSFET',
        vdsMax_V:
          activeGroup === 'outer'
            ? params.vdsMaxOuter_V
            : activeGroup === 'inner'
              ? params.vdsMaxInner_V
              : params.vdsMaxClamp_V,
        rdsOn25_mOhm:
          activeGroup === 'outer'
            ? params.rdsOnOuter_mOhm
            : activeGroup === 'inner'
              ? params.rdsOnInner_mOhm
              : params.rdsOnClamp_mOhm,
        tr_ns:
          activeGroup === 'outer'
            ? params.trOuter_ns
            : activeGroup === 'inner'
              ? params.trInner_ns
              : params.trClamp_ns,
        tf_ns:
          activeGroup === 'outer'
            ? params.tfOuter_ns
            : activeGroup === 'inner'
              ? params.tfInner_ns
              : params.tfClamp_ns,
        coss_pF:
          activeGroup === 'outer'
            ? params.cossOuter_pF
            : activeGroup === 'inner'
              ? params.cossInner_pF
              : params.cossClamp_pF,
        qg_nC:
          activeGroup === 'outer'
            ? params.qgOuter_nC
            : activeGroup === 'inner'
              ? params.qgInner_nC
              : params.qgClamp_nC,
        vgs_V:
          activeGroup === 'outer'
            ? params.vgsOuter_V
            : activeGroup === 'inner'
              ? params.vgsInner_V
              : params.vgsClamp_V,
        vsd_V:
          activeGroup === 'outer'
            ? params.vsdOuter_V
            : activeGroup === 'inner'
              ? params.vsdInner_V
              : params.vsdClamp_V,
        qrr_nC:
          activeGroup === 'outer'
            ? params.qrrOuter_nC
            : activeGroup === 'inner'
              ? params.qrrInner_nC
              : params.qrrClamp_nC,
        rthJA_CPerW:
          activeGroup === 'outer'
            ? params.rthOuter_CPerW
            : activeGroup === 'inner'
              ? params.rthInner_CPerW
              : params.rthClamp_CPerW,
        nParallel:
          activeGroup === 'outer'
            ? params.nParallelOuter
            : activeGroup === 'inner'
              ? params.nParallelInner
              : params.nParallelClamp,
      };

  const seedFromCurrentInductor: InductorParams = {
    presetId: 'custom',
    name: `NPC 滤波电感 ${params.lf_uH}µH`,
    dcr25_mOhm: params.lfDcr25_mOhm,
    copperLossMode: 'manual',
    winding: { ...DEFAULT_WINDING },
    coreLossMode: params.lfLossMode === 'catalog' ? 'material' : 'manual',
    coreLossManual_W: params.lfCoreLossManual_W,
    steinmetz: {
      k: 120,
      alpha: 1.45,
      beta: 2.1,
      ve_cm3: params.lfVe_mm3 / 1000,
      ae_mm2: params.lfAe_mm2,
      turns: params.lfTurns,
    },
    core: {
      ...DEFAULT_CORE,
      catalogId: params.lfCoreCatalogId || null,
      materialId: params.lfMaterialId,
      ae_mm2: params.lfAe_mm2,
      le_mm: params.lfLe_mm,
      ve_mm3: params.lfVe_mm3,
      turns: params.lfTurns,
    },
    rth_CPerW: params.lfRth_CPerW,
  };

  const groupTabs: { id: MosGroupKey; label: string; tone: 'cyan' | 'emerald' | 'amber' }[] =
    params.npcVariant === 'tnpc'
      ? [
          { id: 'outer', label: '外管 Q1/Q4', tone: 'cyan' },
          { id: 'inner', label: '中点管 Q2/Q3', tone: 'emerald' },
        ]
      : params.npcVariant === 'inpc'
        ? [
            { id: 'outer', label: '外管 Q1/Q4', tone: 'cyan' },
            { id: 'inner', label: '内管 Q2/Q3', tone: 'emerald' },
            { id: 'clamp', label: '钳位 D5/D6', tone: 'amber' },
          ]
        : [
            { id: 'outer', label: '外管 Q1/Q4', tone: 'cyan' },
            { id: 'inner', label: '内管 Q2/Q3', tone: 'emerald' },
            { id: 'clamp', label: '钳位 Q5/Q6', tone: 'amber' },
          ];

  const activeMosValues =
    activeGroup === 'outer'
      ? {
          rds: params.rdsOnOuter_mOhm,
          vds: params.vdsMaxOuter_V,
          tr: params.trOuter_ns,
          tf: params.tfOuter_ns,
          coss: params.cossOuter_pF,
          qg: params.qgOuter_nC,
          vsd: params.vsdOuter_V,
          qrr: params.qrrOuter_nC,
          rth: params.rthOuter_CPerW,
          nPar: Math.max(1, Math.round(params.nParallelOuter || 1)),
          update: (p: Record<string, number>) => {
            const patch: Partial<NpcParams> = { outerMosfetPresetId: 'custom' };
            if (p.rds !== undefined) patch.rdsOnOuter_mOhm = p.rds;
            if (p.vds !== undefined) patch.vdsMaxOuter_V = p.vds;
            if (p.tr !== undefined) patch.trOuter_ns = p.tr;
            if (p.tf !== undefined) patch.tfOuter_ns = p.tf;
            if (p.coss !== undefined) patch.cossOuter_pF = p.coss;
            if (p.qg !== undefined) patch.qgOuter_nC = p.qg;
            if (p.vsd !== undefined) patch.vsdOuter_V = p.vsd;
            if (p.qrr !== undefined) patch.qrrOuter_nC = p.qrr;
            if (p.rth !== undefined) patch.rthOuter_CPerW = p.rth;
            if (p.nPar !== undefined) {
              delete patch.outerMosfetPresetId;
              patch.nParallelOuter = Math.max(1, Math.round(p.nPar));
            }
            onChangeParams(patch);
          },
        }
      : activeGroup === 'inner'
        ? {
            rds: params.rdsOnInner_mOhm,
            vds: params.vdsMaxInner_V,
            tr: params.trInner_ns,
            tf: params.tfInner_ns,
            coss: params.cossInner_pF,
            qg: params.qgInner_nC,
            vsd: params.vsdInner_V,
            qrr: params.qrrInner_nC,
            rth: params.rthInner_CPerW,
            nPar: Math.max(1, Math.round(params.nParallelInner || 1)),
            update: (p: Record<string, number>) => {
              const patch: Partial<NpcParams> = { innerMosfetPresetId: 'custom' };
              if (p.rds !== undefined) patch.rdsOnInner_mOhm = p.rds;
              if (p.vds !== undefined) patch.vdsMaxInner_V = p.vds;
              if (p.tr !== undefined) patch.trInner_ns = p.tr;
              if (p.tf !== undefined) patch.tfInner_ns = p.tf;
              if (p.coss !== undefined) patch.cossInner_pF = p.coss;
              if (p.qg !== undefined) patch.qgInner_nC = p.qg;
              if (p.vsd !== undefined) patch.vsdInner_V = p.vsd;
              if (p.qrr !== undefined) patch.qrrInner_nC = p.qrr;
              if (p.rth !== undefined) patch.rthInner_CPerW = p.rth;
              if (p.nPar !== undefined) {
                delete patch.innerMosfetPresetId;
                patch.nParallelInner = Math.max(1, Math.round(p.nPar));
              }
              onChangeParams(patch);
            },
          }
        : {
            rds: params.rdsOnClamp_mOhm,
            vds: params.vdsMaxClamp_V,
            tr: params.trClamp_ns,
            tf: params.tfClamp_ns,
            coss: params.cossClamp_pF,
            qg: params.qgClamp_nC,
            vsd: params.vsdClamp_V,
            qrr: params.qrrClamp_nC,
            rth: params.rthClamp_CPerW,
            nPar: Math.max(1, Math.round(params.nParallelClamp || 1)),
            update: (p: Record<string, number>) => {
              const patch: Partial<NpcParams> = { clampMosfetPresetId: 'custom' };
              if (p.rds !== undefined) patch.rdsOnClamp_mOhm = p.rds;
              if (p.vds !== undefined) patch.vdsMaxClamp_V = p.vds;
              if (p.tr !== undefined) patch.trClamp_ns = p.tr;
              if (p.tf !== undefined) patch.tfClamp_ns = p.tf;
              if (p.coss !== undefined) patch.cossClamp_pF = p.coss;
              if (p.qg !== undefined) patch.qgClamp_nC = p.qg;
              if (p.vsd !== undefined) patch.vsdClamp_V = p.vsd;
              if (p.qrr !== undefined) patch.qrrClamp_nC = p.qrr;
              if (p.rth !== undefined) patch.rthClamp_CPerW = p.rth;
              if (p.nPar !== undefined) {
                delete patch.clampMosfetPresetId;
                patch.nParallelClamp = Math.max(1, Math.round(p.nPar));
              }
              onChangeParams(patch);
            },
          };

  return (
    <div className="space-y-3">
      {/* Derived Quick Telemetry Strip */}
      <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 text-center shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            调制度 M
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              mIndex > modLimit
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-cyan-700 dark:text-cyan-300'
            }`}
          >
            {mIndex.toFixed(3)}
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            相电压 V_ph
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {vPhaseRms.toFixed(1)} V
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-1.5 py-1.5 dark:bg-slate-900/80">
          <div className="text-[10px] text-slate-500 dark:text-slate-400">
            半母线 V_dc/2
          </div>
          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {(params.vDc_V / 2).toFixed(0)} V
          </div>
        </div>
      </div>

      {/* 1. MOSFET & Clamping Device Config (Reusing Shared MOSFET Library) */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() => setOpenSection((s) => ({ ...s, mosfet: !s.mosfet }))}
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              功率 MOSFET / 钳位器件选型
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
            {/* Group Selector Tabs */}
            <div
              className={`grid gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900 ${
                groupTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {groupTabs.map((tab) => {
                const isActive = activeGroup === tab.id;
                const activeCls =
                  tab.tone === 'emerald'
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300'
                    : tab.tone === 'amber'
                      ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300';
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveGroup(tab.id)}
                    className={`rounded-md py-1 text-[11px] font-semibold transition ${
                      isActive
                        ? activeCls
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {isDiodeTab ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <CompactNumericInput
                    label="额定耐压 V_RRM"
                    value={params.diodeVmax_V}
                    unit="V"
                    step={50}
                    min={100}
                    onChange={(v) => onChangeParams({ diodeVmax_V: v })}
                  />
                  <CompactNumericInput
                    label="正向压降 V_F"
                    value={params.diodeVf_V}
                    unit="V"
                    step={0.05}
                    min={0.3}
                    onChange={(v) => onChangeParams({ diodeVf_V: v })}
                  />
                  <CompactNumericInput
                    label="动态内阻 R_d"
                    value={params.diodeRd_mOhm}
                    unit="mΩ"
                    step={1}
                    min={0}
                    onChange={(v) => onChangeParams({ diodeRd_mOhm: v })}
                  />
                  <CompactNumericInput
                    label="反向恢复 Q_rr"
                    value={params.diodeQrr_nC}
                    unit="nC"
                    step={5}
                    min={0}
                    onChange={(v) => onChangeParams({ diodeQrr_nC: v })}
                  />
                  <CompactNumericInput
                    label="热阻 R_thJA"
                    value={params.diodeRth_CPerW}
                    unit="°C/W"
                    step={0.5}
                    min={0.5}
                    onChange={(v) => onChangeParams({ diodeRth_CPerW: v })}
                  />
                  <CompactNumericInput
                    label="单管并联 N_par"
                    value={Math.max(1, Math.round(params.nParallelDiode || 1))}
                    unit="颗"
                    step={1}
                    min={1}
                    onChange={(v) =>
                      onChangeParams({
                        nParallelDiode: Math.max(1, Math.round(v)),
                      })
                    }
                  />
                </div>
                <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                  INPC 钳位二极管 D5/D6（共 {2 * phaseCount * Math.max(1, Math.round(params.nParallelDiode || 1))} 颗）在零电平 O 期间续流，阻断电压为 V_dc/2；选用 SiC 肖特基二极管可显著降低 Q_rr 开通损耗。
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>复用 MOSFET 预设库</span>
                    <div className="flex items-center gap-1.5">
                      {activePreset?.params.vdsMax_V ? (
                        <span className="font-mono text-[10px] text-cyan-700 dark:text-cyan-400">
                          {activePreset.params.vdsMax_V}V
                        </span>
                      ) : null}
                      {params.npcVariant !== 'tnpc' ? (
                        <button
                          type="button"
                          onClick={syncAllMosfetsFromActive}
                          title="将当前选中的 MOSFET 型号同步应用到全部同耐压 MOS 组"
                          className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                        >
                          <CopyCheck className="h-3 w-3" />
                          同步全桥
                        </button>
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
                          activeGroup === 'outer'
                            ? { outerMosfetPresetId: 'custom' }
                            : activeGroup === 'inner'
                              ? { innerMosfetPresetId: 'custom' }
                              : { clampMosfetPresetId: 'custom' },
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

                <div className="grid grid-cols-2 gap-2.5">
                  <CompactNumericInput
                    label="R_ds(on) @25°C"
                    value={activeMosValues.rds}
                    unit="mΩ"
                    step={1}
                    min={0.5}
                    onChange={(v) => activeMosValues.update({ rds: v })}
                  />
                  <CompactNumericInput
                    label="额定耐压 V_ds"
                    value={activeMosValues.vds}
                    unit="V"
                    step={50}
                    min={100}
                    onChange={(v) => activeMosValues.update({ vds: v })}
                  />
                  <CompactNumericInput
                    label="开通时间 t_r"
                    value={activeMosValues.tr}
                    unit="ns"
                    step={1}
                    min={1}
                    onChange={(v) => activeMosValues.update({ tr: v })}
                  />
                  <CompactNumericInput
                    label="关断时间 t_f"
                    value={activeMosValues.tf}
                    unit="ns"
                    step={1}
                    min={1}
                    onChange={(v) => activeMosValues.update({ tf: v })}
                  />
                  <CompactNumericInput
                    label="输出电容 C_oss"
                    value={activeMosValues.coss}
                    unit="pF"
                    step={10}
                    min={0}
                    onChange={(v) => activeMosValues.update({ coss: v })}
                  />
                  <CompactNumericInput
                    label="反向恢复 Q_rr"
                    value={activeMosValues.qrr}
                    unit="nC"
                    step={10}
                    min={0}
                    onChange={(v) => activeMosValues.update({ qrr: v })}
                  />
                  <CompactNumericInput
                    label="栅极电荷 Q_g"
                    value={activeMosValues.qg}
                    unit="nC"
                    step={5}
                    min={1}
                    onChange={(v) => activeMosValues.update({ qg: v })}
                  />
                  <CompactNumericInput
                    label="体二极管 V_sd"
                    value={activeMosValues.vsd}
                    unit="V"
                    step={0.1}
                    min={0.3}
                    onChange={(v) => activeMosValues.update({ vsd: v })}
                  />
                  <CompactNumericInput
                    label="结到环境 R_thJA"
                    value={activeMosValues.rth}
                    unit="°C/W"
                    step={0.5}
                    min={0.5}
                    onChange={(v) => activeMosValues.update({ rth: v })}
                  />
                  <CompactNumericInput
                    label="单管并联 N_par"
                    value={activeMosValues.nPar}
                    unit="颗"
                    step={1}
                    min={1}
                    onChange={(v) => activeMosValues.update({ nPar: v })}
                  />
                </div>

                <div className="rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-2.5 py-1.5 text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {activeGroup === 'outer' ? (
                    params.npcVariant === 'tnpc' ? (
                      <>
                        TNPC 外管 Q1/Q4（共 {2 * phaseCount * activeMosValues.nPar} 颗）阻断全母线电压 V_dc = {params.vDc_V}V，建议选用 1200V SiC；换流步进电压仍为 V_dc/2。
                      </>
                    ) : (
                      <>
                        {params.npcVariant.toUpperCase()} 外管 Q1/Q4（共 {2 * phaseCount * activeMosValues.nPar} 颗）仅阻断 V_dc/2 = {(params.vDc_V / 2).toFixed(0)}V，逆变工况下承担主要高频硬开关。
                      </>
                    )
                  ) : activeGroup === 'inner' ? (
                    params.npcVariant === 'tnpc' ? (
                      <>
                        TNPC 中点双向钳位管 Q2/Q3（共 {2 * phaseCount * activeMosValues.nPar} 颗）仅阻断 V_dc/2 = {(params.vDc_V / 2).toFixed(0)}V，零电平期间两管串联续流；整流工况承担硬开关。
                      </>
                    ) : (
                      <>
                        {params.npcVariant.toUpperCase()} 内管 Q2/Q3（共 {2 * phaseCount * activeMosValues.nPar} 颗）阻断 V_dc/2，在有效态与零电平期间均参与导通。
                      </>
                    )
                  ) : (
                    <>
                      ANPC 有源钳位管 Q5/Q6（共 {2 * phaseCount * activeMosValues.nPar} 颗）阻断 V_dc/2，与内管共同构成双路并联零电平续流通道，消除二极管压降并均衡热应力。
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        ) : null}
      </section>

      {/* 2. Output Filter Inductor Lf (Reusing Shared Inductor Presets & Core Catalog) */}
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
              交流滤波电感 L_f（×{phaseCount} 颗）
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
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>复用电感预设库（单相磁件）</span>
                <button
                  type="button"
                  onClick={() => setIndManagerOpen(true)}
                  className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-violet-500/60 hover:text-violet-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-violet-400/60 dark:hover:text-violet-300"
                >
                  <Settings2 className="h-3 w-3" />
                  管理预设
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

            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                铁损计算模式
              </span>
              <div className="flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-950">
                {(
                  [
                    { value: 'catalog', label: '磁芯库 Steinmetz' },
                    { value: 'manual', label: '手动单相铁损' },
                  ] as { value: NpcInductorLossMode; label: string }[]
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
                label={`单相铁损 P_core (×${phaseCount}统计)`}
                value={params.lfCoreLossManual_W}
                unit="W"
                step={0.2}
                min={0}
                onChange={(v) => onChangeParams({ lfCoreLossManual_W: v })}
              />
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <CompactNumericInput
                label="单相 DCR @25°C"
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
              <CompactNumericInput
                label="电感热阻 R_th"
                value={params.lfRth_CPerW}
                unit="°C/W"
                step={0.5}
                min={0.5}
                onChange={(v) => onChangeParams({ lfRth_CPerW: v })}
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Split DC-Link Capacitors, AC Filter Cap & Ambient Temp */}
      <section className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
        <button
          type="button"
          onClick={() =>
            setOpenSection((s) => ({ ...s, capacitors: !s.capacitors }))
          }
          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              母线电容 C_dc± / 滤波电容 / 温度
            </span>
          </div>
          {openSection.capacitors ? (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection.capacitors ? (
          <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 p-3.5 dark:border-slate-800/80">
            <CompactNumericInput
              label="半母线电容 C_dc±"
              value={params.cDcHalf_uF}
              unit="µF"
              step={100}
              min={50}
              onChange={(v) => onChangeParams({ cDcHalf_uF: v })}
            />
            <CompactNumericInput
              label="C_dc± 等效 ESR"
              value={params.cDcEsr_mOhm}
              unit="mΩ"
              step={1}
              min={0}
              onChange={(v) => onChangeParams({ cDcEsr_mOhm: v })}
            />
            <CompactNumericInput
              label="交流滤波电容 C_f"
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
          </div>
        ) : null}
      </section>

      {managerOpen ? (
        <PresetManagerModal
          presets={presets}
          currentPresetId={activePresetId}
          seedParams={seedFromCurrentMosfet}
          onChange={handleLibraryChange}
          onApply={(id) => {
            applyMosfetPreset(id);
            setManagerOpen(false);
          }}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}

      {indManagerOpen ? (
        <InductorPresetModal
          presets={inductorPresets}
          currentPresetId="custom"
          seedParams={seedFromCurrentInductor}
          onChange={(next) => setInductorPresets(next)}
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
