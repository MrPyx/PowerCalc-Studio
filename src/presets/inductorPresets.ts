import type { InductorParams } from '../types/components';
import type { CoreSpec, WindingSpec } from '../types/magnetics';

export interface InductorPreset {
  id: string;
  label: string;
  subtitle: string;
  params: InductorParams;
}

export const DEFAULT_WINDING: WindingSpec = {
  type: 'flat',
  material: 'copper',
  ccaCopperWeightPct: 10,
  length_m: 0.5,
  parallel: 1,
  flatWidth_mm: 2,
  flatThickness_mm: 0.5,
  layers: 2,
  litzStrandDiameter_mm: 0.1,
  litzStrandCount: 100,
};

export const DEFAULT_CORE: CoreSpec = {
  catalogId: 'PQ1/PQ26/25',
  materialId: 'BP95',
  ae_mm2: 118,
  le_mm: 55.5,
  ve_mm3: 6530,
  turns: 8,
};

const BASE_STEINMETZ = {
  k: 120,
  alpha: 1.45,
  beta: 2.1,
  ve_cm3: 10,
  ae_mm2: 120,
  turns: 10,
};

export const INDUCTOR_PRESETS: InductorPreset[] = [
  {
    id: 'pq26-bp95-flat',
    label: 'PQ26/25 · BP95 · 铜扁线 2×0.5mm',
    subtitle: '10µH 级 · 8 匝 · 2 层扁线 · 佰磁磁芯库',
    params: {
      presetId: 'pq26-bp95-flat',
      name: 'PQ26/25 · BP95 · 铜扁线 2×0.5mm',
      dcr25_mOhm: 7.8,
      copperLossMode: 'winding',
      winding: { ...DEFAULT_WINDING, length_m: 0.45 },
      coreLossMode: 'material',
      coreLossManual_W: 1.5,
      steinmetz: { ...BASE_STEINMETZ },
      core: { ...DEFAULT_CORE },
      rth_CPerW: 15,
    },
  },
  {
    id: 'ee25-bp44-litz',
    label: 'EE25/10/6 · BP44 · 利兹线 0.1mm×100',
    subtitle: '4.7µH 级 · 10 匝 · 高频低交流电阻',
    params: {
      presetId: 'ee25-bp44-litz',
      name: 'EE25/10/6 · BP44 · 利兹线 0.1mm×100',
      dcr25_mOhm: 11,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        type: 'litz',
        length_m: 0.5,
        litzStrandDiameter_mm: 0.1,
        litzStrandCount: 100,
      },
      coreLossMode: 'material',
      coreLossManual_W: 1,
      steinmetz: { ...BASE_STEINMETZ },
      core: {
        catalogId: 'EE/EE25/10/6',
        materialId: 'BP44',
        ae_mm2: 40,
        le_mm: 49.7,
        ve_mm3: 1988,
        turns: 10,
      },
      rth_CPerW: 18,
    },
  },
  {
    id: 'pq40-bp96-flat-par2',
    label: 'PQ40/40 · BP96 · 扁线 3×1mm 双并联',
    subtitle: '33µH 大电流 · 20 匝 · 高温低损耗磁芯',
    params: {
      presetId: 'pq40-bp96-flat-par2',
      name: 'PQ40/40 · BP96 · 扁线 3×1mm 双并联',
      dcr25_mOhm: 2.3,
      copperLossMode: 'winding',
      winding: {
        ...DEFAULT_WINDING,
        length_m: 0.8,
        parallel: 2,
        flatWidth_mm: 3,
        flatThickness_mm: 1,
        layers: 2,
      },
      coreLossMode: 'material',
      coreLossManual_W: 3,
      steinmetz: { ...BASE_STEINMETZ },
      core: {
        catalogId: 'PQ1/PQ40/40',
        materialId: 'BP96',
        ae_mm2: 205.2,
        le_mm: 104.9,
        ve_mm3: 21525.48,
        turns: 20,
      },
      rth_CPerW: 10,
    },
  },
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
  };
}