/// <reference lib="webworker" />

import type { CycloconverterDabParams } from '../engine';
import { runAllStrategiesComparison, runOptimizationStrategy } from './registry';
import type {
  OptimizationBounds,
  OptimizationObjective,
  OptimizationRunResult,
  OptimizationStrategyId,
  StrategyConfig,
} from './types';

export type CycloWorkerRequest =
  | {
      jobId: number;
      kind: 'single';
      strategyId: OptimizationStrategyId;
      params: CycloconverterDabParams;
      bounds?: OptimizationBounds;
      objective: OptimizationObjective;
      samplePoints?: number;
      strategyConfig?: StrategyConfig;
    }
  | {
      jobId: number;
      kind: 'compare_all';
      strategyIds: OptimizationStrategyId[];
      params: CycloconverterDabParams;
      bounds?: OptimizationBounds;
      objective: OptimizationObjective;
      samplePoints?: number;
      strategyConfig?: StrategyConfig;
    };

export type CycloWorkerReply =
  | {
      jobId: number;
      kind: 'progress';
      done: number;
      total: number;
      strategyId: OptimizationStrategyId;
    }
  | {
      jobId: number;
      kind: 'single_done';
      result?: OptimizationRunResult;
      error?: string;
    }
  | {
      jobId: number;
      kind: 'compare_done';
      results?: OptimizationRunResult[];
      error?: string;
    };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<CycloWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.kind === 'single') {
      const result = runOptimizationStrategy(req.strategyId, {
        params: req.params,
        bounds: req.bounds,
        objective: req.objective,
        samplePoints: req.samplePoints ?? 180,
        strategyConfig: req.strategyConfig,
        onProgress: (p) => {
          const msg: CycloWorkerReply = {
            jobId: req.jobId,
            kind: 'progress',
            done: p.done,
            total: p.total,
            strategyId: p.strategyId,
          };
          ctx.postMessage(msg);
        },
      });
      const reply: CycloWorkerReply = {
        jobId: req.jobId,
        kind: 'single_done',
        result,
      };
      ctx.postMessage(reply);
    } else if (req.kind === 'compare_all') {
      const results = runAllStrategiesComparison(
        req.strategyIds,
        {
          params: req.params,
          bounds: req.bounds,
          objective: req.objective,
          samplePoints: req.samplePoints ?? 180,
          strategyConfig: req.strategyConfig,
        },
        (done, total, strategyId) => {
          const msg: CycloWorkerReply = {
            jobId: req.jobId,
            kind: 'progress',
            done,
            total,
            strategyId,
          };
          ctx.postMessage(msg);
        },
      );
      const reply: CycloWorkerReply = {
        jobId: req.jobId,
        kind: 'compare_done',
        results,
      };
      ctx.postMessage(reply);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const reply: CycloWorkerReply =
      req.kind === 'single'
        ? { jobId: req.jobId, kind: 'single_done', error: message }
        : { jobId: req.jobId, kind: 'compare_done', error: message };
    ctx.postMessage(reply);
  }
};
