export type WindingType = 'flat' | 'litz';
export type ConductorMaterialId = 'copper' | 'cca' | 'aluminum';

export interface WindingSpec {
  type: WindingType;
  material: ConductorMaterialId;
  ccaCopperWeightPct: number;
  length_m: number;
  parallel: number;
  flatWidth_mm: number;
  flatThickness_mm: number;
  layers: number;
  litzStrandDiameter_mm: number;
  litzStrandCount: number;
}

export interface CoreSpec {
  catalogId: string | null;
  materialId: string;
  ae_mm2: number;
  le_mm: number;
  ve_mm3: number;
  turns: number;
}

export interface CoreCatalogEntry {
  id: string;
  series: string;
  type: string;
  ae_mm2: number;
  le_mm: number | null;
  ve_mm3: number | null;
  c1_mm_inv: number | null;
  al_nH_per_N2: Record<string, number | null>;
  weight_g_per_set: number | null;
  dims_mm: Record<string, number>;
  variant?: number;
  corrections?: string[];
}

export interface CoreMaterial {
  id: string;
  class: 'power' | 'power_highfreq' | 'high_mu';
  note?: string;
  equivalents: Record<string, string>;
  mu_i: number;
  bs_mT: Record<string, number>;
  br_mT: Record<string, number>;
  hc_A_per_m: Record<string, number>;
  pcv_kW_per_m3: Record<string, number>;
  tc_min_C: number;
  rho_ohm_m: number | null;
  density_g_per_cm3: number;
  steinmetz_alpha: number | null;
  steinmetz_beta: number | null;
}