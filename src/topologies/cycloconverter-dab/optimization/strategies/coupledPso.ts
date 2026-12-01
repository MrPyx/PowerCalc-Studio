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

/** Deterministic Mulberry32 PRNG for reproducible PSO runs */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Strategy 4: Fully Coupled Particle Swarm Optimization (PSO)
 * Linearly decreasing inertia weight w(t) from 0.78 -> 0.35, warm-start seeding around
 * previous phase solution + analytical voltage-matched seeds, optimizing (f_s, D1, D2)
 * with analytical phi inversion and multi-objective cost (loss/current + ZVS + smoothness).
 */
export const coupledPsoStrategy: OptimizationStrategy = {
  id: 'coupled_pso',
  name: '方案 4：全耦合粒子群优化 (PSO 多目标寻优)',
  shortName: '全耦合 PSO',
  badge: '全局非线性',
  description:
    '针对含高次谐波与完整 MOSFET/磁件损耗模型的强非线性空间，采用惯性权重线性递减的粒子群算法（结合上一相位点热启动粒子）全局搜索 (f_s, D1, D2) 并反解 φ，支持快速/精细档位与粒子数调节。',
  isHeavy: true,
  supportsObjective: true,
  defaultConfig: {
    zeroCrossingThresholdPct: 4,
    psoPreset: 'fast',
    psoParticles: 20,
    psoIterations: 24,
    smoothnessWeight: 0.16,
    zvsPenalty_W: 40,
  },
  solve(input: OptimizationInput): OptimizationRunResult {
    const t0 = nowMs();
    const { params, bounds, objective, samplePoints = 180, strategyConfig } = input;
    const resolved = resolveStrategyBounds(params, bounds);

    const preset = strategyConfig?.psoPreset ?? 'fast';
    const defaultParticles = preset === 'fine' ? 32 : 20;
    const defaultIters = preset === 'fine' ? 36 : 24;
    const nParticles = Math.max(8, Math.min(80, Math.round(strategyConfig?.psoParticles ?? defaultParticles)));
    const nIters = Math.max(8, Math.min(100, Math.round(strategyConfig?.psoIterations ?? defaultIters)));
    const smoothnessWeight = strategyConfig?.smoothnessWeight ?? 0.16;
    const zvsPenalty_W = strategyConfig?.zvsPenalty_W ?? 40;

    const fSpan = Math.max(1e-3, resolved.fHi - resolved.fLo);
    const d1Span = Math.max(1e-3, resolved.aPriHi - resolved.aPriLo);
    const d2Span = Math.max(1e-3, resolved.aSecHi - resolved.aSecLo);
    const vMaxF = fSpan * 0.25;
    const vMaxD1 = d1Span * 0.25;
    const vMaxD2 = d2Span * 0.25;
    const nominalFs = Math.min(resolved.fHi, Math.max(resolved.fLo, params.fSw_kHz));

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

    const binCount = preset === 'fine' ? 60 : 45;
    const binCache = new Map<number, ControlPoint>();

    const { trajectory, cancelled } = solveQuarterCycleSymmetric(
      params,
      samplePoints,
      resolved,
      strategyConfig,
      ({ index, thetaDeg, vGrid_V, vPriRef_V, prevControl }) => {
        const bin = Math.min(binCount - 1, Math.max(0, Math.floor((thetaDeg / 90) * binCount)));
        const cached = binCache.get(bin);
        if (cached) return cached;

        const rand = createSeededRng(1337 + index * 7919);
        const matched = computeVoltageMatchedInnerAngles(vPriRef_V, vGrid_V, resolved);

        const pos: ControlPoint[] = new Array(nParticles);
        const vel: ControlPoint[] = new Array(nParticles);
        const pBest: ControlPoint[] = new Array(nParticles);
        const pBestCost: number[] = new Array(nParticles);

        let gBest: ControlPoint = clampControl(
          prevControl ?? { fs: nominalFs, D1: matched.D1, D2: matched.D2 },
          resolved,
        );
        let gBestCost = Infinity;

        // Initialize swarm with warm-start particles + analytical seeds + uniform exploration
        const warmCount = prevControl ? Math.max(2, Math.floor(nParticles * 0.25)) : 0;
        const analyticalCount = Math.max(2, Math.floor(nParticles * 0.15));

        for (let p = 0; p < nParticles; p++) {
          let init: ControlPoint;
          if (p === 0 && prevControl) {
            init = { ...prevControl };
          } else if (p < warmCount && prevControl) {
            init = {
              fs: prevControl.fs + (rand() - 0.5) * fSpan * 0.2,
              D1: prevControl.D1 + (rand() - 0.5) * d1Span * 0.2,
              D2: prevControl.D2 + (rand() - 0.5) * d2Span * 0.2,
            };
          } else if (p < warmCount + analyticalCount) {
            const frac = (p - warmCount) / Math.max(1, analyticalCount);
            init = {
              fs: resolved.fLo + frac * fSpan * 0.75,
              D1: matched.D1 + (rand() - 0.5) * 16,
              D2: matched.D2 + (rand() - 0.5) * 16,
            };
          } else {
            init = {
              fs: resolved.fLo + rand() * fSpan,
              D1: resolved.aPriLo + rand() * d1Span,
              D2: resolved.aSecLo + rand() * d2Span,
            };
          }

          pos[p] = clampControl(init, resolved);
          vel[p] = {
            fs: (rand() - 0.5) * vMaxF * 0.5,
            D1: (rand() - 0.5) * vMaxD1 * 0.5,
            D2: (rand() - 0.5) * vMaxD2 * 0.5,
          };
          pBest[p] = { ...pos[p] };
          const cost = evalCost(thetaDeg, pos[p], prevControl);
          pBestCost[p] = cost;
          if (cost < gBestCost) {
            gBestCost = cost;
            gBest = { ...pos[p] };
          }
        }

        // Main PSO loop with linearly decreasing inertia weight
        const wMax = 0.78;
        const wMin = 0.35;
        const c1 = 1.5;
        const c2 = 1.6;

        for (let iter = 0; iter < nIters; iter++) {
          const w = wMax - ((wMax - wMin) * iter) / Math.max(1, nIters - 1);
          for (let p = 0; p < nParticles; p++) {
            const r1 = rand();
            const r2 = rand();

            const vF = Math.max(
              -vMaxF,
              Math.min(
                vMaxF,
                w * vel[p].fs + c1 * r1 * (pBest[p].fs - pos[p].fs) + c2 * r2 * (gBest.fs - pos[p].fs),
              ),
            );
            const vD1 = Math.max(
              -vMaxD1,
              Math.min(
                vMaxD1,
                w * vel[p].D1 + c1 * r1 * (pBest[p].D1 - pos[p].D1) + c2 * r2 * (gBest.D1 - pos[p].D1),
              ),
            );
            const vD2 = Math.max(
              -vMaxD2,
              Math.min(
                vMaxD2,
                w * vel[p].D2 + c1 * r1 * (pBest[p].D2 - pos[p].D2) + c2 * r2 * (gBest.D2 - pos[p].D2),
              ),
            );

            vel[p] = { fs: vF, D1: vD1, D2: vD2 };
            pos[p] = clampControl(
              {
                fs: pos[p].fs + vF,
                D1: pos[p].D1 + vD1,
                D2: pos[p].D2 + vD2,
              },
              resolved,
            );

            const cost = evalCost(thetaDeg, pos[p], prevControl);
            if (cost < pBestCost[p]) {
              pBestCost[p] = cost;
              pBest[p] = { ...pos[p] };
              if (cost < gBestCost) {
                gBestCost = cost;
                gBest = { ...pos[p] };
              }
            }
          }
        }

        // One-pass local polish on global best particle to eliminate stochastic jitter
        for (const [df, dd1, dd2] of [
          [2, 3, 3],
          [0.5, 1, 1],
        ] as Array<[number, number, number]>) {
          const neighbors: ControlPoint[] = [
            { fs: gBest.fs + df, D1: gBest.D1, D2: gBest.D2 },
            { fs: gBest.fs - df, D1: gBest.D1, D2: gBest.D2 },
            { fs: gBest.fs, D1: gBest.D1 + dd1, D2: gBest.D2 },
            { fs: gBest.fs, D1: gBest.D1 - dd1, D2: gBest.D2 },
            { fs: gBest.fs, D1: gBest.D1, D2: gBest.D2 + dd2 },
            { fs: gBest.fs, D1: gBest.D1, D2: gBest.D2 - dd2 },
          ];
          for (const raw of neighbors) {
            const cand = clampControl(raw, resolved);
            const cost = evalCost(thetaDeg, cand, prevControl);
            if (cost < gBestCost - 1e-6) {
              gBest = cand;
              gBestCost = cost;
            }
          }
        }

        const snapped: ControlPoint = {
          fs: Math.round(gBest.fs * 2) / 2,
          D1: Math.round(gBest.D1 * 2) / 2,
          D2: Math.round(gBest.D2 * 2) / 2,
        };
        binCache.set(bin, snapped);
        return snapped;
      },
      {
        isCancelled: input.isCancelled,
        onProgress: (done, total) =>
          input.onProgress?.({ done, total, strategyId: 'coupled_pso' }),
      },
    );

    const solveTimeMs = nowMs() - t0;
    return {
      valid: !cancelled && trajectory.length > 0,
      cancelled,
      strategyId: 'coupled_pso',
      strategyName: coupledPsoStrategy.name,
      objective,
      trajectory,
      summary: buildOptimizationSummary(trajectory, solveTimeMs),
    };
  },
};
