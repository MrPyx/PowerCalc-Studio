import { evaluatePhasePointMetrics } from '../../engine';
import {
  buildOptimizationSummary,
  clampControl,
  computeObjectiveCost,
  computeVoltageMatchedInnerAngles,
  nowMs,
  resolveStrategyBounds,
  solveQuarterCycleSymmetric,
} from '../guardrails';
import type {
  ControlPoint,
  OptimizationInput,
  OptimizationRunResult,
  OptimizationStrategy,
} from '../types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = Math.max(1e-4, edge1 - edge0);
  const t = Math.max(0, Math.min(1, (x - edge0) / span));
  return t * t * (3 - 2 * t);
}

/**
 * Strategy 2: PFM + TPS Hierarchical Decoupled Control
 * Partitions the line cycle by instantaneous voltage gain M(theta) = v_g(theta) / (n * V_dc):
 * - High-voltage / peak-power zone (M >= gainThresholdHigh): lock f_s near efficient base frequency,
 *   minimize inner phase-shift angles toward full duty, let outer phase shift phi transfer power.
 * - Low-voltage / zero-crossing zone (M <= gainThresholdLow): smoothly elevate f_s (up to f_max,
 *   respecting maxFreqSlope_kHzPerDeg) and introduce inner phase-shift D1, D2 to match port voltages,
 *   suppress circulating current, and maintain ZVS.
 */
export const pfmTpsDecoupledStrategy: OptimizationStrategy = {
  id: 'pfm_tps_decoupled',
  name: '方案 2：变频-移相分层解耦法 (PFM + TPS)',
  shortName: 'PFM+TPS解耦',
  badge: '工程实用',
  description:
    '按瞬时电压增益 M(θ)=v_g/(n·V_dc) 分区解耦：波峰高压区锁定基准高效频率并趋近满占空比、以外移相 φ 主导传输；低压过零区按斜率上限平滑抬频并引入内移相角匹配电压，兼顾 EMI 频带与宽范围 ZVS。',
  isHeavy: false,
  supportsObjective: true,
  defaultConfig: {
    zeroCrossingThresholdPct: 4,
    gainThresholdLow: 0.65,
    gainThresholdHigh: 0.92,
    maxFreqSlope_kHzPerDeg: 2.5,
    smoothnessWeight: 0.15,
  },
  solve(input: OptimizationInput): OptimizationRunResult {
    const t0 = nowMs();
    const { params, bounds, objective, samplePoints = 180, strategyConfig } = input;
    const resolved = resolveStrategyBounds(params, bounds);

    const mLow = Math.max(0.15, Math.min(1.2, strategyConfig?.gainThresholdLow ?? 0.65));
    const mHigh = Math.max(mLow + 0.08, Math.min(1.5, strategyConfig?.gainThresholdHigh ?? 0.92));
    const maxSlope = Math.max(0.2, Math.min(20, strategyConfig?.maxFreqSlope_kHzPerDeg ?? 2.5));
    const smoothnessWeight = strategyConfig?.smoothnessWeight ?? 0.15;
    const zvsPenalty_W = strategyConfig?.zvsPenalty_W ?? 35;

    // Determine efficient base frequency at peak phase (theta = 90 deg)
    const nominalFs = Math.min(resolved.fHi, Math.max(resolved.fLo, params.fSw_kHz));
    let peakFs = nominalFs;
    let bestPeakCost = Infinity;
    const peakCandidates = 10;
    for (let i = 0; i < peakCandidates; i++) {
      const fCand =
        resolved.fLo + ((Math.min(resolved.fHi, nominalFs * 1.25) - resolved.fLo) * i) / (peakCandidates - 1);
      const m = evaluatePhasePointMetrics(params, 90, fCand, resolved.aPriLo, resolved.aSecLo, {
        computePeak: false,
        phiMax_deg: resolved.phiMax_deg,
      });
      const cost = computeObjectiveCost(m, null, resolved, objective, {
        smoothnessWeight: 0,
        zvsPenalty_W,
      });
      if (cost < bestPeakCost) {
        bestPeakCost = cost;
        peakFs = fCand;
      }
    }

    // Target high-frequency ceiling for low-voltage zone (cap to avoid excessive switching/gate loss)
    const lowZoneTargetFs = Math.min(resolved.fHi, Math.max(peakFs, peakFs + 0.55 * (resolved.fHi - peakFs)));
    const N = Math.max(18, Math.min(360, Math.round(samplePoints / 2) * 2));
    const dTheta = 180 / N;
    const maxDeltaFsPerStep = maxSlope * dTheta;

    const { trajectory, cancelled } = solveQuarterCycleSymmetric(
      params,
      samplePoints,
      resolved,
      strategyConfig,
      ({ thetaDeg, vGrid_V, vPriRef_V, prevControl }) => {
        const gainM = vPriRef_V > 1e-3 ? vGrid_V / vPriRef_V : 0;
        // blend = 0 in high-voltage zone (M >= mHigh), 1 in low-voltage zone (M <= mLow)
        const lowZoneBlend = 1 - smoothstep(mLow, mHigh, gainM);

        // Decoupled target frequency
        let targetFs = peakFs + lowZoneBlend * (lowZoneTargetFs - peakFs);
        if (prevControl) {
          const delta = targetFs - prevControl.fs;
          if (Math.abs(delta) > maxDeltaFsPerStep) {
            targetFs = prevControl.fs + Math.sign(delta) * maxDeltaFsPerStep;
          }
        }
        targetFs = Math.min(resolved.fHi, Math.max(resolved.fLo, targetFs));

        // Decoupled target inner phase-shift angles
        const matched = computeVoltageMatchedInnerAngles(vPriRef_V, vGrid_V, resolved);
        const targetD1 = resolved.aPriLo + lowZoneBlend * (matched.D1 - resolved.aPriLo);
        const targetD2 =
          gainM > 1.05
            ? matched.D2
            : resolved.aSecLo + lowZoneBlend * 0.5 * (matched.D2 - resolved.aSecLo);

        let best = clampControl({ fs: targetFs, D1: targetD1, D2: targetD2 }, resolved);
        let bestMetrics = evaluatePhasePointMetrics(params, thetaDeg, best.fs, best.D1, best.D2, {
          computePeak: false,
          phiMax_deg: resolved.phiMax_deg,
        });
        let bestCost = computeObjectiveCost(bestMetrics, prevControl, resolved, objective, {
          smoothnessWeight,
          zvsPenalty_W,
        });

        // If power-limited at this frequency, step frequency down toward fLo to restore power transfer
        if (bestMetrics.powerLimited && best.fs > resolved.fLo + 0.5) {
          for (const ratio of [0.75, 0.5, 0.25, 0]) {
            const tryFs = resolved.fLo + ratio * (best.fs - resolved.fLo);
            const cand = clampControl({ fs: tryFs, D1: resolved.aPriLo, D2: resolved.aSecLo }, resolved);
            const m = evaluatePhasePointMetrics(params, thetaDeg, cand.fs, cand.D1, cand.D2, {
              computePeak: false,
              phiMax_deg: resolved.phiMax_deg,
            });
            const c = computeObjectiveCost(m, prevControl, resolved, objective, {
              smoothnessWeight,
              zvsPenalty_W,
            });
            if (c < bestCost) {
              best = cand;
              bestMetrics = m;
              bestCost = c;
            }
            if (!m.powerLimited) break;
          }
        }

        // Light local trim within slope-safe neighborhood to refine ZVS & loss without losing decoupling
        const dfTrim = Math.min(3, maxDeltaFsPerStep);
        const trimNeighbors: ControlPoint[] = [
          { fs: best.fs, D1: best.D1 + 4, D2: best.D2 },
          { fs: best.fs, D1: best.D1 - 4, D2: best.D2 },
          { fs: best.fs, D1: best.D1, D2: best.D2 + 4 },
          { fs: best.fs, D1: best.D1, D2: best.D2 - 4 },
          { fs: best.fs + dfTrim, D1: best.D1, D2: best.D2 },
          { fs: best.fs - dfTrim, D1: best.D1, D2: best.D2 },
        ];
        for (const raw of trimNeighbors) {
          const cand = clampControl(raw, resolved);
          if (prevControl && Math.abs(cand.fs - prevControl.fs) > maxDeltaFsPerStep + 1e-6) {
            continue;
          }
          const m = evaluatePhasePointMetrics(params, thetaDeg, cand.fs, cand.D1, cand.D2, {
            computePeak: false,
            phiMax_deg: resolved.phiMax_deg,
          });
          const c = computeObjectiveCost(m, prevControl, resolved, objective, {
            smoothnessWeight,
            zvsPenalty_W,
          });
          if (c < bestCost - 1e-6) {
            best = cand;
            bestCost = c;
          }
        }

        return {
          fs: Math.round(best.fs * 2) / 2,
          D1: Math.round(best.D1 * 2) / 2,
          D2: Math.round(best.D2 * 2) / 2,
        };
      },
      {
        isCancelled: input.isCancelled,
        onProgress: (done, total) =>
          input.onProgress?.({ done, total, strategyId: 'pfm_tps_decoupled' }),
      },
    );

    const solveTimeMs = nowMs() - t0;
    return {
      valid: !cancelled && trajectory.length > 0,
      cancelled,
      strategyId: 'pfm_tps_decoupled',
      strategyName: pfmTpsDecoupledStrategy.name,
      objective,
      trajectory,
      summary: buildOptimizationSummary(trajectory, solveTimeMs),
    };
  },
};
