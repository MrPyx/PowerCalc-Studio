import { solveWithLossFeedback } from '../../engine/simulator';
import type { ComponentConfig } from '../../types/components';
import type { ConductionMode, TopologyPlugin } from '../../types/topology';
import {
  calculateInterleavedHalfBridgeStress,
  type InterleavedHalfBridgeParams,
} from './physics';

export interface OptimalFswBounds {
  min: number;
  max: number;
}

export interface OptimalFswResult {
  fsw_kHz: number;
  efficiency_pct: number;
  totalLoss_W: number;
  maxTj_C: number;
  conductionMode: ConductionMode;
  valid: boolean;
}

interface EvalSample {
  f: number;
  valid: boolean;
  runaway: boolean;
  eff: number;
  totalLoss_W: number;
  maxTj_C: number;
  conductionMode: ConductionMode;
}

const MIN_PLUGIN_STUB = {
  calculateStress: calculateInterleavedHalfBridgeStress,
} as TopologyPlugin<InterleavedHalfBridgeParams>;

const GOLDEN_RATIO = (Math.sqrt(5) - 1) / 2; // ~0.618034

function isBetter(a: EvalSample, b: EvalSample): boolean {
  if (a.valid !== b.valid) return a.valid;
  if (!a.valid) return false;
  if (a.runaway !== b.runaway) return !a.runaway;
  if (Math.abs(a.eff - b.eff) > 1e-7) return a.eff > b.eff;
  if (Math.abs(a.totalLoss_W - b.totalLoss_W) > 1e-7) {
    return a.totalLoss_W < b.totalLoss_W;
  }
  return a.maxTj_C < b.maxTj_C;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function roundTo01(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Finds the switching frequency fsw_kHz within [bounds.min, bounds.max] that maximizes
 * system efficiency for the interleaved bidirectional half-bridge topology.
 *
 * Explicitly handles:
 * - Both CCM and DCM/FCCM operating regimes (bimodal efficiency curves)
 * - Sharp efficiency discontinuity at the BCM boundary (where body-diode Q_rr vanishes)
 * - Boost loss-feedback shift of the BCM boundary
 * - Boundary-safe 0.01 kHz rounding so rounding never flips DCM/BCM into CCM
 */
export function findOptimalFsw_kHz(
  params: InterleavedHalfBridgeParams,
  components: ComponentConfig,
  bounds: OptimalFswBounds,
): OptimalFswResult {
  const rawMin = Number(bounds.min);
  const rawMax = Number(bounds.max);
  const fMin = Number.isFinite(rawMin) ? Math.max(1, rawMin) : 10;
  const fMax = Number.isFinite(rawMax) ? Math.max(fMin, rawMax) : 500;
  const currentFsw = clamp(Number(params.fsw_kHz) || 100, fMin, fMax);

  const evalCache = new Map<number, EvalSample>();
  const evalAt = (fRaw: number): EvalSample => {
    const f = clamp(fRaw, fMin, fMax);
    const key = Math.round(f * 1e5);
    const cached = evalCache.get(key);
    if (cached) return cached;

    const { stress, et } = solveWithLossFeedback(
      MIN_PLUGIN_STUB,
      { ...params, fsw_kHz: f },
      components,
      { includeWaveforms: false },
    );

    const sample: EvalSample =
      stress.valid && et && Number.isFinite(et.efficiency_pct)
        ? {
            f,
            valid: true,
            runaway: et.thermal.thermalRunaway,
            eff: et.efficiency_pct,
            totalLoss_W: et.totalLoss_W,
            maxTj_C: et.thermal.maxTj_C,
            conductionMode: stress.conductionMode,
          }
        : {
            f,
            valid: false,
            runaway: true,
            eff: -Infinity,
            totalLoss_W: Infinity,
            maxTj_C: Infinity,
            conductionMode: 'CCM',
          };
    evalCache.set(key, sample);
    return sample;
  };

  const pOut_W = Number(params.pOut_W);
  const vHigh_V = Number(params.vHigh_V);
  const vLow_V = Number(params.vLow_V);
  const inductance_uH = Number(params.inductance_uH);
  const N = Math.max(1, Math.round(Number(params.phaseCount) || 1));

  if (
    !Number.isFinite(pOut_W) ||
    pOut_W <= 0 ||
    !Number.isFinite(vHigh_V) ||
    !Number.isFinite(vLow_V) ||
    vLow_V <= 0 ||
    vHigh_V <= vLow_V ||
    !Number.isFinite(inductance_uH) ||
    inductance_uH <= 0 ||
    fMax - fMin < 1e-6
  ) {
    const res = evalAt(currentFsw);
    return {
      fsw_kHz: roundTo01(res.f),
      efficiency_pct: res.valid ? res.eff : 0,
      totalLoss_W: res.valid ? res.totalLoss_W : 0,
      maxTj_C: res.valid ? res.maxTj_C : components.thermal.tRef_C,
      conductionMode: res.conductionMode,
      valid: res.valid,
    };
  }

  // 1. Build global search grid: log-spaced + linear-spaced + BCM boundary anchors + current fsw
  const rawGrid: number[] = [fMin, fMax, currentFsw];
  const logCount = 20;
  const logMin = Math.log(fMin);
  const logMax = Math.log(fMax);
  for (let i = 1; i < logCount - 1; i++) {
    rawGrid.push(Math.exp(logMin + ((logMax - logMin) * i) / (logCount - 1)));
  }
  const linCount = 12;
  for (let i = 1; i < linCount - 1; i++) {
    rawGrid.push(fMin + ((fMax - fMin) * i) / (linCount - 1));
  }

  // Analytical ideal BCM frequency: I_L,avg = deltaI_CCM / 2
  const iLAvgIdeal = pOut_W / (N * vLow_V);
  const L_H = inductance_uH * 1e-6;
  const fBcmIdeal_kHz =
    ((vLow_V * (vHigh_V - vLow_V)) / (2 * vHigh_V * L_H * iLAvgIdeal)) * 1e-3;
  if (Number.isFinite(fBcmIdeal_kHz) && fBcmIdeal_kHz > 0) {
    const multipliers =
      params.mode === 'boost'
        ? [0.82, 0.88, 0.92, 0.95, 0.975, 0.99, 0.999, 1.0, 1.005, 1.02]
        : [0.95, 0.985, 0.995, 0.999, 1.0, 1.001, 1.01, 1.05];
    for (const m of multipliers) {
      const candidate = fBcmIdeal_kHz * m;
      if (candidate >= fMin && candidate <= fMax) {
        rawGrid.push(candidate);
      }
    }
  }

  rawGrid.sort((a, b) => a - b);
  const grid: number[] = [];
  for (const f of rawGrid) {
    if (grid.length === 0 || f - grid[grid.length - 1] > 1e-4) {
      grid.push(f);
    }
  }

  const evaluated = grid.map(evalAt);

  // 2. Find best sample in non-CCM regime (DCM/FCCM/BCM) and best in CCM regime
  let bestNonCcmIdx = -1;
  let bestCcmIdx = -1;
  let bestOverallIdx = -1;

  for (let i = 0; i < evaluated.length; i++) {
    const s = evaluated[i];
    if (!s.valid) continue;
    if (bestOverallIdx === -1 || isBetter(s, evaluated[bestOverallIdx])) {
      bestOverallIdx = i;
    }
    if (s.conductionMode === 'CCM') {
      if (bestCcmIdx === -1 || isBetter(s, evaluated[bestCcmIdx])) {
        bestCcmIdx = i;
      }
    } else {
      if (bestNonCcmIdx === -1 || isBetter(s, evaluated[bestNonCcmIdx])) {
        bestNonCcmIdx = i;
      }
    }
  }

  if (bestOverallIdx === -1) {
    return {
      fsw_kHz: roundTo01(currentFsw),
      efficiency_pct: 0,
      totalLoss_W: 0,
      maxTj_C: components.thermal.tRef_C,
      conductionMode: 'CCM',
      valid: false,
    };
  }

  // 3. Golden-section local refinement on each distinct regime bracket
  const refineBracket = (centerIdx: number): EvalSample => {
    let a = grid[Math.max(0, centerIdx - 1)];
    let b = grid[Math.min(grid.length - 1, centerIdx + 1)];
    let best = evaluated[centerIdx];
    if (b - a <= 0.005) return best;

    let c = b - GOLDEN_RATIO * (b - a);
    let d = a + GOLDEN_RATIO * (b - a);
    let fc = evalAt(c);
    let fd = evalAt(d);
    if (isBetter(fc, best)) best = fc;
    if (isBetter(fd, best)) best = fd;

    for (let iter = 0; iter < 12 && b - a > 0.005; iter++) {
      if (isBetter(fc, fd)) {
        b = d;
        d = c;
        fd = fc;
        c = b - GOLDEN_RATIO * (b - a);
        fc = evalAt(c);
        if (isBetter(fc, best)) best = fc;
      } else {
        a = c;
        c = d;
        fc = fd;
        d = a + GOLDEN_RATIO * (b - a);
        fd = evalAt(d);
        if (isBetter(fd, best)) best = fd;
      }
    }
    return best;
  };

  const refinedCandidates: EvalSample[] = [];
  const refinedIndices = new Set<number>();
  for (const idx of [bestNonCcmIdx, bestCcmIdx, bestOverallIdx]) {
    if (idx !== -1 && !refinedIndices.has(idx)) {
      refinedIndices.add(idx);
      refinedCandidates.push(refineBracket(idx));
    }
  }

  // 4. Boundary-safe rounding to 0.01 kHz (slider step precision)
  // Evaluate floor and ceil for each refined optimum so rounding never flips DCM/BCM into CCM.
  const roundedSet = new Set<number>();
  for (const cand of refinedCandidates) {
    const fl = clamp(Math.floor(cand.f * 100) / 100, fMin, fMax);
    const ce = clamp(Math.ceil(cand.f * 100) / 100, fMin, fMax);
    const rd = clamp(roundTo01(cand.f), fMin, fMax);
    roundedSet.add(fl);
    roundedSet.add(ce);
    roundedSet.add(rd);
  }
  roundedSet.add(clamp(roundTo01(fMin), fMin, fMax));
  roundedSet.add(clamp(roundTo01(fMax), fMin, fMax));

  let winner: EvalSample | null = null;
  for (const f of roundedSet) {
    const s = evalAt(f);
    if (!winner || isBetter(s, winner)) {
      winner = s;
    }
  }

  const finalSample = winner ?? evaluated[bestOverallIdx];
  return {
    fsw_kHz: roundTo01(finalSample.f),
    efficiency_pct: finalSample.eff,
    totalLoss_W: finalSample.totalLoss_W,
    maxTj_C: finalSample.maxTj_C,
    conductionMode: finalSample.conductionMode,
    valid: finalSample.valid,
  };
}
