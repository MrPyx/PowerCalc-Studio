import type { ComponentConfig } from '../types/components';
import type {
  LoadSweepPoint,
  ParamSweepPoint,
  SimulationResult,
} from '../types/engine';
import type { TopologyPlugin, TopologyStressResult } from '../types/topology';
import {
  solveElectroThermal,
  type ElectroThermalOutput,
} from './thermalSolver';

export const LOAD_SWEEP_PCTS = [
  10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100,
];

const LOSS_FEEDBACK_MAX_ITER = 10;
const LOSS_FEEDBACK_TOL_W = 0.01;

// 损耗→输入功率→电流→损耗 闭环迭代：Boost 模式电感在输入侧，
// 其电流须包含变换器自身损耗；Buck 模式损耗不改变电感电流，两轮即收敛。
export function solveWithLossFeedback<
  TParams extends Record<string, number | string>,
>(
  plugin: TopologyPlugin<TParams>,
  params: TParams,
  components: ComponentConfig,
  options?: { includeWaveforms?: boolean },
): { stress: TopologyStressResult; et: ElectroThermalOutput | null } {
  let lossFeedback_W = 0;
  let prevDelta = 0;
  for (let iter = 0; ; iter++) {
    const stress = plugin.calculateStress(params, {
      ...options,
      lossFeedback_W,
    });
    if (!stress.valid) return { stress, et: null };
    const et = solveElectroThermal(stress, components);
    const delta = et.totalLoss_W - lossFeedback_W;
    if (
      iter >= LOSS_FEEDBACK_MAX_ITER - 1 ||
      !Number.isFinite(et.totalLoss_W) ||
      Math.abs(delta) <= LOSS_FEEDBACK_TOL_W
    ) {
      return { stress, et };
    }
    // Damp 2-cycle oscillation if a mode boundary (e.g. async DCM <-> CCM in Boost) causes sign reversal
    if (iter >= 2 && prevDelta * delta < 0) {
      lossFeedback_W = 0.5 * lossFeedback_W + 0.5 * et.totalLoss_W;
    } else {
      lossFeedback_W = et.totalLoss_W;
    }
    prevDelta = delta;
  }
}

export function runSimulation<TParams extends Record<string, number | string>>(
  plugin: TopologyPlugin<TParams>,
  params: TParams,
  components: ComponentConfig,
): SimulationResult {
  const { stress, et: nominalResult } = solveWithLossFeedback(
    plugin,
    params,
    components,
    { includeWaveforms: true },
  );

  if (!stress.valid || !nominalResult) {
    const tRef = components.thermal.tRef_C;
    return {
      stress,
      switches: [],
      inductor: {
        phaseCount: stress.phaseCount,
        temp_C: tRef,
        dcrHot_mOhm: components.inductor.dcr25_mOhm,
        copper_W: 0,
        core_W: 0,
        total_W: 0,
        perPhaseLoss_W: 0,
      },
      capacitors: {
        highSide_W: 0,
        lowSide_W: 0,
        total_W: 0,
      },
      lineResistances: {
        input_W: 0,
        output_W: 0,
        highSide_W: 0,
        lowSide_W: 0,
        total_W: 0,
      },
      breakdown: {
        hsConduction_W: 0,
        hsSwitching_W: 0,
        lsConduction_W: 0,
        lsSwitching_W: 0,
        reverseRecovery_W: 0,
        deadTime_W: 0,
        gateDrive_W: 0,
        coss_W: 0,
        inductorTotal_W: 0,
        capacitorEsr_W: 0,
        lineResistance_W: 0,
      },
      totalLoss_W: 0,
      pIn_W: 0,
      efficiency_pct: 0,
      thermal: {
        iterations: 0,
        converged: false,
        maxTj_C: tRef,
        hottestSwitchLabel: '-',
        inductorTemp_C: tRef,
        thermalRunaway: false,
        overTempWarning125: false,
        overTempCritical150: false,
        overTempRunaway175: false,
      },
      sweep: [],
    };
  }

  const ratedPOut = Number(params[plugin.loadPowerParamKey]) || stress.pOut_W;
  const sweep: LoadSweepPoint[] = [];

  if (ratedPOut > 0) {
    for (const loadPct of LOAD_SWEEP_PCTS) {
      const pOutSweep = ratedPOut * (loadPct / 100);
      const sweepParams = {
        ...params,
        [plugin.loadPowerParamKey]: pOutSweep,
      } as TParams;

      const { stress: sweepStress, et: sweepEt } = solveWithLossFeedback(
        plugin,
        sweepParams,
        components,
        { includeWaveforms: false },
      );

      if (sweepStress.valid && sweepEt) {
        sweep.push({
          loadPct,
          pOut_W: pOutSweep,
          efficiency_pct: sweepEt.efficiency_pct,
          totalLoss_W: sweepEt.totalLoss_W,
          maxTj_C: sweepEt.thermal.maxTj_C,
          conductionMode: sweepStress.conductionMode,
        });
      }
    }
  }

  return {
    stress,
    switches: nominalResult.switches,
    inductor: nominalResult.inductor,
    capacitors: nominalResult.capacitors,
    lineResistances: nominalResult.lineResistances,
    breakdown: nominalResult.breakdown,
    totalLoss_W: nominalResult.totalLoss_W,
    pIn_W: nominalResult.pIn_W,
    efficiency_pct: nominalResult.efficiency_pct,
    thermal: nominalResult.thermal,
    sweep,
  };
}

export function runParameterSweep<
  TParams extends Record<string, number | string>,
>(
  plugin: TopologyPlugin<TParams>,
  params: TParams,
  components: ComponentConfig,
  paramKey: string,
  min: number,
  max: number,
  sampleCount = 21,
): ParamSweepPoint[] {
  if (
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max <= min ||
    sampleCount < 2
  ) {
    return [];
  }

  const points: ParamSweepPoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const xValue = min + ((max - min) * i) / (sampleCount - 1);
    const sweepParams = { ...params, [paramKey]: xValue } as TParams;
    const { stress, et } = solveWithLossFeedback(plugin, sweepParams, components, {
      includeWaveforms: false,
    });
    if (!stress.valid || !et) continue;
    points.push({
      xValue,
      pOut_W: stress.pOut_W,
      efficiency_pct: et.efficiency_pct,
      totalLoss_W: et.totalLoss_W,
      maxTj_C: et.thermal.maxTj_C,
      conductionMode: stress.conductionMode,
    });
  }
  return points;
}
