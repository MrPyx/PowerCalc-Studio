import {
  evaluatePhasePointMetrics,
  normalizeCycloconverterParams,
  resolveCycloconverterBounds,
  solveCycloconverterThermal,
  type CycloconverterDabParams,
  type ExternalControlSchedule,
  type PhasePointPhysicsMetrics,
} from '../engine';
import type {
  ControlPoint,
  OptimizationBounds,
  OptimizationObjective,
  OptimizationSummary,
  ResolvedOptimizationBounds,
  StrategyConfig,
  TrajectoryPoint,
} from './types';

export function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

export function computeResonantFreqKHz(params: CycloconverterDabParams): number {
  const lr_H = Math.max(1e-9, params.lr_uH * 1e-6);
  const cr_F = Math.max(1e-12, params.cr_nF * 1e-9);
  return 1 / (2 * Math.PI * Math.sqrt(lr_H * cr_F)) / 1e3;
}

export function resolveStrategyBounds(
  params: CycloconverterDabParams,
  bounds?: OptimizationBounds,
): ResolvedOptimizationBounds {
  const fRes_kHz = computeResonantFreqKHz(params);
  const base = resolveCycloconverterBounds(fRes_kHz, bounds);
  const phiMax_deg = Math.max(15, Math.min(90, bounds?.phiMax_deg ?? 90));
  return { ...base, phiMax_deg };
}

export function clampControl(
  ctrl: ControlPoint,
  bounds: ResolvedOptimizationBounds,
): ControlPoint {
  return {
    fs: Math.min(bounds.fHi, Math.max(bounds.fLo, Number.isFinite(ctrl.fs) ? ctrl.fs : bounds.fLo)),
    D1: Math.min(bounds.aPriHi, Math.max(bounds.aPriLo, Number.isFinite(ctrl.D1) ? ctrl.D1 : bounds.aPriLo)),
    D2: Math.min(bounds.aSecHi, Math.max(bounds.aSecLo, Number.isFinite(ctrl.D2) ? ctrl.D2 : bounds.aSecLo)),
  };
}

/**
 * Zero-crossing engineering safety clamp:
 * When |v_ac(theta)| < V_th (default 4% of V_g,pk), restrict inner phase-shift ceiling and
 * frequency so cos(alpha/2) never vanishes and phi / resonant current remain finite & smooth.
 */
export function applyZeroCrossingClamp(
  ctrl: ControlPoint,
  vGrid_V: number,
  vGridPeak_V: number,
  bounds: ResolvedOptimizationBounds,
  config?: StrategyConfig,
): { control: ControlPoint; clamped: boolean } {
  const thPct = Math.max(1, Math.min(15, config?.zeroCrossingThresholdPct ?? 4));
  const vTh = (thPct / 100) * Math.max(1e-3, vGridPeak_V);
  const base = clampControl(ctrl, bounds);

  if (Math.abs(vGrid_V) >= vTh) {
    return { control: base, clamped: false };
  }

  // Smoothly cap inner phase shifts to prevent cos(alpha/2) -> 0 and limit extreme frequency jumps
  const maxSafeD1 = Math.min(bounds.aPriHi, 135);
  const maxSafeD2 = Math.min(bounds.aSecHi, 115);
  const maxSafeFs = Math.min(bounds.fHi, Math.max(bounds.fLo, bounds.fHi * 0.98));

  return {
    control: {
      fs: Math.min(maxSafeFs, Math.max(bounds.fLo, base.fs)),
      D1: Math.min(maxSafeD1, Math.max(bounds.aPriLo, base.D1)),
      D2: Math.min(maxSafeD2, Math.max(bounds.aSecLo, base.D2)),
    },
    clamped: true,
  };
}

/**
 * Compute analytical voltage-matching initial guess (D1, D2) at a given v_ac(theta):
 * Match fundamental amplitudes n*V_dc*cos(D1/2) ≈ v_ac*cos(D2/2) to minimize circulating current.
 */
export function computeVoltageMatchedInnerAngles(
  vPriRef_V: number,
  vGrid_V: number,
  bounds: ResolvedOptimizationBounds,
): { D1: number; D2: number } {
  const safePri = Math.max(1, vPriRef_V);
  const safeGrid = Math.max(0, Math.abs(vGrid_V));
  let D1 = bounds.aPriLo;
  let D2 = bounds.aSecLo;

  if (safeGrid < safePri) {
    const ratio = Math.max(0.15, Math.min(1, safeGrid / safePri));
    const idealD1 = (2 * Math.acos(ratio) * 180) / Math.PI;
    D1 = Math.min(bounds.aPriHi, Math.max(bounds.aPriLo, idealD1));
    D2 = bounds.aSecLo;
  } else if (safeGrid > safePri * 1.02) {
    const ratio = Math.max(0.15, Math.min(1, safePri / safeGrid));
    const idealD2 = (2 * Math.acos(ratio) * 180) / Math.PI;
    D1 = bounds.aPriLo;
    D2 = Math.min(bounds.aSecHi, Math.max(bounds.aSecLo, idealD2));
  }

  return { D1, D2 };
}

/**
 * Unified scalar cost function for optimization strategies.
 * Lower cost is better. Includes:
 * - Hard inductive & power-limit feasibility penalties
 * - Objective term (min_loss / min_current / zvs_priority)
 * - Adjacent-step smoothness penalty gamma * ||u_k - u_{k-1}||^2
 */
export function computeObjectiveCost(
  metrics: PhasePointPhysicsMetrics,
  prevControl: ControlPoint | null,
  bounds: ResolvedOptimizationBounds,
  objective: OptimizationObjective,
  options?: {
    smoothnessWeight?: number;
    zvsPenalty_W?: number;
  },
): number {
  let cost = 0;

  // Hard constraint 1: must stay in inductive region (f_s > f_r)
  if (!metrics.isInductiveRegion) {
    cost += 1e7;
  }

  // Hard constraint 2: avoid power clipping (|sin(phi)| > sin(phiMax))
  if (metrics.powerLimited) {
    const excess = Math.max(0, Math.abs(metrics.sinPhiRaw) - Math.sin((bounds.phiMax_deg * Math.PI) / 180));
    cost += 1e5 + 5e4 * excess;
  }

  // Primary objective
  if (objective === 'min_current') {
    // Scale RMS current to be numerically comparable to loss & smoothness
    cost += metrics.iLrRms_A * 10 + metrics.lossTotal_W * 0.02;
  } else if (objective === 'zvs_priority') {
    const zvsPen = Math.max(5, options?.zvsPenalty_W ?? 35);
    const zvsMiss = (metrics.zvsPri ? 0 : zvsPen) + (metrics.zvsSec ? 0 : zvsPen);
    cost += metrics.lossTotal_W + zvsMiss;
  } else {
    // 'min_loss'
    cost += metrics.lossTotal_W;
  }

  // Smoothness penalty: gamma * ||u_k - u_{k-1}||^2 (normalized to bounds span)
  const gamma = Math.max(0, options?.smoothnessWeight ?? 0.12);
  if (prevControl && gamma > 0) {
    const fSpan = Math.max(10, bounds.fHi - bounds.fLo);
    const d1Span = Math.max(30, bounds.aPriHi - bounds.aPriLo);
    const d2Span = Math.max(30, bounds.aSecHi - bounds.aSecLo);
    const df = (metrics.fSw_kHz - prevControl.fs) / fSpan;
    const dd1 = (metrics.alphaPri_deg - prevControl.D1) / d1Span;
    const dd2 = (metrics.alphaSec_deg - prevControl.D2) / d2Span;
    const normSq = df * df + dd1 * dd1 + dd2 * dd2;
    const scale = objective === 'min_current' ? 15 : 25;
    cost += gamma * scale * normSq;
  }

  return Number.isFinite(cost) ? cost : 1e9;
}

export function metricsToTrajectoryPoint(
  metrics: PhasePointPhysicsMetrics,
  isZeroCrossingClamped: boolean,
): TrajectoryPoint {
  return {
    theta: Number(metrics.thetaDeg.toFixed(3)),
    v_ac: metrics.vGrid_V,
    p_ref: metrics.pRef_W,
    p_actual: metrics.pActual_W,
    D1: metrics.alphaPri_deg,
    D2: metrics.alphaSec_deg,
    phi: metrics.phiDeg,
    fs: metrics.fSw_kHz,
    I_rms: metrics.iLrRms_A,
    I_peak: metrics.iLrPeak_A,
    loss_total: metrics.lossTotal_W,
    loss_cond: metrics.lossCond_W,
    loss_sw: metrics.lossSw_W,
    loss_core: metrics.lossCore_W,
    zvs_pri: metrics.zvsPri,
    zvs_sec: metrics.zvsSec,
    powerLimited: metrics.powerLimited,
    isZeroCrossingClamped,
  };
}

/**
 * 1/4-cycle symmetric solver wrapper:
 * Evaluates only theta in (0, 90 deg] (ceil(N/2) points) and mirrors strictly symmetrically
 * to (90, 180 deg), halving solve time and guaranteeing exact waveform symmetry.
 */
export function solveQuarterCycleSymmetric(
  rawParams: Partial<CycloconverterDabParams>,
  samplePoints: number,
  bounds: ResolvedOptimizationBounds,
  config: StrategyConfig | undefined,
  solvePoint: (ctx: {
    index: number;
    quarterCount: number;
    thetaDeg: number;
    sinTheta: number;
    vGrid_V: number;
    vGridPeak_V: number;
    vPriRef_V: number;
    prevControl: ControlPoint | null;
  }) => ControlPoint,
  hooks?: {
    isCancelled?: () => boolean;
    onProgress?: (done: number, total: number) => void;
  },
): { trajectory: TrajectoryPoint[]; cancelled: boolean } {
  const params = normalizeCycloconverterParams(rawParams);
  const N = Math.max(18, Math.min(360, Math.round(samplePoints / 2) * 2));
  const halfN = N / 2; // Quarter-cycle slice count in (0, 90 deg)
  const vGridPeak_V = Math.SQRT2 * params.vGridRms_V;
  const vPriRef_V = params.turnsRatio_n * params.vDc_V;

  // Solve from 90 deg down to 0 deg OR from 0 deg up to 90 deg?
  // Solving from 90 deg (peak power, well-conditioned) down to 0 deg gives better warm-start stability
  // near zero-crossing, then we store in ascending theta order [0 .. halfN-1].
  const quarterControls: Array<{ control: ControlPoint; clamped: boolean }> = new Array(halfN);
  let prevControl: ControlPoint | null = null;

  for (let step = 0; step < halfN; step++) {
    if (hooks?.isCancelled?.()) {
      return { trajectory: [], cancelled: true };
    }
    const idx = halfN - 1 - step; // Start at theta ~ 89.5 deg, sweep smoothly to 0.5 deg
    const thetaDeg = ((idx + 0.5) * 180) / N;
    const sinTheta = Math.sin((thetaDeg * Math.PI) / 180);
    const vGrid_V = vGridPeak_V * sinTheta;

    const rawCtrl = solvePoint({
      index: idx,
      quarterCount: halfN,
      thetaDeg,
      sinTheta,
      vGrid_V,
      vGridPeak_V,
      vPriRef_V,
      prevControl,
    });

    const { control, clamped } = applyZeroCrossingClamp(
      rawCtrl,
      vGrid_V,
      vGridPeak_V,
      bounds,
      config,
    );

    quarterControls[idx] = { control, clamped };
    prevControl = control;

    if (hooks?.onProgress && (step % 3 === 0 || step === halfN - 1)) {
      hooks.onProgress(step + 1, halfN);
    }
  }

  // Evaluate exact full physics on quarter cycle, solve steady-state electro-thermal
  // coupling (T_j,p, T_j,s) consistently with calculateCycloconverterDab(), then mirror to [90, 180]
  const quarterMetrics: PhasePointPhysicsMetrics[] = new Array(halfN);
  let sumIPriSq = 0;
  let sumILrSq = 0;
  let sumPriSw = 0;
  let sumSecSw = 0;
  let sumSecDt = 0;

  for (let i = 0; i < halfN; i++) {
    const thetaDeg = ((i + 0.5) * 180) / N;
    const { control } = quarterControls[i];
    const metrics = evaluatePhasePointMetrics(
      params,
      thetaDeg,
      control.fs,
      control.D1,
      control.D2,
      { computePeak: true, phiMax_deg: bounds.phiMax_deg },
    );
    quarterMetrics[i] = metrics;
    sumIPriSq += metrics.iPriRms_A * metrics.iPriRms_A;
    sumILrSq += metrics.iLrRms_A * metrics.iLrRms_A;
    sumPriSw += metrics.priSwitching_W;
    sumSecSw += metrics.secSwitching_W;
    sumSecDt += metrics.secDeadTime_W;
  }

  const thermalOut = solveCycloconverterThermal(params, {
    iPriRmsTotal_A: Math.sqrt(sumIPriSq / halfN),
    iLrRmsTotal_A: Math.sqrt(sumILrSq / halfN),
    priSwitching_W: sumPriSw / halfN,
    secSwitching_W: sumSecSw / halfN,
    secDeadTime_W: sumSecDt / halfN,
  });

  const rTank_Ohm = Math.max(0, params.tankEsr_mOhm * 1e-3);
  const quarterPoints: TrajectoryPoint[] = new Array(halfN);
  for (let i = 0; i < halfN; i++) {
    const m = quarterMetrics[i];
    const { clamped } = quarterControls[i];
    const iPriSq = m.iPriRms_A * m.iPriRms_A;
    const iLrSq = m.iLrRms_A * m.iLrRms_A;
    const lossCond_W =
      2 * iPriSq * thermalOut.rdsPriHotEff_Ohm +
      4 * iLrSq * thermalOut.rdsSecHotEff_Ohm +
      iLrSq * rTank_Ohm;
    const lossTotal_W = lossCond_W + m.lossSw_W + m.lossCore_W;
    const absInstP = Math.abs(m.pActual_W);
    const instEfficiency_pct =
      absInstP > 1e-3 ? (absInstP / (absInstP + lossTotal_W)) * 100 : 0;

    quarterPoints[i] = metricsToTrajectoryPoint(
      {
        ...m,
        lossCond_W,
        lossTotal_W,
        instEfficiency_pct,
      },
      clamped,
    );
  }

  const trajectory: TrajectoryPoint[] = new Array(N);
  for (let i = 0; i < halfN; i++) {
    trajectory[i] = quarterPoints[i];
    const mirrorIdx = N - 1 - i;
    const mirrorTheta = ((mirrorIdx + 0.5) * 180) / N;
    trajectory[mirrorIdx] = {
      ...quarterPoints[i],
      theta: Number(mirrorTheta.toFixed(3)),
    };
  }

  return { trajectory, cancelled: false };
}

export function buildOptimizationSummary(
  trajectory: TrajectoryPoint[],
  solveTimeMs: number,
): OptimizationSummary {
  if (trajectory.length === 0) {
    return {
      avgEfficiency: 0,
      totalLoss_W: 0,
      maxIrms: 0,
      rmsILrTotal: 0,
      maxIpeak: 0,
      zvsCoveragePri: 0,
      zvsCoverageSec: 0,
      zvsCoverageFull: 0,
      maxPhiDeg: 0,
      powerTrackingErrorPct: 0,
      solveTimeMs,
      hasPowerLimitViolation: false,
      fSwMin_kHz: 0,
      fSwMax_kHz: 0,
      D1Max_deg: 0,
      D2Max_deg: 0,
    };
  }

  const n = trajectory.length;
  let sumPActual = 0;
  let sumPRefSq = 0;
  let sumPErrSq = 0;
  let sumLoss = 0;
  let sumIrmsSq = 0;
  let maxIrms = 0;
  let maxIpeak = 0;
  let maxPhiDeg = 0;
  let priZvsCount = 0;
  let secZvsCount = 0;
  let fullZvsCount = 0;
  let hasPowerLimitViolation = false;
  let fSwMin = Infinity;
  let fSwMax = -Infinity;
  let d1Max = 0;
  let d2Max = 0;

  for (let i = 0; i < n; i++) {
    const pt = trajectory[i];
    sumPActual += pt.p_actual;
    sumPRefSq += pt.p_ref * pt.p_ref;
    const pErr = pt.p_actual - pt.p_ref;
    sumPErrSq += pErr * pErr;
    sumLoss += pt.loss_total;
    sumIrmsSq += pt.I_rms * pt.I_rms;
    if (pt.I_rms > maxIrms) maxIrms = pt.I_rms;
    if (pt.I_peak > maxIpeak) maxIpeak = pt.I_peak;
    if (Math.abs(pt.phi) > maxPhiDeg) maxPhiDeg = Math.abs(pt.phi);
    if (pt.zvs_pri) priZvsCount++;
    if (pt.zvs_sec) secZvsCount++;
    if (pt.zvs_pri && pt.zvs_sec) fullZvsCount++;
    if (pt.powerLimited) hasPowerLimitViolation = true;
    if (pt.fs < fSwMin) fSwMin = pt.fs;
    if (pt.fs > fSwMax) fSwMax = pt.fs;
    if (pt.D1 > d1Max) d1Max = pt.D1;
    if (pt.D2 > d2Max) d2Max = pt.D2;
  }

  const avgP = Math.abs(sumPActual / n);
  const totalLoss_W = sumLoss / n;
  const avgEfficiency = avgP > 1e-3 ? (avgP / (avgP + totalLoss_W)) * 100 : 0;
  const rmsILrTotal = Math.sqrt(sumIrmsSq / n);
  const powerTrackingErrorPct =
    sumPRefSq > 1e-6 ? (Math.sqrt(sumPErrSq / n) / Math.sqrt(sumPRefSq / n)) * 100 : 0;

  return {
    avgEfficiency,
    totalLoss_W,
    maxIrms,
    rmsILrTotal,
    maxIpeak,
    zvsCoveragePri: (priZvsCount / n) * 100,
    zvsCoverageSec: (secZvsCount / n) * 100,
    zvsCoverageFull: (fullZvsCount / n) * 100,
    maxPhiDeg,
    powerTrackingErrorPct,
    solveTimeMs,
    hasPowerLimitViolation,
    fSwMin_kHz: fSwMin,
    fSwMax_kHz: fSwMax,
    D1Max_deg: d1Max,
    D2Max_deg: d2Max,
  };
}

/**
 * Convert a solved TrajectoryPoint[] into an ExternalControlSchedule so
 * calculateCycloconverterDab() and synthesizeHighFreqWaveforms() reuse it directly.
 */
export function trajectoryToControlSchedule(
  trajectory: TrajectoryPoint[],
): ExternalControlSchedule | null {
  if (trajectory.length === 0) return null;
  const n = trajectory.length;
  return {
    updateCount: n,
    lookupAtTheta: (thetaDeg: number) => {
      const clamped = Math.max(0, Math.min(180, thetaDeg));
      const idx = Math.min(n - 1, Math.max(0, Math.floor((clamped / 180) * n)));
      const pt = trajectory[idx];
      return {
        fSw_kHz: pt.fs,
        alphaPri_deg: pt.D1,
        alphaSec_deg: pt.D2,
        blockIndex: idx,
      };
    },
  };
}
