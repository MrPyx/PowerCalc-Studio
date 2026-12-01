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

/**
 * Strategy 1: Fixed-Frequency Analytical / Fast KKT Minimum Current Stress
 * Locks f_s to the user's nominal switching frequency (clamped to inductive region)
 * and rapidly solves optimal (D1, D2, phi) using voltage-matched KKT initialization
 * + fast 2D coordinate polish.
 */
export const fixedFreqKktStrategy: OptimizationStrategy = {
  id: 'fixed_freq_kkt',
  name: '方案 1：定频解析 / 快速 KKT 最小电流法',
  shortName: '定频 KKT',
  badge: '极速',
  description:
    '锁定用户设定的基准开关频率 f_s，基于原副边电压幅值匹配解析初值 + 快速二维 KKT/坐标微调求解最优内外移相角 (D1, D2, φ)，毫秒级响应，适合实时拖动滑块预览。',
  isHeavy: false,
  supportsObjective: true,
  defaultConfig: {
    zeroCrossingThresholdPct: 4,
    smoothnessWeight: 0.08,
  },
  solve(input: OptimizationInput): OptimizationRunResult {
    const t0 = nowMs();
    const { params, bounds, objective, samplePoints = 180, strategyConfig } = input;
    const resolved = resolveStrategyBounds(params, bounds);
    // Lock switching frequency to user's nominal fSw_kHz (kept inside inductive bounds)
    const fixedFs = Math.min(resolved.fHi, Math.max(resolved.fLo, params.fSw_kHz));
    const smoothnessWeight = strategyConfig?.smoothnessWeight ?? 0.08;
    const zvsPenalty_W = strategyConfig?.zvsPenalty_W ?? 35;

    const evalCost = (
      thetaDeg: number,
      ctrl: ControlPoint,
      prevControl: ControlPoint | null,
    ): number => {
      const m = evaluatePhasePointMetrics(params, thetaDeg, ctrl.fs, ctrl.D1, ctrl.D2, {
        computePeak: false,
        phiMax_deg: resolved.phiMax_deg,
      });
      return computeObjectiveCost(m, prevControl, resolved, objective, {
        smoothnessWeight,
        zvsPenalty_W,
      });
    };

    const { trajectory, cancelled } = solveQuarterCycleSymmetric(
      params,
      samplePoints,
      resolved,
      strategyConfig,
      ({ thetaDeg, vGrid_V, vPriRef_V, prevControl }) => {
        const matched = computeVoltageMatchedInnerAngles(vPriRef_V, vGrid_V, resolved);
        const candidates: ControlPoint[] = [
          { fs: fixedFs, D1: matched.D1, D2: matched.D2 },
          { fs: fixedFs, D1: resolved.aPriLo, D2: resolved.aSecLo },
        ];
        if (prevControl) {
          candidates.push({ fs: fixedFs, D1: prevControl.D1, D2: prevControl.D2 });
        }

        let best = clampControl(candidates[0], resolved);
        let bestCost = evalCost(thetaDeg, best, prevControl);
        for (let i = 1; i < candidates.length; i++) {
          const c = clampControl(candidates[i], resolved);
          const cost = evalCost(thetaDeg, c, prevControl);
          if (cost < bestCost) {
            best = c;
            bestCost = cost;
          }
        }

        // Fast 2D KKT local refinement on (D1, D2)
        const steps = [12, 4, 1];
        for (const step of steps) {
          let improved = true;
          let iter = 0;
          while (improved && iter < 5) {
            improved = false;
            iter++;
            const neighbors: ControlPoint[] = [
              { fs: fixedFs, D1: best.D1 + step, D2: best.D2 },
              { fs: fixedFs, D1: best.D1 - step, D2: best.D2 },
              { fs: fixedFs, D1: best.D1, D2: best.D2 + step },
              { fs: fixedFs, D1: best.D1, D2: best.D2 - step },
            ];
            for (const raw of neighbors) {
              const cand = clampControl(raw, resolved);
              if (Math.abs(cand.D1 - best.D1) < 1e-6 && Math.abs(cand.D2 - best.D2) < 1e-6) {
                continue;
              }
              const cost = evalCost(thetaDeg, cand, prevControl);
              if (cost < bestCost - 1e-6) {
                best = cand;
                bestCost = cost;
                improved = true;
              }
            }
          }
        }

        return {
          fs: fixedFs,
          D1: Math.round(best.D1 * 2) / 2,
          D2: Math.round(best.D2 * 2) / 2,
        };
      },
      {
        isCancelled: input.isCancelled,
        onProgress: (done, total) =>
          input.onProgress?.({ done, total, strategyId: 'fixed_freq_kkt' }),
      },
    );

    const solveTimeMs = nowMs() - t0;
    return {
      valid: !cancelled && trajectory.length > 0,
      cancelled,
      strategyId: 'fixed_freq_kkt',
      strategyName: fixedFreqKktStrategy.name,
      objective,
      trajectory,
      summary: buildOptimizationSummary(trajectory, solveTimeMs),
    };
  },
};
