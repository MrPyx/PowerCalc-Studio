/**
 * Pure TypeScript Physics Engine for Resonant Cycloconverter-DAB
 * (Single-Stage Isolated Bidirectional DC-AC Converter)
 *
 * Method: Quasi-Steady-State Decoupling (N = 180 half-line-cycle slices)
 *         + Multi-Harmonic (1st, 3rd, 5th odd harmonics) Analytical Superposition
 *
 * Completely decoupled from UI/React.
 */

export interface CycloconverterDabParams extends Record<string, number | string> {
  // System parameters
  vDc_V: number;          // Primary DC bus voltage V_dc [V]
  vGridRms_V: number;     // Grid RMS voltage V_{g,rms} [V]
  fGrid_Hz: number;       // Grid frequency f_g [Hz] (50 / 60)
  pRated_W: number;       // Rated power P_rated [W] (+ inverter DC->AC, - rectifier AC->DC)

  // High-frequency & resonant tank parameters
  fSw_kHz: number;        // Switching frequency f_s [kHz]
  turnsRatio_n: number;   // Transformer turns ratio n = N_s / N_p
  lr_uH: number;          // Series resonant inductance L_r [µH]
  cr_nF: number;          // Series resonant capacitance C_r [nF]
  alphaPri_deg: number;   // Primary bridge inner phase-shift angle α_p [deg] (0 = 50% square wave)
  alphaSec_deg: number;   // Secondary bridge inner phase-shift angle α_s [deg] (0 = 50% square wave)

  // MOSFET preset selection metadata (primary & secondary are always configured independently)
  priMosfetPresetId: string; // Selected MOSFET preset id for primary full bridge (or 'custom')
  secMosfetPresetId: string; // Selected MOSFET preset id for secondary back-to-back bridge (or 'custom')

  // Primary MOSFET parameters (Q1 ~ Q4)
  vdsMaxPri_V: number;    // Primary MOSFET rated V_ds,max [V] (for voltage margin check)
  rdsOnPri_mOhm: number;  // Primary single-FET R_ds(on),p [mΩ]
  cossPri_pF: number;     // Primary single-FET C_oss,p [pF]
  tSwPri_ns: number;      // Primary switching time t_sw,p [ns]
  qgPri_nC: number;       // Primary single-FET gate charge Q_g,p [nC]
  vgsPri_V: number;       // Primary gate drive voltage V_gs,p [V]
  nParallelPri: number;   // Number of parallel MOSFETs per primary switch position (>= 1)

  // Secondary back-to-back MOSFET parameters (S11a/b ~ S14a/b, 8 switch positions)
  vdsMaxSec_V: number;    // Secondary MOSFET rated V_ds,max [V] (for voltage margin check)
  rdsOnSec_mOhm: number;  // Secondary single-FET R_ds(on),s [mΩ] (2x per bidirectional arm)
  cossSec_pF: number;     // Secondary single-FET C_oss,s [pF] (used for ZVS charge & hard-sw Coss loss)
  vfSec_V: number;        // Secondary body diode forward voltage V_f [V]
  tDead_ns: number;       // Dead time t_d [ns]
  tSwSec_ns: number;      // Secondary switching time t_sw,s [ns]
  qgSec_nC: number;       // Secondary single-FET gate charge Q_g,s [nC]
  vgsSec_V: number;       // Secondary gate drive voltage V_gs,s [V]
  nParallelSec: number;   // Number of parallel MOSFETs per secondary switch position (>= 1)

  // Resonant tank & magnetics loss parameters
  tankEsr_mOhm: number;   // Equivalent series resistance of L_r + C_r + transformer windings [mΩ]
  magCoreLoss_W: number;  // Estimated magnetics core loss (transformer + L_r) [W]
}

export const DEFAULT_CYCLOCONVERTER_PARAMS: CycloconverterDabParams = {
  vDc_V: 400,
  vGridRms_V: 220,
  fGrid_Hz: 50,
  pRated_W: 3000,

  fSw_kHz: 80,
  turnsRatio_n: 1.0,
  lr_uH: 45,
  cr_nF: 150,
  alphaPri_deg: 0,
  alphaSec_deg: 0,

  // Primary & secondary MOSFETs are configured independently by default
  priMosfetPresetId: 'imza65r027m1h',
  secMosfetPresetId: 'imza65r027m1h',

  vdsMaxPri_V: 650,
  rdsOnPri_mOhm: 27,
  cossPri_pF: 185,
  tSwPri_ns: 24,
  qgPri_nC: 55,
  vgsPri_V: 18,
  nParallelPri: 1,

  vdsMaxSec_V: 650,
  rdsOnSec_mOhm: 27,
  cossSec_pF: 185,
  vfSec_V: 3.8,
  tDead_ns: 100,
  tSwSec_ns: 24,
  qgSec_nC: 55,
  vgsSec_V: 18,
  nParallelSec: 1,

  tankEsr_mOhm: 80,
  magCoreLoss_W: 12,
};

export interface PhaseInterval {
  startDeg: number;
  endDeg: number;
}

export interface HarmonicComponent {
  k: number;
  iSin: number; // Coefficient of sin(k * tau)
  iCos: number; // Coefficient of cos(k * tau)
  vCrSin: number;
  vCrCos: number;
}

export interface LineCycleSlice {
  index: number;
  thetaDeg: number;       // Phase angle in [0, 180] deg
  thetaRad: number;       // Phase angle in [0, pi] rad
  vGrid_V: number;        // Instantaneous grid voltage v_g(theta) [V]
  iGrid_A: number;        // Target sinusoidal instantaneous grid current i_g(theta) [A]
  iGridActual_A: number;  // Actual grid current after SPS sin(phi) saturation [A]
  pInst_W: number;        // Target instantaneous grid power v_g * i_g [W]
  pActual_W: number;      // Actual instantaneous power delivered v_g * i_g,actual [W]
  pHarmonic_W: number;    // Fundamental+harmonic power delivered across tank [W]
  sinPhiRaw: number;      // Unclamped sin(phi) from SPS law
  phiDeg: number;         // Clamped phase shift angle phi [deg]
  phiRad: number;         // Clamped phase shift angle phi [rad]
  powerLimited: boolean;  // True when |sinPhiRaw| > 1
  iLrRms_A: number;       // HF RMS resonant current at this theta [A]
  iLrPeak_A: number;      // HF peak resonant current envelope at this theta [A]
  vCrRms_V: number;       // HF RMS resonant capacitor voltage [V]
  vCrPeak_V: number;      // HF peak resonant capacitor voltage [V]
  iPriTurnOn_A: number;   // Worst-case primary-referred turn-on current across leading/lagging legs [A]
  iSecTurnOn_A: number;   // Worst-case secondary turn-on current across leading/lagging legs [A]
  iPriLeadTurnOn_A: number; // Primary leading leg turn-on current at tau = +alpha_p/2 [A]
  iPriLagTurnOn_A: number;  // Primary lagging leg turn-on current at tau = -alpha_p/2 [A]
  iSecLeadTurnOn_A: number; // Secondary leading leg turn-on current at tau = phi + alpha_s/2 [A]
  iSecLagTurnOn_A: number;  // Secondary lagging leg turn-on current at tau = phi - alpha_s/2 [A]
  priLeadZvs: boolean;    // Primary leading leg ZVS achieved
  priLagZvs: boolean;     // Primary lagging leg ZVS achieved
  secLeadZvs: boolean;    // Secondary leading leg ZVS achieved
  secLagZvs: boolean;     // Secondary lagging leg ZVS achieved
  priZvs: boolean;        // Primary bridge full ZVS achieved at this theta
  secZvs: boolean;        // Secondary bridge full ZVS achieved at this theta
  anyHardSwitching: boolean;
}

export interface CycloconverterStressSummary {
  iLrRmsTotal_A: number;
  iLrPeakMax_A: number;
  iPriRmsTotal_A: number;
  iPriPeakMax_A: number;
  iCrRmsTotal_A: number;
  vCrPeakMax_V: number;
  iDcAvg_A: number;
  iCin2fRms_A: number;
  iGridRms_A: number;
  iGridPeak_A: number;
  vGridPeak_V: number;
  maxPhiDeg: number;
  maxPowerCapability_W: number;
  gridCurrentThd_pct: number;  // Grid current THD caused by power-limit flat-topping [%]
  priVoltageMargin_pct: number; // (1 - V_dc / V_ds,max,p) * 100
  secVoltageMargin_pct: number; // (1 - V_g,pk / V_ds,max,s) * 100
}

export interface CycloconverterLossBreakdown {
  priConduction_W: number;
  priTurnOff_W: number;
  priHardOn_W: number;
  priSwitching_W: number;
  priGate_W: number;
  priTotal_W: number;
  secConduction_W: number;
  secDeadTime_W: number;
  secTurnOff_W: number;
  secHardOn_W: number;
  secSwitching_W: number;
  secGate_W: number;
  secTotal_W: number;
  gateDriveTotal_W: number;
  tankEsr_W: number;
  magCore_W: number;
  magTankTotal_W: number;
  totalLoss_W: number;
  efficiency_pct: number;
}

export interface CycloconverterResult {
  valid: boolean;
  validationError?: string;
  warnings: string[];
  isInductiveRegion: boolean;   // f_s > f_r
  hasPowerLimitViolation: boolean;
  operatingMode: 'inverter' | 'rectifier' | 'idle';
  operatingModeLabel: string;
  fRes_kHz: number;             // Resonant frequency f_r [kHz]
  freqRatio: number;            // f_s / f_r
  xr_Ohm: number;               // Fundamental resonant reactance X_r [Ω]
  zChar_Ohm: number;            // Characteristic impedance sqrt(L_r / C_r) [Ω]
  pAvgDelivered_W: number;      // Average power reconstructed from slices [W]
  priZvsCoverage_pct: number;   // Primary ZVS coverage over half line cycle [%]
  secZvsCoverage_pct: number;   // Secondary ZVS coverage over half line cycle [%]
  fullZvsCoverage_pct: number;  // Both bridges ZVS simultaneously [%]
  priHardIntervals: PhaseInterval[];
  secHardIntervals: PhaseInterval[];
  anyHardIntervals: PhaseInterval[];
  distortionIntervals: PhaseInterval[];
  slices: LineCycleSlice[];
  stress: CycloconverterStressSummary;
  losses: CycloconverterLossBreakdown;
}

export interface HarmonicAmplitudeStat {
  k: number;
  amp_A: number;
  share_pct: number;
}

export interface HighFreqWaveformResult {
  thetaDeg: number;
  vGrid_V: number;
  iGrid_A: number;
  phiDeg: number;
  period_us: number;
  tPriTurnOn_us: number;
  tSecTurnOn_us: number;
  priZvs: boolean;
  secZvs: boolean;
  powerLimited: boolean;
  iLrRms_A: number;
  iLrPeak_A: number;
  vCrPeak_V: number;
  iPriTurnOn_A: number;
  iSecTurnOn_A: number;
  harmonicStats: HarmonicAmplitudeStat[];
  time_us: number[];
  vpRef_V: number[];   // Primary bridge square wave referred to secondary (n * v_p) [V]
  vs_V: number[];      // Secondary bridge square wave v_s [V]
  iLr_A: number[];     // Resonant inductor current i_Lr(t) [A]
  vCr_V: number[];     // Resonant capacitor voltage v_Cr(t) [V]
}

export interface LoadSweepPoint {
  loadPct: number;
  pRated_W: number;
  pActual_W: number;
  efficiency_pct: number;
  totalLoss_W: number;
  priZvsCoverage_pct: number;
  secZvsCoverage_pct: number;
  fullZvsCoverage_pct: number;
  powerLimited: boolean;
}

const LINE_CYCLE_SLICES = 180;
const ODD_HARMONICS = [1, 3, 5] as const;
const HF_PEAK_SAMPLES = 64; // Half switching cycle samples for peak detection

/**
 * Compute odd-harmonic (k = 1, 3, 5) Fourier coefficients for i_Lr(tau) and v_Cr(tau)
 * at a given line-cycle operating point (vGrid_V, phiRad) with inner phase-shift angles alphaPriRad, alphaSecRad.
 *
 * For a centered 3-level quasi-square wave with zero-voltage dwell angle alpha:
 *   v_k(tau) = (4 * V / (k * pi)) * cos(k * alpha / 2) * sin(k * tau)
 */
function solveHarmonicsAtSlice(
  vPriRef_V: number,
  vSec_V: number,
  phiRad: number,
  alphaPriRad: number,
  alphaSecRad: number,
  omegaS: number,
  lr_H: number,
  cr_F: number,
  rTank_Ohm: number,
): HarmonicComponent[] {
  const components: HarmonicComponent[] = [];

  for (const k of ODD_HARMONICS) {
    const vpk = ((4 * vPriRef_V) / (k * Math.PI)) * Math.cos((k * alphaPriRad) / 2);
    const vsk = ((4 * vSec_V) / (k * Math.PI)) * Math.cos((k * alphaSecRad) / 2);

    // v_tank,k(tau) = A_k sin(k*tau) + B_k cos(k*tau)
    const ak = vpk - vsk * Math.cos(k * phiRad);
    const bk = vsk * Math.sin(k * phiRad);

    const xk = k * omegaS * lr_H - 1 / (k * omegaS * cr_F);
    // Avoid exact zero denominator right at resonance
    const denom = Math.max(rTank_Ohm * rTank_Ohm + xk * xk, 1e-6);

    const iSin = (rTank_Ohm * ak + xk * bk) / denom;
    const iCos = (-xk * ak + rTank_Ohm * bk) / denom;

    // v_Cr,k(tau) = (1 / (k * omega_s * C_r)) * (iCos * sin(k*tau) - iSin * cos(k*tau))
    const xcScale = 1 / (k * omegaS * cr_F);
    const vCrSin = iCos * xcScale;
    const vCrCos = -iSin * xcScale;

    components.push({ k, iSin, iCos, vCrSin, vCrCos });
  }

  return components;
}

function evalCurrent(harmonics: HarmonicComponent[], tau: number): number {
  let sum = 0;
  for (let i = 0; i < harmonics.length; i++) {
    const h = harmonics[i];
    const angle = h.k * tau;
    sum += h.iSin * Math.sin(angle) + h.iCos * Math.cos(angle);
  }
  return sum;
}

function evalVCr(harmonics: HarmonicComponent[], tau: number): number {
  let sum = 0;
  for (let i = 0; i < harmonics.length; i++) {
    const h = harmonics[i];
    const angle = h.k * tau;
    sum += h.vCrSin * Math.sin(angle) + h.vCrCos * Math.cos(angle);
  }
  return sum;
}

function extractContiguousIntervals(
  slices: LineCycleSlice[],
  predicate: (s: LineCycleSlice) => boolean,
): PhaseInterval[] {
  const intervals: PhaseInterval[] = [];
  let startDeg: number | null = null;
  let lastDeg = 0;

  for (const s of slices) {
    if (predicate(s)) {
      if (startDeg === null) {
        startDeg = Math.max(0, s.thetaDeg - 0.5);
      }
      lastDeg = Math.min(180, s.thetaDeg + 0.5);
    } else if (startDeg !== null) {
      intervals.push({ startDeg, endDeg: lastDeg });
      startDeg = null;
    }
  }
  if (startDeg !== null) {
    intervals.push({ startDeg, endDeg: lastDeg });
  }
  return intervals;
}

/**
 * Evaluate a single line-cycle phase point thetaDeg in [0, 180].
 */
function evaluateSingleSlice(
  params: CycloconverterDabParams,
  thetaDeg: number,
  index: number,
  omegaS: number,
  lr_H: number,
  cr_F: number,
  rTank_Ohm: number,
  xr_Ohm: number,
  vGridPeak_V: number,
  iGridPeak_A: number,
): { slice: LineCycleSlice; harmonics: HarmonicComponent[] } {
  const thetaRad = (thetaDeg * Math.PI) / 180;
  const sinTheta = Math.sin(thetaRad);
  const vGrid_V = vGridPeak_V * sinTheta;
  const iGrid_A = iGridPeak_A * sinTheta;
  const pInst_W = vGrid_V * iGrid_A;

  const vPriRef_V = params.turnsRatio_n * params.vDc_V;
  const alphaPriRad = (Math.max(0, Math.min(150, params.alphaPri_deg)) * Math.PI) / 180;
  const alphaSecRad = (Math.max(0, Math.min(150, params.alphaSec_deg)) * Math.PI) / 180;
  const innerGain = Math.max(1e-4, Math.cos(alphaPriRad / 2) * Math.cos(alphaSecRad / 2));

  // Fundamental phase-shift law with inner phase-shift (EPS/DPS/TPS):
  // sin(phi(theta)) = (pi^2 * X_r * I_{g,pk}) / (8 * n * V_dc * cos(alpha_p/2) * cos(alpha_s/2)) * sin(theta)
  const sinPhiRaw =
    vPriRef_V > 0
      ? ((Math.PI * Math.PI * xr_Ohm * iGridPeak_A) / (8 * vPriRef_V * innerGain)) * sinTheta
      : 0;

  const powerLimited = Math.abs(sinPhiRaw) > 1.0;
  const sinPhiClamped = Math.max(-1, Math.min(1, sinPhiRaw));
  const phiRad = Math.asin(sinPhiClamped);
  const phiDeg = (phiRad * 180) / Math.PI;

  // Actual fundamental grid current delivered after sin(phi) saturation
  const iGridActual_A =
    Math.abs(xr_Ohm) > 1e-6
      ? (8 * vPriRef_V * innerGain * sinPhiClamped) / (Math.PI * Math.PI * xr_Ohm)
      : iGrid_A;
  const pActual_W = vGrid_V * iGridActual_A;

  const harmonics = solveHarmonicsAtSlice(
    vPriRef_V,
    vGrid_V,
    phiRad,
    alphaPriRad,
    alphaSecRad,
    omegaS,
    lr_H,
    cr_F,
    rTank_Ohm,
  );

  // Parseval RMS across 1st, 3rd, 5th harmonics
  let iSqHalfSum = 0;
  let vCrSqHalfSum = 0;
  let pHarmonic_W = 0;
  for (const h of harmonics) {
    iSqHalfSum += 0.5 * (h.iSin * h.iSin + h.iCos * h.iCos);
    vCrSqHalfSum += 0.5 * (h.vCrSin * h.vCrSin + h.vCrCos * h.vCrCos);
    // Power from primary source: 0.5 * V_pk * I_{sin,k}
    const vpk = ((4 * vPriRef_V) / (h.k * Math.PI)) * Math.cos((h.k * alphaPriRad) / 2);
    pHarmonic_W += 0.5 * vpk * h.iSin;
  }
  const iLrRms_A = Math.sqrt(iSqHalfSum);
  const vCrRms_V = Math.sqrt(vCrSqHalfSum);

  // Sample half switching cycle [0, pi) for exact peak values (odd-harmonic half-wave symmetry)
  let iLrPeak_A = 0;
  let vCrPeak_V = 0;
  for (let m = 0; m < HF_PEAK_SAMPLES; m++) {
    const tau = (m * Math.PI) / HF_PEAK_SAMPLES;
    const iVal = Math.abs(evalCurrent(harmonics, tau));
    const vVal = Math.abs(evalVCr(harmonics, tau));
    if (iVal > iLrPeak_A) iLrPeak_A = iVal;
    if (vVal > vCrPeak_V) vCrPeak_V = vVal;
  }

  // Switching-instant currents for ZVS criteria across leading & lagging legs:
  // Primary: leading leg turns ON at tau = +alpha_p/2, lagging leg at tau = -alpha_p/2 (requires i_p <= -I_zvs,p)
  // Secondary: leading leg turns ON at tau = phi + alpha_s/2, lagging leg at tau = phi - alpha_s/2 (requires i_Lr >= +I_zvs,s)
  const iPriLeadTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, alphaPriRad / 2);
  const iPriLagTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, -alphaPriRad / 2);
  const iSecLeadTurnOn_A = evalCurrent(harmonics, phiRad + alphaSecRad / 2);
  const iSecLagTurnOn_A = evalCurrent(harmonics, phiRad - alphaSecRad / 2);

  // Worst-case leg turn-on current (closest to losing ZVS)
  const iPriTurnOn_A = Math.max(iPriLeadTurnOn_A, iPriLagTurnOn_A);
  const iSecTurnOn_A = Math.min(iSecLeadTurnOn_A, iSecLagTurnOn_A);

  const tDead_s = Math.max(params.tDead_ns * 1e-9, 1e-12);
  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  // Minimum charge current to swing leg C_oss during dead time (scales with N_par)
  const iZvsPriMin_A = (2 * cossPri_F * params.vDc_V) / tDead_s;
  const iZvsSecMin_A = (2 * cossSec_F * vGrid_V) / tDead_s;
  const priThresh = Math.max(0.05, iZvsPriMin_A);
  const secThresh = Math.max(0.05, iZvsSecMin_A);

  const priLeadZvs = iPriLeadTurnOn_A <= -priThresh;
  const priLagZvs = iPriLagTurnOn_A <= -priThresh;
  const secLeadZvs = iSecLeadTurnOn_A >= secThresh;
  const secLagZvs = iSecLagTurnOn_A >= secThresh;

  const priZvs = priLeadZvs && priLagZvs;
  const secZvs = secLeadZvs && secLagZvs;

  const slice: LineCycleSlice = {
    index,
    thetaDeg,
    thetaRad,
    vGrid_V,
    iGrid_A,
    iGridActual_A,
    pInst_W,
    pActual_W,
    pHarmonic_W,
    sinPhiRaw,
    phiDeg,
    phiRad,
    powerLimited,
    iLrRms_A,
    iLrPeak_A,
    vCrRms_V,
    vCrPeak_V,
    iPriTurnOn_A,
    iSecTurnOn_A,
    iPriLeadTurnOn_A,
    iPriLagTurnOn_A,
    iSecLeadTurnOn_A,
    iSecLagTurnOn_A,
    priLeadZvs,
    priLagZvs,
    secLeadZvs,
    secLagZvs,
    priZvs,
    secZvs,
    anyHardSwitching: !priZvs || !secZvs,
  };

  return { slice, harmonics };
}

function normalizeParams(
  rawParams: Partial<CycloconverterDabParams>,
): CycloconverterDabParams {
  const num = (k: keyof CycloconverterDabParams): number => {
    const v = Number(rawParams[k]);
    return Number.isFinite(v) ? v : Number(DEFAULT_CYCLOCONVERTER_PARAMS[k]);
  };
  const str = (k: 'priMosfetPresetId' | 'secMosfetPresetId'): string => {
    const v = rawParams[k];
    return typeof v === 'string' && v.length > 0
      ? v
      : DEFAULT_CYCLOCONVERTER_PARAMS[k];
  };
  return {
    vDc_V: num('vDc_V'),
    vGridRms_V: num('vGridRms_V'),
    fGrid_Hz: num('fGrid_Hz'),
    pRated_W: num('pRated_W'),
    fSw_kHz: num('fSw_kHz'),
    turnsRatio_n: num('turnsRatio_n'),
    lr_uH: num('lr_uH'),
    cr_nF: num('cr_nF'),
    alphaPri_deg: Math.max(0, Math.min(150, num('alphaPri_deg'))),
    alphaSec_deg: Math.max(0, Math.min(150, num('alphaSec_deg'))),
    priMosfetPresetId: str('priMosfetPresetId'),
    secMosfetPresetId: str('secMosfetPresetId'),
    vdsMaxPri_V: num('vdsMaxPri_V'),
    rdsOnPri_mOhm: num('rdsOnPri_mOhm'),
    cossPri_pF: num('cossPri_pF'),
    tSwPri_ns: num('tSwPri_ns'),
    qgPri_nC: num('qgPri_nC'),
    vgsPri_V: num('vgsPri_V'),
    nParallelPri: Math.max(1, Math.round(num('nParallelPri'))),
    vdsMaxSec_V: num('vdsMaxSec_V'),
    rdsOnSec_mOhm: num('rdsOnSec_mOhm'),
    cossSec_pF: num('cossSec_pF'),
    vfSec_V: num('vfSec_V'),
    tDead_ns: num('tDead_ns'),
    tSwSec_ns: num('tSwSec_ns'),
    qgSec_nC: num('qgSec_nC'),
    vgsSec_V: num('vgsSec_V'),
    nParallelSec: Math.max(1, Math.round(num('nParallelSec'))),
    tankEsr_mOhm: num('tankEsr_mOhm'),
    magCoreLoss_W: num('magCoreLoss_W'),
  };
}

/**
 * Main pure calculation entry point for Cycloconverter-DAB.
 */
export function calculateCycloconverterDab(
  rawParams: Partial<CycloconverterDabParams>,
): CycloconverterResult {
  const params = normalizeParams(rawParams);

  const warnings: string[] = [];

  // Input validation
  if (params.vDc_V <= 0 || params.vGridRms_V <= 0) {
    return createInvalidResult('直流侧电压 V_dc 与电网电压有效值 V_g,rms 必须大于 0。');
  }
  if (params.fSw_kHz <= 0 || params.lr_uH <= 0 || params.cr_nF <= 0 || params.turnsRatio_n <= 0) {
    return createInvalidResult('开关频率 f_s、变压器变比 n、谐振电感 L_r 与谐振电容 C_r 必须大于 0。');
  }

  const fSw_Hz = params.fSw_kHz * 1e3;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);

  const fRes_Hz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F));
  const fRes_kHz = fRes_Hz / 1e3;
  const freqRatio = params.fSw_kHz / fRes_kHz;
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);
  const zChar_Ohm = Math.sqrt(lr_H / cr_F);
  const isInductiveRegion = params.fSw_kHz > fRes_kHz;

  if (!isInductiveRegion) {
    warnings.push(
      `非感性区告警：开关频率 f_s (${params.fSw_kHz.toFixed(1)} kHz) ≤ 谐振频率 f_r (${fRes_kHz.toFixed(1)} kHz)，谐振腔呈容性/阻性，将导致 ZVS 失效与严重换流冲击！请提高 f_s 或增大 L_r / C_r。`,
    );
  } else if (freqRatio < 1.05) {
    warnings.push(
      `近谐振点提示：f_s / f_r = ${freqRatio.toFixed(3)} 过于接近 1.0，谐振电流对参数公差高度敏感。`,
    );
  }

  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V; // Signed (+ inverter, - rectifier)
  const iGridRms_A = Math.abs(params.pRated_W) / params.vGridRms_V;

  // Max power capability at |sin(phi)| = 1 (accounting for inner phase-shift gain cos(alpha_p/2)*cos(alpha_s/2))
  const alphaPriRad = (params.alphaPri_deg * Math.PI) / 180;
  const alphaSecRad = (params.alphaSec_deg * Math.PI) / 180;
  const innerGain = Math.max(1e-4, Math.cos(alphaPriRad / 2) * Math.cos(alphaSecRad / 2));
  const absXr = Math.max(Math.abs(xr_Ohm), 1e-6);
  const maxIGridPeak_A =
    (8 * params.turnsRatio_n * params.vDc_V * innerGain) / (Math.PI * Math.PI * absXr);
  const maxPowerCapability_W = 0.5 * vGridPeak_V * maxIGridPeak_A;

  const slices: LineCycleSlice[] = [];
  let sumILrRmsSq = 0;
  let maxILrPeak = 0;
  let maxVCrPeak = 0;
  let maxPhiDeg = 0;
  let sumPActual = 0;
  let sumIGridActualSq = 0;
  let sumIGridFundSin = 0;
  let priZvsCount = 0;
  let secZvsCount = 0;
  let fullZvsCount = 0;

  // Loss accumulators across N slices (accounting for parallel MOSFET counts)
  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const rdsPri_Ohm = Math.max(0, params.rdsOnPri_mOhm * 1e-3) / nParPri;
  const rdsSec_Ohm = Math.max(0, params.rdsOnSec_mOhm * 1e-3) / nParSec;
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  const tSwPri_s = Math.max(0, params.tSwPri_ns * 1e-9);
  const tSwSec_s = Math.max(0, params.tSwSec_ns * 1e-9);
  const tDead_s = Math.max(0, params.tDead_ns * 1e-9);
  const vfSec_V = Math.max(0, params.vfSec_V);

  let sumPriTurnOffLoss_W = 0;
  let sumPriHardOnLoss_W = 0;
  let sumSecDtLoss_W = 0;
  let sumSecTurnOffLoss_W = 0;
  let sumSecHardOnLoss_W = 0;

  for (let i = 0; i < LINE_CYCLE_SLICES; i++) {
    const thetaDeg = ((i + 0.5) * 180) / LINE_CYCLE_SLICES;
    const { slice } = evaluateSingleSlice(
      params,
      thetaDeg,
      i,
      omegaS,
      lr_H,
      cr_F,
      rTank_Ohm,
      xr_Ohm,
      vGridPeak_V,
      iGridPeak_A,
    );

    slices.push(slice);
    sumILrRmsSq += slice.iLrRms_A * slice.iLrRms_A;
    if (slice.iLrPeak_A > maxILrPeak) maxILrPeak = slice.iLrPeak_A;
    if (slice.vCrPeak_V > maxVCrPeak) maxVCrPeak = slice.vCrPeak_V;
    if (Math.abs(slice.phiDeg) > maxPhiDeg) maxPhiDeg = Math.abs(slice.phiDeg);
    sumPActual += slice.pActual_W;
    sumIGridActualSq += slice.iGridActual_A * slice.iGridActual_A;
    sumIGridFundSin += slice.iGridActual_A * Math.sin(slice.thetaRad);

    if (slice.priZvs) priZvsCount++;
    if (slice.secZvs) secZvsCount++;
    if (slice.priZvs && slice.secZvs) fullZvsCount++;

    // Primary switching loss at this slice (leading leg: 2 switch positions, lagging leg: 2 switch positions)
    const absIPriLead = Math.abs(slice.iPriLeadTurnOn_A);
    const absIPriLag = Math.abs(slice.iPriLagTurnOn_A);
    const pPriTurnOff =
      2 * (1 / 6) * params.vDc_V * (absIPriLead + absIPriLag) * tSwPri_s * fSw_Hz;
    const pPriHardOnLead = slice.priLeadZvs
      ? 0
      : 2 *
        (0.5 * params.vDc_V * absIPriLead * tSwPri_s +
          0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
        fSw_Hz;
    const pPriHardOnLag = slice.priLagZvs
      ? 0
      : 2 *
        (0.5 * params.vDc_V * absIPriLag * tSwPri_s +
          0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
        fSw_Hz;
    sumPriTurnOffLoss_W += pPriTurnOff;
    sumPriHardOnLoss_W += pPriHardOnLead + pPriHardOnLag;

    // Secondary dead-time / commutation body-diode loss & switching loss (leading leg + lagging leg)
    const absISecLead = Math.abs(slice.iSecLeadTurnOn_A);
    const absISecLag = Math.abs(slice.iSecLagTurnOn_A);
    // 2 commutation events per leg * 2 legs * V_f * |i| * t_d * f_s
    const pSecDt = 2 * vfSec_V * (absISecLead + absISecLag) * tDead_s * fSw_Hz;
    const pSecTurnOff =
      2 * (1 / 6) * slice.vGrid_V * (absISecLead + absISecLag) * tSwSec_s * fSw_Hz;
    const pSecHardOnLead = slice.secLeadZvs
      ? 0
      : 2 *
        (0.5 * slice.vGrid_V * absISecLead * tSwSec_s +
          0.5 * cossSec_F * slice.vGrid_V * slice.vGrid_V) *
        fSw_Hz;
    const pSecHardOnLag = slice.secLagZvs
      ? 0
      : 2 *
        (0.5 * slice.vGrid_V * absISecLag * tSwSec_s +
          0.5 * cossSec_F * slice.vGrid_V * slice.vGrid_V) *
        fSw_Hz;
    sumSecDtLoss_W += pSecDt;
    sumSecTurnOffLoss_W += pSecTurnOff;
    sumSecHardOnLoss_W += pSecHardOnLead + pSecHardOnLag;
  }

  const iLrRmsTotal_A = Math.sqrt(sumILrRmsSq / LINE_CYCLE_SLICES);
  const iPriRmsTotal_A = params.turnsRatio_n * iLrRmsTotal_A;
  const iPriPeakMax_A = params.turnsRatio_n * maxILrPeak;
  const pAvgDelivered_W = sumPActual / LINE_CYCLE_SLICES;
  const iDcAvg_A = Math.abs(pAvgDelivered_W) / params.vDc_V;
  const iCin2fRms_A = iDcAvg_A / Math.SQRT2;

  // Grid current THD from actual (potentially flat-topped) half-cycle waveform
  const iGridActualRms_A = Math.sqrt(sumIGridActualSq / LINE_CYCLE_SLICES);
  const iGridFundAmp_A = Math.abs((2 * sumIGridFundSin) / LINE_CYCLE_SLICES);
  const iGridFundRms_A = iGridFundAmp_A / Math.SQRT2;
  const gridCurrentThd_pct =
    iGridFundRms_A > 1e-4
      ? (Math.sqrt(Math.max(0, iGridActualRms_A * iGridActualRms_A - iGridFundRms_A * iGridFundRms_A)) /
          iGridFundRms_A) *
        100
      : 0;

  // MOSFET V_ds,max voltage stress margins
  const priVoltageMargin_pct =
    params.vdsMaxPri_V > 0
      ? ((params.vdsMaxPri_V - params.vDc_V) / params.vdsMaxPri_V) * 100
      : 0;
  const secVoltageMargin_pct =
    params.vdsMaxSec_V > 0
      ? ((params.vdsMaxSec_V - vGridPeak_V) / params.vdsMaxSec_V) * 100
      : 0;

  if (params.vdsMaxPri_V > 0 && params.vDc_V > params.vdsMaxPri_V) {
    warnings.push(
      `原边耐压超限告警：直流母线 V_dc (${params.vDc_V.toFixed(0)} V) 已超过所选原边 MOSFET 额定耐压 V_ds,max (${params.vdsMaxPri_V.toFixed(0)} V)，存在击穿风险！`,
    );
  } else if (params.vdsMaxPri_V > 0 && priVoltageMargin_pct < 20) {
    warnings.push(
      `原边耐压裕量不足：当前 V_dc / V_ds,max = ${((params.vDc_V / params.vdsMaxPri_V) * 100).toFixed(1)}%（安全裕量仅 ${priVoltageMargin_pct.toFixed(1)}% < 20%），建议更换更高耐压等级器件。`,
    );
  }

  if (params.vdsMaxSec_V > 0 && vGridPeak_V > params.vdsMaxSec_V) {
    warnings.push(
      `副边耐压超限告警：电网峰值电压 V_g,pk (${vGridPeak_V.toFixed(0)} V) 已超过所选副边 MOSFET 额定耐压 V_ds,max (${params.vdsMaxSec_V.toFixed(0)} V)，存在击穿风险！`,
    );
  } else if (params.vdsMaxSec_V > 0 && secVoltageMargin_pct < 20) {
    warnings.push(
      `副边耐压裕量不足：当前 V_g,pk / V_ds,max = ${((vGridPeak_V / params.vdsMaxSec_V) * 100).toFixed(1)}%（安全裕量仅 ${secVoltageMargin_pct.toFixed(1)}% < 20%），建议更换更高耐压等级器件。`,
    );
  }

  // Gate drive losses (4 * nParPri primary FETs + 8 * nParSec secondary FETs)
  const priGate_W =
    4 * nParPri * Math.max(0, params.qgPri_nC * 1e-9) * Math.max(0, params.vgsPri_V) * fSw_Hz;
  const secGate_W =
    8 * nParSec * Math.max(0, params.qgSec_nC * 1e-9) * Math.max(0, params.vgsSec_V) * fSw_Hz;
  const gateDriveTotal_W = priGate_W + secGate_W;

  // Conduction losses:
  // Primary: 4 switch positions, 2 in series at any instant -> 2 * I_p,rms^2 * R_ds(on),p / N_par,p
  const priConduction_W = 2 * iPriRmsTotal_A * iPriRmsTotal_A * rdsPri_Ohm;
  const priTurnOff_W = sumPriTurnOffLoss_W / LINE_CYCLE_SLICES;
  const priHardOn_W = sumPriHardOnLoss_W / LINE_CYCLE_SLICES;
  const priSwitching_W = priTurnOff_W + priHardOn_W;
  const priTotal_W = priConduction_W + priSwitching_W + priGate_W;

  // Secondary back-to-back bidirectional full bridge (8 switch positions):
  // Each arm has 2 common-source FETs in series (2 * R_ds(on),s / N_par,s);
  // 2 arms conduct in series at any instant -> 4 * I_Lr,rms^2 * R_ds(on),s / N_par,s
  const secConduction_W = 2 * iLrRmsTotal_A * iLrRmsTotal_A * (2 * rdsSec_Ohm);
  const secDeadTime_W = sumSecDtLoss_W / LINE_CYCLE_SLICES;
  const secTurnOff_W = sumSecTurnOffLoss_W / LINE_CYCLE_SLICES;
  const secHardOn_W = sumSecHardOnLoss_W / LINE_CYCLE_SLICES;
  const secSwitching_W = secTurnOff_W + secHardOn_W;
  const secTotal_W = secConduction_W + secDeadTime_W + secSwitching_W + secGate_W;

  // Tank & magnetics losses
  const tankEsr_W = iLrRmsTotal_A * iLrRmsTotal_A * rTank_Ohm;
  const magCore_W = Math.max(0, params.magCoreLoss_W);
  const magTankTotal_W = tankEsr_W + magCore_W;

  const totalLoss_W = priTotal_W + secTotal_W + magTankTotal_W;
  const absPActual = Math.abs(pAvgDelivered_W);
  const efficiency_pct = absPActual > 1e-3 ? (absPActual / (absPActual + totalLoss_W)) * 100 : 0;

  const priHardIntervals = extractContiguousIntervals(slices, (s) => !s.priZvs);
  const secHardIntervals = extractContiguousIntervals(slices, (s) => !s.secZvs);
  const anyHardIntervals = extractContiguousIntervals(slices, (s) => s.anyHardSwitching);
  const distortionIntervals = extractContiguousIntervals(slices, (s) => s.powerLimited);
  const hasPowerLimitViolation = distortionIntervals.length > 0;

  if (hasPowerLimitViolation) {
    const spans = distortionIntervals
      .map((iv) => `${iv.startDeg.toFixed(0)}°~${iv.endDeg.toFixed(0)}°`)
      .join('、');
    warnings.push(
      `功率超限告警：在相位区间 ${spans} 出现 |sin φ(θ)| > 1，实际传输功率受限于 ${Math.abs(pAvgDelivered_W).toFixed(0)} W（理论最大 ${maxPowerCapability_W.toFixed(0)} W），并网电流平顶畸变 THD ≈ ${gridCurrentThd_pct.toFixed(1)}%！请减小 L_r、提高变比 n 或降低功率。`,
    );
  }

  const priZvsCoverage_pct = (priZvsCount / LINE_CYCLE_SLICES) * 100;
  const secZvsCoverage_pct = (secZvsCount / LINE_CYCLE_SLICES) * 100;
  const fullZvsCoverage_pct = (fullZvsCount / LINE_CYCLE_SLICES) * 100;

  const operatingMode =
    params.pRated_W > 1e-3
      ? 'inverter'
      : params.pRated_W < -1e-3
        ? 'rectifier'
        : 'idle';
  const operatingModeLabel =
    operatingMode === 'inverter'
      ? '逆变并网 (DC → AC)'
      : operatingMode === 'rectifier'
        ? '整流充电 (AC → DC)'
        : '空载待机 (0 W)';

  return {
    valid: true,
    warnings,
    isInductiveRegion,
    hasPowerLimitViolation,
    operatingMode,
    operatingModeLabel,
    fRes_kHz,
    freqRatio,
    xr_Ohm,
    zChar_Ohm,
    pAvgDelivered_W,
    priZvsCoverage_pct,
    secZvsCoverage_pct,
    fullZvsCoverage_pct,
    priHardIntervals,
    secHardIntervals,
    anyHardIntervals,
    distortionIntervals,
    slices,
    stress: {
      iLrRmsTotal_A,
      iLrPeakMax_A: maxILrPeak,
      iPriRmsTotal_A,
      iPriPeakMax_A,
      iCrRmsTotal_A: iLrRmsTotal_A,
      vCrPeakMax_V: maxVCrPeak,
      iDcAvg_A,
      iCin2fRms_A,
      iGridRms_A,
      iGridPeak_A: Math.abs(iGridPeak_A),
      vGridPeak_V,
      maxPhiDeg,
      maxPowerCapability_W,
      gridCurrentThd_pct,
      priVoltageMargin_pct,
      secVoltageMargin_pct,
    },
    losses: {
      priConduction_W,
      priTurnOff_W,
      priHardOn_W,
      priSwitching_W,
      priGate_W,
      priTotal_W,
      secConduction_W,
      secDeadTime_W,
      secTurnOff_W,
      secHardOn_W,
      secSwitching_W,
      secGate_W,
      secTotal_W,
      gateDriveTotal_W,
      tankEsr_W,
      magCore_W,
      magTankTotal_W,
      totalLoss_W,
      efficiency_pct,
    },
  };
}

/**
 * Synthesize 2 exact high-frequency switching cycles of v_p'(t), v_s(t), i_Lr(t), v_Cr(t)
 * at any selected line-cycle phase angle thetaDeg in [1, 179].
 */
export function synthesizeHighFreqWaveforms(
  rawParams: Partial<CycloconverterDabParams>,
  thetaDeg: number,
  samplesPerCycle = 120,
): HighFreqWaveformResult {
  const params = normalizeParams(rawParams);
  const clampedTheta = Math.max(0.5, Math.min(179.5, thetaDeg));

  const fSw_Hz = Math.max(1e-3, params.fSw_kHz) * 1e3;
  const period_us = 1e6 / fSw_Hz;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const lr_H = Math.max(1e-9, params.lr_uH * 1e-6);
  const cr_F = Math.max(1e-12, params.cr_nF * 1e-9);
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);

  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / Math.max(1e-3, vGridPeak_V);
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;

  const { slice, harmonics } = evaluateSingleSlice(
    params,
    clampedTheta,
    0,
    omegaS,
    lr_H,
    cr_F,
    rTank_Ohm,
    xr_Ohm,
    vGridPeak_V,
    iGridPeak_A,
  );

  const cycles = 2;
  const totalSamples = samplesPerCycle * cycles;
  const time_us: number[] = [];
  const vpRef_V: number[] = [];
  const vs_V: number[] = [];
  const iLr_A: number[] = [];
  const vCr_V: number[] = [];

  const alphaPriHalf = ((params.alphaPri_deg * Math.PI) / 180) / 2;
  const alphaSecHalf = ((params.alphaSec_deg * Math.PI) / 180) / 2;

  for (let i = 0; i <= totalSamples; i++) {
    const frac = i / samplesPerCycle; // 0 .. 2
    const tau = frac * 2 * Math.PI;
    const t_us = frac * period_us;

    // Exact ideal 3-level quasi-square waves for v_p'(t) and v_s(t) with inner phase-shift angles
    const tauMod = ((tau % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    let vp = 0;
    if (tauMod >= alphaPriHalf && tauMod < Math.PI - alphaPriHalf) {
      vp = vPriRef_V;
    } else if (tauMod >= Math.PI + alphaPriHalf && tauMod < 2 * Math.PI - alphaPriHalf) {
      vp = -vPriRef_V;
    }

    const tauSecMod = (((tau - slice.phiRad) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    let vs = 0;
    if (tauSecMod >= alphaSecHalf && tauSecMod < Math.PI - alphaSecHalf) {
      vs = slice.vGrid_V;
    } else if (tauSecMod >= Math.PI + alphaSecHalf && tauSecMod < 2 * Math.PI - alphaSecHalf) {
      vs = -slice.vGrid_V;
    }

    time_us.push(Number(t_us.toFixed(3)));
    vpRef_V.push(Number(vp.toFixed(2)));
    vs_V.push(Number(vs.toFixed(2)));
    iLr_A.push(Number(evalCurrent(harmonics, tau).toFixed(3)));
    vCr_V.push(Number(evalVCr(harmonics, tau).toFixed(2)));
  }

  const harmonicAmps = harmonics.map((h) => ({
    k: h.k,
    amp_A: Math.hypot(h.iSin, h.iCos),
  }));
  const ampSum = harmonicAmps.reduce((acc, h) => acc + h.amp_A, 0) || 1;
  const harmonicStats: HarmonicAmplitudeStat[] = harmonicAmps.map((h) => ({
    k: h.k,
    amp_A: Number(h.amp_A.toFixed(3)),
    share_pct: Number(((h.amp_A / ampSum) * 100).toFixed(1)),
  }));

  // First-cycle turn-on timestamps for visual ZVS markers
  const tPriTurnOn_us = Number(period_us.toFixed(3)); // Rising edge of cycle 2 (visible inside plot)
  const phiMod = ((slice.phiRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const tSecTurnOn_us = Number(((phiMod / (2 * Math.PI)) * period_us).toFixed(3));

  return {
    thetaDeg: clampedTheta,
    vGrid_V: slice.vGrid_V,
    iGrid_A: slice.iGrid_A,
    phiDeg: slice.phiDeg,
    period_us,
    tPriTurnOn_us,
    tSecTurnOn_us,
    priZvs: slice.priZvs,
    secZvs: slice.secZvs,
    powerLimited: slice.powerLimited,
    iLrRms_A: slice.iLrRms_A,
    iLrPeak_A: slice.iLrPeak_A,
    vCrPeak_V: slice.vCrPeak_V,
    iPriTurnOn_A: slice.iPriTurnOn_A,
    iSecTurnOn_A: slice.iSecTurnOn_A,
    harmonicStats,
    time_us,
    vpRef_V,
    vs_V,
    iLr_A,
    vCr_V,
  };
}

/**
 * Sweep load power from 10% to 100% of |pRated_W| (preserving inverter/rectifier sign)
 * to generate efficiency & ZVS coverage curves.
 */
export function sweepLoadPower(
  rawParams: Partial<CycloconverterDabParams>,
  points = 19,
): LoadSweepPoint[] {
  const base = normalizeParams(rawParams);
  const absRated = Math.abs(base.pRated_W);
  if (absRated < 1e-3) return [];

  const sign = base.pRated_W >= 0 ? 1 : -1;
  const count = Math.max(2, points);
  const out: LoadSweepPoint[] = [];

  for (let i = 0; i < count; i++) {
    const loadPct = 10 + (90 * i) / (count - 1);
    const pTest = sign * absRated * (loadPct / 100);
    const res = calculateCycloconverterDab({ ...base, pRated_W: pTest });
    if (!res.valid) continue;
    out.push({
      loadPct: Number(loadPct.toFixed(1)),
      pRated_W: Number(pTest.toFixed(1)),
      pActual_W: Number(res.pAvgDelivered_W.toFixed(1)),
      efficiency_pct: Number(res.losses.efficiency_pct.toFixed(2)),
      totalLoss_W: Number(res.losses.totalLoss_W.toFixed(2)),
      priZvsCoverage_pct: Number(res.priZvsCoverage_pct.toFixed(1)),
      secZvsCoverage_pct: Number(res.secZvsCoverage_pct.toFixed(1)),
      fullZvsCoverage_pct: Number(res.fullZvsCoverage_pct.toFixed(1)),
      powerLimited: res.hasPowerLimitViolation,
    });
  }
  return out;
}

export interface CycloconverterScenario {
  id: string;
  label: string;
  description: string;
  patch: Partial<CycloconverterDabParams>;
}

export const CYCLOCONVERTER_SCENARIOS: CycloconverterScenario[] = [
  {
    id: 'inv-3kw-400-220',
    label: '3kW 逆变并网 (400V→220V 50Hz)',
    description: '户用光储单级逆变典型满载工况',
    patch: {
      vDc_V: 400,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pRated_W: 3000,
      fSw_kHz: 80,
      turnsRatio_n: 1.0,
      lr_uH: 45,
      cr_nF: 150,
    },
  },
  {
    id: 'rec-3kw-220-400',
    label: '3kW 整流充电 (220V→400V 50Hz)',
    description: '单级双向 OBC / 储能交流充电工况',
    patch: {
      vDc_V: 400,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pRated_W: -3000,
      fSw_kHz: 80,
      turnsRatio_n: 1.0,
      lr_uH: 45,
      cr_nF: 150,
    },
  },
  {
    id: 'us-micro-1k5-110',
    label: '1.5kW 美标微逆 (400V→110V 60Hz)',
    description: '降压比 n=0.55，120Hz 原边二倍频纹波',
    patch: {
      vDc_V: 400,
      vGridRms_V: 110,
      fGrid_Hz: 60,
      pRated_W: 1500,
      fSw_kHz: 100,
      turnsRatio_n: 0.55,
      lr_uH: 24,
      cr_nF: 180,
    },
  },
  {
    id: 'hv-5kw-800-220',
    label: '5kW 800V 高压平台 (800V→220V)',
    description: '800V 储能电池包配合 1200V SiC 器件',
    patch: {
      vDc_V: 800,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pRated_W: 5000,
      fSw_kHz: 80,
      turnsRatio_n: 0.5,
      lr_uH: 30,
      cr_nF: 220,
      priMosfetPresetId: 'c3m0032120d',
      secMosfetPresetId: 'imza65r027m1h',
      vdsMaxPri_V: 1200,
      rdsOnPri_mOhm: 32,
      cossPri_pF: 150,
      tSwPri_ns: 30,
      qgPri_nC: 85,
      vgsPri_V: 15,
      vdsMaxSec_V: 650,
      rdsOnSec_mOhm: 27,
      cossSec_pF: 185,
      vfSec_V: 3.8,
      tSwSec_ns: 24,
      qgSec_nC: 55,
      vgsSec_V: 18,
    },
  },
];

function createInvalidResult(validationError: string): CycloconverterResult {
  return {
    valid: false,
    validationError,
    warnings: [],
    isInductiveRegion: false,
    hasPowerLimitViolation: false,
    operatingMode: 'idle',
    operatingModeLabel: '参数无效',
    fRes_kHz: 0,
    freqRatio: 0,
    xr_Ohm: 0,
    zChar_Ohm: 0,
    pAvgDelivered_W: 0,
    priZvsCoverage_pct: 0,
    secZvsCoverage_pct: 0,
    fullZvsCoverage_pct: 0,
    priHardIntervals: [],
    secHardIntervals: [],
    anyHardIntervals: [],
    distortionIntervals: [],
    slices: [],
    stress: {
      iLrRmsTotal_A: 0,
      iLrPeakMax_A: 0,
      iPriRmsTotal_A: 0,
      iPriPeakMax_A: 0,
      iCrRmsTotal_A: 0,
      vCrPeakMax_V: 0,
      iDcAvg_A: 0,
      iCin2fRms_A: 0,
      iGridRms_A: 0,
      iGridPeak_A: 0,
      vGridPeak_V: 0,
      maxPhiDeg: 0,
      maxPowerCapability_W: 0,
      gridCurrentThd_pct: 0,
      priVoltageMargin_pct: 0,
      secVoltageMargin_pct: 0,
    },
    losses: {
      priConduction_W: 0,
      priTurnOff_W: 0,
      priHardOn_W: 0,
      priSwitching_W: 0,
      priGate_W: 0,
      priTotal_W: 0,
      secConduction_W: 0,
      secDeadTime_W: 0,
      secTurnOff_W: 0,
      secHardOn_W: 0,
      secSwitching_W: 0,
      secGate_W: 0,
      secTotal_W: 0,
      gateDriveTotal_W: 0,
      tankEsr_W: 0,
      magCore_W: 0,
      magTankTotal_W: 0,
      totalLoss_W: 0,
      efficiency_pct: 0,
    },
  };
}
