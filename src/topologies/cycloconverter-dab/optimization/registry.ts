import { adaptiveGridCoordStrategy } from './strategies/adaptiveGridCoord';
import { coupledPsoStrategy } from './strategies/coupledPso';
import { fixedFreqKktStrategy } from './strategies/fixedFreqKkt';
import { legacyDefaultStrategy } from './strategies/legacyDefault';
import { pfmTpsDecoupledStrategy } from './strategies/pfmTpsDecoupled';
import type {
  OptimizationInput,
  OptimizationObjective,
  OptimizationRunResult,
  OptimizationStrategy,
  OptimizationStrategyId,
} from './types';

export const OPTIMIZATION_STRATEGIES: OptimizationStrategy[] = [
  legacyDefaultStrategy,
  fixedFreqKktStrategy,
  pfmTpsDecoupledStrategy,
  adaptiveGridCoordStrategy,
  coupledPsoStrategy,
];

export const STRATEGY_MAP: Record<OptimizationStrategyId, OptimizationStrategy> = {
  legacy_default: legacyDefaultStrategy,
  fixed_freq_kkt: fixedFreqKktStrategy,
  pfm_tps_decoupled: pfmTpsDecoupledStrategy,
  adaptive_grid_coord: adaptiveGridCoordStrategy,
  coupled_pso: coupledPsoStrategy,
};

export const OPTIMIZATION_OBJECTIVES: Array<{
  id: OptimizationObjective;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'min_loss',
    label: '最小系统总损耗',
    shortLabel: '最低损耗',
    description: '调用插件完整 MOSFET 导通/开关/死区/驱动 + 谐振腔 ESR 与磁损模型，最小化瞬时与全周期总损耗。',
  },
  {
    id: 'min_current',
    label: '最小电感 RMS 电流',
    shortLabel: '最小电流应力',
    description: '最小化谐振电感高频有效值电流 I_Lr,rms，削减无功环流与绕组/器件电流应力。',
  },
  {
    id: 'zvs_priority',
    label: '优先全范围 ZVS + 低损耗',
    shortLabel: 'ZVS 优先',
    description: '对原/副边硬开关丢失 ZVS 施加高额惩罚，优先拓宽全工频软开关覆盖率，再最小化损耗。',
  },
];

export function getOptimizationStrategy(id: OptimizationStrategyId): OptimizationStrategy {
  return STRATEGY_MAP[id] ?? legacyDefaultStrategy;
}

export function runOptimizationStrategy(
  strategyId: OptimizationStrategyId,
  input: OptimizationInput,
): OptimizationRunResult {
  const strategy = getOptimizationStrategy(strategyId);
  return strategy.solve({
    ...input,
    strategyConfig: {
      ...strategy.defaultConfig,
      ...input.strategyConfig,
    },
  });
}

export function runAllStrategiesComparison(
  strategyIds: OptimizationStrategyId[],
  input: Omit<OptimizationInput, 'onProgress'>,
  onProgress?: (done: number, total: number, strategyId: OptimizationStrategyId) => void,
): OptimizationRunResult[] {
  const results: OptimizationRunResult[] = [];
  const totalStrategies = strategyIds.length;

  for (let i = 0; i < totalStrategies; i++) {
    if (input.isCancelled?.()) break;
    const id = strategyIds[i];
    const res = runOptimizationStrategy(id, {
      ...input,
      onProgress: (p) => {
        const overallDone = i * 100 + Math.round((p.done / Math.max(1, p.total)) * 100);
        onProgress?.(overallDone, totalStrategies * 100, id);
      },
    });
    if (res.cancelled) break;
    results.push(res);
  }
  return results;
}
