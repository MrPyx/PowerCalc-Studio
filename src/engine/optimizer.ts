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

function createPrng(initialSeed = 42): () => number {
  let seed = initialSeed >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * 分层拉丁超立方采样 (Stratified Latin Hypercube Sampling)
 * 在每个维度上将 [0, 1) 均分为 samples 个等宽分层，每层恰好采一个点并做确定性洗牌，
 * 保证可复现且显著提升高维参数空间覆盖均匀度。
 */
export function generateLhsUnitSamples(
  dims: number,
  samples: number,
  seed = 42,
): number[][] {
  if (dims <= 0 || samples <= 0) return [];
  const rand = createPrng(seed);
  const cols: number[][] = [];

  for (let d = 0; d < dims; d++) {
    const strata = Array.from({ length: samples }, (_, i) => i);
    for (let i = samples - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = strata[i];
      strata[i] = strata[j];
      strata[j] = tmp;
    }
    cols.push(strata.map((s) => (s + rand()) / samples));
  }

  return Array.from({ length: samples }, (_, k) =>
    cols.map((col) => col[k]),
  );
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

  // 阶段 1：多起点粗-细坐标下降，快速稳定定位高效率盆地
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

  // 阶段 2：Nelder-Mead 单纯形法局部精修，改善强耦合斜脊地形上的收敛精度
  const activeAxes = req.axes.filter((a) => a.max > a.min);
  if (bestHolder.current && activeAxes.length >= 2) {
    const dim = activeAxes.length;
    const baseFixed: Record<string, number | string> = {
      ...params,
      ...req.fixed,
    };
    const fixedAxisValues = { ...bestHolder.current.values };

    const evalNormalized = (u: number[]): number => {
      const clampedU = u.map((v) => Math.min(1, Math.max(0, v)));
      const values: Record<string, number> = { ...fixedAxisValues };
      const p: Record<string, number | string> = { ...baseFixed };
      for (let i = 0; i < dim; i++) {
        const axis = activeAxes[i];
        const val = axis.min + clampedU[i] * (axis.max - axis.min);
        values[axis.key] = val;
        p[axis.key] = val;
      }
      const ev = evalAt(p);
      consider(values, ev);
      return feasible(ev) ? ev.eff : -Infinity;
    };

    const u0 = activeAxes.map((axis) => {
      const v = bestHolder.current!.values[axis.key];
      return Math.min(1, Math.max(0, (v - axis.min) / (axis.max - axis.min)));
    });

    const step = 0.05;
    interface Vertex {
      u: number[];
      score: number;
    }
    const simplex: Vertex[] = [{ u: u0, score: bestHolder.current.eff }];
    for (let d = 0; d < dim; d++) {
      const v = [...u0];
      v[d] = v[d] + step <= 1 ? v[d] + step : Math.max(0, v[d] - step);
      simplex.push({ u: v, score: evalNormalized(v) });
    }

    const maxIter = 50;
    for (let iter = 0; iter < maxIter; iter++) {
      simplex.sort((a, b) => b.score - a.score);
      const bestV = simplex[0];
      const worstV = simplex[dim];
      const secondWorstV = simplex[dim - 1];

      let maxDist = 0;
      for (let i = 1; i <= dim; i++) {
        for (let d = 0; d < dim; d++) {
          maxDist = Math.max(maxDist, Math.abs(simplex[i].u[d] - bestV.u[d]));
        }
      }
      if (
        maxDist < 1e-4 &&
        Number.isFinite(worstV.score) &&
        bestV.score - worstV.score < 1e-4
      ) {
        break;
      }

      // 除最差点外的质心
      const centroid = Array.from({ length: dim }, (_, d) => {
        let sum = 0;
        for (let i = 0; i < dim; i++) sum += simplex[i].u[d];
        return sum / dim;
      });

      const clampVec = (vec: number[]) =>
        vec.map((v) => Math.min(1, Math.max(0, v)));

      // 反射 (alpha = 1.0)
      const xr = clampVec(
        centroid.map((c, d) => c + 1.0 * (c - worstV.u[d])),
      );
      const fr = evalNormalized(xr);

      if (fr > bestV.score) {
        // 扩张 (gamma = 2.0)
        const xe = clampVec(
          centroid.map((c, d) => c + 2.0 * (xr[d] - c)),
        );
        const fe = evalNormalized(xe);
        simplex[dim] = fe > fr ? { u: xe, score: fe } : { u: xr, score: fr };
        continue;
      }

      if (fr > secondWorstV.score) {
        simplex[dim] = { u: xr, score: fr };
        continue;
      }

      // 收缩 (rho = 0.5)
      const xc =
        fr > worstV.score
          ? clampVec(centroid.map((c, d) => c + 0.5 * (xr[d] - c)))
          : clampVec(centroid.map((c, d) => c + 0.5 * (worstV.u[d] - c)));
      const fc = evalNormalized(xc);

      if (fc > Math.max(fr, worstV.score)) {
        simplex[dim] = { u: xc, score: fc };
        continue;
      }

      // 整体缩聚向最优点 (sigma = 0.5)
      for (let i = 1; i <= dim; i++) {
        const xs = clampVec(
          bestV.u.map((b, d) => b + 0.5 * (simplex[i].u[d] - b)),
        );
        simplex[i] = { u: xs, score: evalNormalized(xs) };
      }
    }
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
  const unitSamples = generateLhsUnitSamples(req.axes.length, req.samples, 42);

  const rows: number[][] = [];
  let effMin = Infinity;
  let effMax = -Infinity;
  for (const unitRow of unitSamples) {
    const p: Record<string, number | string> = { ...params, ...req.fixed };
    const vals: number[] = [];
    for (let d = 0; d < req.axes.length; d++) {
      const axis = req.axes[d];
      const v = axis.min + (axis.max - axis.min) * unitRow[d];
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