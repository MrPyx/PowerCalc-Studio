export type WindingType = 'flat' | 'litz';
export type ConductorMaterialId = 'copper' | 'cca' | 'aluminum';
export type FlatWindingOrientation = 'flatwise' | 'edgewise';
export type ParallelLayout = 'width' | 'height';
export type CenterLegShape = 'round' | 'rectangular';
export type OperatingCurrentMode = 'dc_ripple' | 'ac_ripple' | 'hf_ac';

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
  /** Flat wire winding orientation: flatwise (宽贴骨架) or edgewise (立绕/窄贴骨架). Defaults to 'flatwise'. */
  flatOrientation?: FlatWindingOrientation;
  /** Total enamel/insulation build added to flat wire width & thickness (mm). Defaults to 0.10. */
  flatInsulation_mm?: number;
  /** Litz wire twist/serving outer-diameter packing factor (typ. 1.15–1.30). Defaults to 1.22. */
  litzPackingFactor?: number;
  /** Optional measured outer diameter (mm) overriding estimated litz OD. */
  litzOuterDiameterOverride_mm?: number | null;
  /** How parallel strands are arranged in the window: side-by-side ('width') or stacked ('height'). */
  parallelLayout?: ParallelLayout;
}

export interface BobbinGeometrySpec {
  /** Bobbin barrel wall thickness around center leg (mm). Set 0 for bobbinless winding. */
  bobbinWall_mm: number;
  /** Margin / flange thickness on EACH side of the winding width (mm). */
  marginSide_mm: number;
  /** Inter-layer insulation tape thickness between adjacent layers (mm). */
  interLayerTape_mm: number;
  /** Clearance margin between outer winding surface and core window ceiling (mm). */
  outerClearance_mm: number;
  /** Total lead/termination wire length added to coil length (mm). */
  leadLength_mm: number;
  /** Optional manual override for raw core window width (mm). */
  windowWidthOverride_mm: number | null;
  /** Optional manual override for raw core window height / radial depth (mm). */
  windowHeightOverride_mm: number | null;
  /** Optional manual override for center leg shape. */
  centerLegShapeOverride: CenterLegShape | null;
  /** Optional override for center leg diameter (round) or width A (rectangular) in mm. */
  centerLegAOverride_mm: number | null;
  /** Optional override for rectangular center leg depth B in mm. */
  centerLegBOverride_mm: number | null;
}

export interface InductorDesignOperatingSpec {
  fsw_kHz: number;
  currentMode: OperatingCurrentMode;
  /** DC current component (used in 'dc_ripple'). */
  iDc_A: number;
  /** Peak-to-peak high-frequency ripple current (used in 'dc_ripple' and 'ac_ripple'). */
  deltaI_A: number;
  /** RMS current (used in 'ac_ripple' and 'hf_ac'). */
  iRms_A: number;
  /** Peak current (used in 'ac_ripple' and 'hf_ac'). */
  iPeak_A: number;
  /** Over-current protection threshold current (A) for OCP B_max saturation check & reverse L calculation. */
  iOcp_A?: number;
  /** Optional target B_max (mT) used for manual reverse-solving inductance L from (B_max, I_ocp, N, Ae). */
  bMaxTarget_mT?: number;
  /** Ambient temperature (°C) for temperature rise estimation. */
  tAmb_C: number;
  /** Winding/core evaluation temperature (°C) for DCR_hot, B_sat(T) and P_cv(T). */
  operatingTemp_C: number;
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