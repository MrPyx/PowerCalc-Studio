import { optimizeSinglePhasePointLegacy } from '../../engine';
import {
  buildOptimizationSummary,
  computeResonantFreqKHz,
  nowMs,
  resolveStrategyBounds,
  solveQuarterCycleSymmetric,
} from '../guardrails';
import type { OptimizationInput, OptimizationRunResult, OptimizationStrategy } from '../types';

/**
 * Legacy Default Strategy:
 * Preserves the original per-phase 3D grid + coordinate search algorithm (45 quarter bins)
 * so existing plugin behavior has zero regression.
 */
export const legacyDefaultStrategy: OptimizationStrategy = {
  id: 'legacy_default',
  name: '默认方案：原版逐相位 3D 寻优',
  shortName: '默认原版',
  badge: '默认',
  description:
    '保留插件原有逐相位 12×7×5 粗网格 + 多步长坐标精搜（45 分箱对称加速），直接最小化瞬时总损耗，确保与历史版本行为零回归。',
  isHeavy: false,
  supportsObjective: false,
  defaultConfig: {
    zeroCrossingThresholdPct: 4,
  },
  solve(input: OptimizationInput): OptimizationRunResult {
    const t0 = nowMs();
    const { params, bounds, objective, samplePoints = 180, strategyConfig } = input;
    const resolved = resolveStrategyBounds(params, bounds);
    const fRes_kHz = computeResonantFreqKHz(params);

    // Preserve 45 quarter-cycle bin memoization from the original implementation
    const QUARTER_BINS = 45;
    const binCache = new Map<number, { fs: number; D1: number; D2: number }>();

    const { trajectory, cancelled } = solveQuarterCycleSymmetric(
      params,
      samplePoints,
      resolved,
      strategyConfig,
      ({ thetaDeg }) => {
        const bin = Math.min(QUARTER_BINS - 1, Math.max(0, Math.floor((thetaDeg / 90) * QUARTER_BINS)));
        let cached = binCache.get(bin);
        if (!cached) {
          const binCenterDeg = Math.max(0.5, ((bin + 0.5) / QUARTER_BINS) * 90);
          const binMaxDeg = Math.min(90, ((bin + 1) / QUARTER_BINS) * 90);
          const sinTheta = Math.sin((binCenterDeg * Math.PI) / 180);
          const sinThetaMax = Math.sin((binMaxDeg * Math.PI) / 180);
          const opt = optimizeSinglePhasePointLegacy(params, sinTheta, sinThetaMax, fRes_kHz, bounds);
          cached = { fs: opt.fSw_kHz, D1: opt.alphaPri_deg, D2: opt.alphaSec_deg };
          binCache.set(bin, cached);
        }
        return cached;
      },
      {
        isCancelled: input.isCancelled,
        onProgress: (done, total) =>
          input.onProgress?.({ done, total, strategyId: 'legacy_default' }),
      },
    );

    const solveTimeMs = nowMs() - t0;
    return {
      valid: !cancelled && trajectory.length > 0,
      cancelled,
      strategyId: 'legacy_default',
      strategyName: legacyDefaultStrategy.name,
      objective,
      trajectory,
      summary: buildOptimizationSummary(trajectory, solveTimeMs),
    };
  },
};
