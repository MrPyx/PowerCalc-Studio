import type { ConductionMode, TopologyStressResult } from './topology';

export interface SwitchLossResult {
  id: string;
  role: string;
  label: string;
  phaseCount: number;
  nParallel: number;
  tj_C: number;
  rdsOnHot_mOhm: number;
  conduction_W: number;
  turnOn_W: number;
  turnOff_W: number;
  switching_W: number;
  reverseRecovery_W: number;
  deadTime_W: number;
  gateDrive_W: number;
  coss_W: number;
  total_W: number;
  perDeviceDieLoss_W: number;
  perDeviceTotalLoss_W: number;
  vdsOverRated: boolean;
  vdsMax_V?: number;
}

export interface InductorLossResult {
  phaseCount: number;
  temp_C: number;
  dcrHot_mOhm: number;
  copper_W: number;
  core_W: number;
  total_W: number;
  perPhaseLoss_W: number;
  bac_mT?: number;
  dcr25_mOhm?: number;
  copperDc_W?: number;
  copperAc_W?: number;
  racOverRdc?: number;
  copperWeight_kg?: number;
  bpk_mT?: number;
  bsat_mT?: number;
  saturationRatio?: number;
  warnings?: string[];
}

export interface CapacitorLossResult {
  highSide_W: number;
  lowSide_W: number;
  total_W: number;
}

export interface LineResistanceLossResult {
  input_W: number;
  output_W: number;
  highSide_W: number;
  lowSide_W: number;
  total_W: number;
}

export interface LossBreakdown {
  hsConduction_W: number;
  hsSwitching_W: number;
  lsConduction_W: number;
  lsSwitching_W: number;
  reverseRecovery_W: number;
  deadTime_W: number;
  gateDrive_W: number;
  coss_W: number;
  inductorTotal_W: number;
  capacitorEsr_W: number;
  lineResistance_W: number;
}

export interface ThermalConvergenceInfo {
  iterations: number;
  converged: boolean;
  maxTj_C: number;
  hottestSwitchLabel: string;
  inductorTemp_C: number;
  thermalRunaway: boolean;
  overTempWarning125: boolean;
  overTempCritical150: boolean;
  overTempRunaway175: boolean;
}

export interface LoadSweepPoint {
  loadPct: number;
  pOut_W: number;
  efficiency_pct: number;
  totalLoss_W: number;
  maxTj_C: number;
  conductionMode: ConductionMode;
}

export interface ParamSweepPoint {
  xValue: number;
  pOut_W: number;
  efficiency_pct: number;
  totalLoss_W: number;
  maxTj_C: number;
  conductionMode: ConductionMode;
}

export interface SimulationResult {
  stress: TopologyStressResult;
  switches: SwitchLossResult[];
  inductor: InductorLossResult;
  capacitors: CapacitorLossResult;
  lineResistances: LineResistanceLossResult;
  breakdown: LossBreakdown;
  totalLoss_W: number;
  pIn_W: number;
  efficiency_pct: number;
  thermal: ThermalConvergenceInfo;
  sweep: LoadSweepPoint[];
}
