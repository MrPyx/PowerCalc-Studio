/**
 * Pure TypeScript Physics Engine for Resonant Cycloconverter-DAB
 * (Single-Stage Isolated Bidirectional DC-AC Converter)
 *
 * Method: Quasi-Steady-State Decoupling (N = 180 half-line-cycle slices)
 *         + Multi-Harmonic (1st, 3rd, 5th odd harmonics) Analytical Superposition
 *
 * Completely decoupled from UI/React.
 */

export type CycloconverterThermalModel = 'ambient' | 'heatsink';

export interface CycloconverterDabParams extends Record<string, number | string> {
  // System parameters
  vDc_V: number;          // Primary DC bus voltage V_dc [V]
  vGridRms_V: number;     // Grid RMS voltage V_{g,rms} [V]
  fGrid_Hz: number;       // Grid frequency f_g [Hz] (50 / 60)
  pRated_W: number;       // Rated power P_rated [W] (+ inverter DC->AC, - rectifier AC->DC)

  // High-frequency & resonant tank parameters
  fSw_kHz: number;        // Switching frequency f_s [kHz]
  turnsRatio_n: number;   // Transformer turns ratio n = N_s / N_p
  lm_uH: number;          // Primary magnetizing inductance L_m [µH]
  lr_uH: number;          // Series resonant inductance L_r [µH]
  cr_nF: number;          // Series resonant capacitance C_r [nF]
  alphaPri_deg: number;   // Primary bridge inner phase-shift angle α_p [deg] (0 = 50% square wave)
  alphaSec_deg: number;   // Secondary bridge inner phase-shift angle α_s [deg] (0 = 50% square wave)
  autoTrackEfficiency: number; // 1 = per-phase dynamic optimal efficiency tracking, 0 = manual fixed
  trackUpdateCycles: number;   // Update control (f_s, α_p, α_s) every n switching cycles when tracking is ON

  // MOSFET preset selection metadata (primary & secondary are always configured independently)
  priMosfetPresetId: string; // Selected MOSFET preset id for primary full bridge (or 'custom')
  secMosfetPresetId: string; // Selected MOSFET preset id for secondary back-to-back bridge (or 'custom')

  // Primary MOSFET parameters (Q1 ~ Q4)
  vdsMaxPri_V: number;      // Primary MOSFET rated V_ds,max [V] (for voltage margin check)
  rdsOnPri_mOhm: number;    // Primary single-FET R_ds(on),25°C [mΩ]
  alphaPri_pctPerC: number; // Primary MOSFET R_ds(on) temperature coefficient α_p [%/°C]
  cossPri_pF: number;       // Primary single-FET C_oss,p [pF]
  tSwPri_ns: number;        // Primary switching time t_sw,p [ns]
  qgPri_nC: number;         // Primary single-FET gate charge Q_g,p [nC]
  vgsPri_V: number;         // Primary gate drive voltage V_gs,p [V]
  rthJaPri_CPerW: number;   // Primary single-FET junction-to-ambient R_thJA,p [°C/W]
  rthJcPri_CPerW: number;   // Primary single-FET junction-to-case R_thJC,p [°C/W]
  rthCsPri_CPerW: number;   // Primary single-FET case-to-sink R_thCS,p [°C/W]
  nParallelPri: number;     // Number of parallel MOSFETs per primary switch position (>= 1)

  // Secondary back-to-back MOSFET parameters (S11a/b ~ S14a/b, 8 switch positions)
  vdsMaxSec_V: number;      // Secondary MOSFET rated V_ds,max [V] (for voltage margin check)
  rdsOnSec_mOhm: number;    // Secondary single-FET R_ds(on),25°C [mΩ] (2x per bidirectional arm)
  alphaSec_pctPerC: number; // Secondary MOSFET R_ds(on) temperature coefficient α_s [%/°C]
  cossSec_pF: number;       // Secondary single-FET C_oss,s [pF] (used for ZVS charge & hard-sw Coss loss)
  vfSec_V: number;          // Secondary body diode forward voltage V_f [V]
  tDead_ns: number;         // Dead time t_d [ns]
  tSwSec_ns: number;        // Secondary switching time t_sw,s [ns]
  qgSec_nC: number;         // Secondary single-FET gate charge Q_g,s [nC]
  vgsSec_V: number;         // Secondary gate drive voltage V_gs,s [V]
  rthJaSec_CPerW: number;   // Secondary single-FET junction-to-ambient R_thJA,s [°C/W]
  rthJcSec_CPerW: number;   // Secondary single-FET junction-to-case R_thJC,s [°C/W]
  rthCsSec_CPerW: number;   // Secondary single-FET case-to-sink R_thCS,s [°C/W]
  nParallelSec: number;     // Number of parallel MOSFETs per secondary switch position (>= 1)

  // Resonant tank & magnetics loss parameters
  tankEsr_mOhm: number;   // Equivalent series resistance of L_r + C_r + transformer windings [mΩ]
  magCoreLoss_W: number;  // Estimated magnetics core loss (transformer + L_r) [W]

  // Ambient & heatsink thermal resistance model (matching synchronous half-bridge plugin)
  thermalModel: CycloconverterThermalModel; // 'ambient' (R_thJA + T_a) | 'heatsink' (R_thJC + R_thCS + T_sink)
  tRef_C: number;                           // Reference ambient T_a or heatsink T_sink temperature [°C]
}

export const DEFAULT_CYCLOCONVERTER_PARAMS: CycloconverterDabParams = {
  vDc_V: 400,
  vGridRms_V: 220,
  fGrid_Hz: 50,
  pRated_W: 3000,

  fSw_kHz: 80,
  turnsRatio_n: 1.0,
  lm_uH: 500,
  lr_uH: 45,
  cr_nF: 150,
  alphaPri_deg: 0,
  alphaSec_deg: 0,
  autoTrackEfficiency: 0,
  trackUpdateCycles: 10,

  // Primary & secondary MOSFETs are configured independently by default
  priMosfetPresetId: 'imza65r027m1h',
  secMosfetPresetId: 'imza65r027m1h',

  vdsMaxPri_V: 650,
  rdsOnPri_mOhm: 27,
  alphaPri_pctPerC: 0.35,
  cossPri_pF: 185,
  tSwPri_ns: 24,
  qgPri_nC: 55,
  vgsPri_V: 18,
  rthJaPri_CPerW: 10,
  rthJcPri_CPerW: 0.55,
  rthCsPri_CPerW: 0.5,
  nParallelPri: 1,

  vdsMaxSec_V: 650,
  rdsOnSec_mOhm: 27,
  alphaSec_pctPerC: 0.35,
  cossSec_pF: 185,
  vfSec_V: 3.8,
  tDead_ns: 100,
  tSwSec_ns: 24,
  qgSec_nC: 55,
  vgsSec_V: 18,
  rthJaSec_CPerW: 10,
  rthJcSec_CPerW: 0.55,
  rthCsSec_CPerW: 0.5,
  nParallelSec: 1,

  tankEsr_mOhm: 80,
  magCoreLoss_W: 12,

  thermalModel: 'heatsink',
  tRef_C: 55,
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
  iLmRms_A: number;       // HF RMS primary magnetizing current at this theta [A]
  iLmPeak_A: number;      // HF peak primary magnetizing current at this theta [A]
  iPriRms_A: number;      // HF RMS primary current i_p = n*i_Lr + i_Lm at this theta [A]
  iPriPeak_A: number;     // HF peak primary current at this theta [A]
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
  fSw_kHz: number;        // Active switching frequency at this theta [kHz]
  alphaPri_deg: number;   // Active primary inner phase-shift at this theta [deg]
  alphaSec_deg: number;   // Active secondary inner phase-shift at this theta [deg]
  instLoss_W: number;     // Instantaneous total loss at this theta [W]
  instEfficiency_pct: number; // Instantaneous efficiency at this theta [%]
  blockIndex: number;     // Control update block index (n switching cycles per block)
}

export interface CycloconverterStressSummary {
  iLrRmsTotal_A: number;
  iLrPeakMax_A: number;
  iLmRmsTotal_A: number;
  iLmPeakMax_A: number;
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

export interface CycloconverterThermalInfo {
  model: CycloconverterThermalModel;
  tRef_C: number;
  rthEffPri_CPerW: number;      // Effective thermal resistance per primary MOSFET [°C/W]
  rthEffSec_CPerW: number;      // Effective thermal resistance per secondary MOSFET [°C/W]
  priDieLossPerFet_W: number;   // Per-device die thermal dissipation on primary bridge [W]
  secDieLossPerFet_W: number;   // Per-device die thermal dissipation on secondary bridge [W]
  tjPri_C: number;              // Converged primary MOSFET junction temperature [°C]
  tjSec_C: number;              // Converged secondary MOSFET junction temperature [°C]
  maxTj_C: number;              // Maximum MOSFET junction temperature [°C]
  hottestBridgeLabel: string;   // Label of the hotter bridge
  rdsOnPriHot_mOhm: number;     // Primary single-FET R_ds(on) at T_j,p [mΩ]
  rdsOnSecHot_mOhm: number;     // Secondary single-FET R_ds(on) at T_j,s [mΩ]
  priTempFactor: number;        // R_ds(on)(T_j,p) / R_ds(on)(25°C)
  secTempFactor: number;        // R_ds(on)(T_j,s) / R_ds(on)(25°C)
  iterations: number;
  converged: boolean;
  thermalRunaway: boolean;
  overTempWarning125: boolean;
  overTempCritical150: boolean;
  overTempRunaway175: boolean;
}

export interface CycloconverterResult {
  valid: boolean;
  validationError?: string;
  warnings: string[];
  isInductiveRegion: boolean;   // f_s > f_r (all slices inductive)
  hasPowerLimitViolation: boolean;
  isDynamicTracking: boolean;   // True when per-phase dynamic efficiency tracking is active
  trackUpdateCycles: number;    // Switching cycles n between control updates
  trackUpdateCount: number;     // Number of control updates across the half line cycle
  fSwMinTracked_kHz: number;    // Min switching frequency across half line cycle [kHz]
  fSwMaxTracked_kHz: number;    // Max switching frequency across half line cycle [kHz]
  fSwAvgTracked_kHz: number;    // Time-weighted average switching frequency [kHz]
  alphaPriMinTracked_deg: number;
  alphaPriMaxTracked_deg: number;
  alphaSecMinTracked_deg: number;
  alphaSecMaxTracked_deg: number;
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
  thermal: CycloconverterThermalInfo;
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
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
  period_us: number;
  tPriTurnOn_us: number;
  tSecTurnOn_us: number;
  priZvs: boolean;
  secZvs: boolean;
  powerLimited: boolean;
  iLrRms_A: number;
  iLrPeak_A: number;
  iPriRms_A: number;
  iPriPeak_A: number;
  iLmRms_A: number;
  iLmPeak_A: number;
  vCrPeak_V: number;
  iPriTurnOn_A: number;
  iSecTurnOn_A: number;
  harmonicStats: HarmonicAmplitudeStat[];
  time_us: number[];
  vpRef_V: number[];   // Primary bridge square wave referred to secondary (n * v_p) [V]
  vs_V: number[];      // Secondary bridge square wave v_s [V]
  iLr_A: number[];     // Resonant inductor current i_Lr(t) [A]
  iPri_A: number[];    // Primary bridge/winding total current i_p(t) = n * i_Lr(t) + i_Lm(t) [A]
  iLm_A: number[];     // Primary magnetizing current i_Lm(t) [A]
  vCr_V: number[];     // Resonant capacitor voltage v_Cr(t) [V]
}

export interface LoadSweepPoint {
  loadPct: number;
  pRated_W: number;
  pActual_W: number;
  efficiency_pct: number;
  totalLoss_W: number;
  maxTj_C: number;
  tjPri_C: number;
  tjSec_C: number;
  priZvsCoverage_pct: number;
  secZvsCoverage_pct: number;
  fullZvsCoverage_pct: number;
  powerLimited: boolean;
}

const LINE_CYCLE_SLICES = 180;
const ODD_HARMONICS = [1, 3, 5] as const;
const HF_PEAK_SAMPLES = 64; // Half switching cycle samples for peak detection

const THERMAL_MAX_ITERATIONS = 15;
const THERMAL_CONVERGENCE_TOL_C = 0.05;
const THERMAL_RUNAWAY_CLAMP_C = 250;

/**
 * Temperature-corrected MOSFET on-resistance (matching src/engine/lossModel.ts):
 *   R_ds(on)(T_j) = R_ds(on),25°C * max(0.2, 1 + (alpha_pctPerC / 100) * (T_j - 25))
 */
export function calcRdsOnAtTj_mOhm(
  rdsOn25_mOhm: number,
  alpha_pctPerC: number,
  tj_C: number,
): { rdsHot_mOhm: number; tempFactor: number } {
  const base = Math.max(0, rdsOn25_mOhm);
  const tempFactor = Math.max(0.2, 1 + (Math.max(0, alpha_pctPerC) / 100) * (tj_C - 25));
  return {
    rdsHot_mOhm: base * tempFactor,
    tempFactor,
  };
}

/**
 * Effective MOSFET thermal resistance (matching src/engine/thermalSolver.ts):
 * - 'ambient': R_thJA
 * - 'heatsink': R_thJC + R_thCS
 */
export function getEffectiveCycloconverterRth(
  model: CycloconverterThermalModel,
  rthJA_CPerW: number,
  rthJC_CPerW: number,
  rthCS_CPerW: number,
): number {
  if (model === 'heatsink') {
    return Math.max(0, rthJC_CPerW) + Math.max(0, rthCS_CPerW);
  }
  return Math.max(0, rthJA_CPerW);
}

export interface CycloconverterThermalSolverInput {
  iPriRmsTotal_A: number;
  iLrRmsTotal_A: number;
  priSwitching_W: number;
  secSwitching_W: number;
  secDeadTime_W: number;
}

export interface CycloconverterThermalSolverOutput {
  thermal: CycloconverterThermalInfo;
  priConduction_W: number;
  secConduction_W: number;
  rdsPriHotEff_Ohm: number; // Single-switch-position hot R_ds(on),p / N_par,p [Ω]
  rdsSecHotEff_Ohm: number; // Single-switch-position hot R_ds(on),s / N_par,s [Ω]
}

/**
 * Electro-thermal fixed-point coupling solver for Primary (4×N_par) and Secondary (8×N_par) MOSFET bridges.
 * Gate drive losses dissipate mainly in driver + external R_g and are excluded from die self-heating,
 * matching src/engine/thermalSolver.ts.
 */
export function solveCycloconverterThermal(
  params: CycloconverterDabParams,
  input: CycloconverterThermalSolverInput,
): CycloconverterThermalSolverOutput {
  const model: CycloconverterThermalModel =
    params.thermalModel === 'heatsink' ? 'heatsink' : 'ambient';
  const tRef = params.tRef_C;
  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const priFetCount = 4 * nParPri;
  const secFetCount = 8 * nParSec;

  const rthEffPri = getEffectiveCycloconverterRth(
    model,
    params.rthJaPri_CPerW,
    params.rthJcPri_CPerW,
    params.rthCsPri_CPerW,
  );
  const rthEffSec = getEffectiveCycloconverterRth(
    model,
    params.rthJaSec_CPerW,
    params.rthJcSec_CPerW,
    params.rthCsSec_CPerW,
  );

  const iPriSq = input.iPriRmsTotal_A * input.iPriRmsTotal_A;
  const iLrSq = input.iLrRmsTotal_A * input.iLrRmsTotal_A;

  let tjPri = tRef;
  let tjSec = tRef;
  let prevStepPri = 0;
  let prevStepSec = 0;

  let iterations = 0;
  let converged = false;
  let thermalRunaway = false;

  for (let iter = 0; iter < THERMAL_MAX_ITERATIONS; iter++) {
    iterations = iter + 1;

    const priRes = calcRdsOnAtTj_mOhm(params.rdsOnPri_mOhm, params.alphaPri_pctPerC, tjPri);
    const rdsPriEff = (priRes.rdsHot_mOhm * 1e-3) / nParPri;
    const priCond = 2 * iPriSq * rdsPriEff;
    const priDiePerFet = (priCond + input.priSwitching_W) / priFetCount;
    let nextTjPri = tRef + priDiePerFet * rthEffPri;
    const stepPri = nextTjPri - tjPri;

    if (!Number.isFinite(nextTjPri) || nextTjPri > THERMAL_RUNAWAY_CLAMP_C) {
      thermalRunaway = true;
      nextTjPri = THERMAL_RUNAWAY_CLAMP_C;
    } else if (
      nextTjPri > 175 &&
      iter >= 2 &&
      stepPri > 0 &&
      prevStepPri > 0 &&
      stepPri >= prevStepPri * 0.99
    ) {
      thermalRunaway = true;
    }

    const secRes = calcRdsOnAtTj_mOhm(params.rdsOnSec_mOhm, params.alphaSec_pctPerC, tjSec);
    const rdsSecEff = (secRes.rdsHot_mOhm * 1e-3) / nParSec;
    const secCond = 4 * iLrSq * rdsSecEff;
    const secDiePerFet = (secCond + input.secDeadTime_W + input.secSwitching_W) / secFetCount;
    let nextTjSec = tRef + secDiePerFet * rthEffSec;
    const stepSec = nextTjSec - tjSec;

    if (!Number.isFinite(nextTjSec) || nextTjSec > THERMAL_RUNAWAY_CLAMP_C) {
      thermalRunaway = true;
      nextTjSec = THERMAL_RUNAWAY_CLAMP_C;
    } else if (
      nextTjSec > 175 &&
      iter >= 2 &&
      stepSec > 0 &&
      prevStepSec > 0 &&
      stepSec >= prevStepSec * 0.99
    ) {
      thermalRunaway = true;
    }

    const maxDelta = Math.max(Math.abs(nextTjPri - tjPri), Math.abs(nextTjSec - tjSec));
    prevStepPri = stepPri;
    prevStepSec = stepSec;
    tjPri = nextTjPri;
    tjSec = nextTjSec;

    if (thermalRunaway) {
      converged = false;
      break;
    }
    if (maxDelta < THERMAL_CONVERGENCE_TOL_C) {
      converged = true;
      break;
    }
  }

  // Final consistent evaluation at converged/clamped junction temperatures
  const priFinal = calcRdsOnAtTj_mOhm(params.rdsOnPri_mOhm, params.alphaPri_pctPerC, tjPri);
  const secFinal = calcRdsOnAtTj_mOhm(params.rdsOnSec_mOhm, params.alphaSec_pctPerC, tjSec);
  const rdsPriHotEff_Ohm = (priFinal.rdsHot_mOhm * 1e-3) / nParPri;
  const rdsSecHotEff_Ohm = (secFinal.rdsHot_mOhm * 1e-3) / nParSec;
  const priConduction_W = 2 * iPriSq * rdsPriHotEff_Ohm;
  const secConduction_W = 4 * iLrSq * rdsSecHotEff_Ohm;
  const priDieLossPerFet_W = (priConduction_W + input.priSwitching_W) / priFetCount;
  const secDieLossPerFet_W = (secConduction_W + input.secDeadTime_W + input.secSwitching_W) / secFetCount;

  const maxTj_C = Math.max(tjPri, tjSec);
  const hottestBridgeLabel =
    tjPri >= tjSec ? '原边全桥 (Q1~Q4)' : '副边对顶全桥 (S11~S14)';

  return {
    thermal: {
      model,
      tRef_C: tRef,
      rthEffPri_CPerW: rthEffPri,
      rthEffSec_CPerW: rthEffSec,
      priDieLossPerFet_W,
      secDieLossPerFet_W,
      tjPri_C: tjPri,
      tjSec_C: tjSec,
      maxTj_C,
      hottestBridgeLabel,
      rdsOnPriHot_mOhm: priFinal.rdsHot_mOhm,
      rdsOnSecHot_mOhm: secFinal.rdsHot_mOhm,
      priTempFactor: priFinal.tempFactor,
      secTempFactor: secFinal.tempFactor,
      iterations,
      converged,
      thermalRunaway,
      overTempWarning125: maxTj_C > 125,
      overTempCritical150: maxTj_C > 150,
      overTempRunaway175: maxTj_C > 175 || thermalRunaway,
    },
    priConduction_W,
    secConduction_W,
    rdsPriHotEff_Ohm,
    rdsSecHotEff_Ohm,
  };
}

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

/**
 * Peak primary magnetizing current I_Lm,pk for a centered 3-level quasi-square wave v_p(tau)
 * with zero-voltage dwell angle alphaPriRad:
 *   I_Lm,pk = V_dc * (pi - alpha_p) / (2 * omega_s * L_m) = V_dc * (1 - alpha_p/pi) / (4 * f_s * L_m)
 */
function calcMagnetizingPeak(
  vDc_V: number,
  omegaS: number,
  lm_H: number,
  alphaPriRad: number,
): number {
  if (!Number.isFinite(lm_H) || lm_H <= 0 || omegaS <= 0) return 0;
  return (vDc_V * Math.max(0, Math.PI - alphaPriRad)) / (2 * omegaS * lm_H);
}

/**
 * Exact piecewise-linear steady-state primary magnetizing current i_Lm(tau)
 * across L_m driven by primary bridge voltage v_p(tau).
 */
function evalMagnetizingCurrent(
  tau: number,
  vDc_V: number,
  omegaS: number,
  lm_H: number,
  alphaPriRad: number,
): number {
  if (!Number.isFinite(lm_H) || lm_H <= 0 || omegaS <= 0) return 0;
  const iPeak = calcMagnetizingPeak(vDc_V, omegaS, lm_H, alphaPriRad);
  const halfAlpha = alphaPriRad / 2;
  const slope = vDc_V / (omegaS * lm_H);
  const twoPi = 2 * Math.PI;
  const tMod = ((tau % twoPi) + twoPi) % twoPi;

  if (tMod < halfAlpha) {
    return -iPeak;
  }
  if (tMod < Math.PI - halfAlpha) {
    return -iPeak + slope * (tMod - halfAlpha);
  }
  if (tMod < Math.PI + halfAlpha) {
    return iPeak;
  }
  if (tMod < twoPi - halfAlpha) {
    return iPeak - slope * (tMod - (Math.PI + halfAlpha));
  }
  return -iPeak;
}

function calcMagnetizingRmsSq(iLmPeak_A: number, alphaPriRad: number): number {
  return iLmPeak_A * iLmPeak_A * ((Math.PI + 2 * alphaPriRad) / (3 * Math.PI));
}

function calcPrimaryRmsSq(
  turnsRatio_n: number,
  iLrRmsSq: number,
  harmonics: HarmonicComponent[],
  vDc_V: number,
  omegaS: number,
  lm_H: number,
  alphaPriRad: number,
): { iLmPeak_A: number; iLmRmsSq: number; iPriRmsSq: number } {
  const iLmPeak_A = calcMagnetizingPeak(vDc_V, omegaS, lm_H, alphaPriRad);
  if (iLmPeak_A <= 0) {
    return {
      iLmPeak_A: 0,
      iLmRmsSq: 0,
      iPriRmsSq: turnsRatio_n * turnsRatio_n * iLrRmsSq,
    };
  }
  const iLmRmsSq = calcMagnetizingRmsSq(iLmPeak_A, alphaPriRad);
  let crossSum = 0;
  const scale = (-4 * vDc_V) / (Math.PI * omegaS * lm_H);
  for (let idx = 0; idx < harmonics.length; idx++) {
    const h = harmonics[idx];
    const iLmCosK = (scale / (h.k * h.k)) * Math.cos((h.k * alphaPriRad) / 2);
    crossSum += h.iCos * iLmCosK;
  }
  const iPriRmsSq = Math.max(
    0,
    turnsRatio_n * turnsRatio_n * iLrRmsSq + iLmRmsSq + turnsRatio_n * crossSum,
  );
  return { iLmPeak_A, iLmRmsSq, iPriRmsSq };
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
  fSw_kHz: number,
  alphaPri_deg: number,
  alphaSec_deg: number,
  blockIndex: number,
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
  const clampedAlphaPri = Math.max(0, Math.min(150, alphaPri_deg));
  const clampedAlphaSec = Math.max(0, Math.min(150, alphaSec_deg));
  const alphaPriRad = (clampedAlphaPri * Math.PI) / 180;
  const alphaSecRad = (clampedAlphaSec * Math.PI) / 180;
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
  const lm_H = params.lm_uH * 1e-6;
  const { iLmPeak_A, iLmRmsSq, iPriRmsSq } = calcPrimaryRmsSq(
    params.turnsRatio_n,
    iSqHalfSum,
    harmonics,
    params.vDc_V,
    omegaS,
    lm_H,
    alphaPriRad,
  );
  const iLmRms_A = Math.sqrt(iLmRmsSq);
  const iPriRms_A = Math.sqrt(iPriRmsSq);

  // Sample half switching cycle [0, pi) for exact peak values (odd-harmonic half-wave symmetry)
  let iLrPeak_A = 0;
  let iPriPeak_A = 0;
  let vCrPeak_V = 0;
  for (let m = 0; m < HF_PEAK_SAMPLES; m++) {
    const tau = (m * Math.PI) / HF_PEAK_SAMPLES;
    const iLrSigned = evalCurrent(harmonics, tau);
    const iLmSigned = evalMagnetizingCurrent(tau, params.vDc_V, omegaS, lm_H, alphaPriRad);
    const iPriSigned = params.turnsRatio_n * iLrSigned + iLmSigned;
    const iVal = Math.abs(iLrSigned);
    const iPriVal = Math.abs(iPriSigned);
    const vVal = Math.abs(evalVCr(harmonics, tau));
    if (iVal > iLrPeak_A) iLrPeak_A = iVal;
    if (iPriVal > iPriPeak_A) iPriPeak_A = iPriVal;
    if (vVal > vCrPeak_V) vCrPeak_V = vVal;
  }

  // Switching-instant currents for ZVS criteria across leading & lagging legs:
  // Primary: leading leg turns ON at tau = +alpha_p/2, lagging leg at tau = -alpha_p/2 (requires i_p <= -I_zvs,p)
  // Magnetizing current i_Lm(±alpha_p/2) = -I_Lm,pk assists both primary legs for ZVS.
  // Secondary: leading leg turns ON at tau = phi + alpha_s/2, lagging leg at tau = phi - alpha_s/2 (requires i_Lr >= +I_zvs,s)
  const iPriLeadTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, alphaPriRad / 2) - iLmPeak_A;
  const iPriLagTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, -alphaPriRad / 2) - iLmPeak_A;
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
    iLmRms_A,
    iLmPeak_A,
    iPriRms_A,
    iPriPeak_A,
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
    fSw_kHz,
    alphaPri_deg: clampedAlphaPri,
    alphaSec_deg: clampedAlphaSec,
    instLoss_W: 0,
    instEfficiency_pct: 0,
    blockIndex,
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
    lm_uH: num('lm_uH'),
    lr_uH: num('lr_uH'),
    cr_nF: num('cr_nF'),
    alphaPri_deg: Math.max(0, Math.min(150, num('alphaPri_deg'))),
    alphaSec_deg: Math.max(0, Math.min(150, num('alphaSec_deg'))),
    autoTrackEfficiency: num('autoTrackEfficiency') ? 1 : 0,
    trackUpdateCycles: Math.max(1, Math.min(500, Math.round(num('trackUpdateCycles')))),
    priMosfetPresetId: str('priMosfetPresetId'),
    secMosfetPresetId: str('secMosfetPresetId'),
    vdsMaxPri_V: num('vdsMaxPri_V'),
    rdsOnPri_mOhm: num('rdsOnPri_mOhm'),
    alphaPri_pctPerC: Math.max(0, num('alphaPri_pctPerC')),
    cossPri_pF: num('cossPri_pF'),
    tSwPri_ns: num('tSwPri_ns'),
    qgPri_nC: num('qgPri_nC'),
    vgsPri_V: num('vgsPri_V'),
    rthJaPri_CPerW: Math.max(0, num('rthJaPri_CPerW')),
    rthJcPri_CPerW: Math.max(0, num('rthJcPri_CPerW')),
    rthCsPri_CPerW: Math.max(0, num('rthCsPri_CPerW')),
    nParallelPri: Math.max(1, Math.round(num('nParallelPri'))),
    vdsMaxSec_V: num('vdsMaxSec_V'),
    rdsOnSec_mOhm: num('rdsOnSec_mOhm'),
    alphaSec_pctPerC: Math.max(0, num('alphaSec_pctPerC')),
    cossSec_pF: num('cossSec_pF'),
    vfSec_V: num('vfSec_V'),
    tDead_ns: num('tDead_ns'),
    tSwSec_ns: num('tSwSec_ns'),
    qgSec_nC: num('qgSec_nC'),
    vgsSec_V: num('vgsSec_V'),
    rthJaSec_CPerW: Math.max(0, num('rthJaSec_CPerW')),
    rthJcSec_CPerW: Math.max(0, num('rthJcSec_CPerW')),
    rthCsSec_CPerW: Math.max(0, num('rthCsSec_CPerW')),
    nParallelSec: Math.max(1, Math.round(num('nParallelSec'))),
    tankEsr_mOhm: num('tankEsr_mOhm'),
    magCoreLoss_W: num('magCoreLoss_W'),
    thermalModel:
      rawParams.thermalModel === 'ambient' || rawParams.thermalModel === 'heatsink'
        ? rawParams.thermalModel
        : DEFAULT_CYCLOCONVERTER_PARAMS.thermalModel,
    tRef_C: num('tRef_C'),
  };
}

interface TrackingBlock {
  blockIndex: number;
  startTime_s: number;
  endTime_s: number;
  startDeg: number;
  endDeg: number;
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
}

interface DynamicTrackingSchedule {
  blocks: TrackingBlock[];
  lookupAtTheta: (thetaDeg: number) => TrackingBlock;
}

function resolveOptimizationBounds(
  fRes_kHz: number,
  bounds: EfficiencyOptimizationBounds = {},
): {
  fLo: number;
  fHi: number;
  aPriLo: number;
  aPriHi: number;
  aSecLo: number;
  aSecHi: number;
} {
  const rawFMin = Math.max(1, bounds.fSwMin_kHz ?? 20);
  const rawFMax = Math.max(rawFMin, bounds.fSwMax_kHz ?? 250);
  const minInductiveSafe = fRes_kHz * 1.05;
  const minInductiveTight = fRes_kHz * 1.01;
  let fLo = rawFMin;
  if (rawFMax >= minInductiveSafe) {
    fLo = Math.max(rawFMin, minInductiveSafe);
  } else if (rawFMax >= minInductiveTight) {
    fLo = Math.max(rawFMin, minInductiveTight);
  }
  const fHi = Math.max(fLo, rawFMax);

  const aPriLo = Math.max(0, Math.min(150, bounds.alphaPriMin_deg ?? 0));
  const aPriHi = Math.max(aPriLo, Math.min(150, bounds.alphaPriMax_deg ?? 150));
  const aSecLo = Math.max(0, Math.min(150, bounds.alphaSecMin_deg ?? 0));
  const aSecHi = Math.max(aSecLo, Math.min(150, bounds.alphaSecMax_deg ?? 150));

  return { fLo, fHi, aPriLo, aPriHi, aSecLo, aSecHi };
}

function optimizeSinglePhasePoint(
  params: CycloconverterDabParams,
  sinTheta: number,
  sinThetaMaxInBlock: number,
  fRes_kHz: number,
  resolved: ReturnType<typeof resolveOptimizationBounds>,
  thermalContext?: { tjPri_C: number; tjSec_C: number },
): { fSw_kHz: number; alphaPri_deg: number; alphaSec_deg: number } {
  const { fLo, fHi, aPriLo, aPriHi, aSecLo, aSecHi } = resolved;
  const clampF = (v: number) => Math.min(fHi, Math.max(fLo, v));
  const clampAPri = (v: number) => Math.min(aPriHi, Math.max(aPriLo, v));
  const clampASec = (v: number) => Math.min(aSecHi, Math.max(aSecLo, v));
  const snapF = (v: number) => clampF(Math.round(v * 2) / 2);
  const snapA = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

  const singleSin = [sinTheta];
  const isIdle = Math.abs(params.pRated_W) < 1e-3 || sinTheta < 1e-4;
  const evalAtPhase = (f: number, ap: number, as: number): FastEvalMetrics => {
    const m = evaluateLossFast(params, f, ap, as, fRes_kHz, singleSin, thermalContext);
    // Ensure the held (f_s, alpha_p, alpha_s) does not clip at the peak sin(theta) of the n-cycle block
    if (!m.hasPowerLimitViolation && sinThetaMaxInBlock > sinTheta + 1e-6) {
      const fSw_Hz = f * 1e3;
      const omegaS = 2 * Math.PI * fSw_Hz;
      const lr_H = params.lr_uH * 1e-6;
      const cr_F = params.cr_nF * 1e-9;
      const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);
      const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
      const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V;
      const vPriRef_V = params.turnsRatio_n * params.vDc_V;
      const innerGain = Math.max(
        1e-4,
        Math.cos(((ap * Math.PI) / 180) / 2) * Math.cos(((as * Math.PI) / 180) / 2),
      );
      const sinPhiMax =
        vPriRef_V > 0
          ? Math.abs(((Math.PI * Math.PI * xr_Ohm * iGridPeak_A) / (8 * vPriRef_V * innerGain)) * sinThetaMaxInBlock)
          : 0;
      if (sinPhiMax > 1.0) {
        return { ...m, hasPowerLimitViolation: true };
      }
    }
    return m;
  };

  // Coarse 3D grid search for this single grid phase state
  const fCount = 12;
  const fSamples: number[] = [];
  for (let i = 0; i < fCount; i++) {
    const t = fCount > 1 ? i / (fCount - 1) : 0;
    fSamples.push(fLo + (fHi - fLo) * (0.45 * t + 0.55 * t * t));
  }
  const makeGrid = (lo: number, hi: number, count: number): number[] => {
    if (hi - lo < 1e-6) return [lo];
    const arr: number[] = [];
    for (let i = 0; i < count; i++) arr.push(lo + ((hi - lo) * i) / (count - 1));
    return arr;
  };
  const aPriSamples = makeGrid(aPriLo, aPriHi, 7);
  const aSecSamples = makeGrid(aSecLo, aSecHi, 5);

  const topSeeds: FastEvalMetrics[] = [];
  const pushSeed = (m: FastEvalMetrics) => {
    if (topSeeds.length < 2) {
      topSeeds.push(m);
      topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
      return;
    }
    if (!isBetterEfficiencyCandidate(m, topSeeds[topSeeds.length - 1], isIdle)) return;
    const nearIdx = topSeeds.findIndex(
      (s) =>
        Math.abs(s.fSw_kHz - m.fSw_kHz) < 8 &&
        Math.abs(s.alphaPri_deg - m.alphaPri_deg) < 18 &&
        Math.abs(s.alphaSec_deg - m.alphaSec_deg) < 18,
    );
    if (nearIdx >= 0) {
      if (isBetterEfficiencyCandidate(m, topSeeds[nearIdx], isIdle)) {
        topSeeds[nearIdx] = m;
        topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
      }
      return;
    }
    topSeeds[topSeeds.length - 1] = m;
    topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
  };

  for (const f of fSamples) {
    for (const ap of aPriSamples) {
      for (const as of aSecSamples) {
        pushSeed(evalAtPhase(f, ap, as));
      }
    }
  }

  // Coordinate pattern refinement
  const steps: Array<[number, number, number]> = [
    [8, 12, 12],
    [3, 5, 5],
    [1, 2, 2],
    [0.5, 1, 1],
  ];
  let best: FastEvalMetrics | null = null;
  for (const seed of topSeeds) {
    let cur = seed;
    for (const [df, dap, das] of steps) {
      let improved = true;
      let iter = 0;
      while (improved && iter < 6) {
        improved = false;
        iter++;
        const neighbors: Array<[number, number, number]> = [
          [clampF(cur.fSw_kHz + df), cur.alphaPri_deg, cur.alphaSec_deg],
          [clampF(cur.fSw_kHz - df), cur.alphaPri_deg, cur.alphaSec_deg],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg + dap), cur.alphaSec_deg],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg - dap), cur.alphaSec_deg],
          [cur.fSw_kHz, cur.alphaPri_deg, clampASec(cur.alphaSec_deg + das)],
          [cur.fSw_kHz, cur.alphaPri_deg, clampASec(cur.alphaSec_deg - das)],
          [clampF(cur.fSw_kHz + df), clampAPri(cur.alphaPri_deg - dap), cur.alphaSec_deg],
          [clampF(cur.fSw_kHz - df), clampAPri(cur.alphaPri_deg + dap), cur.alphaSec_deg],
        ];
        for (const [nf, nap, nas] of neighbors) {
          if (
            Math.abs(nf - cur.fSw_kHz) < 1e-6 &&
            Math.abs(nap - cur.alphaPri_deg) < 1e-6 &&
            Math.abs(nas - cur.alphaSec_deg) < 1e-6
          ) {
            continue;
          }
          const cand = evalAtPhase(nf, nap, nas);
          if (isBetterEfficiencyCandidate(cand, cur, isIdle)) {
            cur = cand;
            improved = true;
          }
        }
      }
    }
    if (!best || isBetterEfficiencyCandidate(cur, best, isIdle)) {
      best = cur;
    }
  }

  return {
    fSw_kHz: snapF(best ? best.fSw_kHz : fLo),
    alphaPri_deg: snapA(best ? best.alphaPri_deg : aPriLo, aPriLo, aPriHi),
    alphaSec_deg: snapA(best ? best.alphaSec_deg : aSecLo, aSecLo, aSecHi),
  };
}

function buildDynamicTrackingSchedule(
  params: CycloconverterDabParams,
  bounds: EfficiencyOptimizationBounds | undefined,
  fRes_kHz: number,
): DynamicTrackingSchedule {
  const resolved = resolveOptimizationBounds(fRes_kHz, bounds);
  const fGrid_Hz = Math.max(10, params.fGrid_Hz || 50);
  const tHalf_s = 1 / (2 * fGrid_Hz);
  const nCycles = Math.max(1, Math.min(500, Math.round(params.trackUpdateCycles || 10)));

  // Memoize optimal control law across 45 quarter-cycle phase bins (0..90 deg, symmetric with 90..180 deg)
  const QUARTER_BINS = 45;
  const binCache = new Map<number, { fSw_kHz: number; alphaPri_deg: number; alphaSec_deg: number }>();
  const worstBlockSpanDeg = Math.min(
    45,
    (nCycles / (Math.max(1, resolved.fLo) * 1e3 * tHalf_s)) * 180,
  );
  const getOptimalForTheta = (thetaDeg: number) => {
    const clamped = Math.max(0.5, Math.min(179.5, thetaDeg));
    const symDeg = clamped <= 90 ? clamped : 180 - clamped;
    const bin = Math.min(QUARTER_BINS - 1, Math.max(0, Math.floor((symDeg / 90) * QUARTER_BINS)));
    let cached = binCache.get(bin);
    if (!cached) {
      const binCenterDeg = Math.max(0.5, ((bin + 0.5) / QUARTER_BINS) * 90);
      const binMaxDeg = Math.min(90, ((bin + 1) / QUARTER_BINS) * 90 + worstBlockSpanDeg);
      const sinTheta = Math.sin((binCenterDeg * Math.PI) / 180);
      const sinThetaMax = Math.sin((binMaxDeg * Math.PI) / 180);
      cached = optimizeSinglePhasePoint(params, sinTheta, sinThetaMax, fRes_kHz, resolved);
      binCache.set(bin, cached);
    }
    return cached;
  };

  const blocks: TrackingBlock[] = [];
  let t = 0;
  let blockIndex = 0;
  const MAX_BLOCKS = 6000;

  while (t < tHalf_s - 1e-12 && blockIndex < MAX_BLOCKS) {
    const startDeg = (t / tHalf_s) * 180;
    const opt = getOptimalForTheta(startDeg);
    const dt_s = nCycles / (Math.max(1, opt.fSw_kHz) * 1e3);
    const endTime_s = Math.min(tHalf_s, t + dt_s);
    const endDeg = (endTime_s / tHalf_s) * 180;
    blocks.push({
      blockIndex,
      startTime_s: t,
      endTime_s,
      startDeg,
      endDeg,
      fSw_kHz: opt.fSw_kHz,
      alphaPri_deg: opt.alphaPri_deg,
      alphaSec_deg: opt.alphaSec_deg,
    });
    t = endTime_s;
    blockIndex++;
  }

  if (blocks.length === 0) {
    const fallback = getOptimalForTheta(90);
    blocks.push({
      blockIndex: 0,
      startTime_s: 0,
      endTime_s: tHalf_s,
      startDeg: 0,
      endDeg: 180,
      ...fallback,
    });
  }

  const lookupAtTheta = (thetaDeg: number): TrackingBlock => {
    const clamped = Math.max(0, Math.min(180, thetaDeg));
    // Binary search by endDeg
    let lo = 0;
    let hi = blocks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (blocks[mid].endDeg < clamped) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return blocks[lo];
  };

  return { blocks, lookupAtTheta };
}

export interface ExternalControlSchedule {
  lookupAtTheta: (thetaDeg: number) => {
    fSw_kHz: number;
    alphaPri_deg: number;
    alphaSec_deg: number;
    blockIndex?: number;
  };
  updateCount?: number;
}

export interface PhasePointPhysicsMetrics {
  thetaDeg: number;
  vGrid_V: number;
  pRef_W: number;
  pActual_W: number;
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
  phiDeg: number;
  sinPhiRaw: number;
  powerLimited: boolean;
  isInductiveRegion: boolean;
  iLrRms_A: number;
  iPriRms_A: number;
  iLrPeak_A: number;
  vCrPeak_V: number;
  zvsPri: boolean;
  zvsSec: boolean;
  priLeadZvs: boolean;
  priLagZvs: boolean;
  secLeadZvs: boolean;
  secLagZvs: boolean;
  priSwitching_W: number;
  secSwitching_W: number;
  secDeadTime_W: number;
  lossCond_W: number;
  lossSw_W: number;
  lossHard_W: number;
  lossCore_W: number;
  lossTotal_W: number;
  instEfficiency_pct: number;
}

/**
 * Shared single-source-of-truth power-balance inverse solver:
 * Given (f_s, alpha_p, alpha_s) at grid phase theta, analytically solves the outer phase shift phi
 * that tracks P_ref(theta) = 2 * P_rated * sin^2(theta) (fundamental power balance).
 */
export function solvePhiForTargetPower(
  vPriRef_V: number,
  vGrid_V: number,
  iGridPeak_A: number,
  sinTheta: number,
  xr_Ohm: number,
  alphaPri_deg: number,
  alphaSec_deg: number,
  phiMax_deg = 90,
): {
  sinPhiRaw: number;
  phiRad: number;
  phiDeg: number;
  powerLimited: boolean;
  iGridActual_A: number;
  pActual_W: number;
  innerGain: number;
} {
  const clampedAlphaPri = Math.max(0, Math.min(150, alphaPri_deg));
  const clampedAlphaSec = Math.max(0, Math.min(150, alphaSec_deg));
  const alphaPriRad = (clampedAlphaPri * Math.PI) / 180;
  const alphaSecRad = (clampedAlphaSec * Math.PI) / 180;
  const innerGain = Math.max(1e-4, Math.cos(alphaPriRad / 2) * Math.cos(alphaSecRad / 2));

  const sinPhiRaw =
    vPriRef_V > 0
      ? ((Math.PI * Math.PI * xr_Ohm * iGridPeak_A) / (8 * vPriRef_V * innerGain)) * sinTheta
      : 0;

  const safePhiMaxRad = (Math.max(5, Math.min(90, phiMax_deg)) * Math.PI) / 180;
  const sinPhiLimit = Math.sin(safePhiMaxRad);
  const powerLimited = Math.abs(sinPhiRaw) > sinPhiLimit;
  const sinPhiClamped = Math.max(-sinPhiLimit, Math.min(sinPhiLimit, sinPhiRaw));
  const phiRad = Math.asin(sinPhiClamped);
  const phiDeg = (phiRad * 180) / Math.PI;

  const iGridActual_A =
    Math.abs(xr_Ohm) > 1e-6
      ? (8 * vPriRef_V * innerGain * sinPhiClamped) / (Math.PI * Math.PI * xr_Ohm)
      : iGridPeak_A * sinTheta;
  const pActual_W = vGrid_V * iGridActual_A;

  return {
    sinPhiRaw,
    phiRad,
    phiDeg,
    powerLimited,
    iGridActual_A,
    pActual_W,
    innerGain,
  };
}

/**
 * Evaluate full multi-harmonic (1st/3rd/5th) physics, ZVS criteria, and MOSFET/magnetics
 * loss breakdown at a single line-cycle phase angle thetaDeg.
 * Single source of truth reused by all optimization strategies.
 */
export function evaluatePhasePointMetrics(
  rawParams: Partial<CycloconverterDabParams>,
  thetaDeg: number,
  fSw_kHz: number,
  alphaPri_deg: number,
  alphaSec_deg: number,
  options?: {
    computePeak?: boolean;
    phiMax_deg?: number;
    tjPri_C?: number;
    tjSec_C?: number;
  },
): PhasePointPhysicsMetrics {
  const params = normalizeParams(rawParams);
  const lr_H = Math.max(1e-9, params.lr_uH * 1e-6);
  const cr_F = Math.max(1e-12, params.cr_nF * 1e-9);
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const fRes_kHz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F)) / 1e3;
  const safeFSw_kHz = Math.max(1, fSw_kHz);
  const fSw_Hz = safeFSw_kHz * 1e3;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);
  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / Math.max(1e-3, vGridPeak_V);

  const clampedTheta = Math.max(0.05, Math.min(179.95, thetaDeg));
  const thetaRad = (clampedTheta * Math.PI) / 180;
  const sinTheta = Math.sin(thetaRad);
  const vGrid_V = vGridPeak_V * sinTheta;
  const pRef_W = vGrid_V * iGridPeak_A * sinTheta;
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;

  const clampedAlphaPri = Math.max(0, Math.min(150, alphaPri_deg));
  const clampedAlphaSec = Math.max(0, Math.min(150, alphaSec_deg));
  const alphaPriRad = (clampedAlphaPri * Math.PI) / 180;
  const alphaSecRad = (clampedAlphaSec * Math.PI) / 180;

  const phiSol = solvePhiForTargetPower(
    vPriRef_V,
    vGrid_V,
    iGridPeak_A,
    sinTheta,
    xr_Ohm,
    clampedAlphaPri,
    clampedAlphaSec,
    options?.phiMax_deg ?? 90,
  );

  const harmonics = solveHarmonicsAtSlice(
    vPriRef_V,
    vGrid_V,
    phiSol.phiRad,
    alphaPriRad,
    alphaSecRad,
    omegaS,
    lr_H,
    cr_F,
    rTank_Ohm,
  );

  let iSqHalfSum = 0;
  for (let idx = 0; idx < harmonics.length; idx++) {
    const h = harmonics[idx];
    iSqHalfSum += 0.5 * (h.iSin * h.iSin + h.iCos * h.iCos);
  }
  const iLrRms_A = Math.sqrt(Math.max(0, iSqHalfSum));

  let iLrPeak_A = iLrRms_A * Math.SQRT2;
  let vCrPeak_V = 0;
  if (options?.computePeak !== false) {
    iLrPeak_A = 0;
    for (let m = 0; m < HF_PEAK_SAMPLES; m++) {
      const tau = (m * Math.PI) / HF_PEAK_SAMPLES;
      const iVal = Math.abs(evalCurrent(harmonics, tau));
      const vVal = Math.abs(evalVCr(harmonics, tau));
      if (iVal > iLrPeak_A) iLrPeak_A = iVal;
      if (vVal > vCrPeak_V) vCrPeak_V = vVal;
    }
  }

  const lm_H = params.lm_uH * 1e-6;
  const { iLmPeak_A, iPriRmsSq } = calcPrimaryRmsSq(
    params.turnsRatio_n,
    iSqHalfSum,
    harmonics,
    params.vDc_V,
    omegaS,
    lm_H,
    alphaPriRad,
  );
  const iPriRms_A = Math.sqrt(Math.max(0, iPriRmsSq));

  const iPriLeadTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, alphaPriRad / 2) - iLmPeak_A;
  const iPriLagTurnOn_A = params.turnsRatio_n * evalCurrent(harmonics, -alphaPriRad / 2) - iLmPeak_A;
  const iSecLeadTurnOn_A = evalCurrent(harmonics, phiSol.phiRad + alphaSecRad / 2);
  const iSecLagTurnOn_A = evalCurrent(harmonics, phiSol.phiRad - alphaSecRad / 2);

  const tDead_s = Math.max(0, params.tDead_ns * 1e-9);
  const tDeadZvs_s = Math.max(tDead_s, 1e-12);
  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const tjPriEval = options?.tjPri_C ?? params.tRef_C;
  const tjSecEval = options?.tjSec_C ?? params.tRef_C;
  const rdsPri_Ohm =
    (calcRdsOnAtTj_mOhm(params.rdsOnPri_mOhm, params.alphaPri_pctPerC, tjPriEval).rdsHot_mOhm *
      1e-3) /
    nParPri;
  const rdsSec_Ohm =
    (calcRdsOnAtTj_mOhm(params.rdsOnSec_mOhm, params.alphaSec_pctPerC, tjSecEval).rdsHot_mOhm *
      1e-3) /
    nParSec;
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  const tSwPri_s = Math.max(0, params.tSwPri_ns * 1e-9);
  const tSwSec_s = Math.max(0, params.tSwSec_ns * 1e-9);
  const vfSec_V = Math.max(0, params.vfSec_V);
  const magCore_W = Math.max(0, params.magCoreLoss_W);

  const priThresh = Math.max(0.05, (2 * cossPri_F * params.vDc_V) / tDeadZvs_s);
  const secThresh = Math.max(0.05, (2 * cossSec_F * vGrid_V) / tDeadZvs_s);

  const priLeadZvs = iPriLeadTurnOn_A <= -priThresh;
  const priLagZvs = iPriLagTurnOn_A <= -priThresh;
  const secLeadZvs = iSecLeadTurnOn_A >= secThresh;
  const secLagZvs = iSecLagTurnOn_A >= secThresh;
  const zvsPri = priLeadZvs && priLagZvs;
  const zvsSec = secLeadZvs && secLagZvs;

  const priCond = 2 * iPriRmsSq * rdsPri_Ohm;
  const secCond = 4 * iSqHalfSum * rdsSec_Ohm;
  const tankEsr = iSqHalfSum * rTank_Ohm;
  const lossCond_W = priCond + secCond + tankEsr;

  const absIPriLead = Math.abs(iPriLeadTurnOn_A);
  const absIPriLag = Math.abs(iPriLagTurnOn_A);
  const pPriTurnOff =
    2 * (1 / 6) * params.vDc_V * (absIPriLead + absIPriLag) * tSwPri_s * fSw_Hz;
  const pPriHardOnLead = priLeadZvs
    ? 0
    : 2 *
      (0.5 * params.vDc_V * absIPriLead * tSwPri_s +
        0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
      fSw_Hz;
  const pPriHardOnLag = priLagZvs
    ? 0
    : 2 *
      (0.5 * params.vDc_V * absIPriLag * tSwPri_s +
        0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
      fSw_Hz;

  const absISecLead = Math.abs(iSecLeadTurnOn_A);
  const absISecLag = Math.abs(iSecLagTurnOn_A);
  const pSecDt = 2 * vfSec_V * (absISecLead + absISecLag) * tDead_s * fSw_Hz;
  const pSecTurnOff =
    2 * (1 / 6) * vGrid_V * (absISecLead + absISecLag) * tSwSec_s * fSw_Hz;
  const pSecHardOnLead = secLeadZvs
    ? 0
    : 2 *
      (0.5 * vGrid_V * absISecLead * tSwSec_s +
        0.5 * cossSec_F * vGrid_V * vGrid_V) *
      fSw_Hz;
  const pSecHardOnLag = secLagZvs
    ? 0
    : 2 *
      (0.5 * vGrid_V * absISecLag * tSwSec_s +
        0.5 * cossSec_F * vGrid_V * vGrid_V) *
      fSw_Hz;

  const priGate_W =
    4 * nParPri * Math.max(0, params.qgPri_nC * 1e-9) * Math.max(0, params.vgsPri_V) * fSw_Hz;
  const secGate_W =
    8 * nParSec * Math.max(0, params.qgSec_nC * 1e-9) * Math.max(0, params.vgsSec_V) * fSw_Hz;

  const priSwitching_W = pPriTurnOff + pPriHardOnLead + pPriHardOnLag;
  const secSwitching_W = pSecTurnOff + pSecHardOnLead + pSecHardOnLag;
  const lossHard_W = pPriHardOnLead + pPriHardOnLag + pSecHardOnLead + pSecHardOnLag;
  const lossSw_W = priSwitching_W + secSwitching_W + pSecDt + priGate_W + secGate_W;
  const lossTotal_W = lossCond_W + lossSw_W + magCore_W;
  const absInstP = Math.abs(phiSol.pActual_W);
  const instEfficiency_pct =
    absInstP > 1e-3 ? (absInstP / (absInstP + lossTotal_W)) * 100 : 0;

  return {
    thetaDeg: clampedTheta,
    vGrid_V,
    pRef_W,
    pActual_W: phiSol.pActual_W,
    fSw_kHz: safeFSw_kHz,
    alphaPri_deg: clampedAlphaPri,
    alphaSec_deg: clampedAlphaSec,
    phiDeg: phiSol.phiDeg,
    sinPhiRaw: phiSol.sinPhiRaw,
    powerLimited: phiSol.powerLimited,
    isInductiveRegion: safeFSw_kHz > fRes_kHz,
    iLrRms_A,
    iPriRms_A,
    iLrPeak_A,
    vCrPeak_V,
    zvsPri,
    zvsSec,
    priLeadZvs,
    priLagZvs,
    secLeadZvs,
    secLagZvs,
    priSwitching_W,
    secSwitching_W,
    secDeadTime_W: pSecDt,
    lossCond_W,
    lossSw_W,
    lossHard_W,
    lossCore_W: magCore_W,
    lossTotal_W,
    instEfficiency_pct,
  };
}

export function normalizeCycloconverterParams(
  rawParams: Partial<CycloconverterDabParams>,
): CycloconverterDabParams {
  return normalizeParams(rawParams);
}

export function resolveCycloconverterBounds(
  fRes_kHz: number,
  bounds?: EfficiencyOptimizationBounds,
) {
  return resolveOptimizationBounds(fRes_kHz, bounds);
}

export function optimizeSinglePhasePointLegacy(
  params: CycloconverterDabParams,
  sinTheta: number,
  sinThetaMaxInBlock: number,
  fRes_kHz: number,
  bounds?: EfficiencyOptimizationBounds,
): { fSw_kHz: number; alphaPri_deg: number; alphaSec_deg: number } {
  const resolved = resolveOptimizationBounds(fRes_kHz, bounds);
  return optimizeSinglePhasePoint(params, sinTheta, sinThetaMaxInBlock, fRes_kHz, resolved);
}

/**
 * Main pure calculation entry point for Cycloconverter-DAB.
 */
export function calculateCycloconverterDab(
  rawParams: Partial<CycloconverterDabParams>,
  bounds?: EfficiencyOptimizationBounds,
  externalSchedule?: ExternalControlSchedule | null,
): CycloconverterResult {
  const params = normalizeParams(rawParams);

  const warnings: string[] = [];

  // Input validation
  if (params.vDc_V <= 0 || params.vGridRms_V <= 0) {
    return createInvalidResult('直流侧电压 V_dc 与电网电压有效值 V_g,rms 必须大于 0。');
  }
  if (
    params.fSw_kHz <= 0 ||
    params.lm_uH <= 0 ||
    params.lr_uH <= 0 ||
    params.cr_nF <= 0 ||
    params.turnsRatio_n <= 0
  ) {
    return createInvalidResult('开关频率 f_s、变压器变比 n、原边励磁电感 L_m、谐振电感 L_r 与谐振电容 C_r 必须大于 0。');
  }

  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);

  const fRes_Hz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F));
  const fRes_kHz = fRes_Hz / 1e3;
  const zChar_Ohm = Math.sqrt(lr_H / cr_F);

  const isDynamicTracking = Boolean(params.autoTrackEfficiency) || Boolean(externalSchedule);
  const trackingSchedule =
    !externalSchedule && params.autoTrackEfficiency
      ? buildDynamicTrackingSchedule(params, bounds, fRes_kHz)
      : null;

  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V; // Signed (+ inverter, - rectifier)
  const iGridRms_A = Math.abs(params.pRated_W) / params.vGridRms_V;

  // Nominal/peak-phase frequency & reactance for summary reporting
  const refBlock = externalSchedule
    ? externalSchedule.lookupAtTheta(90)
    : trackingSchedule
      ? trackingSchedule.lookupAtTheta(90)
      : null;
  const refFSw_kHz = refBlock ? refBlock.fSw_kHz : params.fSw_kHz;
  const refAlphaPri_deg = refBlock ? refBlock.alphaPri_deg : params.alphaPri_deg;
  const refAlphaSec_deg = refBlock ? refBlock.alphaSec_deg : params.alphaSec_deg;
  const refOmegaS = 2 * Math.PI * refFSw_kHz * 1e3;
  const refXr_Ohm = refOmegaS * lr_H - 1 / (refOmegaS * cr_F);
  const refAlphaPriRad = (refAlphaPri_deg * Math.PI) / 180;
  const refAlphaSecRad = (refAlphaSec_deg * Math.PI) / 180;
  const refInnerGain = Math.max(1e-4, Math.cos(refAlphaPriRad / 2) * Math.cos(refAlphaSecRad / 2));
  const absRefXr = Math.max(Math.abs(refXr_Ohm), 1e-6);
  const maxIGridPeak_A =
    (8 * params.turnsRatio_n * params.vDc_V * refInnerGain) / (Math.PI * Math.PI * absRefXr);
  const maxPowerCapability_W = 0.5 * vGridPeak_V * maxIGridPeak_A;

  const slices: LineCycleSlice[] = [];
  let sumILrRmsSq = 0;
  let sumILmRmsSq = 0;
  let sumIPriRmsSq = 0;
  let maxILrPeak = 0;
  let maxILmPeak = 0;
  let maxIPriPeak = 0;
  let maxVCrPeak = 0;
  let maxPhiDeg = 0;
  let sumPActual = 0;
  let sumIGridActualSq = 0;
  let sumIGridFundSin = 0;
  let priZvsCount = 0;
  let secZvsCount = 0;
  let fullZvsCount = 0;

  let fSwMinTracked_kHz = Infinity;
  let fSwMaxTracked_kHz = -Infinity;
  let sumFSwTracked_kHz = 0;
  let alphaPriMinTracked_deg = Infinity;
  let alphaPriMaxTracked_deg = -Infinity;
  let alphaSecMinTracked_deg = Infinity;
  let alphaSecMaxTracked_deg = -Infinity;
  let allSlicesInductive = true;

  // Loss accumulators across N slices (accounting for parallel MOSFET counts)
  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  const tSwPri_s = Math.max(0, params.tSwPri_ns * 1e-9);
  const tSwSec_s = Math.max(0, params.tSwSec_ns * 1e-9);
  const tDead_s = Math.max(0, params.tDead_ns * 1e-9);
  const vfSec_V = Math.max(0, params.vfSec_V);
  const magCore_W = Math.max(0, params.magCoreLoss_W);
  const priGatePerHz =
    4 * nParPri * Math.max(0, params.qgPri_nC * 1e-9) * Math.max(0, params.vgsPri_V);
  const secGatePerHz =
    8 * nParSec * Math.max(0, params.qgSec_nC * 1e-9) * Math.max(0, params.vgsSec_V);
  const sliceNonCondLoss_W = new Array<number>(LINE_CYCLE_SLICES);

  let sumPriTurnOffLoss_W = 0;
  let sumPriHardOnLoss_W = 0;
  let sumPriGateLoss_W = 0;
  let sumSecDtLoss_W = 0;
  let sumSecTurnOffLoss_W = 0;
  let sumSecHardOnLoss_W = 0;
  let sumSecGateLoss_W = 0;

  let blockPtr = 0;
  const blocks = trackingSchedule?.blocks;

  for (let i = 0; i < LINE_CYCLE_SLICES; i++) {
    const thetaDeg = ((i + 0.5) * 180) / LINE_CYCLE_SLICES;

    let sliceFSw_kHz = params.fSw_kHz;
    let sliceAlphaPri_deg = params.alphaPri_deg;
    let sliceAlphaSec_deg = params.alphaSec_deg;
    let sliceBlockIndex = 0;

    if (externalSchedule) {
      const ext = externalSchedule.lookupAtTheta(thetaDeg);
      sliceFSw_kHz = ext.fSw_kHz;
      sliceAlphaPri_deg = ext.alphaPri_deg;
      sliceAlphaSec_deg = ext.alphaSec_deg;
      sliceBlockIndex = ext.blockIndex ?? i;
    } else if (blocks && blocks.length > 0) {
      while (blockPtr < blocks.length - 1 && blocks[blockPtr].endDeg < thetaDeg) {
        blockPtr++;
      }
      const blk = blocks[blockPtr];
      sliceFSw_kHz = blk.fSw_kHz;
      sliceAlphaPri_deg = blk.alphaPri_deg;
      sliceAlphaSec_deg = blk.alphaSec_deg;
      sliceBlockIndex = blk.blockIndex;
    }

    if (sliceFSw_kHz <= fRes_kHz) allSlicesInductive = false;
    if (sliceFSw_kHz < fSwMinTracked_kHz) fSwMinTracked_kHz = sliceFSw_kHz;
    if (sliceFSw_kHz > fSwMaxTracked_kHz) fSwMaxTracked_kHz = sliceFSw_kHz;
    sumFSwTracked_kHz += sliceFSw_kHz;
    if (sliceAlphaPri_deg < alphaPriMinTracked_deg) alphaPriMinTracked_deg = sliceAlphaPri_deg;
    if (sliceAlphaPri_deg > alphaPriMaxTracked_deg) alphaPriMaxTracked_deg = sliceAlphaPri_deg;
    if (sliceAlphaSec_deg < alphaSecMinTracked_deg) alphaSecMinTracked_deg = sliceAlphaSec_deg;
    if (sliceAlphaSec_deg > alphaSecMaxTracked_deg) alphaSecMaxTracked_deg = sliceAlphaSec_deg;

    const sliceFSw_Hz = sliceFSw_kHz * 1e3;
    const sliceOmegaS = 2 * Math.PI * sliceFSw_Hz;
    const sliceXr_Ohm = sliceOmegaS * lr_H - 1 / (sliceOmegaS * cr_F);

    const { slice } = evaluateSingleSlice(
      params,
      thetaDeg,
      i,
      sliceFSw_kHz,
      sliceAlphaPri_deg,
      sliceAlphaSec_deg,
      sliceBlockIndex,
      sliceOmegaS,
      lr_H,
      cr_F,
      rTank_Ohm,
      sliceXr_Ohm,
      vGridPeak_V,
      iGridPeak_A,
    );

    const iLrSq = slice.iLrRms_A * slice.iLrRms_A;
    const iLmSq = slice.iLmRms_A * slice.iLmRms_A;
    const iPriSq = slice.iPriRms_A * slice.iPriRms_A;
    sumILrRmsSq += iLrSq;
    sumILmRmsSq += iLmSq;
    sumIPriRmsSq += iPriSq;
    if (slice.iLrPeak_A > maxILrPeak) maxILrPeak = slice.iLrPeak_A;
    if (slice.iLmPeak_A > maxILmPeak) maxILmPeak = slice.iLmPeak_A;
    if (slice.iPriPeak_A > maxIPriPeak) maxIPriPeak = slice.iPriPeak_A;
    if (slice.vCrPeak_V > maxVCrPeak) maxVCrPeak = slice.vCrPeak_V;
    if (Math.abs(slice.phiDeg) > maxPhiDeg) maxPhiDeg = Math.abs(slice.phiDeg);
    sumPActual += slice.pActual_W;
    sumIGridActualSq += slice.iGridActual_A * slice.iGridActual_A;
    sumIGridFundSin += slice.iGridActual_A * Math.sin(slice.thetaRad);

    if (slice.priZvs) priZvsCount++;
    if (slice.secZvs) secZvsCount++;
    if (slice.priZvs && slice.secZvs) fullZvsCount++;

    // Primary switching & gate loss at this slice
    const absIPriLead = Math.abs(slice.iPriLeadTurnOn_A);
    const absIPriLag = Math.abs(slice.iPriLagTurnOn_A);
    const pPriTurnOff =
      2 * (1 / 6) * params.vDc_V * (absIPriLead + absIPriLag) * tSwPri_s * sliceFSw_Hz;
    const pPriHardOnLead = slice.priLeadZvs
      ? 0
      : 2 *
        (0.5 * params.vDc_V * absIPriLead * tSwPri_s +
          0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
        sliceFSw_Hz;
    const pPriHardOnLag = slice.priLagZvs
      ? 0
      : 2 *
        (0.5 * params.vDc_V * absIPriLag * tSwPri_s +
          0.5 * cossPri_F * params.vDc_V * params.vDc_V) *
        sliceFSw_Hz;
    const pPriGate = priGatePerHz * sliceFSw_Hz;
    sumPriTurnOffLoss_W += pPriTurnOff;
    sumPriHardOnLoss_W += pPriHardOnLead + pPriHardOnLag;
    sumPriGateLoss_W += pPriGate;

    // Secondary dead-time / commutation body-diode loss, switching loss & gate loss
    const absISecLead = Math.abs(slice.iSecLeadTurnOn_A);
    const absISecLag = Math.abs(slice.iSecLagTurnOn_A);
    const pSecDt = 2 * vfSec_V * (absISecLead + absISecLag) * tDead_s * sliceFSw_Hz;
    const pSecTurnOff =
      2 * (1 / 6) * slice.vGrid_V * (absISecLead + absISecLag) * tSwSec_s * sliceFSw_Hz;
    const pSecHardOnLead = slice.secLeadZvs
      ? 0
      : 2 *
        (0.5 * slice.vGrid_V * absISecLead * tSwSec_s +
          0.5 * cossSec_F * slice.vGrid_V * slice.vGrid_V) *
        sliceFSw_Hz;
    const pSecHardOnLag = slice.secLagZvs
      ? 0
      : 2 *
        (0.5 * slice.vGrid_V * absISecLag * tSwSec_s +
          0.5 * cossSec_F * slice.vGrid_V * slice.vGrid_V) *
        sliceFSw_Hz;
    const pSecGate = secGatePerHz * sliceFSw_Hz;
    sumSecDtLoss_W += pSecDt;
    sumSecTurnOffLoss_W += pSecTurnOff;
    sumSecHardOnLoss_W += pSecHardOnLead + pSecHardOnLag;
    sumSecGateLoss_W += pSecGate;

    // Record non-MOSFET-conduction loss at this slice; MOSFET conduction will be added
    // after electro-thermal convergence of steady-state junction temperatures (T_j,p, T_j,s)
    const instTankEsr = iLrSq * rTank_Ohm;
    sliceNonCondLoss_W[i] =
      pPriTurnOff +
      pPriHardOnLead +
      pPriHardOnLag +
      pPriGate +
      pSecDt +
      pSecTurnOff +
      pSecHardOnLead +
      pSecHardOnLag +
      pSecGate +
      instTankEsr +
      magCore_W;

    slices.push(slice);
  }

  const fSwAvgTracked_kHz = sumFSwTracked_kHz / LINE_CYCLE_SLICES;
  const freqRatio = (isDynamicTracking ? fSwAvgTracked_kHz : params.fSw_kHz) / fRes_kHz;
  const isInductiveRegion = allSlicesInductive;

  if (!isInductiveRegion) {
    warnings.push(
      `非感性区告警：存在开关频率 f_s (${fSwMinTracked_kHz.toFixed(1)} kHz) ≤ 谐振频率 f_r (${fRes_kHz.toFixed(1)} kHz)，谐振腔呈容性/阻性，将导致 ZVS 失效与严重换流冲击！请提高 f_s 或增大 L_r / C_r。`,
    );
  } else if (fSwMinTracked_kHz / fRes_kHz < 1.05) {
    warnings.push(
      `近谐振点提示：f_s / f_r = ${(fSwMinTracked_kHz / fRes_kHz).toFixed(3)} 过于接近 1.0，谐振电流对参数公差高度敏感。`,
    );
  }

  const iLrRmsTotal_A = Math.sqrt(sumILrRmsSq / LINE_CYCLE_SLICES);
  const iLmRmsTotal_A = Math.sqrt(sumILmRmsSq / LINE_CYCLE_SLICES);
  const iPriRmsTotal_A = Math.sqrt(sumIPriRmsSq / LINE_CYCLE_SLICES);
  const iPriPeakMax_A = maxIPriPeak;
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

  // Time-averaged switching, dead-time & gate drive losses across the half line cycle
  const priGate_W = sumPriGateLoss_W / LINE_CYCLE_SLICES;
  const secGate_W = sumSecGateLoss_W / LINE_CYCLE_SLICES;
  const gateDriveTotal_W = priGate_W + secGate_W;

  const priTurnOff_W = sumPriTurnOffLoss_W / LINE_CYCLE_SLICES;
  const priHardOn_W = sumPriHardOnLoss_W / LINE_CYCLE_SLICES;
  const priSwitching_W = priTurnOff_W + priHardOn_W;

  const secDeadTime_W = sumSecDtLoss_W / LINE_CYCLE_SLICES;
  const secTurnOff_W = sumSecTurnOffLoss_W / LINE_CYCLE_SLICES;
  const secHardOn_W = sumSecHardOnLoss_W / LINE_CYCLE_SLICES;
  const secSwitching_W = secTurnOff_W + secHardOn_W;

  // Electro-thermal coupling: solve steady-state (T_j,p, T_j,s) & hot R_ds(on)(T_j)
  const thermalOut = solveCycloconverterThermal(params, {
    iPriRmsTotal_A,
    iLrRmsTotal_A,
    priSwitching_W,
    secSwitching_W,
    secDeadTime_W,
  });
  const {
    thermal,
    priConduction_W,
    secConduction_W,
    rdsPriHotEff_Ohm,
    rdsSecHotEff_Ohm,
  } = thermalOut;

  // Finalize per-slice instantaneous losses & efficiencies at converged steady-state junction temperatures
  for (let i = 0; i < LINE_CYCLE_SLICES; i++) {
    const sl = slices[i];
    const iPriSq = sl.iPriRms_A * sl.iPriRms_A;
    const iLrSq = sl.iLrRms_A * sl.iLrRms_A;
    const instLoss_W =
      sliceNonCondLoss_W[i] +
      2 * iPriSq * rdsPriHotEff_Ohm +
      4 * iLrSq * rdsSecHotEff_Ohm;
    const absInstP = Math.abs(sl.pActual_W);
    sl.instLoss_W = instLoss_W;
    sl.instEfficiency_pct =
      absInstP > 1e-3 ? (absInstP / (absInstP + instLoss_W)) * 100 : 0;
  }

  const priTotal_W = priConduction_W + priSwitching_W + priGate_W;
  const secTotal_W = secConduction_W + secDeadTime_W + secSwitching_W + secGate_W;

  // Tank & magnetics losses
  const tankEsr_W = iLrRmsTotal_A * iLrRmsTotal_A * rTank_Ohm;
  const magTankTotal_W = tankEsr_W + magCore_W;

  // Power/energy-weighted overall efficiency across the full half line cycle
  const totalLoss_W = priTotal_W + secTotal_W + magTankTotal_W;
  const absPActual = Math.abs(pAvgDelivered_W);
  const efficiency_pct = absPActual > 1e-3 ? (absPActual / (absPActual + totalLoss_W)) * 100 : 0;

  // Thermal warnings (matching synchronous half-bridge AlertBanner thresholds)
  if (thermal.overTempRunaway175) {
    warnings.push(
      `严重过温 / 热失控告警：${thermal.hottestBridgeLabel} 结温已达 ${thermal.maxTj_C.toFixed(1)}°C（> 175°C），存在正反馈热失控风险！请降低热阻、切换散热器模型、增加并联管数或降低功率。`,
    );
  } else if (thermal.overTempCritical150) {
    warnings.push(
      `结温超限告警：${thermal.hottestBridgeLabel} 结温已达 ${thermal.maxTj_C.toFixed(1)}°C（> 150°C 安全红线），建议加强散热、增加并联管数或优化器件选型。`,
    );
  } else if (thermal.overTempWarning125) {
    warnings.push(
      `高温降额警戒：${thermal.hottestBridgeLabel} 结温已达 ${thermal.maxTj_C.toFixed(1)}°C（> 125°C），已进入高温降额区间，请注意散热与环境温度裕量。`,
    );
  }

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
    isDynamicTracking,
    trackUpdateCycles: params.trackUpdateCycles,
    trackUpdateCount: externalSchedule
      ? (externalSchedule.updateCount ?? LINE_CYCLE_SLICES)
      : blocks
        ? blocks.length
        : 1,
    fSwMinTracked_kHz,
    fSwMaxTracked_kHz,
    fSwAvgTracked_kHz,
    alphaPriMinTracked_deg,
    alphaPriMaxTracked_deg,
    alphaSecMinTracked_deg,
    alphaSecMaxTracked_deg,
    operatingMode,
    operatingModeLabel,
    fRes_kHz,
    freqRatio,
    xr_Ohm: refXr_Ohm,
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
      iLmRmsTotal_A,
      iLmPeakMax_A: maxILmPeak,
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
    thermal,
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
  bounds?: EfficiencyOptimizationBounds,
  externalSchedule?: ExternalControlSchedule | null,
): HighFreqWaveformResult {
  const params = normalizeParams(rawParams);
  const clampedTheta = Math.max(0.5, Math.min(179.5, thetaDeg));

  const lr_H = Math.max(1e-9, params.lr_uH * 1e-6);
  const cr_F = Math.max(1e-12, params.cr_nF * 1e-9);
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const fRes_kHz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F)) / 1e3;

  let activeFSw_kHz = params.fSw_kHz;
  let activeAlphaPri_deg = params.alphaPri_deg;
  let activeAlphaSec_deg = params.alphaSec_deg;
  let activeBlockIndex = 0;

  if (externalSchedule) {
    const ext = externalSchedule.lookupAtTheta(clampedTheta);
    activeFSw_kHz = ext.fSw_kHz;
    activeAlphaPri_deg = ext.alphaPri_deg;
    activeAlphaSec_deg = ext.alphaSec_deg;
    activeBlockIndex = ext.blockIndex ?? 0;
  } else if (params.autoTrackEfficiency) {
    const schedule = buildDynamicTrackingSchedule(params, bounds, fRes_kHz);
    const blk = schedule.lookupAtTheta(clampedTheta);
    activeFSw_kHz = blk.fSw_kHz;
    activeAlphaPri_deg = blk.alphaPri_deg;
    activeAlphaSec_deg = blk.alphaSec_deg;
    activeBlockIndex = blk.blockIndex;
  }

  const fSw_Hz = Math.max(1e-3, activeFSw_kHz) * 1e3;
  const period_us = 1e6 / fSw_Hz;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);

  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / Math.max(1e-3, vGridPeak_V);
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;

  const { slice, harmonics } = evaluateSingleSlice(
    params,
    clampedTheta,
    0,
    activeFSw_kHz,
    activeAlphaPri_deg,
    activeAlphaSec_deg,
    activeBlockIndex,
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
  const iPri_A: number[] = [];
  const iLm_A: number[] = [];
  const vCr_V: number[] = [];

  const lm_H = params.lm_uH * 1e-6;
  const alphaPriRad = (activeAlphaPri_deg * Math.PI) / 180;
  const alphaPriHalf = alphaPriRad / 2;
  const alphaSecHalf = ((activeAlphaSec_deg * Math.PI) / 180) / 2;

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

    const iLrVal = evalCurrent(harmonics, tau);
    const iLmVal = evalMagnetizingCurrent(tau, params.vDc_V, omegaS, lm_H, alphaPriRad);
    const iPriVal = params.turnsRatio_n * iLrVal + iLmVal;

    time_us.push(Number(t_us.toFixed(3)));
    vpRef_V.push(Number(vp.toFixed(2)));
    vs_V.push(Number(vs.toFixed(2)));
    iLr_A.push(Number(iLrVal.toFixed(3)));
    iPri_A.push(Number(iPriVal.toFixed(3)));
    iLm_A.push(Number(iLmVal.toFixed(3)));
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
    fSw_kHz: activeFSw_kHz,
    alphaPri_deg: activeAlphaPri_deg,
    alphaSec_deg: activeAlphaSec_deg,
    period_us,
    tPriTurnOn_us,
    tSecTurnOn_us,
    priZvs: slice.priZvs,
    secZvs: slice.secZvs,
    powerLimited: slice.powerLimited,
    iLrRms_A: slice.iLrRms_A,
    iLrPeak_A: slice.iLrPeak_A,
    iPriRms_A: slice.iPriRms_A,
    iPriPeak_A: slice.iPriPeak_A,
    iLmRms_A: slice.iLmRms_A,
    iLmPeak_A: slice.iLmPeak_A,
    vCrPeak_V: slice.vCrPeak_V,
    iPriTurnOn_A: slice.iPriTurnOn_A,
    iSecTurnOn_A: slice.iSecTurnOn_A,
    harmonicStats,
    time_us,
    vpRef_V,
    vs_V,
    iLr_A,
    iPri_A,
    iLm_A,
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
  bounds?: EfficiencyOptimizationBounds,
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
    const res = calculateCycloconverterDab({ ...base, pRated_W: pTest }, bounds);
    if (!res.valid) continue;
    out.push({
      loadPct: Number(loadPct.toFixed(1)),
      pRated_W: Number(pTest.toFixed(1)),
      pActual_W: Number(res.pAvgDelivered_W.toFixed(1)),
      efficiency_pct: Number(res.losses.efficiency_pct.toFixed(2)),
      totalLoss_W: Number(res.losses.totalLoss_W.toFixed(2)),
      maxTj_C: Number(res.thermal.maxTj_C.toFixed(1)),
      tjPri_C: Number(res.thermal.tjPri_C.toFixed(1)),
      tjSec_C: Number(res.thermal.tjSec_C.toFixed(1)),
      priZvsCoverage_pct: Number(res.priZvsCoverage_pct.toFixed(1)),
      secZvsCoverage_pct: Number(res.secZvsCoverage_pct.toFixed(1)),
      fullZvsCoverage_pct: Number(res.fullZvsCoverage_pct.toFixed(1)),
      powerLimited: res.hasPowerLimitViolation,
    });
  }
  return out;
}

export interface EfficiencyOptimizationBounds {
  fSwMin_kHz?: number;
  fSwMax_kHz?: number;
  alphaPriMin_deg?: number;
  alphaPriMax_deg?: number;
  alphaSecMin_deg?: number;
  alphaSecMax_deg?: number;
}

export interface EfficiencyOptimizationResult {
  valid: boolean;
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
  efficiency_pct: number;
  totalLoss_W: number;
  pAvgDelivered_W: number;
  hasPowerLimitViolation: boolean;
  isInductiveRegion: boolean;
  priZvsCoverage_pct: number;
  secZvsCoverage_pct: number;
  fullZvsCoverage_pct: number;
}

interface FastEvalMetrics {
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
  isInductiveRegion: boolean;
  hasPowerLimitViolation: boolean;
  pAvgDelivered_W: number;
  totalLoss_W: number;
  efficiency_pct: number;
}

function evaluateLossFast(
  params: CycloconverterDabParams,
  fSw_kHz: number,
  alphaPri_deg: number,
  alphaSec_deg: number,
  fRes_kHz: number,
  sinThetas: number[],
  thermalContext?: { tjPri_C: number; tjSec_C: number },
): FastEvalMetrics {
  const fSw_Hz = fSw_kHz * 1e3;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const lm_H = params.lm_uH * 1e-6;
  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);
  const isInductiveRegion = fSw_kHz > fRes_kHz;

  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V;
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;

  const alphaPriRad = (alphaPri_deg * Math.PI) / 180;
  const alphaSecRad = (alphaSec_deg * Math.PI) / 180;
  const halfAlphaPri = alphaPriRad / 2;
  const halfAlphaSec = alphaSecRad / 2;
  const innerGain = Math.max(1e-4, Math.cos(halfAlphaPri) * Math.cos(halfAlphaSec));
  const sinPhiCoeff =
    vPriRef_V > 0 ? (Math.PI * Math.PI * xr_Ohm * iGridPeak_A) / (8 * vPriRef_V * innerGain) : 0;
  const iGridActualScale =
    Math.abs(xr_Ohm) > 1e-6 ? (8 * vPriRef_V * innerGain) / (Math.PI * Math.PI * xr_Ohm) : 0;

  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  const tSwPri_s = Math.max(0, params.tSwPri_ns * 1e-9);
  const tSwSec_s = Math.max(0, params.tSwSec_ns * 1e-9);
  const tDead_s = Math.max(params.tDead_ns * 1e-9, 1e-12);
  const tDeadLoss_s = Math.max(0, params.tDead_ns * 1e-9);
  const vfSec_V = Math.max(0, params.vfSec_V);

  const priThresh = Math.max(0.05, (2 * cossPri_F * params.vDc_V) / tDead_s);
  const cossSecScale = (2 * cossSec_F) / tDead_s;
  const priCossEnergy = 0.5 * cossPri_F * params.vDc_V * params.vDc_V;

  // Precompute harmonic constants independent of theta
  const kList = ODD_HARMONICS;
  const vpkArr = [0, 0, 0];
  const vskScaleArr = [0, 0, 0];
  const xkArr = [0, 0, 0];
  const denomArr = [0, 0, 0];
  const cosKHalfAlphaPri = [0, 0, 0];
  const sinKHalfAlphaPri = [0, 0, 0];
  const iLmCosArr = [0, 0, 0];

  const iLmPeak_A = calcMagnetizingPeak(params.vDc_V, omegaS, lm_H, alphaPriRad);
  const iLmRmsSq = iLmPeak_A > 0 ? calcMagnetizingRmsSq(iLmPeak_A, alphaPriRad) : 0;
  const iLmCosScale = iLmPeak_A > 0 ? (-4 * params.vDc_V) / (Math.PI * omegaS * lm_H) : 0;

  for (let idx = 0; idx < 3; idx++) {
    const k = kList[idx];
    const fourOverKPi = 4 / (k * Math.PI);
    vpkArr[idx] = fourOverKPi * vPriRef_V * Math.cos(k * halfAlphaPri);
    vskScaleArr[idx] = fourOverKPi * Math.cos(k * halfAlphaSec);
    const xk = k * omegaS * lr_H - 1 / (k * omegaS * cr_F);
    xkArr[idx] = xk;
    denomArr[idx] = Math.max(rTank_Ohm * rTank_Ohm + xk * xk, 1e-6);
    cosKHalfAlphaPri[idx] = Math.cos(k * halfAlphaPri);
    sinKHalfAlphaPri[idx] = Math.sin(k * halfAlphaPri);
    iLmCosArr[idx] = iLmPeak_A > 0 ? (iLmCosScale / (k * k)) * cosKHalfAlphaPri[idx] : 0;
  }

  let sumILrRmsSq = 0;
  let sumIPriRmsSq = 0;
  let sumPActual = 0;
  let sumPriSw_W = 0;
  let sumSecDtSw_W = 0;
  let hasPowerLimitViolation = false;

  const nSlices = sinThetas.length;
  for (let i = 0; i < nSlices; i++) {
    const sinTheta = sinThetas[i];
    const vGrid_V = vGridPeak_V * sinTheta;
    const sinPhiRaw = sinPhiCoeff * sinTheta;
    if (Math.abs(sinPhiRaw) > 1.0) hasPowerLimitViolation = true;
    const sinPhiClamped = Math.max(-1, Math.min(1, sinPhiRaw));
    const phiRad = Math.asin(sinPhiClamped);

    const iGridActual_A =
      Math.abs(xr_Ohm) > 1e-6 ? iGridActualScale * sinPhiClamped : iGridPeak_A * sinTheta;
    sumPActual += vGrid_V * iGridActual_A;

    let iSqHalfSum = 0;
    let iLmCrossSum = 0;
    let iPriLeadRaw = 0;
    let iPriLagRaw = 0;
    let iSecLead = 0;
    let iSecLag = 0;

    for (let idx = 0; idx < 3; idx++) {
      const k = kList[idx];
      const vpk = vpkArr[idx];
      const vsk = vskScaleArr[idx] * vGrid_V;
      const kPhi = k * phiRad;
      const cosKPhi = Math.cos(kPhi);
      const sinKPhi = Math.sin(kPhi);

      const ak = vpk - vsk * cosKPhi;
      const bk = vsk * sinKPhi;
      const xk = xkArr[idx];
      const invDenom = 1 / denomArr[idx];

      const iSin = (rTank_Ohm * ak + xk * bk) * invDenom;
      const iCos = (-xk * ak + rTank_Ohm * bk) * invDenom;

      iSqHalfSum += 0.5 * (iSin * iSin + iCos * iCos);
      iLmCrossSum += iCos * iLmCosArr[idx];

      // tau = +halfAlphaPri and -halfAlphaPri
      const sP = sinKHalfAlphaPri[idx];
      const cP = cosKHalfAlphaPri[idx];
      iPriLeadRaw += iSin * sP + iCos * cP;
      iPriLagRaw += -iSin * sP + iCos * cP;

      // tau = phi + halfAlphaSec and phi - halfAlphaSec
      const kSecLead = k * (phiRad + halfAlphaSec);
      const kSecLag = k * (phiRad - halfAlphaSec);
      iSecLead += iSin * Math.sin(kSecLead) + iCos * Math.cos(kSecLead);
      iSecLag += iSin * Math.sin(kSecLag) + iCos * Math.cos(kSecLag);
    }

    sumILrRmsSq += iSqHalfSum;
    sumIPriRmsSq += Math.max(
      0,
      params.turnsRatio_n * params.turnsRatio_n * iSqHalfSum +
        iLmRmsSq +
        params.turnsRatio_n * iLmCrossSum,
    );

    const iPriLead = params.turnsRatio_n * iPriLeadRaw - iLmPeak_A;
    const iPriLag = params.turnsRatio_n * iPriLagRaw - iLmPeak_A;
    const priLeadZvs = iPriLead <= -priThresh;
    const priLagZvs = iPriLag <= -priThresh;

    const secThresh = Math.max(0.05, cossSecScale * vGrid_V);
    const secLeadZvs = iSecLead >= secThresh;
    const secLagZvs = iSecLag >= secThresh;

    const absIPriLead = Math.abs(iPriLead);
    const absIPriLag = Math.abs(iPriLag);
    let pPriSw = 2 * (1 / 6) * params.vDc_V * (absIPriLead + absIPriLag) * tSwPri_s * fSw_Hz;
    if (!priLeadZvs) {
      pPriSw += 2 * (0.5 * params.vDc_V * absIPriLead * tSwPri_s + priCossEnergy) * fSw_Hz;
    }
    if (!priLagZvs) {
      pPriSw += 2 * (0.5 * params.vDc_V * absIPriLag * tSwPri_s + priCossEnergy) * fSw_Hz;
    }
    sumPriSw_W += pPriSw;

    const absISecLead = Math.abs(iSecLead);
    const absISecLag = Math.abs(iSecLag);
    const secCossEnergy = 0.5 * cossSec_F * vGrid_V * vGrid_V;
    let pSecDtSw =
      2 * vfSec_V * (absISecLead + absISecLag) * tDeadLoss_s * fSw_Hz +
      2 * (1 / 6) * vGrid_V * (absISecLead + absISecLag) * tSwSec_s * fSw_Hz;
    if (!secLeadZvs) {
      pSecDtSw += 2 * (0.5 * vGrid_V * absISecLead * tSwSec_s + secCossEnergy) * fSw_Hz;
    }
    if (!secLagZvs) {
      pSecDtSw += 2 * (0.5 * vGrid_V * absISecLag * tSwSec_s + secCossEnergy) * fSw_Hz;
    }
    sumSecDtSw_W += pSecDtSw;
  }

  const iLrRmsSqMean = sumILrRmsSq / nSlices;
  const iPriRmsSqMean = sumIPriRmsSq / nSlices;
  const priSwMean_W = sumPriSw_W / nSlices;
  const secDtSwMean_W = sumSecDtSw_W / nSlices;

  const priGate_W =
    4 * nParPri * Math.max(0, params.qgPri_nC * 1e-9) * Math.max(0, params.vgsPri_V) * fSw_Hz;
  const secGate_W =
    8 * nParSec * Math.max(0, params.qgSec_nC * 1e-9) * Math.max(0, params.vgsSec_V) * fSw_Hz;

  let priConduction_W: number;
  let secConduction_W: number;
  if (nSlices > 1 && !thermalContext) {
    const thermalOut = solveCycloconverterThermal(params, {
      iPriRmsTotal_A: Math.sqrt(Math.max(0, iPriRmsSqMean)),
      iLrRmsTotal_A: Math.sqrt(Math.max(0, iLrRmsSqMean)),
      priSwitching_W: priSwMean_W,
      secSwitching_W: secDtSwMean_W,
      secDeadTime_W: 0,
    });
    priConduction_W = thermalOut.priConduction_W;
    secConduction_W = thermalOut.secConduction_W;
  } else {
    const tjPriEval = thermalContext?.tjPri_C ?? params.tRef_C;
    const tjSecEval = thermalContext?.tjSec_C ?? params.tRef_C;
    const rdsPri_Ohm =
      (calcRdsOnAtTj_mOhm(params.rdsOnPri_mOhm, params.alphaPri_pctPerC, tjPriEval).rdsHot_mOhm *
        1e-3) /
      nParPri;
    const rdsSec_Ohm =
      (calcRdsOnAtTj_mOhm(params.rdsOnSec_mOhm, params.alphaSec_pctPerC, tjSecEval).rdsHot_mOhm *
        1e-3) /
      nParSec;
    priConduction_W = 2 * iPriRmsSqMean * rdsPri_Ohm;
    secConduction_W = 4 * iLrRmsSqMean * rdsSec_Ohm;
  }

  const tankEsr_W = iLrRmsSqMean * rTank_Ohm;
  const magCore_W = Math.max(0, params.magCoreLoss_W);

  const totalLoss_W =
    priConduction_W +
    priSwMean_W +
    priGate_W +
    secConduction_W +
    secDtSwMean_W +
    secGate_W +
    tankEsr_W +
    magCore_W;

  const pAvgDelivered_W = sumPActual / nSlices;
  const absPActual = Math.abs(pAvgDelivered_W);
  const efficiency_pct = absPActual > 1e-3 ? (absPActual / (absPActual + totalLoss_W)) * 100 : 0;

  return {
    fSw_kHz,
    alphaPri_deg,
    alphaSec_deg,
    isInductiveRegion,
    hasPowerLimitViolation,
    pAvgDelivered_W,
    totalLoss_W,
    efficiency_pct,
  };
}

function isBetterEfficiencyCandidate(
  candidate: FastEvalMetrics,
  best: FastEvalMetrics,
  isIdle: boolean,
): boolean {
  if (candidate.isInductiveRegion !== best.isInductiveRegion) {
    return candidate.isInductiveRegion;
  }
  if (candidate.hasPowerLimitViolation !== best.hasPowerLimitViolation) {
    return !candidate.hasPowerLimitViolation;
  }
  if (candidate.hasPowerLimitViolation && best.hasPowerLimitViolation) {
    const pDiff = Math.abs(candidate.pAvgDelivered_W) - Math.abs(best.pAvgDelivered_W);
    if (Math.abs(pDiff) > 1.0) return pDiff > 0;
  }
  if (isIdle) {
    return candidate.totalLoss_W < best.totalLoss_W - 1e-6;
  }
  if (Math.abs(candidate.efficiency_pct - best.efficiency_pct) > 1e-6) {
    return candidate.efficiency_pct > best.efficiency_pct;
  }
  return candidate.totalLoss_W < best.totalLoss_W - 1e-6;
}

function makeQuarterSinThetas(count: number): number[] {
  const arr: number[] = [];
  for (let i = 0; i < count; i++) {
    arr.push(Math.sin(((i + 0.5) * (Math.PI / 2)) / count));
  }
  return arr;
}

const COARSE_SIN_THETAS = makeQuarterSinThetas(12);
const REFINE_SIN_THETAS = makeQuarterSinThetas(30);

/**
 * Automatically optimize switching frequency (f_s) and primary/secondary inner
 * phase-shift angles (alpha_p, alpha_s) to maximize operating efficiency while
 * staying in the inductive region (f_s > f_r) and avoiding power-limit clipping.
 */
export function optimizeCycloconverterEfficiency(
  rawParams: Partial<CycloconverterDabParams>,
  bounds: EfficiencyOptimizationBounds = {},
): EfficiencyOptimizationResult {
  const params = normalizeParams(rawParams);

  if (
    params.vDc_V <= 0 ||
    params.vGridRms_V <= 0 ||
    params.lr_uH <= 0 ||
    params.cr_nF <= 0 ||
    params.turnsRatio_n <= 0
  ) {
    return {
      valid: false,
      fSw_kHz: params.fSw_kHz,
      alphaPri_deg: params.alphaPri_deg,
      alphaSec_deg: params.alphaSec_deg,
      efficiency_pct: 0,
      totalLoss_W: 0,
      pAvgDelivered_W: 0,
      hasPowerLimitViolation: false,
      isInductiveRegion: false,
      priZvsCoverage_pct: 0,
      secZvsCoverage_pct: 0,
      fullZvsCoverage_pct: 0,
    };
  }

  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const fRes_kHz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F)) / 1e3;

  const rawFMin = Math.max(1, bounds.fSwMin_kHz ?? 20);
  const rawFMax = Math.max(rawFMin, bounds.fSwMax_kHz ?? 250);
  // Keep switching frequency in the inductive region (prefer >= 1.05 * f_r when within bounds)
  const minInductiveSafe = fRes_kHz * 1.05;
  const minInductiveTight = fRes_kHz * 1.01;
  let fLo = rawFMin;
  if (rawFMax >= minInductiveSafe) {
    fLo = Math.max(rawFMin, minInductiveSafe);
  } else if (rawFMax >= minInductiveTight) {
    fLo = Math.max(rawFMin, minInductiveTight);
  }
  const fHi = Math.max(fLo, rawFMax);

  const aPriLo = Math.max(0, Math.min(150, bounds.alphaPriMin_deg ?? 0));
  const aPriHi = Math.max(aPriLo, Math.min(150, bounds.alphaPriMax_deg ?? 150));
  const aSecLo = Math.max(0, Math.min(150, bounds.alphaSecMin_deg ?? 0));
  const aSecHi = Math.max(aSecLo, Math.min(150, bounds.alphaSecMax_deg ?? 150));

  const clampF = (v: number) => Math.min(fHi, Math.max(fLo, v));
  const clampAPri = (v: number) => Math.min(aPriHi, Math.max(aPriLo, v));
  const clampASec = (v: number) => Math.min(aSecHi, Math.max(aSecLo, v));
  const snapF = (v: number) => clampF(Math.round(v * 2) / 2);
  const snapA = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

  const isIdle = Math.abs(params.pRated_W) < 1e-3;

  // Stage 1: Coarse global 3D grid search (handles ZVS step discontinuities)
  const fSamples: number[] = [];
  const fCount = 16;
  for (let i = 0; i < fCount; i++) {
    const t = i / (fCount - 1);
    // Denser near lower end (closer to f_r) where efficiency gradient is steepest
    const f = fLo + (fHi - fLo) * (0.45 * t + 0.55 * t * t);
    fSamples.push(f);
  }
  const curFClamped = clampF(params.fSw_kHz);
  if (!fSamples.some((x) => Math.abs(x - curFClamped) < 0.25)) {
    fSamples.push(curFClamped);
  }

  const makeAlphaGrid = (lo: number, hi: number, count: number, cur: number): number[] => {
    const vals: number[] = [];
    if (hi - lo < 1e-6) return [lo];
    for (let i = 0; i < count; i++) {
      vals.push(lo + ((hi - lo) * i) / (count - 1));
    }
    const c = Math.min(hi, Math.max(lo, cur));
    if (!vals.some((x) => Math.abs(x - c) < 1)) vals.push(c);
    return vals;
  };

  const aPriSamples = makeAlphaGrid(aPriLo, aPriHi, 9, params.alphaPri_deg);
  const aSecSamples = makeAlphaGrid(aSecLo, aSecHi, 7, params.alphaSec_deg);

  const topSeeds: FastEvalMetrics[] = [];
  const pushSeed = (m: FastEvalMetrics) => {
    if (topSeeds.length < 3) {
      topSeeds.push(m);
      topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
      return;
    }
    if (!isBetterEfficiencyCandidate(m, topSeeds[topSeeds.length - 1], isIdle)) return;
    // Avoid duplicate seeds in the exact same neighborhood
    const nearIdx = topSeeds.findIndex(
      (s) =>
        Math.abs(s.fSw_kHz - m.fSw_kHz) < 6 &&
        Math.abs(s.alphaPri_deg - m.alphaPri_deg) < 15 &&
        Math.abs(s.alphaSec_deg - m.alphaSec_deg) < 15,
    );
    if (nearIdx >= 0) {
      if (isBetterEfficiencyCandidate(m, topSeeds[nearIdx], isIdle)) {
        topSeeds[nearIdx] = m;
        topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
      }
      return;
    }
    topSeeds[topSeeds.length - 1] = m;
    topSeeds.sort((a, b) => (isBetterEfficiencyCandidate(a, b, isIdle) ? -1 : 1));
  };

  for (const f of fSamples) {
    for (const ap of aPriSamples) {
      for (const as of aSecSamples) {
        const m = evaluateLossFast(params, f, ap, as, fRes_kHz, COARSE_SIN_THETAS);
        pushSeed(m);
      }
    }
  }

  // Stage 2: Coordinate pattern search refinement from top seeds
  const stepSchedule: Array<[number, number, number]> = [
    [8, 12, 12],
    [3, 5, 5],
    [1, 2, 2],
    [0.5, 1, 1],
  ];

  let bestRefined: FastEvalMetrics | null = null;
  for (const seed of topSeeds) {
    let cur = evaluateLossFast(
      params,
      seed.fSw_kHz,
      seed.alphaPri_deg,
      seed.alphaSec_deg,
      fRes_kHz,
      REFINE_SIN_THETAS,
    );

    for (const [df, dap, das] of stepSchedule) {
      let improved = true;
      let iter = 0;
      while (improved && iter < 8) {
        improved = false;
        iter++;
        const neighbors: Array<[number, number, number]> = [
          [clampF(cur.fSw_kHz + df), cur.alphaPri_deg, cur.alphaSec_deg],
          [clampF(cur.fSw_kHz - df), cur.alphaPri_deg, cur.alphaSec_deg],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg + dap), cur.alphaSec_deg],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg - dap), cur.alphaSec_deg],
          [cur.fSw_kHz, cur.alphaPri_deg, clampASec(cur.alphaSec_deg + das)],
          [cur.fSw_kHz, cur.alphaPri_deg, clampASec(cur.alphaSec_deg - das)],
          // Diagonal moves for coupled (f_s, alpha_p) & (alpha_p, alpha_s) ridges
          [clampF(cur.fSw_kHz + df), clampAPri(cur.alphaPri_deg - dap), cur.alphaSec_deg],
          [clampF(cur.fSw_kHz - df), clampAPri(cur.alphaPri_deg + dap), cur.alphaSec_deg],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg + dap), clampASec(cur.alphaSec_deg - das)],
          [cur.fSw_kHz, clampAPri(cur.alphaPri_deg - dap), clampASec(cur.alphaSec_deg + das)],
        ];

        for (const [nf, nap, nas] of neighbors) {
          if (
            Math.abs(nf - cur.fSw_kHz) < 1e-6 &&
            Math.abs(nap - cur.alphaPri_deg) < 1e-6 &&
            Math.abs(nas - cur.alphaSec_deg) < 1e-6
          ) {
            continue;
          }
          const cand = evaluateLossFast(params, nf, nap, nas, fRes_kHz, REFINE_SIN_THETAS);
          if (isBetterEfficiencyCandidate(cand, cur, isIdle)) {
            cur = cand;
            improved = true;
          }
        }
      }
    }

    if (!bestRefined || isBetterEfficiencyCandidate(cur, bestRefined, isIdle)) {
      bestRefined = cur;
    }
  }

  // Stage 3: Snap to UI resolution (0.5 kHz, 1 deg) and verify with exact full engine
  const finalF = snapF(bestRefined ? bestRefined.fSw_kHz : curFClamped);
  const finalAPri = snapA(bestRefined ? bestRefined.alphaPri_deg : params.alphaPri_deg, aPriLo, aPriHi);
  const finalASec = snapA(bestRefined ? bestRefined.alphaSec_deg : params.alphaSec_deg, aSecLo, aSecHi);

  const exactRes = calculateCycloconverterDab({
    ...params,
    autoTrackEfficiency: 0,
    fSw_kHz: finalF,
    alphaPri_deg: finalAPri,
    alphaSec_deg: finalASec,
  });

  return {
    valid: exactRes.valid,
    fSw_kHz: finalF,
    alphaPri_deg: finalAPri,
    alphaSec_deg: finalASec,
    efficiency_pct: exactRes.losses.efficiency_pct,
    totalLoss_W: exactRes.losses.totalLoss_W,
    pAvgDelivered_W: exactRes.pAvgDelivered_W,
    hasPowerLimitViolation: exactRes.hasPowerLimitViolation,
    isInductiveRegion: exactRes.isInductiveRegion,
    priZvsCoverage_pct: exactRes.priZvsCoverage_pct,
    secZvsCoverage_pct: exactRes.secZvsCoverage_pct,
    fullZvsCoverage_pct: exactRes.fullZvsCoverage_pct,
  };
}

export interface PhasePointBreakdown {
  fSw_kHz: number;
  alphaPri_deg: number;
  alphaSec_deg: number;
  freqRatio: number;
  isInductiveRegion: boolean;
  xr_Ohm: number;
  cosHalfAlphaPri: number;
  cosHalfAlphaSec: number;
  innerGain: number;
  cos3HalfAlphaPri: number;
  cos3HalfAlphaSec: number;
  sinPhiRaw: number;
  phiDeg: number;
  powerLimited: boolean;
  pActual_W: number;
  iLrRms_A: number;
  iLrPeak_A: number;
  iPriTurnOn_A: number;
  iSecTurnOn_A: number;
  iPriZvsThresh_A: number;
  iSecZvsThresh_A: number;
  priZvs: boolean;
  secZvs: boolean;
  conduction_W: number;
  switchingAndGate_W: number;
  hardSwitching_W: number;
  core_W: number;
  totalLoss_W: number;
  efficiency_pct: number;
}

export interface SensitivitySweepPoint {
  x: number;
  totalLoss_W: number;
  conduction_W: number;
  switchingAndGate_W: number;
  hardSwitching_W: number;
  core_W: number;
  efficiency_pct: number;
  priZvs: boolean;
  secZvs: boolean;
  powerLimited: boolean;
}

export interface PhaseOptimizationAnalysis {
  valid: boolean;
  thetaDeg: number;
  vGrid_V: number;
  iGrid_A: number;
  vPriRef_V: number;
  voltageRatio: number;
  fRes_kHz: number;
  isDynamicTracking: boolean;
  bounds: {
    fLo: number;
    fHi: number;
    aPriLo: number;
    aPriHi: number;
    aSecLo: number;
    aSecHi: number;
  };
  active: PhasePointBreakdown;
  optimal: PhasePointBreakdown;
  baselineSps: PhasePointBreakdown;
  fSwSweep: SensitivitySweepPoint[];
  alphaPriSweep: SensitivitySweepPoint[];
  alphaSecSweep: SensitivitySweepPoint[];
  insights: string[];
}

function evaluatePhasePointBreakdown(
  params: CycloconverterDabParams,
  thetaDeg: number,
  fSw_kHz: number,
  alphaPri_deg: number,
  alphaSec_deg: number,
  fRes_kHz: number,
  thermalContext?: { tjPri_C: number; tjSec_C: number },
): PhasePointBreakdown {
  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const fSw_Hz = fSw_kHz * 1e3;
  const omegaS = 2 * Math.PI * fSw_Hz;
  const xr_Ohm = omegaS * lr_H - 1 / (omegaS * cr_F);
  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V;

  const { slice } = evaluateSingleSlice(
    params,
    thetaDeg,
    0,
    fSw_kHz,
    alphaPri_deg,
    alphaSec_deg,
    0,
    omegaS,
    lr_H,
    cr_F,
    rTank_Ohm,
    xr_Ohm,
    vGridPeak_V,
    iGridPeak_A,
  );

  const nParPri = Math.max(1, Math.round(params.nParallelPri));
  const nParSec = Math.max(1, Math.round(params.nParallelSec));
  const tjPriEval = thermalContext?.tjPri_C ?? params.tRef_C;
  const tjSecEval = thermalContext?.tjSec_C ?? params.tRef_C;
  const rdsPri_Ohm =
    (calcRdsOnAtTj_mOhm(params.rdsOnPri_mOhm, params.alphaPri_pctPerC, tjPriEval).rdsHot_mOhm *
      1e-3) /
    nParPri;
  const rdsSec_Ohm =
    (calcRdsOnAtTj_mOhm(params.rdsOnSec_mOhm, params.alphaSec_pctPerC, tjSecEval).rdsHot_mOhm *
      1e-3) /
    nParSec;
  const cossPri_F = Math.max(0, params.cossPri_pF * 1e-12) * nParPri;
  const cossSec_F = Math.max(0, params.cossSec_pF * 1e-12) * nParSec;
  const tSwPri_s = Math.max(0, params.tSwPri_ns * 1e-9);
  const tSwSec_s = Math.max(0, params.tSwSec_ns * 1e-9);
  const tDead_s = Math.max(0, params.tDead_ns * 1e-9);
  const tDeadZvs_s = Math.max(tDead_s, 1e-12);
  const vfSec_V = Math.max(0, params.vfSec_V);
  const magCore_W = Math.max(0, params.magCoreLoss_W);

  const priGate_W =
    4 * nParPri * Math.max(0, params.qgPri_nC * 1e-9) * Math.max(0, params.vgsPri_V) * fSw_Hz;
  const secGate_W =
    8 * nParSec * Math.max(0, params.qgSec_nC * 1e-9) * Math.max(0, params.vgsSec_V) * fSw_Hz;

  const iLrSq = slice.iLrRms_A * slice.iLrRms_A;
  const iPriSq = slice.iPriRms_A * slice.iPriRms_A;
  const priCond = 2 * iPriSq * rdsPri_Ohm;
  const secCond = 4 * iLrSq * rdsSec_Ohm;
  const tankEsr = iLrSq * rTank_Ohm;
  const conduction_W = priCond + secCond + tankEsr;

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

  const absISecLead = Math.abs(slice.iSecLeadTurnOn_A);
  const absISecLag = Math.abs(slice.iSecLagTurnOn_A);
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

  const switchingAndGate_W = pPriTurnOff + pSecTurnOff + pSecDt + priGate_W + secGate_W;
  const hardSwitching_W = pPriHardOnLead + pPriHardOnLag + pSecHardOnLead + pSecHardOnLag;
  const totalLoss_W = conduction_W + switchingAndGate_W + hardSwitching_W + magCore_W;
  const absInstP = Math.abs(slice.pActual_W);
  const efficiency_pct = absInstP > 1e-3 ? (absInstP / (absInstP + totalLoss_W)) * 100 : 0;

  const halfAP = ((slice.alphaPri_deg * Math.PI) / 180) / 2;
  const halfAS = ((slice.alphaSec_deg * Math.PI) / 180) / 2;
  const cosHalfAlphaPri = Math.cos(halfAP);
  const cosHalfAlphaSec = Math.cos(halfAS);

  return {
    fSw_kHz,
    alphaPri_deg: slice.alphaPri_deg,
    alphaSec_deg: slice.alphaSec_deg,
    freqRatio: fSw_kHz / fRes_kHz,
    isInductiveRegion: fSw_kHz > fRes_kHz,
    xr_Ohm,
    cosHalfAlphaPri,
    cosHalfAlphaSec,
    innerGain: Math.max(1e-4, cosHalfAlphaPri * cosHalfAlphaSec),
    cos3HalfAlphaPri: Math.cos(3 * halfAP),
    cos3HalfAlphaSec: Math.cos(3 * halfAS),
    sinPhiRaw: slice.sinPhiRaw,
    phiDeg: slice.phiDeg,
    powerLimited: slice.powerLimited,
    pActual_W: slice.pActual_W,
    iLrRms_A: slice.iLrRms_A,
    iLrPeak_A: slice.iLrPeak_A,
    iPriTurnOn_A: slice.iPriTurnOn_A,
    iSecTurnOn_A: slice.iSecTurnOn_A,
    iPriZvsThresh_A: Math.max(0.05, (2 * cossPri_F * params.vDc_V) / tDeadZvs_s),
    iSecZvsThresh_A: Math.max(0.05, (2 * cossSec_F * slice.vGrid_V) / tDeadZvs_s),
    priZvs: slice.priZvs,
    secZvs: slice.secZvs,
    conduction_W,
    switchingAndGate_W,
    hardSwitching_W,
    core_W: magCore_W,
    totalLoss_W,
    efficiency_pct,
  };
}

function buildSweepGrid(lo: number, hi: number, center: number, count: number): number[] {
  if (hi - lo < 1e-6) return [lo];
  const pts: number[] = [];
  for (let i = 0; i < count; i++) {
    pts.push(lo + ((hi - lo) * i) / (count - 1));
  }
  // Ensure the exact reference point and its immediate neighbors are included for sharp ZVS cliffs
  const span = hi - lo;
  const extras = [
    center,
    Math.max(lo, center - span * 0.03),
    Math.min(hi, center + span * 0.03),
  ];
  for (const e of extras) {
    if (!pts.some((p) => Math.abs(p - e) < span * 0.008)) {
      pts.push(e);
    }
  }
  pts.sort((a, b) => a - b);
  return pts;
}

/**
 * Analyze how (phi, f_s, alpha_p, alpha_s) are computed and why the optimal
 * operating point achieves maximum efficiency at a given line-cycle phase thetaDeg.
 */
export function analyzePhaseOptimization(
  rawParams: Partial<CycloconverterDabParams>,
  thetaDeg: number,
  bounds?: EfficiencyOptimizationBounds,
  activeControlOverride?: {
    fSw_kHz: number;
    alphaPri_deg: number;
    alphaSec_deg: number;
  },
  thermalContext?: { tjPri_C: number; tjSec_C: number },
): PhaseOptimizationAnalysis | null {
  const params = normalizeParams(rawParams);
  if (
    params.vDc_V <= 0 ||
    params.vGridRms_V <= 0 ||
    params.lr_uH <= 0 ||
    params.cr_nF <= 0 ||
    params.turnsRatio_n <= 0
  ) {
    return null;
  }

  const clampedTheta = Math.max(1, Math.min(179, thetaDeg));
  const sinTheta = Math.sin((clampedTheta * Math.PI) / 180);
  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const iGridPeak_A = (2 * params.pRated_W) / vGridPeak_V;
  const vGrid_V = vGridPeak_V * sinTheta;
  const iGrid_A = iGridPeak_A * sinTheta;
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;
  const voltageRatio = vPriRef_V > 0 ? vGrid_V / vPriRef_V : 0;

  const lr_H = params.lr_uH * 1e-6;
  const cr_F = params.cr_nF * 1e-9;
  const fRes_kHz = 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F)) / 1e3;
  const resolved = resolveOptimizationBounds(fRes_kHz, bounds);
  const isDynamicTracking = Boolean(params.autoTrackEfficiency);

  // Compute theoretical single-phase optimal point at this theta
  const optCtrl = optimizeSinglePhasePoint(
    params,
    sinTheta,
    sinTheta,
    fRes_kHz,
    resolved,
    thermalContext,
  );
  const optimal = evaluatePhasePointBreakdown(
    params,
    clampedTheta,
    optCtrl.fSw_kHz,
    optCtrl.alphaPri_deg,
    optCtrl.alphaSec_deg,
    fRes_kHz,
    thermalContext,
  );

  // Active point: use override from hfWaveforms if provided (avoids rebuilding full schedule),
  // otherwise use optimal when tracking is ON or manual params when OFF
  const activeCtrl = activeControlOverride
    ? activeControlOverride
    : isDynamicTracking
      ? optCtrl
      : {
          fSw_kHz: params.fSw_kHz,
          alphaPri_deg: params.alphaPri_deg,
          alphaSec_deg: params.alphaSec_deg,
        };

  const active = evaluatePhasePointBreakdown(
    params,
    clampedTheta,
    activeCtrl.fSw_kHz,
    activeCtrl.alphaPri_deg,
    activeCtrl.alphaSec_deg,
    fRes_kHz,
    thermalContext,
  );

  // Baseline fixed-frequency SPS comparison (alpha_p = 0, alpha_s = 0)
  // In dynamic tracking mode, anchor SPS frequency to 90 deg peak optimal frequency (or active if at 90 deg)
  // so the comparison fairly shows dynamic per-phase tracking + inner phase shift vs. constant-frequency SPS.
  const peakCtrl = isDynamicTracking
    ? optimizeSinglePhasePoint(params, 1.0, 1.0, fRes_kHz, resolved, thermalContext)
    : { fSw_kHz: params.fSw_kHz, alphaPri_deg: 0, alphaSec_deg: 0 };
  const spsFSw_kHz = isDynamicTracking ? peakCtrl.fSw_kHz : params.fSw_kHz;
  const baselineSps = evaluatePhasePointBreakdown(
    params,
    clampedTheta,
    spsFSw_kHz,
    0,
    0,
    fRes_kHz,
    thermalContext,
  );

  // 1D local sensitivity sweeps centered on the optimal reference point
  const ref = isDynamicTracking ? active : optimal;
  const toSweepPoint = (x: number, b: PhasePointBreakdown): SensitivitySweepPoint => ({
    x: Number(x.toFixed(2)),
    totalLoss_W: Number(b.totalLoss_W.toFixed(2)),
    conduction_W: Number(b.conduction_W.toFixed(2)),
    switchingAndGate_W: Number(b.switchingAndGate_W.toFixed(2)),
    hardSwitching_W: Number(b.hardSwitching_W.toFixed(2)),
    core_W: Number(b.core_W.toFixed(2)),
    efficiency_pct: Number(b.efficiency_pct.toFixed(2)),
    priZvs: b.priZvs,
    secZvs: b.secZvs,
    powerLimited: b.powerLimited,
  });

  const fGrid = buildSweepGrid(resolved.fLo, resolved.fHi, ref.fSw_kHz, 25);
  const fSwSweep = fGrid.map((f) =>
    toSweepPoint(
      f,
      evaluatePhasePointBreakdown(
        params,
        clampedTheta,
        f,
        ref.alphaPri_deg,
        ref.alphaSec_deg,
        fRes_kHz,
        thermalContext,
      ),
    ),
  );

  const aPriGrid = buildSweepGrid(resolved.aPriLo, resolved.aPriHi, ref.alphaPri_deg, 25);
  const alphaPriSweep = aPriGrid.map((ap) =>
    toSweepPoint(
      ap,
      evaluatePhasePointBreakdown(
        params,
        clampedTheta,
        ref.fSw_kHz,
        ap,
        ref.alphaSec_deg,
        fRes_kHz,
        thermalContext,
      ),
    ),
  );

  const aSecGrid = buildSweepGrid(resolved.aSecLo, resolved.aSecHi, ref.alphaSec_deg, 25);
  const alphaSecSweep = aSecGrid.map((as) =>
    toSweepPoint(
      as,
      evaluatePhasePointBreakdown(
        params,
        clampedTheta,
        ref.fSw_kHz,
        ref.alphaPri_deg,
        as,
        fRes_kHz,
        thermalContext,
      ),
    ),
  );

  // Automatic physics insights tailored to this thetaDeg
  const insights: string[] = [];
  if (voltageRatio < 0.72) {
    insights.push(
      `电压匹配调节：当前 θ=${clampedTheta.toFixed(0)}° 处于电网低压段，v_g=${vGrid_V.toFixed(1)} V 显著低于原边折算母线 n·V_dc=${vPriRef_V.toFixed(0)} V（电压比 M=${voltageRatio.toFixed(2)}）。通过增大原边内移相 α_p=${ref.alphaPri_deg.toFixed(0)}°（基波折减 cos(α_p/2)=${ref.cosHalfAlphaPri.toFixed(2)}），可拉近原副边基波电压幅值，大幅削减无功环流与 I_Lr,rms。`,
    );
  } else if (voltageRatio > 1.15) {
    insights.push(
      `高压段电压匹配：当前 v_g=${vGrid_V.toFixed(1)} V 高于折算母线 n·V_dc=${vPriRef_V.toFixed(0)} V（M=${voltageRatio.toFixed(2)}），适度引入副边内移相 α_s=${ref.alphaSec_deg.toFixed(0)}°（cos(α_s/2)=${ref.cosHalfAlphaSec.toFixed(2)}）可匹配端口电压并降低谐振电流有效值。`,
    );
  } else {
    insights.push(
      `电压近似匹配：当前 θ=${clampedTheta.toFixed(0)}° 时 v_g=${vGrid_V.toFixed(1)} V 与 n·V_dc=${vPriRef_V.toFixed(0)} V 较为接近（M=${voltageRatio.toFixed(2)}），仅需较小内移相（α_p=${ref.alphaPri_deg.toFixed(0)}°, α_s=${ref.alphaSec_deg.toFixed(0)}°）即可保持低环流与高功率传输能力。`,
    );
  }

  if (ref.alphaPri_deg >= 42 && ref.alphaPri_deg <= 78) {
    insights.push(
      `3 次谐波抑制：α_p=${ref.alphaPri_deg.toFixed(0)}° 接近 60° 消谐点，3 次谐波幅值因子 |cos(3α_p/2)|=${Math.abs(ref.cos3HalfAlphaPri).toFixed(2)}，显著压低谐振腔畸变电流峰值与 ESR/导通损耗。`,
    );
  }

  if (ref.priZvs && ref.secZvs) {
    insights.push(
      `双边全 ZVS 边界锁定：当前原边开通电流 ${ref.iPriTurnOn_A.toFixed(1)} A（≤ -${ref.iPriZvsThresh_A.toFixed(2)} A）、副边开通电流 ${ref.iSecTurnOn_A.toFixed(1)} A（≥ +${ref.iSecZvsThresh_A.toFixed(2)} A），硬开关损耗归零（0.0 W），同时 f_s=${ref.fSw_kHz.toFixed(1)} kHz 避开了更高频率带来的开关关断与 12 管驱动损耗攀升。`,
    );
  } else {
    insights.push(
      `轻载/边界损耗折中：当前相位点功率较低，强制推高环流换取全 ZVS 反而会使导通损耗增幅超过硬开关损耗（${ref.hardSwitching_W.toFixed(1)} W），因此寻优器选择了总损耗最低的帕累托折中点。`,
    );
  }

  const lossSaved_W = baselineSps.totalLoss_W - ref.totalLoss_W;
  if (lossSaved_W > 0.2) {
    const effGain = ref.efficiency_pct - baselineSps.efficiency_pct;
    insights.push(
      `相对定频 SPS 收益：与定频 SPS（f_s=${baselineSps.fSw_kHz.toFixed(1)} kHz, α_p=α_s=0°）相比，本相位点瞬时损耗从 ${baselineSps.totalLoss_W.toFixed(1)} W 降至 ${ref.totalLoss_W.toFixed(1)} W（节省 ${lossSaved_W.toFixed(1)} W，瞬时效率 +${effGain.toFixed(2)}%）。`,
    );
  }

  return {
    valid: true,
    thetaDeg: clampedTheta,
    vGrid_V,
    iGrid_A,
    vPriRef_V,
    voltageRatio,
    fRes_kHz,
    isDynamicTracking,
    bounds: resolved,
    active,
    optimal,
    baselineSps,
    fSwSweep,
    alphaPriSweep,
    alphaSecSweep,
    insights,
  };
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
      alphaPri_pctPerC: 0.4,
      cossPri_pF: 150,
      tSwPri_ns: 30,
      qgPri_nC: 85,
      vgsPri_V: 15,
      rthJaPri_CPerW: 8,
      rthJcPri_CPerW: 0.45,
      rthCsPri_CPerW: 0.5,
      vdsMaxSec_V: 650,
      rdsOnSec_mOhm: 27,
      alphaSec_pctPerC: 0.35,
      cossSec_pF: 185,
      vfSec_V: 3.8,
      tSwSec_ns: 24,
      qgSec_nC: 55,
      vgsSec_V: 18,
      rthJaSec_CPerW: 10,
      rthJcSec_CPerW: 0.55,
      rthCsSec_CPerW: 0.5,
      thermalModel: 'heatsink',
      tRef_C: 55,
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
    isDynamicTracking: false,
    trackUpdateCycles: 10,
    trackUpdateCount: 0,
    fSwMinTracked_kHz: 0,
    fSwMaxTracked_kHz: 0,
    fSwAvgTracked_kHz: 0,
    alphaPriMinTracked_deg: 0,
    alphaPriMaxTracked_deg: 0,
    alphaSecMinTracked_deg: 0,
    alphaSecMaxTracked_deg: 0,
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
      iLmRmsTotal_A: 0,
      iLmPeakMax_A: 0,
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
    thermal: {
      model: DEFAULT_CYCLOCONVERTER_PARAMS.thermalModel,
      tRef_C: DEFAULT_CYCLOCONVERTER_PARAMS.tRef_C,
      rthEffPri_CPerW:
        DEFAULT_CYCLOCONVERTER_PARAMS.rthJcPri_CPerW + DEFAULT_CYCLOCONVERTER_PARAMS.rthCsPri_CPerW,
      rthEffSec_CPerW:
        DEFAULT_CYCLOCONVERTER_PARAMS.rthJcSec_CPerW + DEFAULT_CYCLOCONVERTER_PARAMS.rthCsSec_CPerW,
      priDieLossPerFet_W: 0,
      secDieLossPerFet_W: 0,
      tjPri_C: DEFAULT_CYCLOCONVERTER_PARAMS.tRef_C,
      tjSec_C: DEFAULT_CYCLOCONVERTER_PARAMS.tRef_C,
      maxTj_C: DEFAULT_CYCLOCONVERTER_PARAMS.tRef_C,
      hottestBridgeLabel: '-',
      rdsOnPriHot_mOhm: DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnPri_mOhm,
      rdsOnSecHot_mOhm: DEFAULT_CYCLOCONVERTER_PARAMS.rdsOnSec_mOhm,
      priTempFactor: 1,
      secTempFactor: 1,
      iterations: 0,
      converged: false,
      thermalRunaway: false,
      overTempWarning125: false,
      overTempCritical150: false,
      overTempRunaway175: false,
    },
  };
}
