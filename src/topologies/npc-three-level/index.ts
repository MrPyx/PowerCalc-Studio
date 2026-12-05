import type { TopologyPlugin, TopologyStressResult } from '../../types/topology';
import {
  DEFAULT_NPC_PARAMS,
  type NpcParams,
  type NpcVariant,
} from './engine';
import { lazyNamed } from '../../utils/lazyNamed';
import { NpcDevicePanel } from './NpcDevicePanel';
import { NpcSchematicSvg } from './SchematicSvg';
import { buildVariantSwitchPatch } from './variantSwitch';

const NpcResultView = lazyNamed(() => import('./ResultView'), 'NpcResultView');

export type {
  NpcBusRippleMetrics,
  NpcDeviceGroupLoss,
  NpcHfWaveforms,
  NpcInductorLossMode,
  NpcLineSlice,
  NpcLoadSweepPoint,
  NpcLosses,
  NpcMagneticsMetrics,
  NpcModulationMode,
  NpcParams,
  NpcPhaseMode,
  NpcResult,
  NpcScenarioDef,
  NpcThermal,
  NpcVariant,
  NpcVariantComparisonItem,
  NpcWarning,
} from './engine';
export {
  calculateNpc,
  compareNpcVariants,
  DEFAULT_NPC_PARAMS,
  NPC_SCENARIOS,
  NPC_VARIANT_LABELS,
  sweepNpcLoadPower,
  synthesizeNpcHfWaveforms,
} from './engine';

const EMPTY_STRESS_STUB: TopologyStressResult = {
  valid: false,
  validationError: '请使用非隔离三电平逆变器 (NPC) 专属物理引擎视图。',
  warnings: [],
  operatingModeLabel: 'DC-AC 3-Level NPC',
  conductionMode: 'CCM',
  conductionDetail: '',
  dutyCycleHS: 0.5,
  dutyCycleLS: 0.5,
  phaseCount: 3,
  fsw_kHz: 20,
  pOut_W: 10000,
  vIn_V: 800,
  vOut_V: 380,
  iInAvg_A: 12.5,
  iOutAvg_A: 15.19,
  switches: [],
  inductor: {
    phaseCount: 3,
    inductance_uH: 600,
    fsw_kHz: 20,
    iAvg_A: 0,
    iRms_A: 0,
    iPeak_A: 0,
    iValley_A: 0,
    deltaI_A: 0,
    totalDeltaI_A: 0,
    rippleCancelPct: 0,
    rippleCancelVsInPhasePct: 0,
  },
  capacitors: [],
};

export const npcThreeLevelPlugin: TopologyPlugin<NpcParams> = {
  id: 'npc-three-level',
  name: '非隔离三电平逆变器(NPC)',
  shortName: '非隔离三电平逆变器(NPC)',
  topologyType: 'DC-AC',
  description:
    '非隔离三电平双向逆变/整流平台：支持 TNPC（T型）、INPC（I型二极管钳位）、ANPC（有源中点钳位）三种拓扑切换与同工况对比；提供三相/单相 PD-PWM 工频波形、直流母线与中点纹波电流、高频显微镜及 MOSFET/电感电-热耦合损耗分析。',
  loadPowerParamKey: 'pOut_W',
  usesSharedDevicePanel: false,
  defaultParams: { ...DEFAULT_NPC_PARAMS },
  SchematicComponent: NpcSchematicSvg,
  SidebarDevicePanel: NpcDevicePanel,
  ResultView: NpcResultView,
  onManualParamChange: (prev, key, value) => {
    if (
      key === 'npcVariant' &&
      (value === 'tnpc' || value === 'inpc' || value === 'anpc')
    ) {
      return buildVariantSwitchPatch(prev, value as NpcVariant);
    }
    if (key === 'phaseMode') {
      const sign = prev.pOut_W < 0 ? -1 : 1;
      if (value === 'single-phase' && prev.phaseMode !== 'single-phase') {
        const patch: Partial<NpcParams> = { modulationMode: 'spwm' };
        if (prev.vGridRms_V >= 350 && prev.vGridRms_V <= 420) {
          patch.vGridRms_V = 220;
        }
        if (Math.abs(prev.pOut_W) === 10000) {
          patch.pOut_W = sign * 5000;
        }
        return patch;
      }
      if (value === 'three-phase' && prev.phaseMode !== 'three-phase') {
        const patch: Partial<NpcParams> = { modulationMode: 'svpwm' };
        if (prev.vGridRms_V >= 200 && prev.vGridRms_V <= 240) {
          patch.vGridRms_V = 380;
        }
        if (Math.abs(prev.pOut_W) === 5000) {
          patch.pOut_W = sign * 10000;
        }
        return patch;
      }
    }
    return {};
  },
  groups: [
    {
      id: 'topology',
      title: '三电平拓扑与调制架构',
      description: '支持 TNPC / INPC / ANPC 三种三电平拓扑、三相/单相架构与 SVPWM/SPWM 调制切换',
    },
    {
      id: 'system',
      title: '直流母线与双向电网工况',
      description: '分裂直流母线电压、交流电网电压（3Φ 为线电压 / 1Φ 为相电压）与双向功率（正逆变 / 负整流）',
    },
    {
      id: 'switching',
      title: 'PD-PWM 开关与滤波电感',
      description: '载波开关频率、换流死区时间与单相滤波电感感量 L_f',
    },
  ],
  inputSchema: [
    {
      key: 'npcVariant',
      label: '三电平拓扑选择',
      type: 'segmented',
      group: 'topology',
      options: [
        { label: 'TNPC (T型)', value: 'tnpc' },
        { label: 'INPC (I型)', value: 'inpc' },
        { label: 'ANPC (有源)', value: 'anpc' },
      ],
      tooltip: 'TNPC 有效态单管导通效率高；INPC 全器件承压 V_dc/2；ANPC 有源双路零态续流且热均衡最佳。',
    },
    {
      key: 'phaseMode',
      label: '相制架构',
      type: 'segmented',
      group: 'topology',
      options: [
        { label: '三相三线 (3Φ)', value: 'three-phase' },
        { label: '单相半桥 (1Φ)', value: 'single-phase' },
      ],
      tooltip: '三相三线 (3Φ) 对应 3 个三电平桥臂；单相半桥 (1Φ) 对应 1 个三电平桥臂且中点 O 直连电网零线。',
    },
    {
      key: 'modulationMode',
      label: '调制策略 (3Φ 生效)',
      type: 'segmented',
      group: 'topology',
      options: [
        { label: 'SVPWM (三次注入)', value: 'svpwm' },
        { label: 'SPWM (正弦调制)', value: 'spwm' },
      ],
      tooltip: '三相 SVPWM 注入共模三次谐波，将线性调制度上限由 1.00 提升至 1.155 (2/√3)；单相自动采用 SPWM。',
    },
    {
      key: 'vDc_V',
      label: '直流母线总电压 V_dc',
      shortLabel: 'V_dc',
      unit: 'V',
      type: 'number',
      group: 'system',
      min: 300,
      max: 1500,
      step: 10,
      precision: 0,
      tooltip: '三电平分裂母线总电压 V_dc（上下半母线各为 V_dc/2），800V 平台常用 700~900V。',
    },
    {
      key: 'vGridRms_V',
      label: '交流电网电压 V_ac,rms',
      shortLabel: 'V_ac',
      unit: 'V',
      type: 'number',
      group: 'system',
      min: 100,
      max: 500,
      step: 5,
      precision: 1,
      tooltip: '三相模式为线电压有效值（如 380V / 400V）；单相半桥模式为相电压有效值（如 220V / 230V）。',
    },
    {
      key: 'fGrid_Hz',
      label: '电网频率 f_grid',
      type: 'segmented',
      group: 'system',
      options: [
        { label: '50 Hz', value: 50 },
        { label: '60 Hz', value: 60 },
      ],
      tooltip: '交流电网工频频率（50 Hz / 60 Hz）。',
    },
    {
      key: 'pOut_W',
      label: '双向传输功率 P_out',
      shortLabel: 'P_out',
      unit: 'W',
      type: 'number',
      group: 'system',
      min: -30000,
      max: 30000,
      step: 500,
      precision: 0,
      tooltip: '正值表示逆变并网 (DC → AC)，负值表示双向整流充电 (AC → DC)。',
    },
    {
      key: 'powerFactor',
      label: '功率因数 PF',
      shortLabel: 'PF',
      unit: '',
      type: 'number',
      group: 'system',
      min: 0.6,
      max: 1.0,
      step: 0.01,
      precision: 2,
      tooltip: '交流侧功率因数（PF < 1 时将进入无功回馈象限，触发双向换流与中点纹波增大）。',
    },
    {
      key: 'fSw_kHz',
      label: '开关频率 f_sw',
      shortLabel: 'f_sw',
      unit: 'kHz',
      type: 'number',
      group: 'switching',
      min: 8,
      max: 100,
      step: 1,
      precision: 1,
      tooltip: 'PD-PWM 同相层叠载波开关频率。',
    },
    {
      key: 'tDead_ns',
      label: '死区时间 t_dead',
      shortLabel: 't_dead',
      unit: 'ns',
      type: 'number',
      group: 'switching',
      min: 50,
      max: 2000,
      step: 25,
      precision: 0,
      tooltip: '互补开关换流死区时间，决定体二极管续流死区损耗。',
    },
    {
      key: 'lf_uH',
      label: '单相滤波电感 L_f',
      shortLabel: 'L_f',
      unit: 'µH',
      type: 'number',
      group: 'switching',
      min: 50,
      max: 3000,
      step: 10,
      precision: 0,
      tooltip: '每相交流侧滤波电感感量（三相共 3 颗、单相共 1 颗）。',
    },
  ],
  calculateStress: () => EMPTY_STRESS_STUB,
};
