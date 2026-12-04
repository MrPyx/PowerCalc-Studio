import {
  DEFAULT_BOBBIN_GEOMETRY,
  DEFAULT_OPERATING_SPEC,
  buildInductorParamsFromDesign,
  calculateInductorDesign,
  type InductorDesignInput,
} from '../engine/magneticsDesigner';
import type { InductorParams } from '../types/components';
import type { CoreSpec, WindingSpec } from '../types/magnetics';

export interface InductorPreset {
  id: string;
  label: string;
  subtitle: string;
  folderId?: string;
  params: InductorParams;
}

export const DEFAULT_WINDING: WindingSpec = {
  type: 'flat',
  material: 'copper',
  ccaCopperWeightPct: 10,
  length_m: 0.45,
  parallel: 1,
  flatWidth_mm: 2,
  flatThickness_mm: 0.5,
  layers: 2,
  litzStrandDiameter_mm: 0.1,
  litzStrandCount: 100,
  flatOrientation: 'flatwise',
  flatInsulation_mm: 0.1,
  litzPackingFactor: 1.22,
  litzOuterDiameterOverride_mm: null,
  parallelLayout: 'width',
};

export const DEFAULT_CORE: CoreSpec = {
  catalogId: 'PQ1/PQ26/25',
  materialId: 'BP95',
  ae_mm2: 118,
  le_mm: 55.5,
  ve_mm3: 6530,
  turns: 8,
};

function makeDesignedPreset(
  id: string,
  label: string,
  subtitle: string,
  design: InductorDesignInput,
): InductorPreset {
  const result = calculateInductorDesign(design);
  return {
    id,
    label,
    subtitle,
    params: buildInductorParamsFromDesign(design, result, {
      presetId: id,
      name: label,
    }),
  };
}

export const INDUCTOR_PRESETS: InductorPreset[] = [
  makeDesignedPreset(
    'pq26-bp95-flat',
    '10µH · PQ26/25 · BP95 · 铜扁线 2×0.5mm',
    '8 匝 / 2 层平绕 · 适合 48V→24V 交错半桥电感',
    {
      targetInductance_uH: 10,
      core: { ...DEFAULT_CORE },
      winding: {
        ...DEFAULT_WINDING,
        type: 'flat',
        flatWidth_mm: 2.0,
        flatThickness_mm: 0.5,
        layers: 2,
        parallel: 1,
      },
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
      operating: {
        ...DEFAULT_OPERATING_SPEC,
        fsw_kHz: 100,
        currentMode: 'dc_ripple',
        iDc_A: 21,
        deltaI_A: 6.5,
        iRms_A: 21.1,
        iPeak_A: 24.25,
        iOcp_A: 32,
        tAmb_C: 45,
        operatingTemp_C: 85,
      },
      rth_CPerW: 15,
    },
  ),
  makeDesignedPreset(
    'ee25-bp44-litz',
    '4.7µH · EE25/10/6 · BP44 · 利兹线 0.1×100',
    '10 匝 / 2 层 · 高频低交流电阻',
    {
      targetInductance_uH: 4.7,
      core: {
        catalogId: 'EE/EE25/10/6',
        materialId: 'BP44',
        ae_mm2: 40,
        le_mm: 49.7,
        ve_mm3: 1988,
        turns: 10,
      },
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        litzStrandDiameter_mm: 0.1,
        litzStrandCount: 100,
        layers: 2,
        parallel: 1,
      },
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY, bobbinWall_mm: 0.6, marginSide_mm: 0.8 },
      operating: {
        ...DEFAULT_OPERATING_SPEC,
        fsw_kHz: 150,
        currentMode: 'dc_ripple',
        iDc_A: 8,
        deltaI_A: 3,
        iRms_A: 8.05,
        iPeak_A: 9.5,
        iOcp_A: 13,
        tAmb_C: 45,
        operatingTemp_C: 85,
      },
      rth_CPerW: 18,
    },
  ),
  makeDesignedPreset(
    'pq40-bp96-flat-par2',
    '33µH · PQ40/40 · BP96 · 扁线 3×1mm 双并联',
    '20 匝 / 4 层 · 大电流高温低损耗磁芯',
    {
      targetInductance_uH: 33,
      core: {
        catalogId: 'PQ1/PQ40/40',
        materialId: 'BP96',
        ae_mm2: 205.2,
        le_mm: 104.9,
        ve_mm3: 21525.48,
        turns: 20,
      },
      winding: {
        ...DEFAULT_WINDING,
        type: 'flat',
        flatWidth_mm: 3.0,
        flatThickness_mm: 1.0,
        layers: 4,
        parallel: 2,
        parallelLayout: 'height',
      },
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY, bobbinWall_mm: 1.0, marginSide_mm: 1.2 },
      operating: {
        ...DEFAULT_OPERATING_SPEC,
        fsw_kHz: 65,
        currentMode: 'dc_ripple',
        iDc_A: 35,
        deltaI_A: 10,
        iRms_A: 35.1,
        iPeak_A: 40,
        iOcp_A: 52,
        tAmb_C: 45,
        operatingTemp_C: 90,
      },
      rth_CPerW: 10,
    },
  ),
  makeDesignedPreset(
    'pq32-bp95-litz-2u2',
    '2.2µH · PQ32/20A · BP95 · 利兹线 0.1×500',
    '4 匝 / 1 层 · 适合 SRDAB 副边大电流谐振电感 L_r',
    {
      targetInductance_uH: 2.2,
      core: {
        catalogId: 'PQ1/PQ32/20A',
        materialId: 'BP95',
        ae_mm2: 161,
        le_mm: 55.4,
        ve_mm3: 8920,
        turns: 4,
      },
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        litzStrandDiameter_mm: 0.1,
        litzStrandCount: 500,
        layers: 1,
        parallel: 1,
      },
      bobbin: { ...DEFAULT_BOBBIN_GEOMETRY, bobbinWall_mm: 0.8, marginSide_mm: 0.8 },
      operating: {
        ...DEFAULT_OPERATING_SPEC,
        fsw_kHz: 100,
        currentMode: 'hf_ac',
        iDc_A: 0,
        deltaI_A: 120,
        iRms_A: 30,
        iPeak_A: 45,
        iOcp_A: 60,
        tAmb_C: 45,
        operatingTemp_C: 90,
      },
      rth_CPerW: 12,
    },
  ),
];

export function cloneInductorPreset(presetId: string): InductorParams {
  const found =
    INDUCTOR_PRESETS.find((p) => p.id === presetId) ?? INDUCTOR_PRESETS[0];
  return cloneInductorParams(found.params);
}

export function cloneInductorParams(p: InductorParams): InductorParams {
  return {
    ...p,
    steinmetz: { ...p.steinmetz },
    winding: p.winding ? { ...p.winding } : undefined,
    core: p.core ? { ...p.core } : undefined,
    bobbin: p.bobbin ? { ...p.bobbin } : undefined,
    designOperating: p.designOperating ? { ...p.designOperating } : undefined,
  };
}