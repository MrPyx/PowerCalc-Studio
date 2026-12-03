import type { TopologyPlugin } from '../../types/topology';
import { findOptimalFsw_kHz } from './frequencyTracker';
import {
  calculateInterleavedHalfBridgeStress,
  type InterleavedHalfBridgeParams,
} from './physics';
import { InterleavedHalfBridgeSchematicSvg } from './SchematicSvg';

export type { InterleavedHalfBridgeParams, OperatingMode } from './physics';
export { findOptimalFsw_kHz } from './frequencyTracker';

export const interleavedBidirHalfBridgePlugin: TopologyPlugin<InterleavedHalfBridgeParams> = {
  id: 'interleaved-bidir-half-bridge',
  name: '交错并联同步半桥(Buck-Boost)',
  shortName: '双向同步半桥 DC-DC',
  topologyType: 'DC-DC',
  description:
    '支持 Buck/Boost 双向能量流动的多相交错同步半桥拓扑，通过高精度时域采样移位叠加计算多相纹波抵消与母线电容 RMS 电流应力。',
  loadPowerParamKey: 'pOut_W',
  SchematicComponent: InterleavedHalfBridgeSchematicSvg,
  defaultParams: {
    mode: 'buck',
    phaseCount: 2,
    enableDcm: 0,
    dcmSyncRect: 1,
    vHigh_V: 48,
    vLow_V: 24,
    pOut_W: 1000,
    fsw_kHz: 100,
    autoTrackEfficiency: 0,
    inductance_uH: 10,
    deadTime_ns: 50,
    rLineIn_mOhm: 0,
    rLineOut_mOhm: 0,
  },
  onManualParamChange: (prev, key) => {
    if (Number(prev.autoTrackEfficiency) && key === 'fsw_kHz') {
      return { autoTrackEfficiency: 0 };
    }
    return {};
  },
  resolveDerivedParams: (params, { components, ranges }) => {
    if (!Number(params.autoTrackEfficiency)) return null;
    const fswRange = ranges.fsw_kHz ?? { min: 10, max: 500 };
    const result = findOptimalFsw_kHz(params, components, fswRange);
    if (!result.valid) return null;
    return { fsw_kHz: result.fsw_kHz };
  },
  groups: [
    {
      id: 'mode',
      title: '工作模式与交错相数',
      description: '切换能量流向及多相交错相移配置 (360° / N)',
    },
    {
      id: 'electrical',
      title: '工况与功率级参数',
      description: '端口电压、负载功率、开关频率、磁元件/死区与输入输出线路电阻配置',
    },
  ],
  inputSchema: [
    {
      key: 'mode',
      label: '能量流向 / 工作模式',
      type: 'segmented',
      group: 'mode',
      options: [
        { label: 'Buck 降压 (V_H → V_L)', value: 'buck' },
        { label: 'Boost 升压 (V_L → V_H)', value: 'boost' },
      ],
      tooltip: 'Buck 模式下功率从高压侧流向低压侧；Boost 模式下从低压侧升压至高压侧。',
    },
    {
      key: 'phaseCount',
      label: '交错并联相数 N',
      type: 'phase-count',
      group: 'mode',
      min: 1,
      max: 8,
      step: 1,
      options: [
        { label: '1 相', value: 1, hint: '0°' },
        { label: '2 相', value: 2, hint: '180°' },
        { label: '3 相', value: 3, hint: '120°' },
        { label: '4 相', value: 4, hint: '90°' },
      ],
      tooltip: '支持 1~4 相快捷切换及更高相数扩展，各相脉冲均匀相移 360°/N。',
    },
    {
      key: 'enableDcm',
      label: '使能DCM模式',
      type: 'toggle',
      group: 'mode',
      toggleTone: 'violet',
      toggleActiveBadge: 'DCM 已使能',
      toggleDescription: '开启后在轻载电流过零时自动进入断续导通模式 (DCM)，防止电感电流倒灌',
      tooltip: '开启后当电感电流存在过零时进入断续导通模式 (DCM)，关闭时维持强迫连续模式 (FCCM)。',
    },
    {
      key: 'dcmSyncRect',
      label: '同步开关',
      type: 'toggle',
      group: 'mode',
      nested: true,
      visibleWhen: { key: 'enableDcm', truthy: true },
      toggleTone: 'cyan',
      toggleActiveBadge: '同步续流',
      toggleDescription: '开启时由续流管同步导通并在过零时关断；关闭后续流管不开，单纯由体二极管续流（无续流管驱动损耗）',
      tooltip: 'DCM 模式下的续流方式：开启为同步整流 (DEM)，关闭则关断续流管驱动、纯体二极管自然续流。',
    },
    {
      key: 'vHigh_V',
      label: '高压侧电压 V_H',
      shortLabel: 'V_H',
      unit: 'V',
      type: 'number',
      group: 'electrical',
      min: 12,
      max: 800,
      step: 0.01,
      precision: 2,
      tooltip: '高压侧直流母线电压，必须严格大于低压侧电压 V_L。',
    },
    {
      key: 'vLow_V',
      label: '低压侧电压 V_L',
      shortLabel: 'V_L',
      unit: 'V',
      type: 'number',
      group: 'electrical',
      min: 5,
      max: 750,
      step: 0.01,
      precision: 2,
      tooltip: '低压侧端口电压（电池包/负载母线）。',
    },
    {
      key: 'pOut_W',
      label: '总输出功率 P_out',
      shortLabel: 'P_out',
      unit: 'W',
      type: 'number',
      group: 'electrical',
      min: 10,
      max: 20000,
      step: 0.01,
      precision: 2,
      tooltip: '稳态总输出功率，以此为基准进行全功率电-热耦合求解。Boost 模式下电感位于输入侧，输入电流按 P_out + 总损耗闭环迭代修正。',
    },
    {
      key: 'fsw_kHz',
      label: '开关频率 f_sw',
      shortLabel: 'f_sw',
      unit: 'kHz',
      type: 'number',
      group: 'electrical',
      min: 10,
      max: 500,
      step: 0.01,
      precision: 2,
      tooltip: '单相开关频率，有效输出等效纹波频率可达 N · f_sw。',
    },
    {
      key: 'autoTrackEfficiency',
      label: '最优效率跟踪',
      type: 'toggle',
      group: 'electrical',
      toggleTone: 'emerald',
      toggleActiveBadge: '自动寻优中',
      toggleDescription: '开启后调节功率或工况时自动在滑块频率范围内定位效率最优的开关频率 f_sw',
      tooltip: '开启后在调节功率等参数时自动追踪效率最优的开关频率；手动调节频率滑块将自动关闭跟踪。',
    },
    {
      key: 'inductance_uH',
      label: '单相电感量 L',
      shortLabel: 'L',
      unit: 'µH',
      type: 'number',
      group: 'electrical',
      min: 1,
      max: 500,
      step: 0.01,
      precision: 2,
      tooltip: '每一相独立电感的电感值（非耦合电感模型）。',
    },
    {
      key: 'deadTime_ns',
      label: '死区时间 t_dt',
      shortLabel: 't_dt',
      unit: 'ns',
      type: 'number',
      group: 'electrical',
      min: 5,
      max: 500,
      step: 0.01,
      precision: 2,
      tooltip: '上下管切换时的开通与关断死区时间（t_dt,on = t_dt,off）。',
    },
    {
      key: 'rLineIn_mOhm',
      label: '输入线路电阻 R_in',
      shortLabel: 'R_in',
      unit: 'mΩ',
      type: 'number',
      group: 'electrical',
      min: 0,
      max: 100,
      step: 0.01,
      precision: 2,
      tooltip:
        '串联在输入电容与同步半桥电路之间的输入侧线路等效电阻，流过含开关纹波的总电流 (I_rms² = I_dc² + I_ripple,rms²)。',
    },
    {
      key: 'rLineOut_mOhm',
      label: '输出线路电阻 R_out',
      shortLabel: 'R_out',
      unit: 'mΩ',
      type: 'number',
      group: 'electrical',
      min: 0,
      max: 100,
      step: 0.01,
      precision: 2,
      tooltip:
        '串联在同步半桥电路与输出电容之间的输出侧线路等效电阻，流过含开关纹波的总电流 (I_rms² = I_dc² + I_ripple,rms²)。',
    },
  ],
  calculateStress: calculateInterleavedHalfBridgeStress,
};
