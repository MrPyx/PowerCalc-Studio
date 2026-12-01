import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeGrid,
  optimize,
  sampleParallel,
  type GridRequest,
  type GridResult,
  type OptimizeRequest,
  type OptimizeResult,
  type ParallelRequest,
  type ParallelResult,
} from '../../engine/optimizer';
import OptimizerWorker from '../../engine/optimizerWorker?worker&inline';
import { getTopology } from '../../topologies/registry';
import type { ComponentConfig } from '../../types/components';

type WorkerReply =
  | { jobId: number; kind: 'progress'; done: number; total: number }
  | { jobId: number; kind: 'grid'; result?: GridResult; error?: string }
  | {
      jobId: number;
      kind: 'optimize';
      result?: OptimizeResult | null;
      error?: string;
    }
  | { jobId: number; kind: 'parallel'; result?: ParallelResult; error?: string };

export interface OptimizerProgress {
  done: number;
  total: number;
}

export function useOptimizerWorker() {
  const [gridResult, setGridResult] = useState<GridResult | null>(null);
  const [gridLoading, setGridLoading] = useState(false);
  const [progress, setProgress] = useState<OptimizerProgress | null>(null);
  const [parallelResult, setParallelResult] = useState<ParallelResult | null>(
    null,
  );
  const [parallelLoading, setParallelLoading] = useState(false);
  const [optResult, setOptResult] = useState<OptimizeResult | null>(null);
  const [optLoading, setOptLoading] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const workerFailedRef = useRef(false);
  const jobSeq = useRef(0);
  const latestGrid = useRef(0);
  const latestParallel = useRef(0);
  const latestOpt = useRef(0);
  const pendingFallbackRef = useRef<(() => void) | null>(null);

  const ensureWorker = useCallback((): Worker | null => {
    if (workerFailedRef.current) return null;
    if (workerRef.current) return workerRef.current;
    try {
      const worker = new OptimizerWorker();
      worker.onmessage = (e: MessageEvent<WorkerReply>) => {
        const msg = e.data;
        if (msg.kind === 'progress') {
          if (msg.jobId === latestGrid.current) {
            setProgress({ done: msg.done, total: msg.total });
          }
          return;
        }
        if (msg.kind === 'grid' && msg.jobId === latestGrid.current) {
          pendingFallbackRef.current = null;
          setGridLoading(false);
          setProgress(null);
          if (msg.result) setGridResult(msg.result);
        } else if (
          msg.kind === 'parallel' &&
          msg.jobId === latestParallel.current
        ) {
          pendingFallbackRef.current = null;
          setParallelLoading(false);
          if (msg.result) setParallelResult(msg.result);
        } else if (msg.kind === 'optimize' && msg.jobId === latestOpt.current) {
          pendingFallbackRef.current = null;
          setOptLoading(false);
          setOptResult(msg.result ?? null);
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
          setGridLoading(false);
          setParallelLoading(false);
          setOptLoading(false);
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

  const runGrid = useCallback(
    (
      pluginId: string,
      params: Record<string, number | string>,
      components: ComponentConfig,
      req: GridRequest,
    ) => {
      const worker = ensureWorker();
      const jobId = ++jobSeq.current;
      latestGrid.current = jobId;
      setGridLoading(true);
      const runSyncFallback = () => {
        window.setTimeout(() => {
          if (jobId !== latestGrid.current) return;
          const plugin = getTopology(pluginId);
          if (plugin) {
            setGridResult(computeGrid(plugin, params, components, req));
          }
          setGridLoading(false);
          setProgress(null);
        }, 0);
      };
      if (worker) {
        pendingFallbackRef.current = runSyncFallback;
        worker.postMessage({
          jobId,
          kind: 'grid',
          pluginId,
          params,
          components,
          req,
        });
      } else {
        runSyncFallback();
      }
    },
    [ensureWorker],
  );

  const runParallel = useCallback(
    (
      pluginId: string,
      params: Record<string, number | string>,
      components: ComponentConfig,
      req: ParallelRequest,
    ) => {
      const worker = ensureWorker();
      const jobId = ++jobSeq.current;
      latestParallel.current = jobId;
      setParallelLoading(true);
      const runSyncFallback = () => {
        window.setTimeout(() => {
          if (jobId !== latestParallel.current) return;
          const plugin = getTopology(pluginId);
          if (plugin) {
            setParallelResult(sampleParallel(plugin, params, components, req));
          }
          setParallelLoading(false);
        }, 0);
      };
      if (worker) {
        pendingFallbackRef.current = runSyncFallback;
        worker.postMessage({
          jobId,
          kind: 'parallel',
          pluginId,
          params,
          components,
          req,
        });
      } else {
        runSyncFallback();
      }
    },
    [ensureWorker],
  );

  const runOptimize = useCallback(
    (
      pluginId: string,
      params: Record<string, number | string>,
      components: ComponentConfig,
      req: OptimizeRequest,
    ) => {
      const worker = ensureWorker();
      const jobId = ++jobSeq.current;
      latestOpt.current = jobId;
      setOptLoading(true);
      const runSyncFallback = () => {
        window.setTimeout(() => {
          if (jobId !== latestOpt.current) return;
          const plugin = getTopology(pluginId);
          if (plugin) {
            setOptResult(optimize(plugin, params, components, req) ?? null);
          }
          setOptLoading(false);
        }, 0);
      };
      if (worker) {
        pendingFallbackRef.current = runSyncFallback;
        worker.postMessage({
          jobId,
          kind: 'optimize',
          pluginId,
          params,
          components,
          req,
        });
      } else {
        runSyncFallback();
      }
    },
    [ensureWorker],
  );

  const invalidateDerived = useCallback(() => {
    setOptResult(null);
    setParallelResult(null);
  }, []);

  const terminate = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    latestGrid.current = ++jobSeq.current;
    latestParallel.current = ++jobSeq.current;
    latestOpt.current = ++jobSeq.current;
    setGridLoading(false);
    setParallelLoading(false);
    setOptLoading(false);
    setProgress(null);
  }, []);

  useEffect(() => () => workerRef.current?.terminate(), []);

  return {
    gridResult,
    gridLoading,
    progress,
    parallelResult,
    parallelLoading,
    optResult,
    optLoading,
    runGrid,
    runParallel,
    runOptimize,
    invalidateDerived,
    terminate,
  };
}
