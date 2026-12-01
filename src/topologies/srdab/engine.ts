import { findMaterial } from '../../data/magneticsData';
import { interpByTemp, roundWireFr, skinDepth_m } from '../../engine/magnetics';

export type SrdabControlMode = 'power' | 'phase';
export type SrdabMagLossMode = 'catalog' | 'manual';
export type SrdabZvsState = 'zvs' | 'partial' | 'hard';

export interface SrdabParams extends Record<string, number | string> {
  // System operating conditions
  v1_V: number;
  v2_V: number;
  controlMode: SrdabControlMode;
  pOut_W: number; // positive: V1 -> V2, negative: V2 -> V1
  phiManual_deg: number; // -90 .. +90 deg
  fSw_kHz: number;
  turnsRatio_n: number; // n = Np / Ns
  tDead_ns: number;
  tAmb_C: number;

  // Secondary series resonant tank (Lr on transformer side, Cr on secondary bridge side)
  lr_uH: number;
  cr_uF: number;
  crEsr_mOhm: number;

  // Primary full-bridge MOSFETs Q1-Q4
  priMosfetPresetId: string;
  vdsMaxPri_V: number;
  rdsOnPri_mOhm: number;
  alphaPri_pctPerC: number;
  trPri_ns: number;
  tfPri_ns: number;
  cossPri_pF: number;
  qgPri_nC: number;
  vgsPri_V: number;
  vsdPri_V: number;
  rthPri_CPerW: number;
  nParallelPri: number;

  // Secondary full-bridge MOSFETs Q5-Q8
  secMosfetPresetId: string;
  vdsMaxSec_V: number;
  rdsOnSec_mOhm: number;
  alphaSec_pctPerC: number;
  trSec_ns: number;
  tfSec_ns: number;
  cossSec_pF: number;
  qgSec_nC: number;
  vgsSec_V: number;
  vsdSec_V: number;
  rthSec_CPerW: number;
  nParallelSec: number;

  // Transformer Tr magnetics
  trLossMode: SrdabMagLossMode;
  trCoreCatalogId: string;
  trMaterialId: string;
  trAe_mm2: number;
  trVe_mm3: number;
  trPrimaryTurns: number;
  trReqSec_mOhm: number; // equivalent winding resistance referred to secondary
  trCoreLossManual_W: number;

  // Resonant inductor Lr magnetics
  lrLossMode: SrdabMagLossMode;
  lrCoreCatalogId: string;
  lrMaterialId: string;
  lrAe_mm2: number;
  lrVe_mm3: number;
  lrTurns: number;
  lrDcr_mOhm: number;
  lrWireDia_mm: number;
  lrCoreLossManual_W: number;
}

export const DEFAULT_SRDAB_PARAMS: SrdabParams = {
  v1_V: 400,
  v2_V: 48,
  controlMode: 'power',
  pOut_W: 2000,
  phiManual_deg: 32,
  fSw_kHz: 100,
  turnsRatio_n: 8,
  tDead_ns: 100,
  tAmb_C: 45,

  // Lr = 2.2 uH, Cr = 1.8 uF => fr = 79.98 kHz (~80 kHz), F = 1.25 at 100 kHz, Z0 = 1.106 Ohm
  lr_uH: 2.2,
  cr_uF: 1.8,
  crEsr_mOhm: 3.0,

  // Default Primary: Infineon IMZA65R027M1H (650V / 27mOhm CoolSiC)
  priMosfetPresetId: 'imza65r027m1h',
  vdsMaxPri_V: 650,
  rdsOnPri_mOhm: 27,
  alphaPri_pctPerC: 0.35,
  trPri_ns: 14,
  tfPri_ns: 10,
  cossPri_pF: 185,
  qgPri_nC: 55,
  vgsPri_V: 18,
  vsdPri_V: 3.8,
  rthPri_CPerW: 10,
  nParallelPri: 1,

  // Default Secondary: Infineon IPT015N10N5 (100V / 1.5mOhm Si)
  secMosfetPresetId: 'ipt015n10n5',
  vdsMaxSec_V: 100,
  rdsOnSec_mOhm: 1.5,
  alphaSec_pctPerC: 0.65,
  trSec_ns: 25,
  tfSec_ns: 18,
  cossSec_pF: 1450,
  qgSec_nC: 135,
  vgsSec_V: 10,
  vsdSec_V: 0.85,
  rthSec_CPerW: 12,
  nParallelSec: 2,

  trLossMode: 'catalog',
  trCoreCatalogId: 'PQ1/PQ40/40',
  trMaterialId: 'BP95',
  trAe_mm2: 205.2,
  trVe_mm3: 21525.48,
  trPrimaryTurns: 32,
  trReqSec_mOhm: 4.5,
  trCoreLossManual_W: 4.0,

  lrLossMode: 'catalog',
  lrCoreCatalogId: 'PQ1/PQ26/25',
  lrMaterialId: 'BP95',
  lrAe_mm2: 118,
  lrVe_mm3: 6530,
  lrTurns: 6,
  lrDcr_mOhm: 2.5,
  lrWireDia_mm: 0.1,
  lrCoreLossManual_W: 2.0,
};

export interface SrdabScenarioDef {
  id: string;
  label: string;
  description: string;
  patch: Partial<SrdabParams>;
}

export const SRDAB_SCENARIOS: SrdabScenarioDef[] = [
  {
    id: '2kw-400-48-fwd',
    label: 'SRDAB 2kW · 400V→48V 正向降压',
    description: '标准 400V→48V 2kW 车载/储能双向 DC-DC · n=8 · f_sw=100kHz / f_r=80kHz',
    patch: {
      v1_V: 400,
      v2_V: 48,
      controlMode: 'power',
      pOut_W: 2000,
      fSw_kHz: 100,
      turnsRatio_n: 8,
      lr_uH: 2.2,
      cr_uF: 1.8,
    },
  },
  {
    id: '2kw-48-400-rev',
    label: 'SRDAB -2kW · 48V→400V 反向升压',
    description: '反向能量回馈工况 (V2 → V1) · 负移相角 φ < 0 · 双侧 ZVS 验证',
    patch: {
      v1_V: 400,
      v2_V: 48,
      controlMode: 'power',
      pOut_W: -2000,
      fSw_kHz: 100,
      turnsRatio_n: 8,
      lr_uH: 2.2,
      cr_uF: 1.8,
    },
  },
  {
    id: '3kw-400-54-highgain',
    label: 'SRDAB 3kW · 400V→54V 高增益满载',
    description: '电池满充 54V (M=1.08) 3kW 重载工况 · 检验谐振电容峰值电压与热应力',
    patch: {
      v1_V: 400,
      v2_V: 54,
      controlMode: 'power',
      pOut_W: 3000,
      fSw_kHz: 100,
      turnsRatio_n: 8,
      lr_uH: 2.2,
      cr_uF: 1.8,
    },
  },
];

export interface SrdabZvsInfo {
  state: SrdabZvsState;
  label: string;
  iTurnOn_A: number; // positive means favorable ZVS polarity
  iRequired_A: number;
  hardFactor: number; // 0 = full ZVS, 1 = full hard switching
}

export interface SrdabLosses {
  priCond_W: number;
  priSwOn_W: number;
  priSwOff_W: number;
  priDeadtime_W: number;
  priGate_W: number;
  priTotal_W: number;

  secCond_W: number;
  secSwOn_W: number;
  secSwOff_W: number;
  secDeadtime_W: number;
  secGate_W: number;
  secTotal_W: number;

  crEsr_W: number;
  lrCopper_W: number;
  lrCore_W: number;
  trCopper_W: number;
  trCore_W: number;
  totalLoss_W: number;
}

export interface SrdabThermal {
  tjPri_C: number;
  tjSec_C: number;
  rdsOnPriHot_mOhm: number;
  rdsOnSecHot_mOhm: number;
}

export interface SrdabWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface SrdabWaveforms {
  period_us: number;
  cycles: number;
  time_us: number[];
  vAbReflected_V: number[]; // v_AB / n
  vCd_V: number[];
  iLr_A: number[];
  vCr_V: number[];
  zvsPriMarker: { time_us: number; iLr_A: number };
  zvsSecMarker: { time_us: number; iLr_A: number };
}

export interface SrdabResult {
  valid: boolean;
  validationError?: string;
  warnings: SrdabWarning[];
  direction: 'forward' | 'reverse' | 'idle';

  // Resonant tank derived metrics
  fr_kHz: number;
  normFreq_F: number;
  z0_Ohm: number;
  voltageGain_M: number;
  v1Reflected_V: number;

  // Solved operating point
  phi_deg: number;
  phi_rad: number;
  pActual_W: number;
  pFha_W: number;
  pMax_W: number;
  powerClamped: boolean;
  pIn_W: number;
  pOutAbs_W: number;
  efficiency_pct: number;

  // Electrical stresses
  iLrRms_A: number;
  iLrPeak_A: number;
  iPriRms_A: number;
  iPriPeak_A: number;
  vCrPeak_V: number;
  iLrAtPriComm_A: number; // i_Lr(0)
  iLrAtSecComm_A: number; // i_Lr at secondary rising edge

  // ZVS assessment
  zvsPri: SrdabZvsInfo;
  zvsSec: SrdabZvsInfo;

  // Losses & thermal
  losses: SrdabLosses;
  thermal: SrdabThermal;

  // Waveforms (2 cycles)
  waveforms: SrdabWaveforms | null;
}

interface TankSteadyState {
  valid: boolean;
  phi_rad: number;
  i0_A: number;
  v0_V: number;
  i1_A: number;
  v1_V: number;
  theta1: number;
  theta2: number;
  ve1: number;
  ve2: number;
  pExact_W: number;
  iLrRms_A: number;
  iLrPeak_A: number;
  vCrPeak_V: number;
  iLrAtSecRise_A: number;
}

/**
 * Exact piecewise sinusoidal steady-state solver over half switching cycle [0, Th]
 * using half-wave odd symmetry x(Th) = -x(0).
 */
function solveTankAtPhase(
  v1Ref: number,
  v2: number,
  lr_H: number,
  cr_F: number,
  fSw_Hz: number,
  phi_rad: number,
): TankSteadyState {
  const wr = 1 / Math.sqrt(lr_H * cr_F);
  const z0 = Math.sqrt(lr_H / cr_F);
  const th = 0.5 / fSw_Hz;
  const gamma = wr * th; // pi / F

  const denom = 2 * (1 + Math.cos(gamma));
  if (Math.abs(denom) < 1e-6) {
    return {
      valid: false,
      phi_rad,
      i0_A: 0,
      v0_V: 0,
      i1_A: 0,
      v1_V: 0,
      theta1: 0,
      theta2: 0,
      ve1: 0,
      ve2: 0,
      pExact_W: 0,
      iLrRms_A: 0,
      iLrPeak_A: 0,
      vCrPeak_V: 0,
      iLrAtSecRise_A: 0,
    };
  }

  const phiClamped = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, phi_rad));
  const absPhi = Math.abs(phiClamped);

  let theta1: number;
  let theta2: number;
  let ve1: number;
  let ve2: number;

  if (phiClamped >= 0) {
    // [0, t_phi]: v_AB' = +v1Ref, v_CD = -v2 => ve1 = v1Ref + v2
    // [t_phi, Th]: v_AB' = +v1Ref, v_CD = +v2 => ve2 = v1Ref - v2
    theta1 = gamma * (absPhi / Math.PI);
    theta2 = gamma - theta1;
    ve1 = v1Ref + v2;
    ve2 = v1Ref - v2;
  } else {
    // [0, Th - t_|phi|]: v_AB' = +v1Ref, v_CD = +v2 => ve1 = v1Ref - v2
    // [Th - t_|phi|, Th]: v_AB' = +v1Ref, v_CD = -v2 => ve2 = v1Ref + v2
    theta1 = gamma * (1 - absPhi / Math.PI);
    theta2 = gamma - theta1;
    ve1 = v1Ref - v2;
    ve2 = v1Ref + v2;
  }

  const c1 = Math.cos(theta1);
  const s1 = Math.sin(theta1);
  const c2 = Math.cos(theta2);
  const s2 = Math.sin(theta2);
  const cg = Math.cos(gamma);
  const sg = Math.sin(gamma);

  // b1 = [ve1*sin(theta1), ve1*(1 - cos(theta1))]
  const b1x = ve1 * s1;
  const b1y = ve1 * (1 - c1);
  // b2 = [ve2*sin(theta2), ve2*(1 - cos(theta2))]
  const b2x = ve2 * s2;
  const b2y = ve2 * (1 - c2);

  // b_tot = R(theta2)*b1 + b2
  const btx = c2 * b1x - s2 * b1y + b2x;
  const bty = s2 * b1x + c2 * b1y + b2y;

  // x(0) = -(1/denom) * [[1+cg, sg], [-sg, 1+cg]] * b_tot
  const x0 = -((1 + cg) * btx + sg * bty) / denom;
  const y0 = -(-sg * btx + (1 + cg) * bty) / denom;

  const i0_A = x0 / z0;
  const v0_V = y0;

  // State at transition point t1
  const x1 = c1 * x0 - s1 * y0 + b1x;
  const y1 = s1 * x0 + c1 * y0 + b1y;
  const i1_A = x1 / z0;
  const v1_V = y1;

  // Exact average power: P = -4 * f_sw * C_r * V1' * v_Cr(0)
  const pExact_W = -4 * fSw_Hz * cr_F * v1Ref * v0_V;

  // Secondary rising edge (-V2 -> +V2) current:
  // If phi >= 0, secondary rises at t1 => iLr(t1) = i1_A
  // If phi < 0, secondary falls at t1 => by odd symmetry, rising edge in other half-cycle has -i1_A
  const iLrAtSecRise_A = phiClamped >= 0 ? i1_A : -i1_A;

  // Compute exact RMS and peak values by dense evaluation over half cycle [0, Th]
  const samples = 240;
  let sumISq = 0;
  let iPeak = 0;
  let vPeak = 0;
  const splitFrac = theta1 / gamma;

  for (let k = 0; k < samples; k++) {
    const u = (k + 0.5) / samples;
    let iVal: number;
    let vVal: number;
    if (u <= splitFrac && theta1 > 1e-12) {
      const thLocal = u * gamma;
      const c = Math.cos(thLocal);
      const s = Math.sin(thLocal);
      iVal = (x0 * c + (ve1 - y0) * s) / z0;
      vVal = ve1 - (ve1 - y0) * c + x0 * s;
    } else {
      const thLocal = Math.max(0, u * gamma - theta1);
      const c = Math.cos(thLocal);
      const s = Math.sin(thLocal);
      iVal = (x1 * c + (ve2 - y1) * s) / z0;
      vVal = ve2 - (ve2 - y1) * c + x1 * s;
    }
    sumISq += iVal * iVal;
    const absI = Math.abs(iVal);
    const absV = Math.abs(vVal);
    if (absI > iPeak) iPeak = absI;
    if (absV > vPeak) vPeak = absV;
  }

  return {
    valid: true,
    phi_rad: phiClamped,
    i0_A,
    v0_V,
    i1_A,
    v1_V,
    theta1,
    theta2,
    ve1,
    ve2,
    pExact_W,
    iLrRms_A: Math.sqrt(sumISq / samples),
    iLrPeak_A: iPeak,
    vCrPeak_V: vPeak,
    iLrAtSecRise_A,
  };
}

function classifyZvs(
  iFavorable_A: number,
  iRequired_A: number,
): SrdabZvsInfo {
  if (iFavorable_A <= 0) {
    return {
      state: 'hard',
      label: '硬开关 (Hard)',
      iTurnOn_A: iFavorable_A,
      iRequired_A,
      hardFactor: 1,
    };
  }
  if (iRequired_A <= 1e-6 || iFavorable_A >= iRequired_A) {
    return {
      state: 'zvs',
      label: '已实现 ZVS',
      iTurnOn_A: iFavorable_A,
      iRequired_A,
      hardFactor: 0,
    };
  }
  const ratio = iFavorable_A / iRequired_A;
  return {
    state: 'partial',
    label: '部分 ZVS',
    iTurnOn_A: iFavorable_A,
    iRequired_A,
    hardFactor: Math.pow(1 - ratio, 2),
  };
}

function emptySrdabResult(validationError: string): SrdabResult {
  const emptyZvs: SrdabZvsInfo = {
    state: 'hard',
    label: '—',
    iTurnOn_A: 0,
    iRequired_A: 0,
    hardFactor: 1,
  };
  return {
    valid: false,
    validationError,
    warnings: [{ severity: 'error', message: validationError }],
    direction: 'idle',
    fr_kHz: 0,
    normFreq_F: 0,
    z0_Ohm: 0,
    voltageGain_M: 0,
    v1Reflected_V: 0,
    phi_deg: 0,
    phi_rad: 0,
    pActual_W: 0,
    pFha_W: 0,
    pMax_W: 0,
    powerClamped: false,
    pIn_W: 0,
    pOutAbs_W: 0,
    efficiency_pct: 0,
    iLrRms_A: 0,
    iLrPeak_A: 0,
    iPriRms_A: 0,
    iPriPeak_A: 0,
    vCrPeak_V: 0,
    iLrAtPriComm_A: 0,
    iLrAtSecComm_A: 0,
    zvsPri: emptyZvs,
    zvsSec: emptyZvs,
    losses: {
      priCond_W: 0,
      priSwOn_W: 0,
      priSwOff_W: 0,
      priDeadtime_W: 0,
      priGate_W: 0,
      priTotal_W: 0,
      secCond_W: 0,
      secSwOn_W: 0,
      secSwOff_W: 0,
      secDeadtime_W: 0,
      secGate_W: 0,
      secTotal_W: 0,
      crEsr_W: 0,
      lrCopper_W: 0,
      lrCore_W: 0,
      trCopper_W: 0,
      trCore_W: 0,
      totalLoss_W: 0,
    },
    thermal: {
      tjPri_C: 45,
      tjSec_C: 45,
      rdsOnPriHot_mOhm: 0,
      rdsOnSecHot_mOhm: 0,
    },
    waveforms: null,
  };
}

export function synthesizeSrdabWaveforms(
  params: SrdabParams,
  state: TankSteadyState,
  cycles = 2,
  pointsPerCycle = 160,
): SrdabWaveforms {
  const v1Ref = Number(params.v1_V) / Number(params.turnsRatio_n);
  const v2 = Number(params.v2_V);
  const lr_H = Number(params.lr_uH) * 1e-6;
  const cr_F = Number(params.cr_uF) * 1e-6;
  const fSw = Number(params.fSw_kHz) * 1e3;
  const z0 = Math.sqrt(lr_H / cr_F);
  const period_us = 1e6 / fSw;
  const gamma = state.theta1 + state.theta2;
  const splitFrac = gamma > 1e-12 ? state.theta1 / gamma : 0.5;
  const x0 = state.i0_A * z0;
  const y0 = state.v0_V;
  const x1 = state.i1_A * z0;
  const y1 = state.v1_V;

  const totalPts = Math.max(80, Math.round(cycles * pointsPerCycle));
  const time_us: number[] = [];
  const vAbReflected_V: number[] = [];
  const vCd_V: number[] = [];
  const iLr_A: number[] = [];
  const vCr_V: number[] = [];

  for (let k = 0; k <= totalPts; k++) {
    const cycFrac = (cycles * k) / totalPts;
    const t_us = cycFrac * period_us;
    const uCycle = cycFrac - Math.floor(cycFrac); // [0, 1)
    const isSecondHalf = uCycle >= 0.5;
    const uHalf = isSecondHalf ? (uCycle - 0.5) * 2 : uCycle * 2; // [0, 1)
    const sign = isSecondHalf ? -1 : 1;

    let iVal: number;
    let vVal: number;
    let vCdVal: number;
    if (uHalf < splitFrac && state.theta1 > 1e-12) {
      const thLocal = uHalf * gamma;
      const c = Math.cos(thLocal);
      const s = Math.sin(thLocal);
      iVal = sign * ((x0 * c + (state.ve1 - y0) * s) / z0);
      vVal = sign * (state.ve1 - (state.ve1 - y0) * c + x0 * s);
      vCdVal = sign * (state.phi_rad >= 0 ? -v2 : v2);
    } else {
      const thLocal = Math.max(0, uHalf * gamma - state.theta1);
      const c = Math.cos(thLocal);
      const s = Math.sin(thLocal);
      iVal = sign * ((x1 * c + (state.ve2 - y1) * s) / z0);
      vVal = sign * (state.ve2 - (state.ve2 - y1) * c + x1 * s);
      vCdVal = sign * (state.phi_rad >= 0 ? v2 : -v2);
    }

    time_us.push(t_us);
    vAbReflected_V.push(sign * v1Ref);
    vCd_V.push(vCdVal);
    iLr_A.push(iVal);
    vCr_V.push(vVal);
  }

  // ZVS markers in the first switching period
  const tSecRise_us =
    state.phi_rad >= 0
      ? (state.phi_rad / (2 * Math.PI)) * period_us
      : ((Math.PI + state.phi_rad) / (2 * Math.PI)) * period_us + period_us / 2;

  return {
    period_us,
    cycles,
    time_us,
    vAbReflected_V,
    vCd_V,
    iLr_A,
    vCr_V,
    zvsPriMarker: { time_us: 0, iLr_A: state.i0_A },
    zvsSecMarker: {
      time_us: tSecRise_us % period_us,
      iLr_A: state.iLrAtSecRise_A,
    },
  };
}

export function calculateSrdab(params: SrdabParams): SrdabResult {
  const v1 = Number(params.v1_V);
  const v2 = Number(params.v2_V);
  const n = Number(params.turnsRatio_n);
  const fSw_kHz = Number(params.fSw_kHz);
  const fSw = fSw_kHz * 1e3;
  const lr_uH = Number(params.lr_uH);
  const cr_uF = Number(params.cr_uF);
  const tDead_s = Math.max(1e-9, Number(params.tDead_ns) * 1e-9);
  const tAmb = Number.isFinite(Number(params.tAmb_C)) ? Number(params.tAmb_C) : 45;

  if (!(v1 > 0)) return emptySrdabResult('原边直流电压 V1 必须大于 0 V。');
  if (!(v2 > 0)) return emptySrdabResult('副边直流电压 V2 必须大于 0 V。');
  if (!(n > 0)) return emptySrdabResult('变压器变比 n = Np/Ns 必须大于 0。');
  if (!(fSw_kHz > 0)) return emptySrdabResult('开关频率 f_sw 必须大于 0 kHz。');
  if (!(lr_uH > 0)) return emptySrdabResult('副边谐振电感 L_r 必须大于 0 µH。');
  if (!(cr_uF > 0)) return emptySrdabResult('副边谐振电容 C_r 必须大于 0 µF。');

  const lr_H = lr_uH * 1e-6;
  const cr_F = cr_uF * 1e-6;
  const fr_Hz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F));
  const fr_kHz = fr_Hz / 1e3;
  const normFreq_F = fSw_kHz / fr_kHz;
  const z0_Ohm = Math.sqrt(lr_H / cr_F);
  const v1Ref = v1 / n;
  const voltageGain_M = (n * v2) / v1;

  const warnings: SrdabWarning[] = [];
  if (Math.abs(normFreq_F - 1) < 0.03) {
    return emptySrdabResult(
      `开关频率 f_sw (${fSw_kHz.toFixed(1)} kHz) 过于接近谐振频率 f_r (${fr_kHz.toFixed(1)} kHz)，串联谐振阻抗趋近于零，请提高 f_sw 使 F = f_sw/f_r > 1.05。`,
    );
  }
  if (normFreq_F < 1) {
    warnings.push({
      severity: 'warning',
      message: `归一化频率 F = ${normFreq_F.toFixed(3)} < 1（容性区），原/副边难以实现 ZVS 软开关，建议保持 F > 1.05 感性区运行。`,
    });
  }

  // Find maximum transferable power on (0, pi/2] (for F > 1, peak is at phi = pi/2)
  const stateAt90 = solveTankAtPhase(v1Ref, v2, lr_H, cr_F, fSw, Math.PI / 2);
  if (!stateAt90.valid) {
    return emptySrdabResult('谐振腔求解奇异（接近奇次谐振点），请调整 f_sw 或 L_r/C_r。');
  }
  const pMax_W = Math.abs(stateAt90.pExact_W);
  const pSignAtPos90 = stateAt90.pExact_W >= 0 ? 1 : -1;

  let solvedState: TankSteadyState;
  let powerClamped = false;

  if (params.controlMode === 'phase') {
    const phiRad = (Number(params.phiManual_deg) * Math.PI) / 180;
    solvedState = solveTankAtPhase(v1Ref, v2, lr_H, cr_F, fSw, phiRad);
  } else {
    const pTarget = Number(params.pOut_W);
    if (Math.abs(pTarget) < 1e-3) {
      solvedState = solveTankAtPhase(v1Ref, v2, lr_H, cr_F, fSw, 0);
    } else if (Math.abs(pTarget) >= pMax_W) {
      powerClamped = true;
      const clampedPhi = (pTarget >= 0 ? 1 : -1) * pSignAtPos90 * (Math.PI / 2);
      solvedState = solveTankAtPhase(v1Ref, v2, lr_H, cr_F, fSw, clampedPhi);
      warnings.push({
        severity: 'error',
        message: `目标功率 |P| = ${Math.abs(pTarget).toFixed(0)} W 超过当前谐振腔最大传输能力 P_max = ${pMax_W.toFixed(0)} W（φ=±90°），已钳位输出，请减小 Z_0 或降低 F。`,
      });
    } else {
      // Bisection on [0, pi/2] or [-pi/2, 0]
      const wantSign = pTarget >= 0 ? 1 : -1;
      const phiSign = wantSign * pSignAtPos90;
      let lo = 0;
      let hi = Math.PI / 2;
      for (let iter = 0; iter < 42; iter++) {
        const mid = 0.5 * (lo + hi);
        const st = solveTankAtPhase(v1Ref, v2, lr_H, cr_F, fSw, phiSign * mid);
        if (Math.abs(st.pExact_W) < Math.abs(pTarget)) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      solvedState = solveTankAtPhase(
        v1Ref,
        v2,
        lr_H,
        cr_F,
        fSw,
        phiSign * 0.5 * (lo + hi),
      );
    }
  }

  const phi_rad = solvedState.phi_rad;
  const phi_deg = (phi_rad * 180) / Math.PI;
  const pActual_W = solvedState.pExact_W;
  const direction: 'forward' | 'reverse' | 'idle' =
    pActual_W > 1 ? 'forward' : pActual_W < -1 ? 'reverse' : 'idle';

  // FHA reference power
  const xTank = z0_Ohm * (normFreq_F - 1 / normFreq_F);
  const pFha_W =
    Math.abs(xTank) > 1e-6
      ? ((8 * v1Ref * v2) / (Math.PI * Math.PI * xTank)) * Math.sin(phi_rad)
      : 0;

  const iLrRms_A = solvedState.iLrRms_A;
  const iLrPeak_A = solvedState.iLrPeak_A;
  const iPriRms_A = iLrRms_A / n;
  const iPriPeak_A = iLrPeak_A / n;
  const vCrPeak_V = solvedState.vCrPeak_V;

  // ZVS criteria
  const nParPri = Math.max(1, Math.round(Number(params.nParallelPri) || 1));
  const nParSec = Math.max(1, Math.round(Number(params.nParallelSec) || 1));
  const cossPri_F = Math.max(0, Number(params.cossPri_pF)) * 1e-12 * nParPri;
  const cossSec_F = Math.max(0, Number(params.cossSec_pF)) * 1e-12 * nParSec;

  // Primary bridge: at t=0, v_AB' rises -V1' -> +V1'. ZVS requires i_p(0) = i_Lr(0)/n < 0.
  const iPriTurnOnZvs = -solvedState.i0_A / n;
  const iPriReqCharge = (2 * cossPri_F * v1) / tDead_s;
  const iPriReqEnergy = v1 * Math.sqrt((2 * cossPri_F) / (lr_H * n * n));
  const zvsPri = classifyZvs(iPriTurnOnZvs, Math.max(iPriReqCharge, iPriReqEnergy));

  // Secondary bridge: when v_CD rises -V2 -> +V2, ZVS requires i_Lr > 0.
  const iSecTurnOnZvs = solvedState.iLrAtSecRise_A;
  const iSecReqCharge = (2 * cossSec_F * v2) / tDead_s;
  const iSecReqEnergy = v2 * Math.sqrt((2 * cossSec_F) / lr_H);
  const zvsSec = classifyZvs(iSecTurnOnZvs, Math.max(iSecReqCharge, iSecReqEnergy));

  // Loss calculations with thermal coupling
  const trPri_s = Math.max(0, Number(params.trPri_ns)) * 1e-9;
  const tfPri_s = Math.max(0, Number(params.tfPri_ns)) * 1e-9;
  const qgPri_C = Math.max(0, Number(params.qgPri_nC)) * 1e-9 * nParPri;
  const vgsPri = Math.max(0, Number(params.vgsPri_V));
  const vsdPri = Math.max(0, Number(params.vsdPri_V));
  const rthPri = Math.max(0.5, Number(params.rthPri_CPerW) || 10);

  const trSec_s = Math.max(0, Number(params.trSec_ns)) * 1e-9;
  const tfSec_s = Math.max(0, Number(params.tfSec_ns)) * 1e-9;
  const qgSec_C = Math.max(0, Number(params.qgSec_nC)) * 1e-9 * nParSec;
  const vgsSec = Math.max(0, Number(params.vgsSec_V));
  const vsdSec = Math.max(0, Number(params.vsdSec_V));
  const rthSec = Math.max(0.5, Number(params.rthSec_CPerW) || 10);

  const iPriCommAbs = Math.abs(solvedState.i0_A / n);
  const iSecCommAbs = Math.abs(solvedState.iLrAtSecRise_A);

  // Switching losses (exempt E_on & Coss when ZVS is achieved)
  const priSwOn_W =
    zvsPri.hardFactor *
    (4 * 0.5 * v1 * iPriCommAbs * trPri_s * fSw +
      4 * 0.5 * cossPri_F * v1 * v1 * fSw);
  const priSwOff_W = 4 * 0.5 * v1 * iPriCommAbs * tfPri_s * fSw;
  const priDeadtime_W =
    zvsPri.iTurnOn_A > 0
      ? 4 * vsdPri * zvsPri.iTurnOn_A * (tDead_s * 0.5) * fSw
      : 0;
  const priGate_W = 4 * qgPri_C * vgsPri * fSw;

  const secSwOn_W =
    zvsSec.hardFactor *
    (4 * 0.5 * v2 * iSecCommAbs * trSec_s * fSw +
      4 * 0.5 * cossSec_F * v2 * v2 * fSw);
  const secSwOff_W = 4 * 0.5 * v2 * iSecCommAbs * tfSec_s * fSw;
  const secDeadtime_W =
    zvsSec.iTurnOn_A > 0
      ? 4 * vsdSec * zvsSec.iTurnOn_A * (tDead_s * 0.5) * fSw
      : 0;
  const secGate_W = 4 * qgSec_C * vgsSec * fSw;

  // Resonant capacitor Cr ESR loss
  const crEsr_W = iLrRms_A * iLrRms_A * (Math.max(0, Number(params.crEsr_mOhm)) * 1e-3);

  // Resonant inductor Lr copper & core loss
  const lrWireDia_m = Math.max(0.05, Number(params.lrWireDia_mm) || 0.1) * 1e-3;
  const deltaSkinLr = skinDepth_m(1.724e-8 * 1.2, fSw);
  const frLr = roundWireFr(lrWireDia_m, deltaSkinLr);
  const lrCopper_W =
    iLrRms_A * iLrRms_A * (Math.max(0, Number(params.lrDcr_mOhm)) * 1e-3) * 1.2 * frLr;

  let lrCore_W = Math.max(0, Number(params.lrCoreLossManual_W));
  const lrMat = findMaterial(params.lrMaterialId);
  if (params.lrLossMode === 'catalog' && lrMat) {
    const lrTurns = Math.max(1, Math.round(Number(params.lrTurns) || 6));
    const lrAe_m2 = Math.max(1e-6, Number(params.lrAe_mm2) || 118) * 1e-6;
    const lrVe_m3 = Math.max(0, Number(params.lrVe_mm3) || 6530) * 1e-9;
    const bacLr_mT = ((lr_H * iLrPeak_A) / (lrTurns * lrAe_m2)) * 1e3;
    const alpha = lrMat.steinmetz_alpha ?? 1.4;
    const beta = lrMat.steinmetz_beta ?? 2.6;
    const pcv = interpByTemp(lrMat.pcv_kW_per_m3, 80);
    const kSt = pcv / (Math.pow(100, alpha) * Math.pow(200, beta));
    const pv = kSt * Math.pow(fSw_kHz, alpha) * Math.pow(Math.max(0, bacLr_mT), beta);
    lrCore_W = pv * 1e3 * lrVe_m3;
  }

  // Transformer Tr copper & core loss
  const trCopper_W =
    iLrRms_A * iLrRms_A * (Math.max(0, Number(params.trReqSec_mOhm)) * 1e-3) * 1.2;

  let trCore_W = Math.max(0, Number(params.trCoreLossManual_W));
  const trMat = findMaterial(params.trMaterialId);
  if (params.trLossMode === 'catalog' && trMat) {
    const np = Math.max(1, Math.round(Number(params.trPrimaryTurns) || 32));
    const trAe_m2 = Math.max(1e-6, Number(params.trAe_mm2) || 205.2) * 1e-6;
    const trVe_m3 = Math.max(0, Number(params.trVe_mm3) || 21525) * 1e-9;
    // Square-wave excitation: B_ac = V1 / (4 * f_sw * N_p * A_e)
    const bacTr_mT = (v1 / (4 * fSw * np * trAe_m2)) * 1e3;
    const alpha = trMat.steinmetz_alpha ?? 1.4;
    const beta = trMat.steinmetz_beta ?? 2.6;
    const pcv = interpByTemp(trMat.pcv_kW_per_m3, 80);
    const kSt = pcv / (Math.pow(100, alpha) * Math.pow(200, beta));
    const pv = kSt * Math.pow(fSw_kHz, alpha) * Math.pow(Math.max(0, bacTr_mT), beta);
    trCore_W = pv * 1e3 * trVe_m3;
  }

  // Iterative thermal coupling for primary & secondary MOSFETs
  let tjPri = tAmb + 20;
  let tjSec = tAmb + 20;
  let rdsOnPriHot_Ohm = 0;
  let rdsOnSecHot_Ohm = 0;
  let priCond_W = 0;
  let secCond_W = 0;

  for (let iter = 0; iter < 4; iter++) {
    const kPri = Math.max(0.5, 1 + (Number(params.alphaPri_pctPerC) / 100) * (tjPri - 25));
    rdsOnPriHot_Ohm = (Math.max(0, Number(params.rdsOnPri_mOhm)) * 1e-3 * kPri) / nParPri;
    priCond_W = 2 * rdsOnPriHot_Ohm * iPriRms_A * iPriRms_A;

    const kSec = Math.max(0.5, 1 + (Number(params.alphaSec_pctPerC) / 100) * (tjSec - 25));
    rdsOnSecHot_Ohm = (Math.max(0, Number(params.rdsOnSec_mOhm)) * 1e-3 * kSec) / nParSec;
    secCond_W = 2 * rdsOnSecHot_Ohm * iLrRms_A * iLrRms_A;

    const priTot = priCond_W + priSwOn_W + priSwOff_W + priDeadtime_W + priGate_W;
    const secTot = secCond_W + secSwOn_W + secSwOff_W + secDeadtime_W + secGate_W;

    tjPri = tAmb + (priTot / (4 * nParPri)) * rthPri;
    tjSec = tAmb + (secTot / (4 * nParSec)) * rthSec;
  }

  const priTotal_W = priCond_W + priSwOn_W + priSwOff_W + priDeadtime_W + priGate_W;
  const secTotal_W = secCond_W + secSwOn_W + secSwOff_W + secDeadtime_W + secGate_W;
  const totalLoss_W =
    priTotal_W + secTotal_W + crEsr_W + lrCopper_W + lrCore_W + trCopper_W + trCore_W;

  const pOutAbs_W = Math.abs(pActual_W);
  const pIn_W = pOutAbs_W + totalLoss_W;
  const efficiency_pct = pIn_W > 1e-6 ? (pOutAbs_W / pIn_W) * 100 : 0;

  // Engineering warnings
  if (Number(params.vdsMaxPri_V) < v1 * 1.25) {
    warnings.push({
      severity: 'warning',
      message: `原边 MOSFET 耐压 ${params.vdsMaxPri_V}V 低于 1.25×V1 (${(v1 * 1.25).toFixed(0)}V)，请留足耐压裕量。`,
    });
  }
  if (Number(params.vdsMaxSec_V) < v2 * 1.25) {
    warnings.push({
      severity: 'warning',
      message: `副边 MOSFET 耐压 ${params.vdsMaxSec_V}V 低于 1.25×V2 (${(v2 * 1.25).toFixed(0)}V)，请留足耐压裕量。`,
    });
  }
  if (vCrPeak_V > Math.max(v2 * 2.5, 150)) {
    warnings.push({
      severity: 'warning',
      message: `副边谐振电容峰值电压 V_Cr,peak = ${vCrPeak_V.toFixed(1)} V 较高，请选用高耐压、低 ESR 的 C0G/NP0 或薄膜谐振电容。`,
    });
  }
  if (zvsPri.state === 'hard' || zvsSec.state === 'hard') {
    warnings.push({
      severity: 'warning',
      message: `检测到硬开关（原边：${zvsPri.label}，副边：${zvsSec.label}），已自动计入对应桥臂开通损耗 E_on 与 C_oss 损耗。`,
    });
  }

  const waveforms = synthesizeSrdabWaveforms(params, solvedState, 2, 160);

  return {
    valid: true,
    warnings,
    direction,
    fr_kHz,
    normFreq_F,
    z0_Ohm,
    voltageGain_M,
    v1Reflected_V: v1Ref,
    phi_deg,
    phi_rad,
    pActual_W,
    pFha_W,
    pMax_W,
    powerClamped,
    pIn_W,
    pOutAbs_W,
    efficiency_pct,
    iLrRms_A,
    iLrPeak_A,
    iPriRms_A,
    iPriPeak_A,
    vCrPeak_V,
    iLrAtPriComm_A: solvedState.i0_A,
    iLrAtSecComm_A: solvedState.iLrAtSecRise_A,
    zvsPri,
    zvsSec,
    losses: {
      priCond_W,
      priSwOn_W,
      priSwOff_W,
      priDeadtime_W,
      priGate_W,
      priTotal_W,
      secCond_W,
      secSwOn_W,
      secSwOff_W,
      secDeadtime_W,
      secGate_W,
      secTotal_W,
      crEsr_W,
      lrCopper_W,
      lrCore_W,
      trCopper_W,
      trCore_W,
      totalLoss_W,
    },
    thermal: {
      tjPri_C: tjPri,
      tjSec_C: tjSec,
      rdsOnPriHot_mOhm: rdsOnPriHot_Ohm * 1e3 * nParPri,
      rdsOnSecHot_mOhm: rdsOnSecHot_Ohm * 1e3 * nParSec,
    },
    waveforms,
  };
}
