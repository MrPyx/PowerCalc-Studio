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

function makeGrid(lo: number, hi: number, count: number): number[] {
  if (hi - lo < 1e-6 || count <= 1) return [lo];
  const arr: number[] = [];
  for (let i = 0; i < count; i++) {
    arr.push(lo + ((hi - lo) * i) / (count - 1));
  }
  return arr;
}

/**
 * Strategy 3: Adaptive Coarse-to-Fine Grid + Coordinate Descent (Deterministic Global Reference)
 * 100% deterministic and reproducible. Performs a coarse 3D grid scan over (f_s, D1, D2)
 * with analytical phi inversion, retains distinct top seeds + warm-start seed, then executes
 * 3 rounds of decaying-step coordinate & coupled-diagonal refinement.
 */
export const adaptiveGridCoordStrategy: OptimizationStrategy = {
  id: 'adaptive_grid_coord',
  name: '方案 3：自适应粗精网格 + 坐标轮换寻优',
  shortName: '粗精网格+坐标',
  badge: '确定性全局',
  description:
    '无随机性、结果 100% 可复现的高精度离线参考解：先对降维后的 (f_s, D1, D2) 粗网格全局扫描过滤可行域与 ZVS 断崖，再结合热启动种子执行 3 轮步长递减的坐标轮换与对角耦合精搜。',
  isHeavy: true,
  supportsObjective: true,
  defaultConfig: {
    zeroCrossingThresholdPct: 4,
    gridDensity: 'standard',
    smoothnessWeight: 0.12,
    zvsPenalty_W: 35,
  },
  solve(input: OptimizationInput): OptimizationRunResult {
    const t0 = nowMs();
    const { params, bounds, objective, samplePoints = 180, strategyConfig } = input;
    const resolved = resolveStrategyBounds(params, bounds);
    const isFine = strategyConfig?.gridDensity === 'fine';
    const smoothnessWeight = strategyConfig?.smoothnessWeight ?? 0.12;
    const zvsPenalty_W = strategyConfig?.zvsPenalty_W ?? 35;

    const fCount = isFine ? 14 : 10;
    const fSamples: number[] = [];
    for (let i = 0; i < fCount; i++) {
      const t = fCount > 1 ? i / (fCount - 1) : 0;
      fSamples.push(resolved.fLo + (resolved.fHi - resolved.fLo) * (0.45 * t + 0.55 * t * t));
    }
    const nominalFs = Math.min(resolved.fHi, Math.max(resolved.fLo, params.fSw_kHz));
    if (!fSamples.some((f) => Math.abs(f - nominalFs) < 0.5)) {
      fSamples.push(nominalFs);
    }

    const d1Samples = makeGrid(resolved.aPriLo, resolved.aPriHi, isFine ? 8 : 6);
    const d2Samples = makeGrid(resolved.aSecLo, resolved.aSecHi, isFine ? 6 : 5);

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

    const stepSchedule: Array<[number, number, number]> = isFine
      ? [
          [8, 12, 12],
          [2.5, 4, 4],
          [0.5, 1, 1],
        ]
      : [
          [8, 12, 12],
          [2.5, 4, 4],
          [1, 1.5, 1.5],
        ];

    // Solve every 2nd slice in standard mode (45 quarter bins) and interpolate smoothly, or every slice in fine mode
    const binCount = isFine ? 90 : 45;
    const binCache = new Map<number, ControlPoint>();

    const { trajectory, cancelled } = solveQuarterCycleSymmetric(
      params,
      samplePoints,
      resolved,
      strategyConfig,
      ({ thetaDeg, vGrid_V, vPriRef_V, prevControl }) => {
        const bin = Math.min(binCount - 1, Math.max(0, Math.floor((thetaDeg / 90) * binCount)));
        const cached = binCache.get(bin);
        if (cached) return cached;

        // Stage 1: Coarse 3D grid scan
        const seeds: Array<{ ctrl: ControlPoint; cost: number }> = [];
        const pushSeed = (ctrl: ControlPoint, cost: number) => {
          if (seeds.length < 2) {
            seeds.push({ ctrl, cost });
            seeds.sort((a, b) => a.cost - b.cost);
            return;
          }
          if (cost >= seeds[seeds.length - 1].cost) return;
          const nearIdx = seeds.findIndex(
            (s) =>
              Math.abs(s.ctrl.fs - ctrl.fs) < 8 &&
              Math.abs(s.ctrl.D1 - ctrl.D1) < 18 &&
              Math.abs(s.ctrl.D2 - ctrl.D2) < 18,
          );
          if (nearIdx >= 0) {
            if (cost < seeds[nearIdx].cost) {
              seeds[nearIdx] = { ctrl, cost };
              seeds.sort((a, b) => a.cost - b.cost);
            }
            return;
          }
          seeds[seeds.length - 1] = { ctrl, cost };
          seeds.sort((a, b) => a.cost - b.cost);
        };

        for (let fi = 0; fi < fSamples.length; fi++) {
          const fs = fSamples[fi];
          for (let i1 = 0; i1 < d1Samples.length; i1++) {
            const D1 = d1Samples[i1];
            for (let i2 = 0; i2 < d2Samples.length; i2++) {
              const D2 = d2Samples[i2];
              const ctrl = { fs, D1, D2 };
              pushSeed(ctrl, evalCost(thetaDeg, ctrl, prevControl));
            }
          }
        }

        // Inject warm-start seed and analytical voltage-matched seed
        const matched = computeVoltageMatchedInnerAngles(vPriRef_V, vGrid_V, resolved);
        const extraSeeds: ControlPoint[] = [
          clampControl({ fs: nominalFs, D1: matched.D1, D2: matched.D2 }, resolved),
        ];
        if (prevControl) {
          extraSeeds.push(clampControl(prevControl, resolved));
        }
        for (const es of extraSeeds) {
          seeds.push({ ctrl: es, cost: evalCost(thetaDeg, es, prevControl) });
        }

        // Stage 2: Decaying-step coordinate + coupled diagonal descent
        let globalBest = seeds[0];
        for (const seed of seeds) {
          let curCtrl = seed.ctrl;
          let curCost = seed.cost;

          for (const [df, dd1, dd2] of stepSchedule) {
            let improved = true;
            let iter = 0;
            while (improved && iter < 6) {
              improved = false;
              iter++;
              const neighbors: ControlPoint[] = [
                { fs: curCtrl.fs + df, D1: curCtrl.D1, D2: curCtrl.D2 },
                { fs: curCtrl.fs - df, D1: curCtrl.D1, D2: curCtrl.D2 },
                { fs: curCtrl.fs, D1: curCtrl.D1 + dd1, D2: curCtrl.D2 },
                { fs: curCtrl.fs, D1: curCtrl.D1 - dd1, D2: curCtrl.D2 },
                { fs: curCtrl.fs, D1: curCtrl.D1, D2: curCtrl.D2 + dd2 },
                { fs: curCtrl.fs, D1: curCtrl.D1, D2: curCtrl.D2 - dd2 },
                { fs: curCtrl.fs + df, D1: curCtrl.D1 - dd1, D2: curCtrl.D2 },
                { fs: curCtrl.fs - df, D1: curCtrl.D1 + dd1, D2: curCtrl.D2 },
              ];
              for (const raw of neighbors) {
                const cand = clampControl(raw, resolved);
                if (
                  Math.abs(cand.fs - curCtrl.fs) < 1e-6 &&
                  Math.abs(cand.D1 - curCtrl.D1) < 1e-6 &&
                  Math.abs(cand.D2 - curCtrl.D2) < 1e-6
                ) {
                  continue;
                }
                const cost = evalCost(thetaDeg, cand, prevControl);
                if (cost < curCost - 1e-6) {
                  curCtrl = cand;
                  curCost = cost;
                  improved = true;
                }
              }
            }
          }

          if (curCost < globalBest.cost) {
            globalBest = { ctrl: curCtrl, cost: curCost };
          }
        }

        const snapped: ControlPoint = {
          fs: Math.round(globalBest.ctrl.fs * 2) / 2,
          D1: Math.round(globalBest.ctrl.D1 * 2) / 2,
          D2: Math.round(globalBest.ctrl.D2 * 2) / 2,
        };
        binCache.set(bin, snapped);
        return snapped;
      },
      {
        isCancelled: input.isCancelled,
        onProgress: (done, total) =>
          input.onProgress?.({ done, total, strategyId: 'adaptive_grid_coord' }),
      },
    );

    const solveTimeMs = nowMs() - t0;
    return {
      valid: !cancelled && trajectory.length > 0,
      cancelled,
      strategyId: 'adaptive_grid_coord',
      strategyName: adaptiveGridCoordStrategy.name,
      objective,
      trajectory,
      summary: buildOptimizationSummary(trajectory, solveTimeMs),
    };
  },
};
