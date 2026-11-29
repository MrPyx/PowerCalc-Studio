import type { ComponentConfig } from '../types/components';
import type { TopologyPlugin } from '../types/topology';
import { LOAD_SWEEP_PCTS, solveWithLossFeedback } from './simulator';

export type Objective = 'rated' | 'weighted';

export interface AxisSpec {
  key: string;
  min: number;
  max: number;
}

export interface EvalPoint {
  eff: number;
  loss: number;
  tj: number;
  valid: boolean;
}

const INVALID: EvalPoint = { eff: 0, loss: 0, tj: 0, valid: false };

export function evaluatePoint(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  components: ComponentConfig,
  objective: Objective,
): EvalPoint {
  const { stress, et } = solveWithLossFeedback(plugin, params, components, {
    includeWaveforms: false,
  });
  if (!stress.valid || !et) return INVALID;

  if (objective === 'rated') {
    return {
      eff: et.efficiency_pct,
      loss: et.totalLoss_W,
      tj: et.thermal.maxTj_C,
      valid: true,
    };
  }

  const rated = Number(params[plugin.loadPowerParamKey]) || stress.pOut_W;
  if (rated <= 0) return INVALID;
  let effSum = 0;
  let lossSum = 0;
  let tjMax = 0;
  for (const pct of LOAD_SWEEP_PCTS) {
    const sp = {
      ...params,
      [plugin.loadPowerParamKey]: (rated * pct) / 100,
    };
    const { stress: s, et } = solveWithLossFeedback(plugin, sp, components, {
      includeWaveforms: false,
    });
    if (!s.valid || !et) return INVALID;
    effSum += et.efficiency_pct;
    lossSum += et.totalLoss_W;
    tjMax = Math.max(tjMax, et.thermal.maxTj_C);
  }
  const n = LOAD_SWEEP_PCTS.length;
  return { eff: effSum / n, loss: lossSum / n, tj: tjMax, valid: true };
}

export type CellState = 'ok' | 'invalid' | 'overTemp';

export interface GridCell {
  i: number;
  j: number;
  x: number;
  y: number;
  eff: number;
  loss: number;
  tj: number;
  state: CellState;
}

export interface GridRequest {
  x: AxisSpec;
  y: AxisSpec;
  sliceKey?: string;
  sliceValue?: number;
  objective: Objective;
  tjLimit: number | null;
  resolution: number;
}

export interface GridResult {
  xs: number[];
  ys: number[];
  cells: GridCell[];
  best: GridCell | null;
}

function linspace(min: number, max: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => min + ((max - min) * i) / (n - 1));
}

export function computeGrid(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  components: ComponentConfig,
  req: GridRequest,
  onProgress?: (done: number, total: number) => void,
): GridResult {
  const n = req.resolution;
  const xs = linspace(req.x.min, req.x.max, n);
  const ys = linspace(req.y.min, req.y.max, n);
  const cells: GridCell[] = [];
  let best: GridCell | null = null;

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const p: Record<string, number | string> = {
        ...params,
        [req.x.key]: xs[i],
        [req.y.key]: ys[j],
      };
      if (req.sliceKey && req.sliceValue !== undefined) {
        p[req.sliceKey] = req.sliceValue;
      }
      const ev = evaluatePoint(plugin, p, components, req.objective);
      const state: CellState = !ev.valid
        ? 'invalid'
        : req.tjLimit !== null && ev.tj > req.tjLimit
          ? 'overTemp'
          : 'ok';
      const cell: GridCell = {
        i,
        j,
        x: xs[i],
        y: ys[j],
        eff: ev.eff,
        loss: ev.loss,
        tj: ev.tj,
        state,
      };
      cells.push(cell);
      if (state === 'ok' && (!best || ev.eff > best.eff)) best = cell;
    }
    onProgress?.(j + 1, n);
  }
  return { xs, ys, cells, best };
}

export interface OptimizeRequest {
  axes: AxisSpec[];
  objective: Objective;
  tjLimit: number | null;
  start?: Record<string, number>;
  fixed?: Record<string, number>;
}

export interface OptimizeResult {
  values: Record<string, number>;
  eff: number;
  loss: number;
  tj: number;
  evals: number;
}

export function optimize(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  components: ComponentConfig,
  req: OptimizeRequest,
): OptimizeResult | null {
  const feasible = (ev: EvalPoint) =>
    ev.valid && (req.tjLimit === null || ev.tj <= req.tjLimit);

  let evals = 0;
  const evalAt = (p: Record<string, number | string>) => {
    evals++;
    return evaluatePoint(plugin, p, components, req.objective);
  };

  const clamp = (axis: AxisSpec, v: number) =>
    Math.min(axis.max, Math.max(axis.min, v));

  const starts: Record<string, number>[] = [];
  const current: Record<string, number> = {};
  const mid: Record<string, number> = {};
  for (const axis of req.axes) {
    const cur = Number(params[axis.key]);
    current[axis.key] = clamp(axis, Number.isFinite(cur) ? cur : axis.min);
    mid[axis.key] = (axis.min + axis.max) / 2;
  }
  starts.push(current, mid);
  if (req.start) starts.push(req.start);

  const bestHolder: { current: OptimizeResult | null } = { current: null };
  const consider = (values: Record<string, number>, ev: EvalPoint) => {
    if (!feasible(ev)) return;
    const prev = bestHolder.current;
    if (!prev || ev.eff > prev.eff) {
      bestHolder.current = {
        values: { ...values },
        eff: ev.eff,
        loss: ev.loss,
        tj: ev.tj,
        evals,
      };
    }
  };

  for (const start of starts) {
    const base: Record<string, number | string> = { ...params, ...req.fixed };
    const values: Record<string, number> = {};
    for (const axis of req.axes) {
      values[axis.key] = clamp(axis, start[axis.key] ?? current[axis.key]);
      base[axis.key] = values[axis.key];
    }

    for (let pass = 0; pass < 2; pass++) {
      for (const axis of req.axes) {
        const span = axis.max - axis.min;
        const coarse = linspace(axis.min, axis.max, 13);
        let bestVal = values[axis.key];
        let bestEv = evalAt({ ...base, [axis.key]: bestVal });
        for (const v of coarse) {
          const ev = evalAt({ ...base, [axis.key]: v });
          if (feasible(ev) && (!feasible(bestEv) || ev.eff > bestEv.eff)) {
            bestVal = v;
            bestEv = ev;
          }
        }
        const radius = span / 12;
        const fine = linspace(
          Math.max(axis.min, bestVal - radius),
          Math.min(axis.max, bestVal + radius),
          9,
        );
        for (const v of fine) {
          const ev = evalAt({ ...base, [axis.key]: v });
          if (feasible(ev) && (!feasible(bestEv) || ev.eff > bestEv.eff)) {
            bestVal = v;
            bestEv = ev;
          }
        }
        values[axis.key] = bestVal;
        base[axis.key] = bestVal;
      }
    }
    consider(values, evalAt(base));
  }

  const best = bestHolder.current;
  if (best) best.evals = evals;
  return best;
}

export interface ParallelRequest {
  axes: AxisSpec[];
  objective: Objective;
  tjLimit: number | null;
  samples: number;
  fixed?: Record<string, number>;
}

export interface ParallelResult {
  rows: number[][];
  effMin: number;
  effMax: number;
}

export function sampleParallel(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  components: ComponentConfig,
  req: ParallelRequest,
): ParallelResult {
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const rows: number[][] = [];
  let effMin = Infinity;
  let effMax = -Infinity;
  for (let k = 0; k < req.samples; k++) {
    const p: Record<string, number | string> = { ...params, ...req.fixed };
    const vals: number[] = [];
    for (const axis of req.axes) {
      const v = axis.min + (axis.max - axis.min) * rand();
      p[axis.key] = v;
      vals.push(v);
    }
    const ev = evaluatePoint(plugin, p, components, req.objective);
    if (!ev.valid) continue;
    if (req.tjLimit !== null && ev.tj > req.tjLimit) continue;
    rows.push([...vals, Number(ev.eff.toFixed(3))]);
    effMin = Math.min(effMin, ev.eff);
    effMax = Math.max(effMax, ev.eff);
  }
  return {
    rows,
    effMin: Number.isFinite(effMin) ? effMin : 0,
    effMax: Number.isFinite(effMax) ? effMax : 100,
  };
}