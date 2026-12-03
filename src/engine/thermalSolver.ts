import type {
  ComponentConfig,
  MosfetParams,
  ThermalParams,
} from '../types/components';
import type {
  CapacitorLossResult,
  InductorLossResult,
  LineResistanceLossResult,
  LossBreakdown,
  SwitchLossResult,
  ThermalConvergenceInfo,
} from '../types/engine';
import type { SwitchPositionStress, TopologyStressResult } from '../types/topology';
import {
  calcCapacitorLoss,
  calcInductorLossAtTemp,
  calcLineResistanceLoss,
  calcSwitchLossAtTj,
  type ComplementDiodeInfo,
} from './lossModel';

const MAX_ITERATIONS = 15;
const CONVERGENCE_TOL_C = 0.05;
const RUNAWAY_CLAMP_C = 250;

export function getEffectiveMosfetRth(
  mosfet: MosfetParams,
  thermal: ThermalParams,
): number {
  if (thermal.model === 'heatsink') {
    return Math.max(0, mosfet.rthJC_CPerW) + Math.max(0, mosfet.rthCS_CPerW);
  }
  return Math.max(0, mosfet.rthJA_CPerW);
}

function resolveMosfetForSwitch(
  sw: SwitchPositionStress,
  components: ComponentConfig,
): MosfetParams {
  if (components.syncSameMosfet) {
    return components.hsMosfet;
  }
  return sw.role === 'low-side' || sw.id === 'ls'
    ? components.lsMosfet
    : components.hsMosfet;
}

export interface ElectroThermalOutput {
  switches: SwitchLossResult[];
  inductor: InductorLossResult;
  capacitors: CapacitorLossResult;
  lineResistances: LineResistanceLossResult;
  breakdown: LossBreakdown;
  totalLoss_W: number;
  pIn_W: number;
  efficiency_pct: number;
  thermal: ThermalConvergenceInfo;
}

export function solveElectroThermal(
  stress: TopologyStressResult,
  components: ComponentConfig,
): ElectroThermalOutput {
  const tRef = components.thermal.tRef_C;
  const swCount = stress.switches.length;

  const complements: (ComplementDiodeInfo | undefined)[] =
    stress.switches.map((sw) => {
      const other = stress.switches.find(
        (s) => s.id !== sw.id && s.role !== sw.role,
      );
      if (!other) return undefined;
      const fet = resolveMosfetForSwitch(other, components);
      return {
        qrr_nC: Math.max(0, fet.qrr_nC ?? 0),
        nParallel: Math.max(1, Math.round(fet.nParallel)),
        name: fet.name,
      };
    });

  let switchTemps = new Array<number>(swCount).fill(tRef);
  let prevSteps = new Array<number>(swCount).fill(0);
  let inductorTemp = tRef;

  let iterations = 0;
  let converged = false;
  let thermalRunaway = false;

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    iterations = iter + 1;
    let maxDelta = 0;
    const nextSwitchTemps = new Array<number>(swCount);

    for (let i = 0; i < swCount; i++) {
      const swStress = stress.switches[i];
      const mosfet = resolveMosfetForSwitch(swStress, components);
      const rthEff = getEffectiveMosfetRth(mosfet, components.thermal);
      const swLoss = calcSwitchLossAtTj(
        swStress,
        mosfet,
        switchTemps[i],
        complements[i],
      );

      let nextTj = tRef + swLoss.perDeviceDieLoss_W * rthEff;
      const step = nextTj - switchTemps[i];

      if (!Number.isFinite(nextTj) || nextTj > RUNAWAY_CLAMP_C) {
        thermalRunaway = true;
        nextTj = RUNAWAY_CLAMP_C;
      } else if (
        nextTj > 175 &&
        iter >= 2 &&
        step > 0 &&
        prevSteps[i] > 0 &&
        step >= prevSteps[i] * 0.99
      ) {
        thermalRunaway = true;
      }

      prevSteps[i] = step;
      maxDelta = Math.max(maxDelta, Math.abs(nextTj - switchTemps[i]));
      nextSwitchTemps[i] = nextTj;
    }

    const indLoss = calcInductorLossAtTemp(
      stress.inductor,
      components.inductor,
      inductorTemp,
    );
    let nextIndTemp =
      tRef + indLoss.perPhaseLoss_W * Math.max(0, components.inductor.rth_CPerW);
    if (!Number.isFinite(nextIndTemp) || nextIndTemp > RUNAWAY_CLAMP_C) {
      thermalRunaway = true;
      nextIndTemp = RUNAWAY_CLAMP_C;
    }
    maxDelta = Math.max(maxDelta, Math.abs(nextIndTemp - inductorTemp));

    switchTemps = nextSwitchTemps;
    inductorTemp = nextIndTemp;

    if (thermalRunaway) {
      converged = false;
      break;
    }

    if (maxDelta < CONVERGENCE_TOL_C) {
      converged = true;
      break;
    }
  }

  // Final consistent evaluation at converged/clamped temperatures
  const switches: SwitchLossResult[] = stress.switches.map((swStress, idx) => {
    const mosfet = resolveMosfetForSwitch(swStress, components);
    return calcSwitchLossAtTj(swStress, mosfet, switchTemps[idx], complements[idx]);
  });

  const inductor = calcInductorLossAtTemp(
    stress.inductor,
    components.inductor,
    inductorTemp,
  );
  const capacitors = calcCapacitorLoss(stress.capacitors, components.capacitors);
  const lineResistances = calcLineResistanceLoss(stress.lineResistances);

  const hsSwitch = switches.find((s) => s.role === 'high-side' || s.id === 'hs');
  const lsSwitch = switches.find((s) => s.role === 'low-side' || s.id === 'ls');

  const hsConduction_W = hsSwitch?.conduction_W ?? 0;
  const hsSwitching_W = hsSwitch?.switching_W ?? 0;
  const lsConduction_W = lsSwitch?.conduction_W ?? 0;
  const lsSwitching_W = lsSwitch?.switching_W ?? 0;
  const reverseRecovery_W = switches.reduce(
    (acc, s) => acc + s.reverseRecovery_W,
    0,
  );
  const deadTime_W = switches.reduce((acc, s) => acc + s.deadTime_W, 0);
  const gateDrive_W = switches.reduce((acc, s) => acc + s.gateDrive_W, 0);
  const coss_W = switches.reduce((acc, s) => acc + s.coss_W, 0);
  const inductorTotal_W = inductor.total_W;
  const capacitorEsr_W = capacitors.total_W;
  const lineResistance_W = lineResistances.total_W;

  const breakdown: LossBreakdown = {
    hsConduction_W,
    hsSwitching_W,
    lsConduction_W,
    lsSwitching_W,
    reverseRecovery_W,
    deadTime_W,
    gateDrive_W,
    coss_W,
    inductorTotal_W,
    capacitorEsr_W,
    lineResistance_W,
  };

  const totalLoss_W =
    hsConduction_W +
    hsSwitching_W +
    lsConduction_W +
    lsSwitching_W +
    reverseRecovery_W +
    deadTime_W +
    gateDrive_W +
    coss_W +
    inductorTotal_W +
    capacitorEsr_W +
    lineResistance_W;

  const pIn_W = stress.pOut_W + totalLoss_W;
  const efficiency_pct = pIn_W > 0 ? (stress.pOut_W / pIn_W) * 100 : 0;

  let maxTj_C = tRef;
  let hottestSwitchLabel = switches[0]?.label ?? 'MOSFET';
  for (const sw of switches) {
    if (sw.tj_C >= maxTj_C) {
      maxTj_C = sw.tj_C;
      hottestSwitchLabel = sw.label;
    }
  }

  const thermal: ThermalConvergenceInfo = {
    iterations,
    converged,
    maxTj_C,
    hottestSwitchLabel,
    inductorTemp_C: inductor.temp_C,
    thermalRunaway,
    overTempWarning125: maxTj_C > 125,
    overTempCritical150: maxTj_C > 150,
    overTempRunaway175: maxTj_C > 175 || thermalRunaway,
  };

  return {
    switches,
    inductor,
    capacitors,
    lineResistances,
    breakdown,
    totalLoss_W,
    pIn_W,
    efficiency_pct,
    thermal,
  };
}
