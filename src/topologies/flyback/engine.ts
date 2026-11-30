/**
 * Flyback Converter Physics & Loss Calculation Engine
 * Supports:
 * - Primary Multi-Switch Series (N_s) & Parallel (N_p) Array Configuration
 * - Multi-Winding Secondary Outputs with Custom Names, Individual Turns Ratios (n_i),
 *   Per-Winding Diode / Synchronous Rectifier, and Designated Main Feedback Winding
 * - Automatic CCM / BCM / DCM Mode Detection & Continuity at L_crit
 * - Flyback Transformer Magnetics Design (Shared Baici Core Catalog & Material Library,
 *   Steinmetz Core Loss, B_pk/B_sat Saturation Check, Air Gap, & Multi-Winding Copper Loss)
 * - RCD Clamp Loss, Thermal Rise Estimation, Corner-Voltage Comparison, & Multi-Cycle Waveforms
 */

import {
  CORE_MATERIALS,
  findCore,
  findMaterial,
} from '../../data/magneticsData';
import {
  calcMaterialCoreLoss,
  conductorProps,
  skinDepth_m,
} from '../../engine/magnetics';
import type { ConductorMaterialId, CoreSpec } from '../../types/magnetics';
import type { InductorStress } from '../../types/topology';

const MU0 = 4 * Math.PI * 1e-7;

export type FlybackConductionMode = 'CCM' | 'BCM' | 'DCM';
export type FlybackSecRectMode = 'diode' | 'sr';

export function estimateMlt_mm(ae_mm2: number): number {
  return Number((5.1 * Math.sqrt(Math.max(1, ae_mm2))).toFixed(1));
}

export interface FlybackSecondaryWinding {
  id: string;
  name: string;
  vOut_V: number;
  iOut_A: number;
  turnsRatio_n: number; // n_i = N_p / N_s,i
  rectMode: FlybackSecRectMode;
  vf_V: number;
  rdsOn_mOhm: number;
  qg_nC: number;
  vgs_V: number;
  isMainFeedback: boolean;
}

export interface FlybackParams extends Record<string, number | string> {
  // 1. Input voltage range (supports HV 200V~1500V)
  vInMin_V: number;
  vInNom_V: number;
  vInMax_V: number;

  // 2. Legacy / Main-Feedback Mirror Output Parameters (kept in sync with main feedback winding)
  vOut_V: number;
  iOut_A: number;
  etaInit_pct: number;

  // 3. Switching & Magnetics
  fsw_kHz: number;
  lm_uH: number;
  turnsRatio_n: number; // Main feedback winding n = N_p / N_s
  kLk_pct: number; // Leakage inductance ratio k_lk (%), L_lk = (k_lk/100) * L_m

  // 4. Primary Switch Array (Core Feature)
  nSeries: number; // N_s (1 ~ 4)
  nParallel: number; // N_p (1 ~ 4)
  kvUnbal: number; // Series voltage unbalance factor (default 1.10)
  kiUnbal: number; // Parallel current unbalance factor (default 1.10)

  // 5. Primary Single MOSFET Parameters
  priMosfetPresetId: string;
  vdsRated_V: number;
  rdsOn_mOhm: number;
  tr_ns: number;
  tf_ns: number;
  coss_pF: number;
  qg_nC: number;
  vgs_V: number;
  rth_CPerW: number;
  tAmb_C: number;

  // 6. RCD Clamp & Legacy Secondary Rectification Mirrors
  vClamp_V: number;
  secRectMode: FlybackSecRectMode;
  vfSec_V: number;
  secMosfetPresetId: string;
  rdsOnSec_mOhm: number;
  qgSec_nC: number;
  vgsSec_V: number;

  // 7. Multi-Winding Secondary Configuration (JSON-serialized FlybackSecondaryWinding[])
  secWindingsJson: string;

  // 8. Transformer Magnetics (reuses shared Baici core catalog & material library)
  xfmrCoreCatalogId: string; // '' = custom geometry, otherwise CORE_CATALOG id e.g. 'PQ1/PQ35/35'
  xfmrMaterialId: string; // CORE_MATERIALS id e.g. 'BP95'
  xfmrAe_mm2: number;
  xfmrLe_mm: number;
  xfmrVe_mm3: number;
  xfmrPrimaryTurns: number; // Primary turns N_p
  xfmrTemp_C: number; // Core & winding operating temperature (°C)
  xfmrMlt_mm: number; // Mean length per turn (mm)
  xfmrCurrentDensity_A_mm2: number; // Winding design current density J (A/mm²)
  xfmrRacRdc: number; // AC/DC resistance factor F_r (>= 1.0)
  xfmrConductorMaterial: string; // 'copper' | 'cca' | 'aluminum'
}

export function serializeSecondaryWindings(
  windings: FlybackSecondaryWinding[],
): string {
  return JSON.stringify(windings);
}

/**
 * Parse and normalize secondary windings from FlybackParams.
 * Guarantees at least 1 winding and strictly 1 main feedback winding.
 * Falls back cleanly to top-level legacy fields when secWindingsJson is absent.
 */
export function parseSecondaryWindings(
  params: Partial<FlybackParams>,
): FlybackSecondaryWinding[] {
  const fallbackWinding: FlybackSecondaryWinding = {
    id: 'w1',
    name: '主输出',
    vOut_V: Number(params.vOut_V ?? 24) || 24,
    iOut_A: Number(params.iOut_A ?? 10),
    turnsRatio_n: Number(params.turnsRatio_n ?? 10) || 10,
    rectMode: params.secRectMode === 'diode' ? 'diode' : 'sr',
    vf_V: Number(params.vfSec_V ?? 0.65),
    rdsOn_mOhm: Number(params.rdsOnSec_mOhm ?? 1.5),
    qg_nC: Number(params.qgSec_nC ?? 135),
    vgs_V: Number(params.vgsSec_V ?? 10),
    isMainFeedback: true,
  };

  if (typeof params.secWindingsJson !== 'string' || !params.secWindingsJson.trim()) {
    return [fallbackWinding];
  }

  try {
    const parsed = JSON.parse(params.secWindingsJson);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [fallbackWinding];
    }

    const normalized: FlybackSecondaryWinding[] = parsed.map((raw, idx) => {
      const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      return {
        id: typeof obj.id === 'string' && obj.id ? obj.id : `w${idx + 1}`,
        name:
          typeof obj.name === 'string' && obj.name.trim()
            ? obj.name
            : idx === 0
              ? '主输出'
              : `辅助输出 ${idx}`,
        vOut_V: Number.isFinite(Number(obj.vOut_V)) ? Number(obj.vOut_V) : 12,
        iOut_A: Number.isFinite(Number(obj.iOut_A)) ? Number(obj.iOut_A) : 1,
        turnsRatio_n: Number.isFinite(Number(obj.turnsRatio_n))
          ? Number(obj.turnsRatio_n)
          : 10,
        rectMode: obj.rectMode === 'sr' ? 'sr' : 'diode',
        vf_V: Number.isFinite(Number(obj.vf_V)) ? Number(obj.vf_V) : 0.65,
        rdsOn_mOhm: Number.isFinite(Number(obj.rdsOn_mOhm))
          ? Number(obj.rdsOn_mOhm)
          : 5.0,
        qg_nC: Number.isFinite(Number(obj.qg_nC)) ? Number(obj.qg_nC) : 60,
        vgs_V: Number.isFinite(Number(obj.vgs_V)) ? Number(obj.vgs_V) : 10,
        isMainFeedback: Boolean(obj.isMainFeedback),
      };
    });

    // Ensure strictly one main feedback winding
    const fbIndex = normalized.findIndex((w) => w.isMainFeedback);
    const chosenIdx = fbIndex >= 0 ? fbIndex : 0;
    return normalized.map((w, idx) => ({
      ...w,
      isMainFeedback: idx === chosenIdx,
    }));
  } catch {
    return [fallbackWinding];
  }
}

/**
 * Helper to create a FlybackParams patch when updating secondary windings,
 * keeping legacy top-level fields mirrored to the main feedback winding.
 */
export function buildWindingsPatch(
  windings: FlybackSecondaryWinding[],
): Partial<FlybackParams> {
  const safe = windings.length > 0 ? windings : parseSecondaryWindings({});
  const fbIdx = safe.findIndex((w) => w.isMainFeedback);
  const chosenIdx = fbIdx >= 0 ? fbIdx : 0;
  const normalized = safe.map((w, i) => ({
    ...w,
    isMainFeedback: i === chosenIdx,
  }));
  const fb = normalized[chosenIdx];
  return {
    secWindingsJson: serializeSecondaryWindings(normalized),
    vOut_V: fb.vOut_V,
    iOut_A: fb.iOut_A,
    turnsRatio_n: fb.turnsRatio_n,
    secRectMode: fb.rectMode,
    vfSec_V: fb.vf_V,
    rdsOnSec_mOhm: fb.rdsOn_mOhm,
    qgSec_nC: fb.qg_nC,
    vgsSec_V: fb.vgs_V,
  };
}

const DEFAULT_WINDINGS: FlybackSecondaryWinding[] = [
  {
    id: 'w1',
    name: '主控 +24V',
    vOut_V: 24,
    iOut_A: 10,
    turnsRatio_n: 10,
    rectMode: 'sr',
    vf_V: 0.65,
    rdsOn_mOhm: 1.5,
    qg_nC: 135,
    vgs_V: 10,
    isMainFeedback: true,
  },
];

export const DEFAULT_FLYBACK_PARAMS: FlybackParams = {
  vInMin_V: 600,
  vInNom_V: 800,
  vInMax_V: 1000,

  vOut_V: 24,
  iOut_A: 10,
  etaInit_pct: 88,

  fsw_kHz: 100,
  lm_uH: 800,
  turnsRatio_n: 10,
  kLk_pct: 2.0,

  nSeries: 2,
  nParallel: 1,
  kvUnbal: 1.1,
  kiUnbal: 1.1,

  priMosfetPresetId: 'c3m0032120d',
  vdsRated_V: 1200,
  rdsOn_mOhm: 32,
  tr_ns: 18,
  tf_ns: 12,
  coss_pF: 150,
  qg_nC: 85,
  vgs_V: 15,
  rth_CPerW: 8.0,
  tAmb_C: 45,

  vClamp_V: 340,
  secRectMode: 'sr',
  vfSec_V: 0.65,
  secMosfetPresetId: 'ipt015n10n5',
  rdsOnSec_mOhm: 1.5,
  qgSec_nC: 135,
  vgsSec_V: 10,

  secWindingsJson: serializeSecondaryWindings(DEFAULT_WINDINGS),

  // Default PQ35/35 + BP95 (from shared Baici core catalog)
  xfmrCoreCatalogId: 'PQ1/PQ35/35',
  xfmrMaterialId: 'BP95',
  xfmrAe_mm2: 181.4,
  xfmrLe_mm: 88.8,
  xfmrVe_mm3: 16108.32,
  xfmrPrimaryTurns: 50,
  xfmrTemp_C: 85,
  xfmrMlt_mm: 68.7,
  xfmrCurrentDensity_A_mm2: 4.5,
  xfmrRacRdc: 1.5,
  xfmrConductorMaterial: 'copper',
};

export interface FlybackScenario {
  id: string;
  label: string;
  description: string;
  patch: Partial<FlybackParams>;
}

const MULTI_AUX_WINDINGS: FlybackSecondaryWinding[] = [
  {
    id: 'w-main',
    name: '主控制 +24V',
    vOut_V: 24,
    iOut_A: 6,
    turnsRatio_n: 10,
    rectMode: 'sr',
    vf_V: 0.65,
    rdsOn_mOhm: 1.5,
    qg_nC: 135,
    vgs_V: 10,
    isMainFeedback: true,
  },
  {
    id: 'w-drv',
    name: 'SiC 驱动 +15V',
    vOut_V: 15,
    iOut_A: 2.5,
    turnsRatio_n: 15.3,
    rectMode: 'diode',
    vf_V: 0.65,
    rdsOn_mOhm: 5,
    qg_nC: 50,
    vgs_V: 10,
    isMainFeedback: false,
  },
  {
    id: 'w-logic',
    name: '隔离逻辑 +5V',
    vOut_V: 5,
    iOut_A: 3,
    turnsRatio_n: 43.6,
    rectMode: 'diode',
    vf_V: 0.5,
    rdsOn_mOhm: 5,
    qg_nC: 50,
    vgs_V: 10,
    isMainFeedback: false,
  },
];

const HV_1200V_WINDINGS: FlybackSecondaryWinding[] = [
  {
    id: 'w1',
    name: '主母线 +48V',
    vOut_V: 48,
    iOut_A: 12.5,
    turnsRatio_n: 7.5,
    rectMode: 'sr',
    vf_V: 0.7,
    rdsOn_mOhm: 1.5,
    qg_nC: 135,
    vgs_V: 10,
    isMainFeedback: true,
  },
];

const DCM_400V_WINDINGS: FlybackSecondaryWinding[] = [
  {
    id: 'w1',
    name: '辅源 +12V',
    vOut_V: 12,
    iOut_A: 5,
    turnsRatio_n: 8,
    rectMode: 'diode',
    vf_V: 0.55,
    rdsOn_mOhm: 1.45,
    qg_nC: 74,
    vgs_V: 10,
    isMainFeedback: true,
  },
];

export const FLYBACK_SCENARIOS: FlybackScenario[] = [
  {
    id: 'hv-800v-2s1p',
    label: '800V→24V 240W 高压反激 (2串1并 · CCM)',
    description: '600~1000V 母线辅助电源 · 2 串 1200V SiC 分压 + 副边同步整流',
    patch: { ...DEFAULT_FLYBACK_PARAMS },
  },
  {
    id: 'hv-800v-multi-out',
    label: '800V 三路隔离辅源 (24V/15V/5V · 2串1并)',
    description: '主反馈 24V (SR) + 驱动 15V (二极管) + 逻辑 5V (二极管) 多绕组不同变比设计',
    patch: {
      ...DEFAULT_FLYBACK_PARAMS,
      lm_uH: 850,
      vClamp_V: 340,
      ...buildWindingsPatch(MULTI_AUX_WINDINGS),
    },
  },
  {
    id: 'hv-1200v-2s2p',
    label: '1200V→48V 600W 大功率反激 (2串2并 · CCM)',
    description: '900~1500V 超高压母线 · 2 串 2 并 SiC 阵列分压分流 + 同步整流',
    patch: {
      vInMin_V: 900,
      vInNom_V: 1200,
      vInMax_V: 1500,
      etaInit_pct: 90,
      fsw_kHz: 80,
      lm_uH: 750,
      kLk_pct: 1.8,
      nSeries: 2,
      nParallel: 2,
      kvUnbal: 1.1,
      kiUnbal: 1.1,
      priMosfetPresetId: 'c3m0032120d',
      vdsRated_V: 1200,
      rdsOn_mOhm: 32,
      tr_ns: 18,
      tf_ns: 12,
      coss_pF: 150,
      qg_nC: 85,
      vgs_V: 15,
      rth_CPerW: 8.0,
      tAmb_C: 45,
      vClamp_V: 500,
      secMosfetPresetId: 'ipt015n10n5',
      xfmrCoreCatalogId: 'PQ1/PQ40/40',
      xfmrMaterialId: 'BP95',
      xfmrAe_mm2: 205.2,
      xfmrLe_mm: 104.9,
      xfmrVe_mm3: 21525.48,
      xfmrPrimaryTurns: 60,
      xfmrMlt_mm: 73.1,
      ...buildWindingsPatch(HV_1200V_WINDINGS),
    },
  },
  {
    id: 'dcm-400v-1s1p',
    label: '400V→12V 60W 轻载反激 (1串1并 · DCM 二极管)',
    description: '300~450V 经典反激 · 断续模式零电流开通 + 副边肖特基二极管整流',
    patch: {
      vInMin_V: 300,
      vInNom_V: 400,
      vInMax_V: 450,
      etaInit_pct: 86,
      fsw_kHz: 100,
      lm_uH: 250,
      kLk_pct: 2.0,
      nSeries: 1,
      nParallel: 1,
      kvUnbal: 1.05,
      kiUnbal: 1.05,
      priMosfetPresetId: 'imza65r027m1h',
      vdsRated_V: 650,
      rdsOn_mOhm: 27,
      tr_ns: 14,
      tf_ns: 10,
      coss_pF: 185,
      qg_nC: 55,
      vgs_V: 18,
      rth_CPerW: 10.0,
      tAmb_C: 45,
      vClamp_V: 150,
      secMosfetPresetId: 'bsc014n06ns',
      xfmrCoreCatalogId: 'PQ1/PQ26/25',
      xfmrMaterialId: 'BP44',
      xfmrAe_mm2: 118,
      xfmrLe_mm: 55.5,
      xfmrVe_mm3: 6530,
      xfmrPrimaryTurns: 32,
      xfmrMlt_mm: 55.4,
      ...buildWindingsPatch(DCM_400V_WINDINGS),
    },
  },
];

export interface FlybackWindingStress {
  id: string;
  name: string;
  isMainFeedback: boolean;
  vOut_V: number;
  iOut_A: number;
  pOut_W: number;
  turnsRatio_n: number;
  rectMode: FlybackSecRectMode;
  vOrOwn_V: number; // n_i * (V_out,i + V_f,eff,i)
  vOutCoupled_V: number; // V_or,main / n_i - V_f,eff,i (ideal coupled output voltage)
  turnsMismatch_pct: number; // |vOrOwn - vOrMain| / vOrMain * 100
  idealTurnsRatio_n: number; // V_or,main / (V_out,i + V_f,eff,i)
  iPkSec_A: number;
  iValSec_A: number;
  iRmsSec_A: number;
  vSecReverse_V: number; // V_out,i + V_in / n_i
  vSecReverseMax_V: number; // V_out,i + V_in_max / n_i
  rectLoss_W: number;
  gateDriveLoss_W: number;
}

export interface FlybackTransformerWindingDesign {
  id: string;
  role: 'primary' | 'secondary';
  name: string;
  isMainFeedback: boolean;
  turnsExact: number;
  turns: number;
  targetTurnsRatio_n?: number;
  actualTurnsRatio_n?: number;
  turnsRoundError_pct: number;
  iRms_A: number;
  iRmsDesign_A: number;
  wireArea_mm2: number;
  equivDia_mm: number;
  length_m: number;
  dcrHot_mOhm: number;
  copperLoss_W: number;
  weight_g: number;
  exceedsSkinDepth: boolean;
}

export interface FlybackTransformerMetrics {
  coreLabel: string;
  coreCatalogId: string;
  materialId: string;
  ae_mm2: number;
  le_mm: number;
  ve_mm3: number;
  temp_C: number;
  primaryTurns: number;
  recPrimaryTurnsMin80: number;
  recPrimaryTurns70: number;
  bac_mT: number;
  deltaB_mT: number;
  bpk_mT: number;
  bsat_mT: number;
  saturationRatio: number;
  pv_kW_per_m3: number;
  coreLoss_W: number;
  copperLossPri_W: number;
  copperLossSec_W: number;
  copperLossTotal_W: number;
  totalLoss_W: number;
  alRequired_nH: number;
  alUngapped_nH: number;
  muEff: number;
  airGap_mm: number;
  airGapInsufficientTurns: boolean;
  mlt_mm: number;
  skinDepth_mm: number;
  totalCopperArea_mm2: number;
  requiredWindowArea_mm2: number;
  coreWeight_g: number | null;
  copperWeight_g: number;
  windings: FlybackTransformerWindingDesign[];
  warnings: string[];
}

export interface FlybackLosses {
  priConductionSingle_W: number;
  priConductionTotal_W: number;
  priTurnOnOverlap_W: number;
  priTurnOffOverlap_W: number;
  priCoss_W: number;
  priSwitchingTotal_W: number;
  priGateDrive_W: number;
  rcdClamp_W: number;
  secRectification_W: number; // Sum across all windings
  secGateDrive_W: number; // Sum across all SR windings
  gateDriveTotal_W: number; // priGateDrive + secGateDrive
  xfmrCore_W: number; // Transformer core loss
  xfmrCopper_W: number; // Transformer primary + secondary winding copper loss
  xfmrTotal_W: number; // xfmrCore_W + xfmrCopper_W
  totalLoss_W: number;
  efficiency_pct: number;
  singleMosfetPower_W: number;
  deltaTj_C: number;
  tjEst_C: number;
}

export interface FlybackOperatingPoint {
  vIn_V: number;
  mode: FlybackConductionMode;
  dutyCycle: number;
  dutyCycleSec: number;
  dutyCycleCcmTheory: number;
  lCrit_uH: number;
  iPkPri_A: number;
  iValPri_A: number;
  iRmsPri_A: number;
  iAvgPri_A: number;
  deltaIPri_A: number;
  // Main feedback winding currents (kept for convenience & single-winding parity)
  iPkSec_A: number;
  iValSec_A: number;
  iRmsSec_A: number;
  vdsSingleNominal_V: number;
  vdsSinglePlateau_V: number;
  vdsSingleOffRingCenter_V: number;
  iRmsSingle_A: number;
  iPkSingle_A: number;
  vSecReverse_V: number; // Main feedback winding reverse voltage
  windingStresses: FlybackWindingStress[];
  transformer: FlybackTransformerMetrics;
  losses: FlybackLosses;
}

export interface FlybackWarning {
  severity: 'critical' | 'warning';
  code: string;
  message: string;
}

export interface FlybackResult {
  valid: boolean;
  validationError?: string;
  warnings: FlybackWarning[];
  windings: FlybackSecondaryWinding[];
  mainFeedbackWinding: FlybackSecondaryWinding;
  pOut_W: number; // Sum of all secondary winding powers
  pInInit_W: number;
  vOr_V: number; // Governed by main feedback winding
  lLk_uH: number;
  nSeries: number;
  nParallel: number;
  totalPriSwitches: number;
  vdsSingleMax_V: number;
  vdsDeratingRatio_pct: number;
  vdsMargin_pct: number;
  vSecReverseMax_V: number; // Max reverse voltage of main feedback winding
  transformerWorstBpk_mT: number;
  transformerWorstSatRatio: number;
  transformerRecPrimaryTurns: number;
  nominal: FlybackOperatingPoint;
  corners: {
    min: FlybackOperatingPoint;
    nom: FlybackOperatingPoint;
    max: FlybackOperatingPoint;
  };
}

export interface FlybackSecondaryWaveformSeries {
  id: string;
  name: string;
  isMainFeedback: boolean;
  values: number[];
}

export interface FlybackWaveforms {
  time_us: number[];
  period_us: number;
  cycles: number;
  vIn_V: number;
  mode: FlybackConductionMode;
  dutyCycle: number;
  dutyCycleSec: number;
  vgs_V: number[];
  vdsSingle_V: number[];
  iPri_A: number[];
  iSec_A: number[]; // Main feedback winding current (for backward compatibility)
  iSecByWinding: FlybackSecondaryWaveformSeries[];
}

const BCM_TOLERANCE = 0.05;

function evaluateAtVin(
  params: FlybackParams,
  windings: FlybackSecondaryWinding[],
  vIn_V: number,
  vInWorstMax: number,
  vOrMain_V: number,
  pOutTotal_W: number,
  pIn_W: number,
  lLk_H: number,
): FlybackOperatingPoint {
  const fsw_Hz = params.fsw_kHz * 1e3;
  const lm_H = params.lm_uH * 1e-6;
  const nS = Math.max(1, Math.min(4, Math.round(params.nSeries)));
  const nP = Math.max(1, Math.min(4, Math.round(params.nParallel)));
  const kv = Math.max(1.0, params.kvUnbal);
  const ki = Math.max(1.0, params.kiUnbal);

  const dCcm = vOrMain_V / (vIn_V + vOrMain_V);
  const lCrit_H =
    pIn_W > 1e-9
      ? (vIn_V * vIn_V * dCcm * dCcm) / (2 * fsw_Hz * pIn_W)
      : Number.POSITIVE_INFINITY;
  const lCrit_uH = Number.isFinite(lCrit_H) ? lCrit_H * 1e6 : 0;

  let mode: FlybackConductionMode;
  let useCcmEquations: boolean;

  if (!Number.isFinite(lCrit_H) || pIn_W <= 1e-9) {
    mode = 'DCM';
    useCcmEquations = false;
  } else {
    const relDiff = (lm_H - lCrit_H) / lCrit_H;
    if (Math.abs(relDiff) <= BCM_TOLERANCE) {
      mode = 'BCM';
      useCcmEquations = lm_H >= lCrit_H;
    } else if (lm_H > lCrit_H) {
      mode = 'CCM';
      useCcmEquations = true;
    } else {
      mode = 'DCM';
      useCcmEquations = false;
    }
  }

  let dutyCycle = dCcm;
  let dutyCycleSec = 1 - dCcm;
  let iPkPri_A = 0;
  let iValPri_A = 0;
  let iRmsPri_A = 0;
  let iAvgPri_A = pIn_W / vIn_V;
  let deltaIPri_A = 0;

  if (!useCcmEquations) {
    const dDcmRaw =
      pIn_W > 1e-9
        ? Math.sqrt((2 * lm_H * fsw_Hz * pIn_W) / (vIn_V * vIn_V))
        : 0;
    const d2Raw = dDcmRaw * (vIn_V / vOrMain_V);

    if (dDcmRaw + d2Raw >= 1 - 1e-9 && pIn_W > 1e-9) {
      useCcmEquations = true;
      mode = Math.abs(lm_H - lCrit_H) / Math.max(lCrit_H, 1e-12) <= BCM_TOLERANCE ? 'BCM' : 'CCM';
    } else {
      dutyCycle = Math.min(0.99, Math.max(0, dDcmRaw));
      dutyCycleSec = Math.min(1 - dutyCycle, Math.max(0, d2Raw));
      iValPri_A = 0;
      iPkPri_A = (vIn_V * dutyCycle) / (lm_H * fsw_Hz);
      deltaIPri_A = iPkPri_A;
      iAvgPri_A = 0.5 * iPkPri_A * dutyCycle;
      iRmsPri_A = iPkPri_A * Math.sqrt(dutyCycle / 3);
    }
  }

  if (useCcmEquations) {
    dutyCycle = dCcm;
    dutyCycleSec = 1 - dCcm;
    iAvgPri_A = pIn_W / vIn_V;
    const iAvgOn = dutyCycle > 1e-9 ? iAvgPri_A / dutyCycle : 0;
    deltaIPri_A = (vIn_V * dutyCycle) / (lm_H * fsw_Hz);
    iPkPri_A = iAvgOn + 0.5 * deltaIPri_A;
    iValPri_A = Math.max(0, iAvgOn - 0.5 * deltaIPri_A);
    iRmsPri_A = Math.sqrt(
      (dutyCycle * (iValPri_A * iValPri_A + iValPri_A * iPkPri_A + iPkPri_A * iPkPri_A)) / 3,
    );
  }

  // Waveform shape ratio r = I_val / I_pk in [0, 1]
  const shapeRatio = iPkPri_A > 1e-12 ? iValPri_A / iPkPri_A : 0;

  // Per-winding secondary stresses & rectification losses
  let secRectificationTotal_W = 0;
  let secGateDriveTotal_W = 0;

  const windingStresses: FlybackWindingStress[] = windings.map((w) => {
    const vfEff = w.rectMode === 'diode' ? Math.max(0, w.vf_V) : 0;
    const vOrOwn_V = w.turnsRatio_n * (w.vOut_V + vfEff);
    const vOutCoupled_V = Math.max(0, vOrMain_V / w.turnsRatio_n - vfEff);
    const turnsMismatch_pct =
      vOrMain_V > 1e-9 ? (Math.abs(vOrOwn_V - vOrMain_V) / vOrMain_V) * 100 : 0;
    const idealTurnsRatio_n =
      w.vOut_V + vfEff > 1e-9 ? vOrMain_V / (w.vOut_V + vfEff) : w.turnsRatio_n;

    // Average secondary current over full period equals w.iOut_A
    const iAvgOnSec = dutyCycleSec > 1e-9 ? w.iOut_A / dutyCycleSec : 0;
    const iPkSec_A = (2 / (1 + shapeRatio)) * iAvgOnSec;
    const iValSec_A = shapeRatio * iPkSec_A;
    const iRmsSec_A = Math.sqrt(
      (dutyCycleSec *
        (iValSec_A * iValSec_A + iValSec_A * iPkSec_A + iPkSec_A * iPkSec_A)) /
        3,
    );

    const vSecReverse_V = w.vOut_V + vIn_V / w.turnsRatio_n;
    const vSecReverseMax_V = w.vOut_V + vInWorstMax / w.turnsRatio_n;

    let rectLoss_W = 0;
    let gateDriveLoss_W = 0;
    if (w.rectMode === 'diode') {
      rectLoss_W = Math.max(0, w.vf_V) * Math.max(0, w.iOut_A);
    } else {
      rectLoss_W = iRmsSec_A * iRmsSec_A * (w.rdsOn_mOhm * 1e-3);
      gateDriveLoss_W = w.qg_nC * 1e-9 * w.vgs_V * fsw_Hz;
    }

    secRectificationTotal_W += rectLoss_W;
    secGateDriveTotal_W += gateDriveLoss_W;

    return {
      id: w.id,
      name: w.name,
      isMainFeedback: w.isMainFeedback,
      vOut_V: w.vOut_V,
      iOut_A: w.iOut_A,
      pOut_W: Math.max(0, w.vOut_V * w.iOut_A),
      turnsRatio_n: w.turnsRatio_n,
      rectMode: w.rectMode,
      vOrOwn_V,
      vOutCoupled_V,
      turnsMismatch_pct,
      idealTurnsRatio_n,
      iPkSec_A,
      iValSec_A,
      iRmsSec_A,
      vSecReverse_V,
      vSecReverseMax_V,
      rectLoss_W,
      gateDriveLoss_W,
    };
  });

  const fbStress =
    windingStresses.find((ws) => ws.isMainFeedback) ?? windingStresses[0];

  // Primary switch array stresses
  const vdsSingleNominal_V = ((vIn_V + params.vClamp_V) / nS) * kv;
  const vdsSinglePlateau_V = (vIn_V + vOrMain_V) / nS;
  const vdsSingleOffRingCenter_V = vIn_V / nS;
  const iRmsSingle_A = (iRmsPri_A / nP) * ki;
  const iPkSingle_A = (iPkPri_A / nP) * ki;
  const iValSingle_A = (iValPri_A / nP) * ki;

  // Primary Losses
  const rdsOnPri_Ohm = params.rdsOn_mOhm * 1e-3;
  const tr_s = params.tr_ns * 1e-9;
  const tf_s = params.tf_ns * 1e-9;
  const coss_F = params.coss_pF * 1e-12;
  const qgPri_C = params.qg_nC * 1e-9;
  const totalSwitches = nS * nP;

  const priConductionSingle_W = iRmsSingle_A * iRmsSingle_A * rdsOnPri_Ohm;
  const priConductionTotal_W = totalSwitches * priConductionSingle_W;

  const vSwOn_V = useCcmEquations ? vdsSinglePlateau_V : vdsSingleOffRingCenter_V;
  const vSwOff_V = vdsSinglePlateau_V;

  const priCoss_W = totalSwitches * 0.5 * coss_F * vSwOn_V * vSwOn_V * fsw_Hz;
  const priTurnOnOverlap_W =
    useCcmEquations && iValSingle_A > 1e-9
      ? totalSwitches * 0.5 * vSwOn_V * iValSingle_A * tr_s * fsw_Hz
      : 0;
  const priTurnOffOverlap_W =
    totalSwitches * 0.5 * vSwOff_V * iPkSingle_A * tf_s * fsw_Hz;
  const priSwitchingTotal_W = priTurnOnOverlap_W + priTurnOffOverlap_W + priCoss_W;

  const priGateDrive_W = totalSwitches * qgPri_C * params.vgs_V * fsw_Hz;

  const clampDenom = params.vClamp_V - vOrMain_V;
  const rcdClamp_W =
    clampDenom > 1e-6
      ? 0.5 * lLk_H * iPkPri_A * iPkPri_A * fsw_Hz * (params.vClamp_V / clampDenom)
      : 0;

  const gateDriveTotal_W = priGateDrive_W + secGateDriveTotal_W;
  const totalLoss_W =
    priConductionTotal_W +
    priSwitchingTotal_W +
    rcdClamp_W +
    secRectificationTotal_W +
    gateDriveTotal_W;

  const efficiency_pct =
    pOutTotal_W > 1e-9 ? (pOutTotal_W / (pOutTotal_W + totalLoss_W)) * 100 : 0;

  const singleMosfetPower_W =
    priConductionSingle_W + priSwitchingTotal_W / totalSwitches;
  const deltaTj_C = singleMosfetPower_W * params.rth_CPerW;
  const tjEst_C = params.tAmb_C + deltaTj_C;

  return {
    vIn_V,
    mode,
    dutyCycle,
    dutyCycleSec,
    dutyCycleCcmTheory: dCcm,
    lCrit_uH,
    iPkPri_A,
    iValPri_A,
    iRmsPri_A,
    iAvgPri_A,
    deltaIPri_A,
    iPkSec_A: fbStress?.iPkSec_A ?? 0,
    iValSec_A: fbStress?.iValSec_A ?? 0,
    iRmsSec_A: fbStress?.iRmsSec_A ?? 0,
    vdsSingleNominal_V,
    vdsSinglePlateau_V,
    vdsSingleOffRingCenter_V,
    iRmsSingle_A,
    iPkSingle_A,
    vSecReverse_V: fbStress?.vSecReverse_V ?? 0,
    windingStresses,
    transformer: createEmptyTransformerMetrics(),
    losses: {
      priConductionSingle_W,
      priConductionTotal_W,
      priTurnOnOverlap_W,
      priTurnOffOverlap_W,
      priCoss_W,
      priSwitchingTotal_W,
      priGateDrive_W,
      rcdClamp_W,
      secRectification_W: secRectificationTotal_W,
      secGateDrive_W: secGateDriveTotal_W,
      gateDriveTotal_W,
      xfmrCore_W: 0,
      xfmrCopper_W: 0,
      xfmrTotal_W: 0,
      totalLoss_W,
      efficiency_pct,
      singleMosfetPower_W,
      deltaTj_C,
      tjEst_C,
    },
  };
}

function createEmptyTransformerMetrics(): FlybackTransformerMetrics {
  return {
    coreLabel: '--',
    coreCatalogId: '',
    materialId: 'BP95',
    ae_mm2: 0,
    le_mm: 0,
    ve_mm3: 0,
    temp_C: 85,
    primaryTurns: 1,
    recPrimaryTurnsMin80: 1,
    recPrimaryTurns70: 1,
    bac_mT: 0,
    deltaB_mT: 0,
    bpk_mT: 0,
    bsat_mT: 0,
    saturationRatio: 0,
    pv_kW_per_m3: 0,
    coreLoss_W: 0,
    copperLossPri_W: 0,
    copperLossSec_W: 0,
    copperLossTotal_W: 0,
    totalLoss_W: 0,
    alRequired_nH: 0,
    alUngapped_nH: 0,
    muEff: 0,
    airGap_mm: 0,
    airGapInsufficientTurns: false,
    mlt_mm: 0,
    skinDepth_mm: 0,
    totalCopperArea_mm2: 0,
    requiredWindowArea_mm2: 0,
    coreWeight_g: null,
    copperWeight_g: 0,
    windings: [],
    warnings: [],
  };
}

interface TransformerDesignContext {
  iPkPriWorst_A: number;
  iRmsPriDesign_A: number;
  iRmsSecDesignById: Record<string, number>;
  pOutTotal_W: number;
}

function attachTransformerMetrics(
  pt: FlybackOperatingPoint,
  params: FlybackParams,
  ctx: TransformerDesignContext,
): void {
  const catalogId =
    typeof params.xfmrCoreCatalogId === 'string'
      ? params.xfmrCoreCatalogId
      : DEFAULT_FLYBACK_PARAMS.xfmrCoreCatalogId;
  const catalogCore = catalogId ? findCore(catalogId) : undefined;
  const material =
    findMaterial(
      typeof params.xfmrMaterialId === 'string' && params.xfmrMaterialId
        ? params.xfmrMaterialId
        : DEFAULT_FLYBACK_PARAMS.xfmrMaterialId,
    ) ??
    findMaterial('BP95') ??
    CORE_MATERIALS[0];

  const ae_mm2 = Math.max(
    0.1,
    Number.isFinite(params.xfmrAe_mm2) && params.xfmrAe_mm2 > 0
      ? params.xfmrAe_mm2
      : (catalogCore?.ae_mm2 ?? DEFAULT_FLYBACK_PARAMS.xfmrAe_mm2),
  );
  const le_mm = Math.max(
    0.1,
    Number.isFinite(params.xfmrLe_mm) && params.xfmrLe_mm > 0
      ? params.xfmrLe_mm
      : (catalogCore?.le_mm ??
        (catalogCore?.c1_mm_inv ? catalogCore.c1_mm_inv * ae_mm2 : DEFAULT_FLYBACK_PARAMS.xfmrLe_mm)),
  );
  const ve_mm3 = Math.max(
    0,
    Number.isFinite(params.xfmrVe_mm3) && params.xfmrVe_mm3 >= 0
      ? params.xfmrVe_mm3
      : (catalogCore?.ve_mm3 ?? ae_mm2 * le_mm),
  );
  const primaryTurns = Math.max(
    1,
    Math.round(
      Number.isFinite(params.xfmrPrimaryTurns) && params.xfmrPrimaryTurns >= 1
        ? params.xfmrPrimaryTurns
        : DEFAULT_FLYBACK_PARAMS.xfmrPrimaryTurns,
    ),
  );
  const temp_C = Number.isFinite(params.xfmrTemp_C)
    ? params.xfmrTemp_C
    : DEFAULT_FLYBACK_PARAMS.xfmrTemp_C;
  const mlt_mm = Math.max(
    5,
    Number.isFinite(params.xfmrMlt_mm) && params.xfmrMlt_mm > 0
      ? params.xfmrMlt_mm
      : estimateMlt_mm(ae_mm2),
  );
  const jDesign = Math.max(
    0.5,
    Number.isFinite(params.xfmrCurrentDensity_A_mm2) &&
      params.xfmrCurrentDensity_A_mm2 > 0
      ? params.xfmrCurrentDensity_A_mm2
      : DEFAULT_FLYBACK_PARAMS.xfmrCurrentDensity_A_mm2,
  );
  const kAc = Math.max(
    1.0,
    Number.isFinite(params.xfmrRacRdc) && params.xfmrRacRdc >= 1
      ? params.xfmrRacRdc
      : DEFAULT_FLYBACK_PARAMS.xfmrRacRdc,
  );
  const condMat: ConductorMaterialId =
    params.xfmrConductorMaterial === 'cca' ||
    params.xfmrConductorMaterial === 'aluminum'
      ? params.xfmrConductorMaterial
      : 'copper';

  const coreSpec: CoreSpec = {
    catalogId: catalogCore ? catalogCore.id : null,
    materialId: material.id,
    ae_mm2,
    le_mm,
    ve_mm3,
    turns: primaryTurns,
  };

  // Reuse shared core loss & flux density calculation from src/engine/magnetics.ts
  const magStress: InductorStress = {
    phaseCount: 1,
    inductance_uH: params.lm_uH,
    fsw_kHz: params.fsw_kHz,
    iAvg_A: pt.iAvgPri_A,
    iRms_A: pt.iRmsPri_A,
    iPeak_A: pt.iPkPri_A,
    iValley_A: pt.iValPri_A,
    deltaI_A: pt.deltaIPri_A,
    totalDeltaI_A: pt.deltaIPri_A,
    rippleCancelPct: 0,
    rippleCancelVsInPhasePct: 0,
  };
  const coreDetail = calcMaterialCoreLoss(magStress, coreSpec, material, temp_C);

  // Air gap, target AL, and effective permeability
  const lm_H = params.lm_uH * 1e-6;
  const ae_m2 = ae_mm2 * 1e-6;
  const le_m = le_mm * 1e-3;
  const alRequired_nH = (lm_H / (primaryTurns * primaryTurns)) * 1e9;
  const alUngapped_nH =
    catalogCore?.al_nH_per_N2[material.id] ??
    ((MU0 * Math.max(1, material.mu_i) * ae_m2) / le_m) * 1e9;
  const muEff = (lm_H * le_m) / (MU0 * ae_m2 * primaryTurns * primaryTurns);
  const airGapRaw_mm =
    ((MU0 * ae_m2 * primaryTurns * primaryTurns) / lm_H -
      le_m / Math.max(1, material.mu_i)) *
    1e3;
  const airGapInsufficientTurns = airGapRaw_mm < -1e-6;
  const airGap_mm = Math.max(0, airGapRaw_mm);

  // Recommended minimum primary turns based on worst-case I_pk across Vin corners
  const bsat_T = Math.max(0.05, coreDetail.bsat_mT * 1e-3);
  const recPrimaryTurnsMin80 = Math.max(
    1,
    Math.ceil((lm_H * ctx.iPkPriWorst_A) / (0.8 * bsat_T * ae_m2)),
  );
  const recPrimaryTurns70 = Math.max(
    1,
    Math.ceil((lm_H * ctx.iPkPriWorst_A) / (0.7 * bsat_T * ae_m2)),
  );

  // Winding copper sizing & loss (reusing conductorProps & skinDepth_m from src/engine/magnetics.ts)
  const cProps = conductorProps(condMat, 15);
  const tempFactor = Math.max(0.2, 1 + cProps.alpha_perC * (temp_C - 25));
  const rhoHot_OhmM = cProps.rho25_OhmM * tempFactor;
  const delta_m = skinDepth_m(rhoHot_OhmM, params.fsw_kHz * 1e3);
  const skinDepth_mm = Number.isFinite(delta_m) ? delta_m * 1e3 : 0;

  const windingDesigns: FlybackTransformerWindingDesign[] = [];

  // Primary winding
  const priArea_mm2 = Math.max(0.02, ctx.iRmsPriDesign_A / jDesign);
  const priDia_mm = Math.sqrt((4 * priArea_mm2) / Math.PI);
  const priLen_m = primaryTurns * mlt_mm * 1e-3;
  const priDcrHot_Ohm = (rhoHot_OhmM * priLen_m) / (priArea_mm2 * 1e-6);
  const copperLossPri_W = pt.iRmsPri_A * pt.iRmsPri_A * priDcrHot_Ohm * kAc;
  const priWeight_g =
    cProps.density_kgM3 * (priArea_mm2 * 1e-6) * priLen_m * 1e3;

  windingDesigns.push({
    id: 'primary',
    role: 'primary',
    name: '原边主绕组 (N_p)',
    isMainFeedback: false,
    turnsExact: primaryTurns,
    turns: primaryTurns,
    turnsRoundError_pct: 0,
    iRms_A: pt.iRmsPri_A,
    iRmsDesign_A: ctx.iRmsPriDesign_A,
    wireArea_mm2: priArea_mm2,
    equivDia_mm: priDia_mm,
    length_m: priLen_m,
    dcrHot_mOhm: priDcrHot_Ohm * 1e3,
    copperLoss_W: copperLossPri_W,
    weight_g: priWeight_g,
    exceedsSkinDepth: skinDepth_mm > 0 && priDia_mm > 2 * skinDepth_mm,
  });

  // Secondary windings
  let copperLossSec_W = 0;
  let totalCopperArea_mm2 = primaryTurns * priArea_mm2;
  let copperWeight_g = priWeight_g;

  for (const ws of pt.windingStresses) {
    const turnsExact = primaryTurns / Math.max(1e-6, ws.turnsRatio_n);
    const turns = Math.max(1, Math.round(turnsExact));
    const actualTurnsRatio_n = primaryTurns / turns;
    const turnsRoundError_pct =
      ws.turnsRatio_n > 1e-6
        ? (Math.abs(actualTurnsRatio_n - ws.turnsRatio_n) / ws.turnsRatio_n) * 100
        : 0;
    const iRmsDesign = ctx.iRmsSecDesignById[ws.id] ?? ws.iRmsSec_A;
    const area_mm2 = Math.max(0.02, iRmsDesign / jDesign);
    const dia_mm = Math.sqrt((4 * area_mm2) / Math.PI);
    const len_m = turns * mlt_mm * 1e-3;
    const dcrHot_Ohm = (rhoHot_OhmM * len_m) / (area_mm2 * 1e-6);
    const pCu = ws.iRmsSec_A * ws.iRmsSec_A * dcrHot_Ohm * kAc;
    const wt_g = cProps.density_kgM3 * (area_mm2 * 1e-6) * len_m * 1e3;

    copperLossSec_W += pCu;
    totalCopperArea_mm2 += turns * area_mm2;
    copperWeight_g += wt_g;

    windingDesigns.push({
      id: ws.id,
      role: 'secondary',
      name: ws.name,
      isMainFeedback: ws.isMainFeedback,
      turnsExact,
      turns,
      targetTurnsRatio_n: ws.turnsRatio_n,
      actualTurnsRatio_n,
      turnsRoundError_pct,
      iRms_A: ws.iRmsSec_A,
      iRmsDesign_A: iRmsDesign,
      wireArea_mm2: area_mm2,
      equivDia_mm: dia_mm,
      length_m: len_m,
      dcrHot_mOhm: dcrHot_Ohm * 1e3,
      copperLoss_W: pCu,
      weight_g: wt_g,
      exceedsSkinDepth: skinDepth_mm > 0 && dia_mm > 2 * skinDepth_mm,
    });
  }

  const copperLossTotal_W = copperLossPri_W + copperLossSec_W;
  const xfmrTotal_W = coreDetail.core_W + copperLossTotal_W;
  const requiredWindowArea_mm2 = totalCopperArea_mm2 / 0.3;

  const xfmrWarnings = [...coreDetail.warnings];
  if (airGapInsufficientTurns) {
    xfmrWarnings.push(
      `原边匝数 N_p=${primaryTurns}Ts 偏小：所需 AL=${alRequired_nH.toFixed(0)} nH/N² 超过无气隙 AL=${alUngapped_nH.toFixed(0)} nH/N²，无法达到 L_m=${params.lm_uH}µH，请增加原边匝数或换大磁芯`,
    );
  }
  if (windingDesigns.some((w) => w.exceedsSkinDepth)) {
    xfmrWarnings.push(
      `部分绕组等效单根线径超过 2 倍趋肤深度 (${(2 * skinDepth_mm).toFixed(2)} mm)，建议使用多股并绕、利兹线或铜箔绕制`,
    );
  }

  pt.transformer = {
    coreLabel: catalogCore ? catalogCore.type : `自定义 (Ae ${ae_mm2.toFixed(1)}mm²)`,
    coreCatalogId: catalogCore ? catalogCore.id : '',
    materialId: material.id,
    ae_mm2,
    le_mm,
    ve_mm3,
    temp_C,
    primaryTurns,
    recPrimaryTurnsMin80,
    recPrimaryTurns70,
    bac_mT: coreDetail.bac_mT,
    deltaB_mT: coreDetail.bac_mT * 2,
    bpk_mT: coreDetail.bpk_mT,
    bsat_mT: coreDetail.bsat_mT,
    saturationRatio: coreDetail.saturationRatio,
    pv_kW_per_m3: coreDetail.pv_kW_per_m3,
    coreLoss_W: coreDetail.core_W,
    copperLossPri_W,
    copperLossSec_W,
    copperLossTotal_W,
    totalLoss_W: xfmrTotal_W,
    alRequired_nH,
    alUngapped_nH,
    muEff,
    airGap_mm,
    airGapInsufficientTurns,
    mlt_mm,
    skinDepth_mm,
    totalCopperArea_mm2,
    requiredWindowArea_mm2,
    coreWeight_g: catalogCore?.weight_g_per_set ?? null,
    copperWeight_g,
    windings: windingDesigns,
    warnings: xfmrWarnings,
  };

  pt.losses.xfmrCore_W = coreDetail.core_W;
  pt.losses.xfmrCopper_W = copperLossTotal_W;
  pt.losses.xfmrTotal_W = xfmrTotal_W;
  pt.losses.totalLoss_W =
    pt.losses.priConductionTotal_W +
    pt.losses.priSwitchingTotal_W +
    pt.losses.rcdClamp_W +
    pt.losses.secRectification_W +
    pt.losses.gateDriveTotal_W +
    xfmrTotal_W;
  pt.losses.efficiency_pct =
    ctx.pOutTotal_W > 1e-9
      ? (ctx.pOutTotal_W / (ctx.pOutTotal_W + pt.losses.totalLoss_W)) * 100
      : 0;
}

function createEmptyOperatingPoint(vIn_V: number): FlybackOperatingPoint {
  return {
    vIn_V,
    mode: 'DCM',
    dutyCycle: 0,
    dutyCycleSec: 0,
    dutyCycleCcmTheory: 0,
    lCrit_uH: 0,
    iPkPri_A: 0,
    iValPri_A: 0,
    iRmsPri_A: 0,
    iAvgPri_A: 0,
    deltaIPri_A: 0,
    iPkSec_A: 0,
    iValSec_A: 0,
    iRmsSec_A: 0,
    vdsSingleNominal_V: 0,
    vdsSinglePlateau_V: 0,
    vdsSingleOffRingCenter_V: 0,
    iRmsSingle_A: 0,
    iPkSingle_A: 0,
    vSecReverse_V: 0,
    windingStresses: [],
    transformer: createEmptyTransformerMetrics(),
    losses: {
      priConductionSingle_W: 0,
      priConductionTotal_W: 0,
      priTurnOnOverlap_W: 0,
      priTurnOffOverlap_W: 0,
      priCoss_W: 0,
      priSwitchingTotal_W: 0,
      priGateDrive_W: 0,
      rcdClamp_W: 0,
      secRectification_W: 0,
      secGateDrive_W: 0,
      gateDriveTotal_W: 0,
      xfmrCore_W: 0,
      xfmrCopper_W: 0,
      xfmrTotal_W: 0,
      totalLoss_W: 0,
      efficiency_pct: 0,
      singleMosfetPower_W: 0,
      deltaTj_C: 0,
      tjEst_C: 0,
    },
  };
}

/**
 * Main Multi-Winding Flyback Converter solver.
 */
export function calculateFlyback(params: FlybackParams): FlybackResult {
  const nSeries = Math.max(1, Math.min(4, Math.round(params.nSeries || 1)));
  const nParallel = Math.max(1, Math.min(4, Math.round(params.nParallel || 1)));
  const totalPriSwitches = nSeries * nParallel;

  const windings = parseSecondaryWindings(params);
  const mainFeedbackWinding =
    windings.find((w) => w.isMainFeedback) ?? windings[0];

  const vfMainEff =
    mainFeedbackWinding.rectMode === 'diode'
      ? Math.max(0, mainFeedbackWinding.vf_V)
      : 0;
  const vOr_V =
    mainFeedbackWinding.turnsRatio_n * (mainFeedbackWinding.vOut_V + vfMainEff);

  const pOut_W = windings.reduce(
    (sum, w) => sum + Math.max(0, w.vOut_V * w.iOut_A),
    0,
  );
  const etaFrac = Math.max(0.1, Math.min(1.0, params.etaInit_pct / 100));
  const pInInit_W = pOut_W / etaFrac;
  const lLk_uH = (Math.max(0, params.kLk_pct) / 100) * params.lm_uH;
  const lLk_H = lLk_uH * 1e-6;

  // Hard validation checks
  const invalidReason = (() => {
    if (!(params.vInMin_V > 0 && params.vInNom_V > 0 && params.vInMax_V > 0)) {
      return '输入电压 V_in_min / V_in_nom / V_in_max 必须大于 0 V。';
    }
    for (const w of windings) {
      if (!(w.vOut_V > 0)) {
        return `副边绕组「${w.name}」输出电压 V_out 必须大于 0 V。`;
      }
      if (w.iOut_A < 0) {
        return `副边绕组「${w.name}」输出电流 I_out 不能为负数。`;
      }
      if (!(w.turnsRatio_n > 0)) {
        return `副边绕组「${w.name}」变压器匝比 n 必须大于 0。`;
      }
    }
    if (!(params.fsw_kHz > 0 && params.lm_uH > 0)) {
      return '开关频率 f_sw 与励磁电感 L_m 必须大于 0。';
    }
    if (!(params.vdsRated_V > 0)) {
      return '单管额定耐压 V_ds,rated 必须大于 0 V。';
    }
    if (params.vClamp_V <= vOr_V) {
      return `RCD 钳位电压 V_clamp (${params.vClamp_V.toFixed(1)} V) 必须严格大于主反馈绕组「${mainFeedbackWinding.name}」的反射电压 V_or (${vOr_V.toFixed(1)} V)，否则钳位电路将持续吸收主变压器能量导致除零异常。`;
    }
    return undefined;
  })();

  if (invalidReason) {
    const empty = createEmptyOperatingPoint(params.vInNom_V || 0);
    return {
      valid: false,
      validationError: invalidReason,
      warnings: [{ severity: 'critical', code: 'INVALID_PARAMS', message: invalidReason }],
      windings,
      mainFeedbackWinding,
      pOut_W,
      pInInit_W,
      vOr_V,
      lLk_uH,
      nSeries,
      nParallel,
      totalPriSwitches,
      vdsSingleMax_V: 0,
      vdsDeratingRatio_pct: 0,
      vdsMargin_pct: 0,
      vSecReverseMax_V: 0,
      transformerWorstBpk_mT: 0,
      transformerWorstSatRatio: 0,
      transformerRecPrimaryTurns: 1,
      nominal: empty,
      corners: { min: empty, nom: empty, max: empty },
    };
  }

  const vInWorstMax = Math.max(params.vInMin_V, params.vInNom_V, params.vInMax_V);
  const minPt = evaluateAtVin(
    params,
    windings,
    params.vInMin_V,
    vInWorstMax,
    vOr_V,
    pOut_W,
    pInInit_W,
    lLk_H,
  );
  const nomPt = evaluateAtVin(
    params,
    windings,
    params.vInNom_V,
    vInWorstMax,
    vOr_V,
    pOut_W,
    pInInit_W,
    lLk_H,
  );
  const maxPt = evaluateAtVin(
    params,
    windings,
    params.vInMax_V,
    vInWorstMax,
    vOr_V,
    pOut_W,
    pInInit_W,
    lLk_H,
  );

  // Size transformer windings using worst-case RMS & peak currents across input corners
  const iPkPriWorst_A = Math.max(minPt.iPkPri_A, nomPt.iPkPri_A, maxPt.iPkPri_A);
  const iRmsPriDesign_A = Math.max(minPt.iRmsPri_A, nomPt.iRmsPri_A, maxPt.iRmsPri_A);
  const iRmsSecDesignById: Record<string, number> = {};
  for (const w of windings) {
    const rMin = minPt.windingStresses.find((s) => s.id === w.id)?.iRmsSec_A ?? 0;
    const rNom = nomPt.windingStresses.find((s) => s.id === w.id)?.iRmsSec_A ?? 0;
    const rMax = maxPt.windingStresses.find((s) => s.id === w.id)?.iRmsSec_A ?? 0;
    iRmsSecDesignById[w.id] = Math.max(rMin, rNom, rMax);
  }
  const xfmrCtx: TransformerDesignContext = {
    iPkPriWorst_A,
    iRmsPriDesign_A,
    iRmsSecDesignById,
    pOutTotal_W: pOut_W,
  };
  attachTransformerMetrics(minPt, params, xfmrCtx);
  attachTransformerMetrics(nomPt, params, xfmrCtx);
  attachTransformerMetrics(maxPt, params, xfmrCtx);

  const transformerWorstBpk_mT = Math.max(
    minPt.transformer.bpk_mT,
    nomPt.transformer.bpk_mT,
    maxPt.transformer.bpk_mT,
  );
  const transformerWorstSatRatio = Math.max(
    minPt.transformer.saturationRatio,
    nomPt.transformer.saturationRatio,
    maxPt.transformer.saturationRatio,
  );
  const transformerRecPrimaryTurns = nomPt.transformer.recPrimaryTurns70;

  const kv = Math.max(1.0, params.kvUnbal);
  const vdsSingleMax_V = ((vInWorstMax + params.vClamp_V) / nSeries) * kv;
  const vdsDeratingRatio_pct = (vdsSingleMax_V / params.vdsRated_V) * 100;
  const vdsMargin_pct = (1 - vdsSingleMax_V / params.vdsRated_V) * 100;
  const vSecReverseMax_V =
    mainFeedbackWinding.vOut_V + vInWorstMax / mainFeedbackWinding.turnsRatio_n;

  // Engineering warnings
  const warnings: FlybackWarning[] = [];

  if (params.vInMin_V > params.vInNom_V || params.vInNom_V > params.vInMax_V) {
    warnings.push({
      severity: 'warning',
      code: 'VIN_ORDER',
      message: `输入电压范围顺序异常：建议保持 V_in_min (${params.vInMin_V}V) ≤ V_in_nom (${params.vInNom_V}V) ≤ V_in_max (${params.vInMax_V}V)。`,
    });
  }

  if (vdsSingleMax_V > params.vdsRated_V) {
    warnings.push({
      severity: 'critical',
      code: 'VDS_OVER_RATED',
      message: `单管击穿风险！最高输入下原边单管电压应力 V_ds,max = ${vdsSingleMax_V.toFixed(1)} V 已超过额定耐压 ${params.vdsRated_V} V (${vdsDeratingRatio_pct.toFixed(1)}%)，请增加串联管数 N_s、提高器件耐压或降低 V_or / V_clamp。`,
    });
  } else if (vdsSingleMax_V > 0.8 * params.vdsRated_V) {
    warnings.push({
      severity: 'warning',
      code: 'VDS_DERATING',
      message: `单管耐压降额裕量不足：V_ds,max = ${vdsSingleMax_V.toFixed(1)} V 超过 80% 降额红线 (${(0.8 * params.vdsRated_V).toFixed(0)} V，当前占比 ${vdsDeratingRatio_pct.toFixed(1)}%，裕量仅 ${vdsMargin_pct.toFixed(1)}%)。`,
    });
  }

  if (params.vClamp_V < 1.2 * vOr_V) {
    warnings.push({
      severity: 'warning',
      code: 'VCLAMP_TOO_LOW',
      message: `RCD 钳位电压 V_clamp (${params.vClamp_V.toFixed(1)} V) 过于接近主反馈反射电压 V_or (${vOr_V.toFixed(1)} V)，钳位损耗高达 ${nomPt.losses.rcdClamp_W.toFixed(2)} W。推荐设为 ${(1.3 * vOr_V).toFixed(0)}~${(1.5 * vOr_V).toFixed(0)} V。`,
    });
  }

  // Check turns-ratio volt-second consistency for auxiliary windings vs main feedback winding
  for (const ws of nomPt.windingStresses) {
    if (!ws.isMainFeedback && ws.turnsMismatch_pct > 5) {
      warnings.push({
        severity: 'warning',
        code: `TURNS_MISMATCH_${ws.id}`,
        message: `辅绕组「${ws.name}」匝比偏差 ${ws.turnsMismatch_pct.toFixed(1)}%：当前 n=${ws.turnsRatio_n.toFixed(2)} 在主反馈「${mainFeedbackWinding.name}」稳压下理论耦合输出约为 ${ws.vOutCoupled_V.toFixed(2)} V（目标 ${ws.vOut_V} V），建议匹配匝比 n ≈ ${ws.idealTurnsRatio_n.toFixed(2)}。`,
      });
    }
  }

  const maxDuty = Math.max(minPt.dutyCycle, nomPt.dutyCycle, maxPt.dutyCycle);
  if (maxDuty > 0.65) {
    warnings.push({
      severity: 'critical',
      code: 'DUTY_EXCESSIVE',
      message: `最低输入下占空比过大 (D_max = ${(maxDuty * 100).toFixed(1)}% > 65%)，易导致变压器磁复位困难及右半平面零点 (RHPZ) 恶化，建议减小主反馈匝比 n 或提高 V_in_min。`,
    });
  } else if (maxDuty > 0.5) {
    warnings.push({
      severity: 'warning',
      code: 'DUTY_SLOPE_COMP',
      message: `低压输入工况占空比超过 50% (D_max = ${(maxDuty * 100).toFixed(1)}%)，峰值电流模式控制需加入斜坡补偿以防止次谐波振荡。`,
    });
  }

  const maxTj = Math.max(minPt.losses.tjEst_C, nomPt.losses.tjEst_C, maxPt.losses.tjEst_C);
  if (maxTj > 150) {
    warnings.push({
      severity: 'critical',
      code: 'THERMAL_OVER',
      message: `单管结温超限告警！最恶劣工况下估算结温 T_j ≈ ${maxTj.toFixed(1)} °C (> 150 °C)，建议增加并联管数 N_p、降低 R_ds(on) 或改善散热热阻 R_th。`,
    });
  } else if (maxTj > 125) {
    warnings.push({
      severity: 'warning',
      code: 'THERMAL_HIGH',
      message: `单管结温偏高：最恶劣工况下 T_j ≈ ${maxTj.toFixed(1)} °C (> 125 °C)，建议优化散热或增大并联数 N_p。`,
    });
  }

  // Transformer magnetics warnings (worst-case across Vin corners)
  const bsatNom_mT = nomPt.transformer.bsat_mT;
  if (transformerWorstSatRatio >= 1) {
    warnings.push({
      severity: 'critical',
      code: 'XFMR_SATURATION',
      message: `变压器磁芯饱和风险！最恶劣输入下峰值磁密 B_pk = ${transformerWorstBpk_mT.toFixed(0)} mT ≥ B_sat (${bsatNom_mT.toFixed(0)} mT @ ${nomPt.transformer.temp_C.toFixed(0)}°C)，建议增加原边匝数至 ≥ ${nomPt.transformer.recPrimaryTurns70} Ts 或更换更大 A_e 磁芯。`,
    });
  } else if (transformerWorstSatRatio >= 0.8) {
    warnings.push({
      severity: 'warning',
      code: 'XFMR_NEAR_SATURATION',
      message: `变压器磁密裕量不足：最恶劣 B_pk = ${transformerWorstBpk_mT.toFixed(0)} mT 已达 B_sat (${bsatNom_mT.toFixed(0)} mT) 的 ${(transformerWorstSatRatio * 100).toFixed(0)}%，建议增匝数至 ${nomPt.transformer.recPrimaryTurns70} Ts 以上保留 ≥20% 裕量。`,
    });
  }
  if (nomPt.transformer.airGapInsufficientTurns) {
    warnings.push({
      severity: 'warning',
      code: 'XFMR_TURNS_TOO_LOW',
      message: `原边匝数 N_p = ${nomPt.transformer.primaryTurns} Ts 偏小：所需 AL (${nomPt.transformer.alRequired_nH.toFixed(0)} nH/N²) 高于无气隙 AL (${nomPt.transformer.alUngapped_nH.toFixed(0)} nH/N²)，无法实现 L_m = ${params.lm_uH} µH，请增大原边匝数或换大磁芯。`,
    });
  }
  const xfmrMat = findMaterial(nomPt.transformer.materialId);
  if (xfmrMat?.class === 'high_mu') {
    warnings.push({
      severity: 'warning',
      code: 'XFMR_HIGH_MU_MATERIAL',
      message: `当前所选磁芯材质 ${xfmrMat.id} 为高导磁 EMI/滤波材料，不建议用于反激功率变压器，请改选 BP95 / BP44 / BP96 等功率铁氧体。`,
    });
  }

  return {
    valid: true,
    warnings,
    windings,
    mainFeedbackWinding,
    pOut_W,
    pInInit_W,
    vOr_V,
    lLk_uH,
    nSeries,
    nParallel,
    totalPriSwitches,
    vdsSingleMax_V,
    vdsDeratingRatio_pct,
    vdsMargin_pct,
    vSecReverseMax_V,
    transformerWorstBpk_mT,
    transformerWorstSatRatio,
    transformerRecPrimaryTurns,
    nominal: nomPt,
    corners: {
      min: minPt,
      nom: nomPt,
      max: maxPt,
    },
  };
}

/**
 * Synthesize 2.5 ~ 3 switching cycles of synchronized time-domain waveforms,
 * including individual secondary current waveforms for every output winding.
 */
export function synthesizeFlybackWaveforms(
  params: FlybackParams,
  op: FlybackOperatingPoint,
  vOr_V: number,
  lLk_uH: number,
  cycles = 2.5,
  pointsPerCycle = 200,
): FlybackWaveforms {
  const period_us = 1e3 / Math.max(1e-3, params.fsw_kHz);
  const totalPoints = Math.max(100, Math.round(cycles * pointsPerCycle));
  const nS = Math.max(1, Math.min(4, Math.round(params.nSeries || 1)));
  const nP = Math.max(1, Math.min(4, Math.round(params.nParallel || 1)));
  const rdsOn_Ohm = params.rdsOn_mOhm * 1e-3;

  const D = op.dutyCycle;
  const D2 = op.dutyCycleSec;
  const isDcm = op.mode === 'DCM' && D + D2 < 0.995;

  const clampDelta = Math.max(1, params.vClamp_V - vOr_V);
  const tLk_us = Math.min(
    0.18 * period_us,
    Math.max(0.015 * period_us, ((lLk_uH * 1e-6 * op.iPkPri_A) / clampDelta) * 1e6),
  );
  const dLk = tLk_us / period_us;

  const vPeakSingle_V = (op.vIn_V + params.vClamp_V) / nS;
  const vPlateauSingle_V = (op.vIn_V + vOr_V) / nS;
  const vOffCenter_V = op.vIn_V / nS;
  const vRingAmp_V = vOr_V / nS;

  const time_us: number[] = [];
  const vgs_V: number[] = [];
  const vdsSingle_V: number[] = [];
  const iPri_A: number[] = [];
  const iSec_A: number[] = [];
  const iSecByWinding: FlybackSecondaryWaveformSeries[] = op.windingStresses.map(
    (ws) => ({
      id: ws.id,
      name: ws.name,
      isMainFeedback: ws.isMainFeedback,
      values: [],
    }),
  );

  for (let i = 0; i <= totalPoints; i++) {
    const t_us = (i / totalPoints) * cycles * period_us;
    const phase = (t_us / period_us) % 1;

    time_us.push(Number(t_us.toFixed(4)));

    if (phase < D) {
      const frac = D > 1e-9 ? phase / D : 0;
      const ip = op.iValPri_A + (op.iPkPri_A - op.iValPri_A) * frac;
      vgs_V.push(params.vgs_V);
      vdsSingle_V.push(Number(((ip / nP) * rdsOn_Ohm).toFixed(3)));
      iPri_A.push(Number(ip.toFixed(4)));
      iSec_A.push(0);
      for (const series of iSecByWinding) {
        series.values.push(0);
      }
    } else if (phase < D + D2) {
      const dtPhase = phase - D;
      const secFrac = D2 > 1e-9 ? dtPhase / D2 : 0;
      const isecMain = op.iPkSec_A - (op.iPkSec_A - op.iValSec_A) * secFrac;

      vgs_V.push(0);
      iPri_A.push(0);
      iSec_A.push(Number(Math.max(0, isecMain).toFixed(4)));

      for (let wIdx = 0; wIdx < op.windingStresses.length; wIdx++) {
        const ws = op.windingStresses[wIdx];
        const iw = ws.iPkSec_A - (ws.iPkSec_A - ws.iValSec_A) * secFrac;
        iSecByWinding[wIdx].values.push(Number(Math.max(0, iw).toFixed(4)));
      }

      if (dtPhase < dLk) {
        const spikeFrac = dtPhase / Math.max(dLk, 1e-6);
        const vSpike =
          vPlateauSingle_V + (vPeakSingle_V - vPlateauSingle_V) * Math.exp(-3.2 * spikeFrac);
        vdsSingle_V.push(Number(vSpike.toFixed(2)));
      } else {
        vdsSingle_V.push(Number(vPlateauSingle_V.toFixed(2)));
      }
    } else {
      const deadSpan = Math.max(1e-6, 1 - (D + D2));
      const dtDead = (phase - (D + D2)) / deadSpan;
      vgs_V.push(0);
      iPri_A.push(0);
      iSec_A.push(0);
      for (const series of iSecByWinding) {
        series.values.push(0);
      }

      if (isDcm) {
        const damping = Math.exp(-2.8 * dtDead);
        const vRing =
          vOffCenter_V + vRingAmp_V * damping * Math.cos(2 * Math.PI * 3.5 * dtDead);
        vdsSingle_V.push(Number(Math.max(0, vRing).toFixed(2)));
      } else {
        vdsSingle_V.push(Number(vPlateauSingle_V.toFixed(2)));
      }
    }
  }

  return {
    time_us,
    period_us,
    cycles,
    vIn_V: op.vIn_V,
    mode: op.mode,
    dutyCycle: D,
    dutyCycleSec: D2,
    vgs_V,
    vdsSingle_V,
    iPri_A,
    iSec_A,
    iSecByWinding,
  };
}
