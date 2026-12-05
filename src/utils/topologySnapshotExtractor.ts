import { runSimulation } from '../engine/simulator';
import {
  calculateCycloconverterDab,
  type CycloconverterDabParams,
  type EfficiencyOptimizationBounds,
} from '../topologies/cycloconverter-dab/engine';
import {
  calculateFlyback,
  type FlybackParams,
} from '../topologies/flyback/engine';
import { calculateHeric, type HericParams } from '../topologies/heric/engine';
import { calculateNpc, type NpcParams } from '../topologies/npc-three-level/engine';
import { calculateSrdab, type SrdabParams } from '../topologies/srdab/engine';
import type {
  ComparisonLossSlice,
  ComparisonMetricRow,
  TopologyComparisonSnapshot,
} from '../types/comparisonWorkspace';
import type { ComponentConfig } from '../types/components';
import type { SimulationResult } from '../types/engine';
import type { TopologyPlugin } from '../types/topology';
import { makeSnapshotId } from './comparisonStorage';
import type { SliderRange } from './sliderRanges';

export interface ExtractTopologySnapshotOptions {
  plugin: TopologyPlugin;
  params: Record<string, number | string>;
  components?: ComponentConfig;
  simulation?: SimulationResult | null;
  ranges?: Record<string, SliderRange>;
  existingCountInPool: number;
  customName?: string;
}

function cloneComponentsLocal(c: ComponentConfig): ComponentConfig {
  return JSON.parse(JSON.stringify(c)) as ComponentConfig;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ''): string {
  return v === undefined || v === null ? fallback : String(v);
}

function safeNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function fmtCompact(v: number, digits = 0): string {
  if (!Number.isFinite(v)) return '0';
  return Number.isInteger(v) ? String(v) : v.toFixed(digits);
}

function buildHalfBridgeSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  components: ComponentConfig,
  simInput: SimulationResult | null | undefined,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const sim = simInput ?? runSimulation(plugin, params, components);
  const stress = sim.stress;
  const bd = sim.breakdown;

  const hsSw = sim.switches.find((s) => s.role === 'high-side') ?? sim.switches[0];
  const lsSw = sim.switches.find((s) => s.role === 'low-side') ?? sim.switches[1];
  const hsCap = stress.capacitors.find((c) => c.id === 'high-side');
  const lsCap = stress.capacitors.find((c) => c.id === 'low-side');

  const modeTag = stress.operatingModeLabel.includes('Buck') ? 'Buck' : 'Boost';
  const vHigh = num(params.vHigh_V);
  const vLow = num(params.vLow_V);
  const pOut = num(params.pOut_W);
  const fsw = num(params.fsw_kHz);
  const phases = stress.phaseCount;
  const autoName = `${modeTag} ${fmtCompact(vHigh)}↔${fmtCompact(vLow)}V ${fmtCompact(pOut)}W ${fmtCompact(fsw, 1)}kHz ${phases}Ph · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'mode', group: '工况输入', label: '工作模式', value: `${stress.operatingModeLabel} (${stress.conductionMode})`, better: 'none' },
    { key: 'vHigh_V', group: '工况输入', label: '高压侧电压 V_high', unit: 'V', value: safeNum(vHigh), precision: 1, better: 'none' },
    { key: 'vLow_V', group: '工况输入', label: '低压侧电压 V_low', unit: 'V', value: safeNum(vLow), precision: 1, better: 'none' },
    { key: 'pOut_W', group: '工况输入', label: '输出功率 P_out', unit: 'W', value: safeNum(stress.pOut_W), precision: 1, better: 'none' },
    { key: 'fsw_kHz', group: '工况输入', label: '开关频率 f_sw', unit: 'kHz', value: safeNum(stress.inductor.fsw_kHz), precision: 1, better: 'none' },
    { key: 'phaseCount', group: '工况输入', label: '交错相数', unit: 'Ph', value: phases, precision: 0, better: 'none' },
    { key: 'inductance_uH', group: '工况输入', label: '单相电感量 L', unit: 'µH', value: safeNum(stress.inductor.inductance_uH), precision: 2, better: 'none' },
    { key: 'dutyCycle', group: '工况输入', label: '上管占空比 D_HS', unit: '%', value: safeNum(stress.dutyCycleHS * 100), precision: 2, better: 'none' },
    { key: 'tAmb_C', group: '工况输入', label: '环境温度 T_amb', unit: '°C', value: safeNum(params.tAmb_C), precision: 1, better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '整机效率 η', unit: '%', value: safeNum(sim.efficiency_pct), precision: 3, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '整机总损耗 P_loss', unit: 'W', value: safeNum(sim.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'pIn_W', group: '效率与功率', label: '输入功率 P_in', unit: 'W', value: safeNum(sim.pIn_W), precision: 1, better: 'none' },

    // 纹波与电气应力
    { key: 'deltaI_A', group: '纹波与电气应力', label: '单相电感电流纹波 ΔI_L', unit: 'A', value: safeNum(stress.inductor.deltaI_A), precision: 2, better: 'lower' },
    { key: 'totalDeltaI_A', group: '纹波与电气应力', label: '合成总电流纹波 ΔI_tot', unit: 'A', value: safeNum(stress.inductor.totalDeltaI_A), precision: 2, better: 'lower' },
    { key: 'rippleCancelPct', group: '纹波与电气应力', label: '交错纹波抵消率', unit: '%', value: safeNum(stress.inductor.rippleCancelVsInPhasePct), precision: 1, better: 'higher' },
    { key: 'iLPeak_A', group: '纹波与电气应力', label: '单相电感峰值电流 I_L,pk', unit: 'A', value: safeNum(stress.inductor.iPeak_A), precision: 2, better: 'lower' },
    { key: 'iLRms_A', group: '纹波与电气应力', label: '单相电感有效值 I_L,rms', unit: 'A', value: safeNum(stress.inductor.iRms_A), precision: 2, better: 'lower' },
    { key: 'iCapHighRms_A', group: '纹波与电气应力', label: '高压电容纹波电流 I_C,hi', unit: 'A', value: safeNum(hsCap?.iRms_A), precision: 2, better: 'lower' },
    { key: 'iCapLowRms_A', group: '纹波与电气应力', label: '低压电容纹波电流 I_C,lo', unit: 'A', value: safeNum(lsCap?.iRms_A), precision: 2, better: 'lower' },

    // 损耗明细
    { key: 'hsConduction_W', group: '损耗明细', label: '上管导通损耗', unit: 'W', value: safeNum(bd.hsConduction_W), precision: 2, better: 'lower' },
    { key: 'hsSwitching_W', group: '损耗明细', label: '上管开关损耗', unit: 'W', value: safeNum(bd.hsSwitching_W), precision: 2, better: 'lower' },
    { key: 'lsConduction_W', group: '损耗明细', label: '下管导通损耗', unit: 'W', value: safeNum(bd.lsConduction_W), precision: 2, better: 'lower' },
    { key: 'lsSwitching_W', group: '损耗明细', label: '下管开关损耗', unit: 'W', value: safeNum(bd.lsSwitching_W), precision: 2, better: 'lower' },
    { key: 'reverseRecovery_W', group: '损耗明细', label: '反向恢复损耗 Q_rr', unit: 'W', value: safeNum(bd.reverseRecovery_W), precision: 2, better: 'lower' },
    { key: 'deadTime_W', group: '损耗明细', label: '死区体二极管损耗', unit: 'W', value: safeNum(bd.deadTime_W), precision: 2, better: 'lower' },
    { key: 'coss_W', group: '损耗明细', label: 'C_oss 容性损耗', unit: 'W', value: safeNum(bd.coss_W), precision: 2, better: 'lower' },
    { key: 'gateDrive_W', group: '损耗明细', label: '驱动损耗', unit: 'W', value: safeNum(bd.gateDrive_W), precision: 2, better: 'lower' },
    { key: 'inductorCopper_W', group: '损耗明细', label: '电感铜损', unit: 'W', value: safeNum(sim.inductor.copper_W), precision: 2, better: 'lower' },
    { key: 'inductorCore_W', group: '损耗明细', label: '电感铁损', unit: 'W', value: safeNum(sim.inductor.core_W), precision: 2, better: 'lower' },
    { key: 'capacitorEsr_W', group: '损耗明细', label: '电容 ESR 损耗', unit: 'W', value: safeNum(bd.capacitorEsr_W), precision: 2, better: 'lower' },
    { key: 'lineResistance_W', group: '损耗明细', label: '线路阻性损耗', unit: 'W', value: safeNum(bd.lineResistance_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'maxTj_C', group: '热应力与特征指标', label: '最高结温 max T_j', unit: '°C', value: safeNum(sim.thermal.maxTj_C), precision: 1, better: 'lower' },
    { key: 'tjHs_C', group: '热应力与特征指标', label: '上管结温 T_j,HS', unit: '°C', value: safeNum(hsSw?.tj_C), precision: 1, better: 'lower' },
    { key: 'tjLs_C', group: '热应力与特征指标', label: '下管结温 T_j,LS', unit: '°C', value: safeNum(lsSw?.tj_C), precision: 1, better: 'lower' },
    { key: 'tInductor_C', group: '热应力与特征指标', label: '电感温升后温度 T_L', unit: '°C', value: safeNum(sim.thermal.inductorTemp_C), precision: 1, better: 'lower' },
    { key: 'bpk_mT', group: '热应力与特征指标', label: '电感峰值磁密 B_pk', unit: 'mT', value: safeNum(sim.inductor.bpk_mT), precision: 1, better: 'lower' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'cond', label: '开关管导通', value_W: bd.hsConduction_W + bd.lsConduction_W, color: '#06b6d4' },
    { key: 'sw', label: '开关+Qrr+Coss', value_W: bd.hsSwitching_W + bd.lsSwitching_W + bd.reverseRecovery_W + bd.coss_W, color: '#f59e0b' },
    { key: 'dtGate', label: '死区与驱动', value_W: bd.deadTime_W + bd.gateDrive_W, color: '#8b5cf6' },
    { key: 'mag', label: '电感总损耗', value_W: bd.inductorTotal_W, color: '#10b981' },
    { key: 'passive', label: '电容与线损', value_W: bd.capacitorEsr_W + bd.lineResistance_W, color: '#64748b' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: stress.valid,
    params: { ...params },
    components: cloneComponentsLocal(components),
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: sim.efficiency_pct,
      totalLoss_W: sim.totalLoss_W,
      maxTj_C: sim.thermal.maxTj_C,
      pOut_W: stress.pOut_W,
    },
  };
}

function buildCycloconverterSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  ranges: Record<string, SliderRange> | undefined,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const trackingBounds: EfficiencyOptimizationBounds = {
    fSwMin_kHz: ranges?.fSw_kHz?.min ?? 20,
    fSwMax_kHz: ranges?.fSw_kHz?.max ?? 250,
    alphaPriMin_deg: ranges?.alphaPri_deg?.min ?? 0,
    alphaPriMax_deg: ranges?.alphaPri_deg?.max ?? 150,
    alphaSecMin_deg: ranges?.alphaSec_deg?.min ?? 0,
    alphaSecMax_deg: ranges?.alphaSec_deg?.max ?? 150,
  };
  const res = calculateCycloconverterDab(
    params as CycloconverterDabParams,
    trackingBounds,
  );
  const vDc = num(params.vDc_V);
  const vGrid = num(params.vGridRms_V);
  const pOut = num(params.pOut_W);
  const fSw = res.isDynamicTracking ? res.fSwAvgTracked_kHz : num(params.fSw_kHz);
  const modeTag = res.operatingMode === 'rectifier' ? '整流' : '逆变';
  const autoName = `周波DAB ${modeTag} ${fmtCompact(vDc)}V/${fmtCompact(vGrid)}Vac ${fmtCompact(Math.abs(pOut))}W ${fmtCompact(fSw, 1)}kHz · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'operatingMode', group: '工况输入', label: '运行模式', value: res.operatingModeLabel, better: 'none' },
    { key: 'vDc_V', group: '工况输入', label: '直流母线电压 V_dc', unit: 'V', value: safeNum(vDc), precision: 1, better: 'none' },
    { key: 'vGridRms_V', group: '工况输入', label: '电网电压 V_grid(RMS)', unit: 'V', value: safeNum(vGrid), precision: 1, better: 'none' },
    { key: 'pOut_W', group: '工况输入', label: '设定功率 P_out', unit: 'W', value: safeNum(pOut), precision: 1, better: 'none' },
    { key: 'fSw_kHz', group: '工况输入', label: res.isDynamicTracking ? '平均跟踪频率 f_sw' : '开关频率 f_sw', unit: 'kHz', value: safeNum(fSw), precision: 1, better: 'none' },
    { key: 'fRes_kHz', group: '工况输入', label: '谐振频率 f_r', unit: 'kHz', value: safeNum(res.fRes_kHz), precision: 2, better: 'none' },
    { key: 'freqRatio', group: '工况输入', label: '归一化频率 f_s/f_r', value: safeNum(res.freqRatio), precision: 3, better: 'none' },
    { key: 'dynamicTracking', group: '工况输入', label: '动态效率寻优', value: res.isDynamicTracking ? '开启' : '固定参数', better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '整机效率 η', unit: '%', value: safeNum(res.losses.efficiency_pct), precision: 3, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '整机总损耗 P_loss', unit: 'W', value: safeNum(res.losses.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'pAvgDelivered_W', group: '效率与功率', label: '实际传输平均功率', unit: 'W', value: safeNum(res.pAvgDelivered_W), precision: 1, better: 'none' },
    { key: 'maxPowerCap_W', group: '效率与功率', label: '峰值功率传输能力', unit: 'W', value: safeNum(res.stress.maxPowerCapability_W), precision: 0, better: 'higher' },

    // 纹波与电气应力
    { key: 'iLrRms_A', group: '纹波与电气应力', label: '谐振电流有效值 I_Lr,rms', unit: 'A', value: safeNum(res.stress.iLrRmsTotal_A), precision: 2, better: 'lower' },
    { key: 'iLrPeak_A', group: '纹波与电气应力', label: '谐振电流峰值 I_Lr,pk', unit: 'A', value: safeNum(res.stress.iLrPeakMax_A), precision: 2, better: 'lower' },
    { key: 'vCrPeak_V', group: '纹波与电气应力', label: '谐振电容峰值电压 V_Cr,pk', unit: 'V', value: safeNum(res.stress.vCrPeakMax_V), precision: 1, better: 'lower' },
    { key: 'iCin2fRms_A', group: '纹波与电气应力', label: '输入电容二倍频纹波电流', unit: 'A', value: safeNum(res.stress.iCin2fRms_A), precision: 2, better: 'lower' },
    { key: 'iGridRms_A', group: '纹波与电气应力', label: '电网侧电流 I_grid(RMS)', unit: 'A', value: safeNum(res.stress.iGridRms_A), precision: 2, better: 'none' },
    { key: 'gridThd_pct', group: '纹波与电气应力', label: '并网电流 THD (限幅畸变)', unit: '%', value: safeNum(res.stress.gridCurrentThd_pct), precision: 2, better: 'lower' },
    { key: 'maxPhiDeg', group: '纹波与电气应力', label: '最大移相角 φ_max', unit: '°', value: safeNum(res.stress.maxPhiDeg), precision: 1, better: 'none' },

    // 损耗明细
    { key: 'priCond_W', group: '损耗明细', label: '原边导通损耗', unit: 'W', value: safeNum(res.losses.priConduction_W), precision: 2, better: 'lower' },
    { key: 'priSw_W', group: '损耗明细', label: '原边开关损耗', unit: 'W', value: safeNum(res.losses.priSwitching_W), precision: 2, better: 'lower' },
    { key: 'secCond_W', group: '损耗明细', label: '副边周波管导通损耗', unit: 'W', value: safeNum(res.losses.secConduction_W), precision: 2, better: 'lower' },
    { key: 'secSw_W', group: '损耗明细', label: '副边开关损耗', unit: 'W', value: safeNum(res.losses.secSwitching_W), precision: 2, better: 'lower' },
    { key: 'secDeadTime_W', group: '损耗明细', label: '副边死区损耗', unit: 'W', value: safeNum(res.losses.secDeadTime_W), precision: 2, better: 'lower' },
    { key: 'gateDrive_W', group: '损耗明细', label: '驱动总损耗', unit: 'W', value: safeNum(res.losses.gateDriveTotal_W), precision: 2, better: 'lower' },
    { key: 'tankEsr_W', group: '损耗明细', label: '谐振腔铜损与ESR', unit: 'W', value: safeNum(res.losses.tankEsr_W), precision: 2, better: 'lower' },
    { key: 'magCore_W', group: '损耗明细', label: '磁芯铁损', unit: 'W', value: safeNum(res.losses.magCore_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'maxTj_C', group: '热应力与特征指标', label: '最高结温 max T_j', unit: '°C', value: safeNum(res.thermal.maxTj_C), precision: 1, better: 'lower' },
    { key: 'tjPri_C', group: '热应力与特征指标', label: '原边结温 T_j,pri', unit: '°C', value: safeNum(res.thermal.tjPri_C), precision: 1, better: 'lower' },
    { key: 'tjSec_C', group: '热应力与特征指标', label: '副边结温 T_j,sec', unit: '°C', value: safeNum(res.thermal.tjSec_C), precision: 1, better: 'lower' },
    { key: 'priZvs_pct', group: '热应力与特征指标', label: '原边 ZVS 覆盖率', unit: '%', value: safeNum(res.priZvsCoverage_pct), precision: 1, better: 'higher' },
    { key: 'secZvs_pct', group: '热应力与特征指标', label: '副边 ZVS 覆盖率', unit: '%', value: safeNum(res.secZvsCoverage_pct), precision: 1, better: 'higher' },
    { key: 'fullZvs_pct', group: '热应力与特征指标', label: '双边全 ZVS 覆盖率', unit: '%', value: safeNum(res.fullZvsCoverage_pct), precision: 1, better: 'higher' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'pri', label: '原边桥损耗', value_W: res.losses.priTotal_W, color: '#06b6d4' },
    { key: 'sec', label: '副边周波损耗', value_W: res.losses.secTotal_W, color: '#f59e0b' },
    { key: 'mag', label: '谐振腔与磁件', value_W: res.losses.magTankTotal_W, color: '#10b981' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: res.valid,
    params: { ...params },
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: res.losses.efficiency_pct,
      totalLoss_W: res.losses.totalLoss_W,
      maxTj_C: res.thermal.maxTj_C,
      pOut_W: Math.abs(res.pAvgDelivered_W),
    },
  };
}

function buildFlybackSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const res = calculateFlyback(params as FlybackParams);
  const nom = res.nominal;
  const cMin = res.corners.min;
  const cMax = res.corners.max;
  const vNom = num(params.vInNom_V);
  const fSw = num(params.fSw_kHz);
  const autoName = `Flyback ${fmtCompact(vNom)}V ${res.nSeries}S${res.nParallel}P ${fmtCompact(res.pOut_W, 1)}W ${fmtCompact(fSw)}kHz · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'vInNom_V', group: '工况输入', label: '额定输入电压 V_in,nom', unit: 'V', value: safeNum(vNom), precision: 1, better: 'none' },
    { key: 'vInRange', group: '工况输入', label: '输入电压范围 (Min~Max)', unit: 'V', value: `${fmtCompact(cMin.vIn_V)}~${fmtCompact(cMax.vIn_V)}`, better: 'none' },
    { key: 'pOut_W', group: '工况输入', label: '总输出功率 P_out', unit: 'W', value: safeNum(res.pOut_W), precision: 2, better: 'none' },
    { key: 'fSw_kHz', group: '工况输入', label: '开关频率 f_sw', unit: 'kHz', value: safeNum(fSw), precision: 1, better: 'none' },
    { key: 'lm_uH', group: '工况输入', label: '原边励磁电感 L_m', unit: 'µH', value: safeNum(params.lm_uH), precision: 1, better: 'none' },
    { key: 'switchMatrix', group: '工况输入', label: '原边开关管串并联', value: `${res.nSeries}S${res.nParallel}P (共 ${res.totalPriSwitches} 颗)`, better: 'none' },
    { key: 'nomMode', group: '工况输入', label: '额定点导通模式', value: nom.mode, better: 'none' },
    { key: 'vOr_V', group: '工况输入', label: '反射电压 V_or', unit: 'V', value: safeNum(res.vOr_V), precision: 1, better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '额定点效率 η (V_nom)', unit: '%', value: safeNum(nom.losses.efficiency_pct), precision: 2, better: 'higher' },
    { key: 'effMinVin_pct', group: '效率与功率', label: '最低输入效率 η (V_min)', unit: '%', value: safeNum(cMin.losses.efficiency_pct), precision: 2, better: 'higher' },
    { key: 'effMaxVin_pct', group: '效率与功率', label: '最高输入效率 η (V_max)', unit: '%', value: safeNum(cMax.losses.efficiency_pct), precision: 2, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '额定点总损耗 P_loss', unit: 'W', value: safeNum(nom.losses.totalLoss_W), precision: 2, better: 'lower' },

    // 纹波与电气应力
    { key: 'dutyNom', group: '纹波与电气应力', label: '额定占空比 D (V_nom)', unit: '%', value: safeNum(nom.dutyCycle * 100), precision: 2, better: 'none' },
    { key: 'deltaIPri_A', group: '纹波与电气应力', label: '原边电流纹波 ΔI_pri', unit: 'A', value: safeNum(nom.deltaIPri_A), precision: 3, better: 'lower' },
    { key: 'iPkPri_A', group: '纹波与电气应力', label: '原边峰值电流 I_pri,pk (V_min)', unit: 'A', value: safeNum(cMin.iPkPri_A), precision: 3, better: 'lower' },
    { key: 'iRmsPri_A', group: '纹波与电气应力', label: '原边有效值 I_pri,rms (V_nom)', unit: 'A', value: safeNum(nom.iRmsPri_A), precision: 3, better: 'lower' },
    { key: 'vdsSingleMax_V', group: '纹波与电气应力', label: '单管最大耐压峰值 V_ds,max', unit: 'V', value: safeNum(res.vdsSingleMax_V), precision: 1, better: 'lower' },
    { key: 'vdsMargin_pct', group: '纹波与电气应力', label: '原边管耐压裕量', unit: '%', value: safeNum(res.vdsMargin_pct), precision: 1, better: 'higher' },
    { key: 'vSecRevMax_V', group: '纹波与电气应力', label: '主反馈副边最大反压', unit: 'V', value: safeNum(res.vSecReverseMax_V), precision: 1, better: 'lower' },

    // 损耗明细
    { key: 'priCond_W', group: '损耗明细', label: '原边管导通损耗', unit: 'W', value: safeNum(nom.losses.priConductionTotal_W), precision: 2, better: 'lower' },
    { key: 'priSw_W', group: '损耗明细', label: '原边开关与 Coss 损耗', unit: 'W', value: safeNum(nom.losses.priSwitchingTotal_W), precision: 2, better: 'lower' },
    { key: 'rcdClamp_W', group: '损耗明细', label: 'RCD 吸收钳位损耗', unit: 'W', value: safeNum(nom.losses.rcdClamp_W), precision: 2, better: 'lower' },
    { key: 'secRect_W', group: '损耗明细', label: '副边整流总损耗', unit: 'W', value: safeNum(nom.losses.secRectification_W), precision: 2, better: 'lower' },
    { key: 'gateDrive_W', group: '损耗明细', label: '驱动总损耗', unit: 'W', value: safeNum(nom.losses.gateDriveTotal_W), precision: 2, better: 'lower' },
    { key: 'xfmrCore_W', group: '损耗明细', label: '变压器铁损', unit: 'W', value: safeNum(nom.losses.xfmrCore_W), precision: 2, better: 'lower' },
    { key: 'xfmrCopper_W', group: '损耗明细', label: '变压器铜损', unit: 'W', value: safeNum(nom.losses.xfmrCopper_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'tjEst_C', group: '热应力与特征指标', label: '原边单管估算结温 T_j', unit: '°C', value: safeNum(nom.losses.tjEst_C), precision: 1, better: 'lower' },
    { key: 'worstBpk_mT', group: '热应力与特征指标', label: '变压器最恶劣峰值磁密 B_pk', unit: 'mT', value: safeNum(res.transformerWorstBpk_mT), precision: 1, better: 'lower' },
    { key: 'worstSatRatio', group: '热应力与特征指标', label: '变压器最大饱和度 B_pk/B_sat', unit: '%', value: safeNum(res.transformerWorstSatRatio * 100), precision: 1, better: 'lower' },
    { key: 'airGap_mm', group: '热应力与特征指标', label: '变压器所需气隙 l_g', unit: 'mm', value: safeNum(nom.transformer.airGap_mm), precision: 3, better: 'none' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'priMos', label: '原边开关管', value_W: nom.losses.priConductionTotal_W + nom.losses.priSwitchingTotal_W + nom.losses.priGateDrive_W, color: '#06b6d4' },
    { key: 'rcd', label: 'RCD 钳位', value_W: nom.losses.rcdClamp_W, color: '#ef4444' },
    { key: 'sec', label: '副边整流', value_W: nom.losses.secRectification_W + nom.losses.secGateDrive_W, color: '#f59e0b' },
    { key: 'xfmr', label: '变压器损', value_W: nom.losses.xfmrTotal_W, color: '#10b981' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: res.valid,
    params: { ...params },
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: nom.losses.efficiency_pct,
      totalLoss_W: nom.losses.totalLoss_W,
      maxTj_C: nom.losses.tjEst_C,
      pOut_W: res.pOut_W,
    },
  };
}

function buildHericSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const res = calculateHeric(params as HericParams);
  const vDc = num(params.vDc_V);
  const vGrid = num(params.vGridRms_V);
  const pOut = num(params.pOut_W);
  const fSw = num(params.fSw_kHz);
  const maxTj = Math.max(res.thermal.tjMain_C, res.thermal.tjBypass_C);
  const dirLabel = res.direction === 'rectifier' ? '整流' : '逆变';
  const autoName = `HERIC ${dirLabel} ${fmtCompact(vDc)}V/${fmtCompact(vGrid)}Vac ${fmtCompact(Math.abs(pOut))}W ${fmtCompact(fSw)}kHz · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'direction', group: '工况输入', label: '功率流向', value: dirLabel, better: 'none' },
    { key: 'vDc_V', group: '工况输入', label: '直流母线电压 V_dc', unit: 'V', value: safeNum(vDc), precision: 1, better: 'none' },
    { key: 'vGridRms_V', group: '工况输入', label: '并网电压 V_grid(RMS)', unit: 'V', value: safeNum(vGrid), precision: 1, better: 'none' },
    { key: 'pOut_W', group: '工况输入', label: '输出功率 P_out', unit: 'W', value: safeNum(res.pOut_W), precision: 1, better: 'none' },
    { key: 'fSw_kHz', group: '工况输入', label: '开关频率 f_sw', unit: 'kHz', value: safeNum(fSw), precision: 1, better: 'none' },
    { key: 'modulationIndex', group: '工况输入', label: '调制度 M', value: safeNum(res.modulationIndex), precision: 3, better: 'none' },
    { key: 'lTotal_uH', group: '工况输入', label: '滤波总电感 2·L_f', unit: 'µH', value: safeNum(res.magnetics.lTotal_uH), precision: 1, better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '整机效率 η', unit: '%', value: safeNum(res.efficiency_pct), precision: 3, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '整机总损耗 P_loss', unit: 'W', value: safeNum(res.losses.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'pIn_W', group: '效率与功率', label: '输入功率 P_in', unit: 'W', value: safeNum(res.pIn_W), precision: 1, better: 'none' },

    // 纹波与电气应力
    { key: 'deltaILMax_A', group: '纹波与电气应力', label: '最大电感电流纹波 ΔI_L,max', unit: 'A', value: safeNum(res.magnetics.deltaILMax_A), precision: 2, better: 'lower' },
    { key: 'iGridRms_A', group: '纹波与电气应力', label: '并网电流 I_grid(RMS)', unit: 'A', value: safeNum(res.iGridRms_A), precision: 2, better: 'none' },
    { key: 'iLPeak_A', group: '纹波与电气应力', label: '电感峰值电流 I_L,pk', unit: 'A', value: safeNum(res.magnetics.iLPeak_A), precision: 2, better: 'lower' },
    { key: 'vCm_V', group: '纹波与电气应力', label: '共模电压 V_cm', unit: 'V', value: safeNum(res.vCm_V), precision: 1, better: 'none' },
    { key: 'bypassDutyAvg', group: '纹波与电气应力', label: '交流旁路续流占空比', unit: '%', value: safeNum(res.bypassDutyAvg * 100), precision: 1, better: 'none' },

    // 损耗明细
    { key: 'mainCond_W', group: '损耗明细', label: '主桥导通损耗', unit: 'W', value: safeNum(res.losses.mainCond_W), precision: 2, better: 'lower' },
    { key: 'mainSw_W', group: '损耗明细', label: '主桥开关+Coss损耗', unit: 'W', value: safeNum(res.losses.mainSwOn_W + res.losses.mainSwOff_W + res.losses.mainCoss_W), precision: 2, better: 'lower' },
    { key: 'bypassTotal_W', group: '损耗明细', label: '交流旁路管总损耗', unit: 'W', value: safeNum(res.losses.bypassTotal_W), precision: 2, better: 'lower' },
    { key: 'lfCopper_W', group: '损耗明细', label: '滤波电感铜损 (DC+AC)', unit: 'W', value: safeNum(res.losses.lfCopperDc_W + res.losses.lfCopperAc_W), precision: 2, better: 'lower' },
    { key: 'lfCore_W', group: '损耗明细', label: '滤波电感铁损', unit: 'W', value: safeNum(res.losses.lfCore_W), precision: 2, better: 'lower' },
    { key: 'cfEsr_W', group: '损耗明细', label: '滤波电容 ESR 损耗', unit: 'W', value: safeNum(res.losses.cfEsr_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'maxTj_C', group: '热应力与特征指标', label: '最高结温 max T_j', unit: '°C', value: safeNum(maxTj), precision: 1, better: 'lower' },
    { key: 'tjMain_C', group: '热应力与特征指标', label: '主桥结温 T_j,main', unit: '°C', value: safeNum(res.thermal.tjMain_C), precision: 1, better: 'lower' },
    { key: 'tjBypass_C', group: '热应力与特征指标', label: '旁路管结温 T_j,bypass', unit: '°C', value: safeNum(res.thermal.tjBypass_C), precision: 1, better: 'lower' },
    { key: 'tInductor_C', group: '热应力与特征指标', label: '电感温度 T_L', unit: '°C', value: safeNum(res.thermal.tInductor_C), precision: 1, better: 'lower' },
    { key: 'bpk_mT', group: '热应力与特征指标', label: '滤波电感峰值磁密 B_pk', unit: 'mT', value: safeNum(res.magnetics.bpk_mT), precision: 1, better: 'lower' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'main', label: '主桥损耗', value_W: res.losses.mainTotal_W, color: '#06b6d4' },
    { key: 'bypass', label: '旁路桥损耗', value_W: res.losses.bypassTotal_W, color: '#f59e0b' },
    { key: 'lf', label: '滤波电感', value_W: res.losses.lfTotal_W, color: '#10b981' },
    { key: 'cf', label: '滤波电容', value_W: res.losses.cfEsr_W, color: '#64748b' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: res.valid,
    params: { ...params },
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: res.efficiency_pct,
      totalLoss_W: res.losses.totalLoss_W,
      maxTj_C: maxTj,
      pOut_W: res.pOutAbs_W,
    },
  };
}

function buildSrdabSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const res = calculateSrdab(params as SrdabParams);
  const v1 = num(params.v1_V);
  const v2 = num(params.v2_V);
  const fSw = num(params.fSw_kHz);
  const maxTj = Math.max(res.thermal.tjPri_C, res.thermal.tjSec_C);
  const dirLabel =
    res.direction === 'forward' ? '正向' : res.direction === 'reverse' ? '反向' : '空载';
  const autoName = `SRDAB ${dirLabel} ${fmtCompact(v1)}↔${fmtCompact(v2)}V ${fmtCompact(res.pOutAbs_W)}W ${fmtCompact(fSw)}kHz · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'direction', group: '工况输入', label: '功率方向', value: dirLabel, better: 'none' },
    { key: 'v1_V', group: '工况输入', label: '原边电压 V_1', unit: 'V', value: safeNum(v1), precision: 1, better: 'none' },
    { key: 'v2_V', group: '工况输入', label: '副边电压 V_2', unit: 'V', value: safeNum(v2), precision: 1, better: 'none' },
    { key: 'pActual_W', group: '工况输入', label: '实际传输功率 P_out', unit: 'W', value: safeNum(res.pActual_W), precision: 1, better: 'none' },
    { key: 'fSw_kHz', group: '工况输入', label: '开关频率 f_sw', unit: 'kHz', value: safeNum(fSw), precision: 1, better: 'none' },
    { key: 'fr_kHz', group: '工况输入', label: '谐振频率 f_r', unit: 'kHz', value: safeNum(res.fr_kHz), precision: 2, better: 'none' },
    { key: 'normFreq_F', group: '工况输入', label: '归一化频率 F = f_sw/f_r', value: safeNum(res.normFreq_F), precision: 3, better: 'none' },
    { key: 'voltageGain_M', group: '工况输入', label: '电压增益 M = n·V2/V1', value: safeNum(res.voltageGain_M), precision: 3, better: 'none' },
    { key: 'phi_deg', group: '工况输入', label: '移相角 φ', unit: '°', value: safeNum(res.phi_deg), precision: 2, better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '整机效率 η', unit: '%', value: safeNum(res.efficiency_pct), precision: 3, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '整机总损耗 P_loss', unit: 'W', value: safeNum(res.losses.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'pMax_W', group: '效率与功率', label: '最大传输功率能力 P_max', unit: 'W', value: safeNum(res.pMax_W), precision: 0, better: 'higher' },

    // 纹波与电气应力
    { key: 'iLrRms_A', group: '纹波与电气应力', label: '谐振电流有效值 I_Lr,rms', unit: 'A', value: safeNum(res.iLrRms_A), precision: 2, better: 'lower' },
    { key: 'iLrPeak_A', group: '纹波与电气应力', label: '谐振电流峰值 I_Lr,pk', unit: 'A', value: safeNum(res.iLrPeak_A), precision: 2, better: 'lower' },
    { key: 'vCrPeak_V', group: '纹波与电气应力', label: '谐振电容峰值电压 V_Cr,pk', unit: 'V', value: safeNum(res.vCrPeak_V), precision: 1, better: 'lower' },
    { key: 'iPriRms_A', group: '纹波与电气应力', label: '原边电流有效值 I_pri,rms', unit: 'A', value: safeNum(res.iPriRms_A), precision: 2, better: 'lower' },
    { key: 'zvsPri', group: '纹波与电气应力', label: '原边 ZVS 状态', value: res.zvsPri.label, better: 'none' },
    { key: 'zvsSec', group: '纹波与电气应力', label: '副边 ZVS 状态', value: res.zvsSec.label, better: 'none' },

    // 损耗明细
    { key: 'priCond_W', group: '损耗明细', label: '原边导通损耗', unit: 'W', value: safeNum(res.losses.priCond_W), precision: 2, better: 'lower' },
    { key: 'priSw_W', group: '损耗明细', label: '原边开关损耗', unit: 'W', value: safeNum(res.losses.priSwOn_W + res.losses.priSwOff_W), precision: 2, better: 'lower' },
    { key: 'secCond_W', group: '损耗明细', label: '副边导通损耗', unit: 'W', value: safeNum(res.losses.secCond_W), precision: 2, better: 'lower' },
    { key: 'secSw_W', group: '损耗明细', label: '副边开关损耗', unit: 'W', value: safeNum(res.losses.secSwOn_W + res.losses.secSwOff_W), precision: 2, better: 'lower' },
    { key: 'lrTotal_W', group: '损耗明细', label: '谐振电感总损耗', unit: 'W', value: safeNum(res.losses.lrCopper_W + res.losses.lrCore_W), precision: 2, better: 'lower' },
    { key: 'trTotal_W', group: '损耗明细', label: '高频变压器总损耗', unit: 'W', value: safeNum(res.losses.trCopper_W + res.losses.trCore_W), precision: 2, better: 'lower' },
    { key: 'crEsr_W', group: '损耗明细', label: '谐振电容 ESR 损耗', unit: 'W', value: safeNum(res.losses.crEsr_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'maxTj_C', group: '热应力与特征指标', label: '最高结温 max T_j', unit: '°C', value: safeNum(maxTj), precision: 1, better: 'lower' },
    { key: 'tjPri_C', group: '热应力与特征指标', label: '原边结温 T_j,pri', unit: '°C', value: safeNum(res.thermal.tjPri_C), precision: 1, better: 'lower' },
    { key: 'tjSec_C', group: '热应力与特征指标', label: '副边结温 T_j,sec', unit: '°C', value: safeNum(res.thermal.tjSec_C), precision: 1, better: 'lower' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'pri', label: '原边桥损耗', value_W: res.losses.priTotal_W, color: '#06b6d4' },
    { key: 'sec', label: '副边桥损耗', value_W: res.losses.secTotal_W, color: '#f59e0b' },
    { key: 'lr', label: '谐振电感', value_W: res.losses.lrCopper_W + res.losses.lrCore_W, color: '#10b981' },
    { key: 'tr', label: '变压器损', value_W: res.losses.trCopper_W + res.losses.trCore_W, color: '#8b5cf6' },
    { key: 'cr', label: '谐振电容', value_W: res.losses.crEsr_W, color: '#64748b' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: res.valid,
    params: { ...params },
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: res.efficiency_pct,
      totalLoss_W: res.losses.totalLoss_W,
      maxTj_C: maxTj,
      pOut_W: res.pOutAbs_W,
    },
  };
}

function buildNpcSnapshot(
  plugin: TopologyPlugin,
  params: Record<string, number | string>,
  seq: number,
): Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'> {
  const res = calculateNpc(params as NpcParams);
  const vDc = num(params.vDc_V);
  const fSw = num(params.fSw_kHz);
  const phaseLabel = res.phaseMode === 'three-phase' ? '3Φ' : '1Φ';
  const variantLabel = str(res.variant).toUpperCase();
  const autoName = `${variantLabel} ${phaseLabel} ${fmtCompact(vDc)}V ${fmtCompact(res.pOutAbs_W)}W ${fmtCompact(fSw)}kHz · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 工况输入
    { key: 'variant', group: '工况输入', label: 'NPC 变体', value: variantLabel, better: 'none' },
    { key: 'phaseMode', group: '工况输入', label: '相制与调制', value: `${phaseLabel} · ${res.effectiveModulation.toUpperCase()}`, better: 'none' },
    { key: 'vDc_V', group: '工况输入', label: '直流母线电压 V_dc', unit: 'V', value: safeNum(vDc), precision: 1, better: 'none' },
    { key: 'vPhaseRms_V', group: '工况输入', label: '交流相电压 V_ph(RMS)', unit: 'V', value: safeNum(res.vPhaseRms_V), precision: 1, better: 'none' },
    { key: 'pOut_W', group: '工况输入', label: '输出功率 P_out', unit: 'W', value: safeNum(res.pOut_W), precision: 1, better: 'none' },
    { key: 'fSw_kHz', group: '工况输入', label: '开关频率 f_sw', unit: 'kHz', value: safeNum(fSw), precision: 1, better: 'none' },
    { key: 'modulationIndex', group: '工况输入', label: '调制度 M', value: safeNum(res.modulationIndex), precision: 3, better: 'none' },

    // 效率与功率
    { key: 'efficiency_pct', group: '效率与功率', label: '整机效率 η', unit: '%', value: safeNum(res.efficiency_pct), precision: 3, better: 'higher' },
    { key: 'totalLoss_W', group: '效率与功率', label: '整机总损耗 P_loss', unit: 'W', value: safeNum(res.losses.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'pIn_W', group: '效率与功率', label: '输入功率 P_in', unit: 'W', value: safeNum(res.pIn_W), precision: 1, better: 'none' },

    // 纹波与电气应力
    { key: 'deltaILMax_A', group: '纹波与电气应力', label: '最大相电感电流纹波 ΔI_L,max', unit: 'A', value: safeNum(res.magnetics.deltaILMax_A), precision: 2, better: 'lower' },
    { key: 'iPhaseRms_A', group: '纹波与电气应力', label: '交流相电流 I_ph(RMS)', unit: 'A', value: safeNum(res.iPhaseRms_A), precision: 2, better: 'none' },
    { key: 'iCdcPosRms_A', group: '纹波与电气应力', label: '母线电容纹波电流 I_Cdc+', unit: 'A', value: safeNum(res.busRipple.iCdcPosRms_A), precision: 2, better: 'lower' },
    { key: 'iNpRms_A', group: '纹波与电气应力', label: '中点纹波电流 I_NP(RMS)', unit: 'A', value: safeNum(res.busRipple.iNpRms_A), precision: 2, better: 'lower' },
    { key: 'deltaVnpPp_V', group: '纹波与电气应力', label: '中点电压波动 ΔV_NP,pp', unit: 'V', value: safeNum(res.busRipple.deltaVnpPp_V), precision: 2, better: 'lower' },
    { key: 'deltaVdcPp_V', group: '纹波与电气应力', label: '直流母线电压纹波 ΔV_dc,pp', unit: 'V', value: safeNum(res.busRipple.deltaVdcPp_V), precision: 2, better: 'lower' },

    // 损耗明细
    { key: 'outerTotal_W', group: '损耗明细', label: '外管组总损耗 (Q1/Q4)', unit: 'W', value: safeNum(res.losses.outer.total_W), precision: 2, better: 'lower' },
    { key: 'innerTotal_W', group: '损耗明细', label: '内管/双向管损耗 (Q2/Q3)', unit: 'W', value: safeNum(res.losses.inner.total_W), precision: 2, better: 'lower' },
    { key: 'clampTotal_W', group: '损耗明细', label: '钳位管/二极管损耗 (D5/Q5)', unit: 'W', value: safeNum(res.losses.clamp?.total_W ?? 0), precision: 2, better: 'lower' },
    { key: 'lfCopper_W', group: '损耗明细', label: '滤波电感铜损 (DC+AC)', unit: 'W', value: safeNum(res.losses.lfCopperDc_W + res.losses.lfCopperAc_W), precision: 2, better: 'lower' },
    { key: 'lfCore_W', group: '损耗明细', label: '滤波电感铁损', unit: 'W', value: safeNum(res.losses.lfCore_W), precision: 2, better: 'lower' },
    { key: 'capTotal_W', group: '损耗明细', label: '电容总损耗 (C_dc + C_f)', unit: 'W', value: safeNum(res.losses.capacitorTotal_W), precision: 2, better: 'lower' },

    // 热应力与特征指标
    { key: 'maxTj_C', group: '热应力与特征指标', label: '最高半导体结温 max T_j', unit: '°C', value: safeNum(res.thermal.maxSemiconductorTj_C), precision: 1, better: 'lower' },
    { key: 'tjOuter_C', group: '热应力与特征指标', label: '外管结温 T_j,outer', unit: '°C', value: safeNum(res.thermal.tjOuter_C), precision: 1, better: 'lower' },
    { key: 'tjInner_C', group: '热应力与特征指标', label: '内管结温 T_j,inner', unit: '°C', value: safeNum(res.thermal.tjInner_C), precision: 1, better: 'lower' },
    { key: 'tjClamp_C', group: '热应力与特征指标', label: '钳位器件结温 T_j,clamp', unit: '°C', value: safeNum(res.thermal.tjClamp_C), precision: 1, better: 'lower' },
    { key: 'tjSpread_C', group: '热应力与特征指标', label: '器件热不均衡温差 ΔT_j', unit: '°C', value: safeNum(res.thermal.tjSpread_C), precision: 1, better: 'lower' },
    { key: 'tInductor_C', group: '热应力与特征指标', label: '滤波电感温度 T_L', unit: '°C', value: safeNum(res.thermal.tInductor_C), precision: 1, better: 'lower' },
    { key: 'bpk_mT', group: '热应力与特征指标', label: '滤波电感峰值磁密 B_pk', unit: 'mT', value: safeNum(res.magnetics.bpk_mT), precision: 1, better: 'lower' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'outer', label: '外管损耗', value_W: res.losses.outer.total_W, color: '#06b6d4' },
    { key: 'inner', label: '内管损耗', value_W: res.losses.inner.total_W, color: '#f59e0b' },
    ...(res.losses.clamp
      ? [{ key: 'clamp', label: '钳位器件', value_W: res.losses.clamp.total_W, color: '#8b5cf6' }]
      : []),
    { key: 'lf', label: '滤波电感', value_W: res.losses.lfTotal_W, color: '#10b981' },
    { key: 'cap', label: '母线/滤波电容', value_W: res.losses.capacitorTotal_W, color: '#64748b' },
  ];

  return {
    kind: 'topology',
    topologyId: plugin.id,
    topologyName: plugin.name,
    name: autoName,
    valid: res.valid,
    params: { ...params },
    metrics,
    lossSlices,
    chartKpis: {
      efficiency_pct: res.efficiency_pct,
      totalLoss_W: res.losses.totalLoss_W,
      maxTj_C: res.thermal.maxSemiconductorTj_C,
      pOut_W: res.pOutAbs_W,
    },
  };
}

export function extractTopologySnapshot(
  options: ExtractTopologySnapshotOptions,
): TopologyComparisonSnapshot {
  const {
    plugin,
    params,
    components,
    simulation,
    ranges,
    existingCountInPool,
    customName,
  } = options;
  const seq = existingCountInPool + 1;

  let core: Omit<TopologyComparisonSnapshot, 'id' | 'createdAt' | 'note'>;

  switch (plugin.id) {
    case 'cycloconverter-dab':
      core = buildCycloconverterSnapshot(plugin, params, ranges, seq);
      break;
    case 'flyback-converter':
      core = buildFlybackSnapshot(plugin, params, seq);
      break;
    case 'heric':
      core = buildHericSnapshot(plugin, params, seq);
      break;
    case 'srdab':
      core = buildSrdabSnapshot(plugin, params, seq);
      break;
    case 'npc-three-level':
      core = buildNpcSnapshot(plugin, params, seq);
      break;
    case 'interleaved-bidir-half-bridge':
    default:
      if (!components) {
        throw new Error(`Components required for topology ${plugin.id}`);
      }
      core = buildHalfBridgeSnapshot(plugin, params, components, simulation, seq);
      break;
  }

  return {
    ...core,
    id: makeSnapshotId('topo'),
    name: customName?.trim() ? customName.trim() : core.name,
    note: '',
    createdAt: new Date().toISOString(),
  };
}
