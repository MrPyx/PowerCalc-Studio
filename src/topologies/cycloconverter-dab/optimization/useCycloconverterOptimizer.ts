import { useCallback, useEffect, useRef, useState } from 'react';
import type { CycloconverterDabParams } from '../engine';
import type { CycloWorkerReply, CycloWorkerRequest } from './optimizerWorker';
import CycloOptimizerWorker from './optimizerWorker?worker&inline';
import { runAllStrategiesComparison, runOptimizationStrategy } from './registry';
import type {
  OptimizationBounds,
  OptimizationObjective,
  OptimizationProgress,
  OptimizationRunResult,
  OptimizationStrategyId,
  StrategyConfig,
} from './types';

export function useCycloconverterOptimizer() {
  const [activeResult, setActiveResult] = useState<OptimizationRunResult | null>(null);
  const [comparisonResults, setComparisonResults] = useState<OptimizationRunResult[]>([]);
  const [running, setRunning] = useState(false);
  const [runningMode, setRunningMode] = useState<'single' | 'compare' | null>(null);
  const [progress, setProgress] = useState<OptimizationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const workerFailedRef = useRef(false);
  const jobSeqRef = useRef(0);
  const activeJobIdRef = useRef(0);
  const pendingFallbackRef = useRef<(() => void) | null>(null);

  const ensureWorker = useCallback((): Worker | null => {
    if (workerFailedRef.current) return null;
    if (workerRef.current) return workerRef.current;
    try {
      const worker = new CycloOptimizerWorker();
      worker.onmessage = (e: MessageEvent<CycloWorkerReply>) => {
        const msg = e.data;
        if (msg.jobId !== activeJobIdRef.current) return;

        if (msg.kind === 'progress') {
          setProgress({
            done: msg.done,
            total: msg.total,
            strategyId: msg.strategyId,
          });
          return;
        }

        pendingFallbackRef.current = null;
        setRunning(false);
        setRunningMode(null);
        setProgress(null);

        if (msg.error) {
          setError(msg.error);
          return;
        }

        if (msg.kind === 'single_done' && msg.result) {
          setError(null);
          setActiveResult(msg.result);
        } else if (msg.kind === 'compare_done' && msg.results) {
          setError(null);
          setComparisonResults(msg.results);
        }
      };

      worker.onerror = () => {
        workerFailedRef.current = true;
        worker.terminate();
        if (workerRef.current === worker) {
          workerRef.current = null;
        }
        const fallback = pendingFallbackRef.current;
        pendingFallbackRef.current = null;
        if (fallback) {
          fallback();
        } else {
          setRunning(false);
          setRunningMode(null);
          setProgress(null);
        }
      };

      workerRef.current = worker;
      return worker;
    } catch {
      workerFailedRef.current = true;
      return null;
    }
  }, []);

  const runSingle = useCallback(
    (payload: {
      strategyId: OptimizationStrategyId;
      params: CycloconverterDabParams;
      bounds?: OptimizationBounds;
      objective: OptimizationObjective;
      samplePoints?: number;
      strategyConfig?: StrategyConfig;
    }) => {
      const worker = ensureWorker();
      const jobId = ++jobSeqRef.current;
      activeJobIdRef.current = jobId;
      setRunning(true);
      setRunningMode('single');
      setError(null);
      setProgress({ done: 0, total: 90, strategyId: payload.strategyId });

      const runSyncFallback = () => {
        window.setTimeout(() => {
          if (jobId !== activeJobIdRef.current) return;
          try {
            const res = runOptimizationStrategy(payload.strategyId, {
              params: payload.params,
              bounds: payload.bounds,
              objective: payload.objective,
              samplePoints: payload.samplePoints ?? 180,
              strategyConfig: payload.strategyConfig,
            });
            if (jobId !== activeJobIdRef.current) return;
            setActiveResult(res);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setRunning(false);
            setRunningMode(null);
            setProgress(null);
          }
        }, 0);
      };

      if (worker) {
        pendingFallbackRef.current = runSyncFallback;
        const req: CycloWorkerRequest = {
          jobId,
          kind: 'single',
          strategyId: payload.strategyId,
          params: payload.params,
          bounds: payload.bounds,
          objective: payload.objective,
          samplePoints: payload.samplePoints ?? 180,
          strategyConfig: payload.strategyConfig,
        };
        worker.postMessage(req);
      } else {
        runSyncFallback();
      }
    },
    [ensureWorker],
  );

  const runCompareAll = useCallback(
    (payload: {
      strategyIds: OptimizationStrategyId[];
      params: CycloconverterDabParams;
      bounds?: OptimizationBounds;
      objective: OptimizationObjective;
      samplePoints?: number;
      strategyConfig?: StrategyConfig;
    }) => {
      const worker = ensureWorker();
      const jobId = ++jobSeqRef.current;
      activeJobIdRef.current = jobId;
      setRunning(true);
      setRunningMode('compare');
      setError(null);
      setProgress({
        done: 0,
        total: payload.strategyIds.length * 100,
        strategyId: payload.strategyIds[0] ?? 'legacy_default',
      });

      const runChunkedFallback = () => {
        window.setTimeout(() => {
          if (jobId !== activeJobIdRef.current) return;
          try {
            const results = runAllStrategiesComparison(payload.strategyIds, {
              params: payload.params,
              bounds: payload.bounds,
              objective: payload.objective,
              samplePoints: payload.samplePoints ?? 180,
              strategyConfig: payload.strategyConfig,
            });
            if (jobId !== activeJobIdRef.current) return;
            setComparisonResults(results);
          } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
          } finally {
            setRunning(false);
            setRunningMode(null);
            setProgress(null);
          }
        }, 0);
      };

      if (worker) {
        pendingFallbackRef.current = runChunkedFallback;
        const req: CycloWorkerRequest = {
          jobId,
          kind: 'compare_all',
          strategyIds: payload.strategyIds,
          params: payload.params,
          bounds: payload.bounds,
          objective: payload.objective,
          samplePoints: payload.samplePoints ?? 180,
          strategyConfig: payload.strategyConfig,
        };
        worker.postMessage(req);
      } else {
        runChunkedFallback();
      }
    },
    [ensureWorker],
  );

  const addToComparison = useCallback((result: OptimizationRunResult) => {
    setComparisonResults((prev) => {
      const idx = prev.findIndex(
        (r) => r.strategyId === result.strategyId && r.objective === result.objective,
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = result;
        return next;
      }
      return [...prev, result];
    });
  }, []);

  const clearComparison = useCallback(() => {
    setComparisonResults([]);
  }, []);

  const cancel = useCallback(() => {
    activeJobIdRef.current = ++jobSeqRef.current;
    pendingFallbackRef.current = null;
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setRunning(false);
    setRunningMode(null);
    setProgress(null);
  }, []);

  useEffect(() => () => workerRef.current?.terminate(), []);

  return {
    activeResult,
    setActiveResult,
    comparisonResults,
    running,
    runningMode,
    progress,
    error,
    runSingle,
    runCompareAll,
    addToComparison,
    clearComparison,
    cancel,
  };
}
