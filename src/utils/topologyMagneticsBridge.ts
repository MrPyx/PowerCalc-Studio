import {
  DEFAULT_BOBBIN_GEOMETRY,
  DEFAULT_OPERATING_SPEC,
} from '../engine/magneticsDesigner';
import {
  DEFAULT_CORE,
  DEFAULT_WINDING,
  cloneInductorParams,
  type InductorPreset,
} from '../presets/inductorPresets';
import { calculateHeric, type HericParams } from '../topologies/heric/engine';
import { calculateNpc, type NpcParams } from '../topologies/npc-three-level/engine';
import { calculateSrdab, type SrdabParams } from '../topologies/srdab/engine';
import type { ComponentConfig, InductorParams } from '../types/components';
import type { SimulationResult } from '../types/engine';
import type { InductorDesignOperatingSpec } from '../types/magnetics';

const PRESET_LIBRARIES_UPDATED_EVENT = 'powercalc-preset-libraries-updated';

export const INDUCTOR_TOPOLOGY_IDS = new Set([
  'interleaved-bidir-half-bridge',
  'npc-three-level',
  'heric',
  'srdab',
]);

export function isInductorTopology(topologyId: string): boolean {
  return INDUCTOR_TOPOLOGY_IDS.has(topologyId);
}

export interface TopologyInductorContext {
  supported: boolean;
  topologyId: string;
  topologyLabel: string;
  componentLabel: string;
  summaryText: string;
  targetInductance_uH: number;
  operating: InductorDesignOperatingSpec;
  currentInductor: InductorParams;
}

export function extractTopologyInductorContext(
  topologyId: string,
  topologyParams: Record<string, number | string>,
  components: ComponentConfig,
  simulation: SimulationResult | null,
): TopologyInductorContext {
  if (topologyId === 'interleaved-bidir-half-bridge') {
    const indStress = simulation?.stress.inductor;
    const l_uH =
      indStress?.inductance_uH ??
      (Number(topologyParams.inductance_uH) || 10);
    const fsw_kHz =
      indStress?.fsw_kHz ?? (Number(topologyParams.fsw_kHz) || 100);
    const iDc_A = Math.abs(indStress?.iAvg_A ?? 20);
    const deltaI_A = Math.max(0, indStress?.deltaI_A ?? 6);
    const iRms_A = indStress?.iRms_A ?? Math.hypot(iDc_A, deltaI_A / Math.sqrt(12));
    const iPeak_A =
      indStress
        ? Math.max(Math.abs(indStress.iPeak_A), Math.abs(indStress.iValley_A))
        : iDc_A + deltaI_A / 2;
    const tAmb_C = components.thermal.tRef_C;
    const operatingTemp_C = Math.max(
      tAmb_C + 10,
      Math.round(simulation?.inductor.temp_C ?? tAmb_C + 35),
    );
    const operating: InductorDesignOperatingSpec = {
      fsw_kHz,
      currentMode: 'dc_ripple',
      iDc_A: Number(iDc_A.toFixed(2)),
      deltaI_A: Number(deltaI_A.toFixed(2)),
      iRms_A: Number(iRms_A.toFixed(2)),
      iPeak_A: Number(iPeak_A.toFixed(2)),
      iOcp_A: Number((iPeak_A * 1.3).toFixed(2)),
      bMaxTarget_mT: 320,
      tAmb_C,
      operatingTemp_C,
    };
    const currentInductor = cloneInductorParams(components.inductor);
    currentInductor.inductance_uH = l_uH;
    return {
      supported: true,
      topologyId,
      topologyLabel: '交错双向半桥',
      componentLabel: '单相功率电感 L',
      summaryText: `${l_uH.toFixed(1)}µH · I_dc ${iDc_A.toFixed(1)}A · ΔI ${deltaI_A.toFixed(1)}A · ${fsw_kHz.toFixed(0)}kHz`,
      targetInductance_uH: l_uH,
      operating,
      currentInductor,
    };
  }

  if (topologyId === 'npc-three-level') {
    const p = topologyParams as unknown as NpcParams;
    const res = calculateNpc(p);
    const l_uH = Number(p.lf_uH) || 500;
    const fsw_kHz = Number(p.fSw_kHz) || 20;
    const iRms_A = res.valid ? res.iPhaseRms_A : 15;
    const deltaI_A = res.valid ? res.magnetics.deltaILMax_A : 4;
    const iPeak_A = iRms_A * Math.SQRT2 + deltaI_A / 2;
    const tAmb_C = Number(p.tAmb_C) || 45;
    const operatingTemp_C = Math.max(
      tAmb_C + 10,
      Math.round(res.valid ? res.thermal.tInductor_C : tAmb_C + 35),
    );
    const operating: InductorDesignOperatingSpec = {
      fsw_kHz,
      currentMode: 'ac_ripple',
      iDc_A: 0,
      deltaI_A: Number(deltaI_A.toFixed(2)),
      iRms_A: Number(iRms_A.toFixed(2)),
      iPeak_A: Number(iPeak_A.toFixed(2)),
      iOcp_A: Number((iPeak_A * 1.3).toFixed(2)),
      bMaxTarget_mT: 320,
      tAmb_C,
      operatingTemp_C,
    };
    const currentInductor: InductorParams = {
      presetId: 'custom',
      name: 'NPC 滤波电感 L_f',
      inductance_uH: l_uH,
      dcr25_mOhm: Number(p.lfDcr25_mOhm) || 15,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        litzStrandDiameter_mm: Number(p.lfWireDia_mm) || 0.1,
      },
      coreLossMode: p.lfLossMode === 'manual' ? 'manual' : 'material',
      coreLossManual_W: Number(p.lfCoreLossManual_W) || 5,
      steinmetz: {
        k: 120,
        alpha: 1.4,
        beta: 2.6,
        ve_cm3: (Number(p.lfVe_mm3) || DEFAULT_CORE.ve_mm3) / 1000,
        ae_mm2: Number(p.lfAe_mm2) || DEFAULT_CORE.ae_mm2,
        turns: Number(p.lfTurns) || DEFAULT_CORE.turns,
      },
      core: {
        catalogId: p.lfCoreCatalogId ? String(p.lfCoreCatalogId) : null,
        materialId: String(p.lfMaterialId || DEFAULT_CORE.materialId),
        ae_mm2: Number(p.lfAe_mm2) || DEFAULT_CORE.ae_mm2,
        le_mm: Number(p.lfLe_mm) || DEFAULT_CORE.le_mm,
        ve_mm3: Number(p.lfVe_mm3) || DEFAULT_CORE.ve_mm3,
        turns: Number(p.lfTurns) || DEFAULT_CORE.turns,
      },
      rth_CPerW: Number(p.lfRth_CPerW) || 8,
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
      designOperating: operating,
    };
    return {
      supported: true,
      topologyId,
      topologyLabel: '非隔离三电平 NPC',
      componentLabel: '单相滤波电感 L_f',
      summaryText: `${l_uH.toFixed(0)}µH · I_rms ${iRms_A.toFixed(1)}A · ΔI_max ${deltaI_A.toFixed(1)}A · ${fsw_kHz.toFixed(0)}kHz`,
      targetInductance_uH: l_uH,
      operating,
      currentInductor,
    };
  }

  if (topologyId === 'heric') {
    const p = topologyParams as unknown as HericParams;
    const res = calculateHeric(p);
    const l_uH = Number(p.lfSingle_uH) || 500;
    const fsw_kHz = Number(p.fSw_kHz) || 20;
    const iRms_A = res.valid ? res.iGridRms_A : 13.6;
    const deltaI_A = res.valid ? res.magnetics.deltaILMax_A : 3;
    const iPeak_A = iRms_A * Math.SQRT2 + deltaI_A / 2;
    const tAmb_C = Number(p.tAmb_C) || 45;
    const operatingTemp_C = Math.max(
      tAmb_C + 10,
      Math.round(res.valid ? res.thermal.tInductor_C : tAmb_C + 35),
    );
    const operating: InductorDesignOperatingSpec = {
      fsw_kHz,
      currentMode: 'ac_ripple',
      iDc_A: 0,
      deltaI_A: Number(deltaI_A.toFixed(2)),
      iRms_A: Number(iRms_A.toFixed(2)),
      iPeak_A: Number(iPeak_A.toFixed(2)),
      iOcp_A: Number((iPeak_A * 1.3).toFixed(2)),
      bMaxTarget_mT: 320,
      tAmb_C,
      operatingTemp_C,
    };
    const currentInductor: InductorParams = {
      presetId: 'custom',
      name: 'HERIC 对称电感 L_f1/L_f2',
      inductance_uH: l_uH,
      dcr25_mOhm: Number(p.lfDcr25_mOhm) || 25,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        litzStrandDiameter_mm: Number(p.lfWireDia_mm) || 0.1,
      },
      coreLossMode: p.lfLossMode === 'manual' ? 'manual' : 'material',
      coreLossManual_W: Number(p.lfCoreLossManual_W) || 4,
      steinmetz: {
        k: 120,
        alpha: 1.4,
        beta: 2.6,
        ve_cm3: (Number(p.lfVe_mm3) || DEFAULT_CORE.ve_mm3) / 1000,
        ae_mm2: Number(p.lfAe_mm2) || DEFAULT_CORE.ae_mm2,
        turns: Number(p.lfTurns) || DEFAULT_CORE.turns,
      },
      core: {
        catalogId: p.lfCoreCatalogId ? String(p.lfCoreCatalogId) : null,
        materialId: String(p.lfMaterialId || DEFAULT_CORE.materialId),
        ae_mm2: Number(p.lfAe_mm2) || DEFAULT_CORE.ae_mm2,
        le_mm: Number(p.lfLe_mm) || DEFAULT_CORE.le_mm,
        ve_mm3: Number(p.lfVe_mm3) || DEFAULT_CORE.ve_mm3,
        turns: Number(p.lfTurns) || DEFAULT_CORE.turns,
      },
      rth_CPerW: Number(p.lfRth_CPerW) || 10,
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
      designOperating: operating,
    };
    return {
      supported: true,
      topologyId,
      topologyLabel: 'HERIC 单相逆变器',
      componentLabel: '单颗滤波电感 L_f1/L_f2',
      summaryText: `${l_uH.toFixed(0)}µH · I_rms ${iRms_A.toFixed(1)}A · ΔI_max ${deltaI_A.toFixed(1)}A · ${fsw_kHz.toFixed(0)}kHz`,
      targetInductance_uH: l_uH,
      operating,
      currentInductor,
    };
  }

  if (topologyId === 'srdab') {
    const p = topologyParams as unknown as SrdabParams;
    const res = calculateSrdab(p);
    const l_uH = Number(p.lr_uH) || 2.2;
    const fsw_kHz = Number(p.fSw_kHz) || 100;
    const iRms_A = res.valid ? res.iLrRms_A : 45;
    const iPeak_A = res.valid ? res.iLrPeak_A : 64;
    const tAmb_C = Number(p.tAmb_C) || 45;
    const operatingTemp_C = tAmb_C + 40;
    const operating: InductorDesignOperatingSpec = {
      fsw_kHz,
      currentMode: 'hf_ac',
      iDc_A: 0,
      deltaI_A: Number((2 * iPeak_A).toFixed(2)),
      iRms_A: Number(iRms_A.toFixed(2)),
      iPeak_A: Number(iPeak_A.toFixed(2)),
      iOcp_A: Number((iPeak_A * 1.3).toFixed(2)),
      bMaxTarget_mT: 320,
      tAmb_C,
      operatingTemp_C,
    };
    const currentInductor: InductorParams = {
      presetId: 'custom',
      name: 'SRDAB 谐振电感 L_r',
      inductance_uH: l_uH,
      dcr25_mOhm: Number(p.lrDcr_mOhm) || 2.5,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        litzStrandDiameter_mm: Number(p.lrWireDia_mm) || 0.1,
        litzStrandCount: 400,
        layers: 1,
      },
      coreLossMode: p.lrLossMode === 'manual' ? 'manual' : 'material',
      coreLossManual_W: Number(p.lrCoreLossManual_W) || 2,
      steinmetz: {
        k: 120,
        alpha: 1.4,
        beta: 2.6,
        ve_cm3: (Number(p.lrVe_mm3) || DEFAULT_CORE.ve_mm3) / 1000,
        ae_mm2: Number(p.lrAe_mm2) || DEFAULT_CORE.ae_mm2,
        turns: Number(p.lrTurns) || 4,
      },
      core: {
        catalogId: p.lrCoreCatalogId ? String(p.lrCoreCatalogId) : null,
        materialId: String(p.lrMaterialId || DEFAULT_CORE.materialId),
        ae_mm2: Number(p.lrAe_mm2) || DEFAULT_CORE.ae_mm2,
        le_mm: DEFAULT_CORE.le_mm,
        ve_mm3: Number(p.lrVe_mm3) || DEFAULT_CORE.ve_mm3,
        turns: Number(p.lrTurns) || 4,
      },
      rth_CPerW: 12,
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
      designOperating: operating,
    };
    return {
      supported: true,
      topologyId,
      topologyLabel: 'SRDAB 串联谐振双向全桥',
      componentLabel: '副边谐振电感 L_r',
      summaryText: `${l_uH.toFixed(2)}µH · I_rms ${iRms_A.toFixed(1)}A · I_pk ${iPeak_A.toFixed(1)}A · ${fsw_kHz.toFixed(0)}kHz`,
      targetInductance_uH: l_uH,
      operating,
      currentInductor,
    };
  }

  return {
    supported: false,
    topologyId,
    topologyLabel: topologyId,
    componentLabel: '独立电感',
    summaryText: '当前拓扑不含独立电感预设接口',
    targetInductance_uH: 10,
    operating: { ...DEFAULT_OPERATING_SPEC },
    currentInductor: cloneInductorParams(components.inductor),
  };
}

/**
 * Builds the parameter patch for custom topologies (NPC, HERIC, SRDAB) when applying an InductorPreset.
 * Syncs inductance L if the preset includes a valid inductance_uH.
 */
export function applyInductorPresetToTopologyParams(
  topologyId: string,
  preset: InductorPreset,
): Record<string, number | string> | null {
  const p = preset.params;
  const wireDia =
    p.winding?.type === 'litz'
      ? p.winding.litzStrandDiameter_mm
      : p.winding?.type === 'flat'
        ? p.winding.flatThickness_mm
        : undefined;

  if (topologyId === 'npc-three-level') {
    const patch: Record<string, number | string> = {
      lfLossMode: p.coreLossMode === 'manual' ? 'manual' : 'catalog',
      lfDcr25_mOhm: p.dcr25_mOhm,
      lfCoreLossManual_W: p.coreLossManual_W,
      lfRth_CPerW: p.rth_CPerW,
    };
    if (p.inductance_uH && p.inductance_uH > 0) {
      patch.lf_uH = p.inductance_uH;
    }
    if (wireDia && wireDia > 0) {
      patch.lfWireDia_mm = wireDia;
    }
    if (p.core) {
      patch.lfCoreCatalogId = p.core.catalogId ?? '';
      patch.lfMaterialId = p.core.materialId;
      patch.lfAe_mm2 = p.core.ae_mm2;
      patch.lfLe_mm = p.core.le_mm;
      patch.lfVe_mm3 = p.core.ve_mm3;
      patch.lfTurns = p.core.turns;
    }
    return patch;
  }

  if (topologyId === 'heric') {
    const patch: Record<string, number | string> = {
      lfLossMode: p.coreLossMode === 'manual' ? 'manual' : 'catalog',
      lfDcr25_mOhm: p.dcr25_mOhm,
      lfCoreLossManual_W: p.coreLossManual_W,
      lfRth_CPerW: p.rth_CPerW,
    };
    if (p.inductance_uH && p.inductance_uH > 0) {
      patch.lfSingle_uH = p.inductance_uH;
    }
    if (wireDia && wireDia > 0) {
      patch.lfWireDia_mm = wireDia;
    }
    if (p.core) {
      patch.lfCoreCatalogId = p.core.catalogId ?? '';
      patch.lfMaterialId = p.core.materialId;
      patch.lfAe_mm2 = p.core.ae_mm2;
      patch.lfLe_mm = p.core.le_mm;
      patch.lfVe_mm3 = p.core.ve_mm3;
      patch.lfTurns = p.core.turns;
    }
    return patch;
  }

  if (topologyId === 'srdab') {
    const patch: Record<string, number | string> = {
      lrLossMode: p.coreLossMode === 'manual' ? 'manual' : 'catalog',
      lrDcr_mOhm: p.dcr25_mOhm,
      lrCoreLossManual_W: p.coreLossManual_W,
    };
    if (p.inductance_uH && p.inductance_uH > 0) {
      patch.lr_uH = p.inductance_uH;
    }
    if (wireDia && wireDia > 0) {
      patch.lrWireDia_mm = wireDia;
    }
    if (p.core) {
      patch.lrCoreCatalogId = p.core.catalogId ?? '';
      patch.lrMaterialId = p.core.materialId;
      patch.lrAe_mm2 = p.core.ae_mm2;
      patch.lrVe_mm3 = p.core.ve_mm3;
      patch.lrTurns = p.core.turns;
    }
    return patch;
  }

  if (topologyId === 'interleaved-bidir-half-bridge') {
    if (p.inductance_uH && p.inductance_uH > 0) {
      return { inductance_uH: p.inductance_uH };
    }
    return {};
  }

  return null;
}

export function notifyInductorLibraryUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRESET_LIBRARIES_UPDATED_EVENT));
  }
}
