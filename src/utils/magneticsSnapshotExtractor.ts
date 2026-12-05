import type {
  InductorDesignInput,
  InductorDesignResult,
} from '../engine/magneticsDesigner';
import type {
  ComparisonLossSlice,
  ComparisonMetricRow,
  MagneticsComparisonSnapshot,
} from '../types/comparisonWorkspace';
import { makeSnapshotId } from './comparisonStorage';

export interface ExtractMagneticsSnapshotOptions {
  designInput: InductorDesignInput;
  result: InductorDesignResult;
  sourceLabel?: string;
  sourceSubtitle?: string;
  existingCount: number;
}

function safeNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cloneDesignInput(input: InductorDesignInput): InductorDesignInput {
  return {
    targetInductance_uH: input.targetInductance_uH,
    core: { ...input.core },
    winding: { ...input.winding },
    bobbin: { ...input.bobbin },
    operating: { ...input.operating },
    rth_CPerW: input.rth_CPerW,
  };
}

function formatWindingDesc(input: InductorDesignInput): string {
  const w = input.winding;
  const par = w.parallel > 1 ? `×${w.parallel}并` : '';
  if (w.type === 'flat') {
    const orient = w.flatOrientation === 'edgewise' ? '立绕' : '平绕';
    return `扁线 ${w.flatWidth_mm}×${w.flatThickness_mm}mm${par} (${orient})`;
  }
  return `利兹 Ø${w.litzStrandDiameter_mm}×${w.litzStrandCount}股${par}`;
}

function formatCurrentMode(mode: InductorDesignInput['operating']['currentMode']): string {
  if (mode === 'dc_ripple') return 'DC + 高频纹波';
  if (mode === 'ac_ripple') return '工频AC + 高频纹波';
  return '纯高频交流';
}

function formatFitStatus(status: InductorDesignResult['fitStatus']): string {
  if (status === 'ok') return '适配良好';
  if (status === 'tight') return '偏紧可绕';
  return '绕不下';
}

export function extractMagneticsSnapshot(
  options: ExtractMagneticsSnapshotOptions,
): MagneticsComparisonSnapshot {
  const { designInput, result, sourceLabel, sourceSubtitle, existingCount } =
    options;
  const seq = existingCount + 1;
  const coreName = result.catalogCore?.type ?? designInput.core.catalogId ?? '自定义磁芯';
  const wireShort = designInput.winding.type === 'flat' ? '扁线' : '利兹';
  const baseName = sourceLabel?.trim()
    ? `${sourceLabel.trim()} · #${seq}`
    : `${coreName} ${designInput.targetInductance_uH}µH ${designInput.core.turns}T ${wireShort} · #${seq}`;

  const metrics: ComparisonMetricRow[] = [
    // 磁芯与电感
    { key: 'coreModel', group: '磁芯与电感', label: '磁芯型号', value: coreName, better: 'none' },
    { key: 'materialId', group: '磁芯与电感', label: '磁芯材料', value: designInput.core.materialId, better: 'none' },
    { key: 'targetL_uH', group: '磁芯与电感', label: '目标电感量 L', unit: 'µH', value: safeNum(designInput.targetInductance_uH), precision: 2, better: 'none' },
    { key: 'turns', group: '磁芯与电感', label: '绕组匝数 N', unit: 'T', value: result.turns, precision: 0, better: 'none' },
    { key: 'ae_mm2', group: '磁芯与电感', label: '有效截面积 A_e', unit: 'mm²', value: safeNum(designInput.core.ae_mm2), precision: 1, better: 'none' },
    { key: 've_mm3', group: '磁芯与电感', label: '有效体积 V_e', unit: 'mm³', value: safeNum(designInput.core.ve_mm3), precision: 0, better: 'lower' },
    { key: 'requiredGap_mm', group: '磁芯与电感', label: '所需气隙 l_g', unit: 'mm', value: safeNum(result.requiredGap_mm), precision: 3, better: 'none' },
    { key: 'totalWeight_g', group: '磁芯与电感', label: '估算总重量', unit: 'g', value: safeNum(result.totalWeight_g), precision: 1, better: 'lower' },

    // 绕组与窗口适配
    { key: 'windingSpec', group: '绕组与窗口适配', label: '导线规格', value: formatWindingDesc(designInput), better: 'none' },
    { key: 'fitStatus', group: '绕组与窗口适配', label: '窗口适配状态', value: formatFitStatus(result.fitStatus), better: 'none' },
    { key: 'layers', group: '绕组与窗口适配', label: '绕制层数 / 每层匝数', value: `${result.layers} 层 (${result.turnsPerFullLayer} T/层)`, better: 'none' },
    { key: 'copperFill_pct', group: '绕组与窗口适配', label: '窗口裸铜填充率 K_u', unit: '%', value: safeNum(result.copperFillFactor_Ku * 100), precision: 1, better: 'none' },
    { key: 'widthUtilPct', group: '绕组与窗口适配', label: '窗宽占用率', unit: '%', value: safeNum(result.widthUtilPct), precision: 1, better: 'lower' },
    { key: 'heightUtilPct', group: '绕组与窗口适配', label: '窗高占用率', unit: '%', value: safeNum(result.heightUtilPct), precision: 1, better: 'lower' },
    { key: 'totalLength_m', group: '绕组与窗口适配', label: '绕组总长度 (含引线)', unit: 'm', value: safeNum(result.totalLength_m), precision: 3, better: 'lower' },
    { key: 'conductorWeight_g', group: '绕组与窗口适配', label: '导体重量', unit: 'g', value: safeNum(result.conductorWeight_g), precision: 1, better: 'lower' },
    { key: 'dcr25_mOhm', group: '绕组与窗口适配', label: '直流电阻 DCR (25°C)', unit: 'mΩ', value: safeNum(result.dcr25_mOhm), precision: 2, better: 'lower' },
    { key: 'dcrHot_mOhm', group: '绕组与窗口适配', label: '热态电阻 DCR_hot', unit: 'mΩ', value: safeNum(result.dcrHot_mOhm), precision: 2, better: 'lower' },
    { key: 'racOverRdc', group: '绕组与窗口适配', label: '交流电阻系数 F_r (Rac/Rdc)', value: safeNum(result.racOverRdc), precision: 2, better: 'lower' },
    { key: 'currentDensity', group: '绕组与窗口适配', label: '电流密度 J', unit: 'A/mm²', value: safeNum(result.currentDensity_A_per_mm2), precision: 2, better: 'lower' },

    // 电磁与饱和裕量
    { key: 'bac_mT', group: '电磁与饱和裕量', label: '交流磁密摆幅 B_ac', unit: 'mT', value: safeNum(result.bac_mT), precision: 1, better: 'lower' },
    { key: 'bpk_mT', group: '电磁与饱和裕量', label: '稳态峰值磁密 B_pk', unit: 'mT', value: safeNum(result.bpk_mT), precision: 1, better: 'lower' },
    { key: 'bsat_mT', group: '电磁与饱和裕量', label: '工作温度饱和磁密 B_sat', unit: 'mT', value: safeNum(result.bsat_mT), precision: 1, better: 'higher' },
    { key: 'satRatio_pct', group: '电磁与饱和裕量', label: '稳态饱和度 B_pk/B_sat', unit: '%', value: safeNum(result.saturationRatio * 100), precision: 1, better: 'lower' },
    { key: 'bMaxOcp_mT', group: '电磁与饱和裕量', label: 'OCP 峰值磁密 B_max(OCP)', unit: 'mT', value: safeNum(result.bMaxOcp_mT), precision: 1, better: 'lower' },
    { key: 'ocpMargin_mT', group: '电磁与饱和裕量', label: 'OCP 饱和裕量', unit: 'mT', value: safeNum(result.ocpMargin_mT), precision: 1, better: 'higher' },

    // 损耗与温升
    { key: 'totalLoss_W', group: '损耗与温升', label: '磁件总损耗 P_total', unit: 'W', value: safeNum(result.totalLoss_W), precision: 2, better: 'lower' },
    { key: 'copperDc_W', group: '损耗与温升', label: '直流铜损 P_cu,dc', unit: 'W', value: safeNum(result.copperDc_W), precision: 2, better: 'lower' },
    { key: 'copperAc_W', group: '损耗与温升', label: '交流铜损 P_cu,ac', unit: 'W', value: safeNum(result.copperAc_W), precision: 2, better: 'lower' },
    { key: 'coreLoss_W', group: '损耗与温升', label: '磁芯铁损 P_core', unit: 'W', value: safeNum(result.coreLoss_W), precision: 2, better: 'lower' },
    { key: 'tempRise_C', group: '损耗与温升', label: '估算温升 ΔT', unit: '°C', value: safeNum(result.tempRise_C), precision: 1, better: 'lower' },
    { key: 'hotSpot_C', group: '损耗与温升', label: '估算热点温度 T_hot', unit: '°C', value: safeNum(result.estimatedHotSpot_C), precision: 1, better: 'lower' },

    // 工作点条件
    { key: 'fsw_kHz', group: '工作点条件', label: '工作频率 f_sw', unit: 'kHz', value: safeNum(designInput.operating.fsw_kHz), precision: 1, better: 'none' },
    { key: 'currentMode', group: '工作点条件', label: '电流波形模式', value: formatCurrentMode(designInput.operating.currentMode), better: 'none' },
    { key: 'iRms_A', group: '工作点条件', label: '有效值电流 I_rms', unit: 'A', value: safeNum(result.effectiveIRms_A), precision: 2, better: 'none' },
    { key: 'iPeak_A', group: '工作点条件', label: '峰值电流 I_pk', unit: 'A', value: safeNum(result.effectiveIPeak_A), precision: 2, better: 'none' },
    { key: 'deltaI_A', group: '工作点条件', label: '峰峰值纹波 ΔI', unit: 'A', value: safeNum(result.effectiveDeltaI_A), precision: 2, better: 'none' },
    { key: 'iOcp_A', group: '工作点条件', label: 'OCP 保护电流 I_ocp', unit: 'A', value: safeNum(result.effectiveIOcp_A), precision: 2, better: 'none' },
    { key: 'tAmb_C', group: '工作点条件', label: '环境温度 T_amb', unit: '°C', value: safeNum(designInput.operating.tAmb_C), precision: 1, better: 'none' },
  ];

  const lossSlices: ComparisonLossSlice[] = [
    { key: 'cuDc', label: '直流铜损', value_W: result.copperDc_W, color: '#06b6d4' },
    { key: 'cuAc', label: '交流铜损', value_W: result.copperAc_W, color: '#f59e0b' },
    { key: 'core', label: '磁芯铁损', value_W: result.coreLoss_W, color: '#8b5cf6' },
  ];

  return {
    id: makeSnapshotId('mag'),
    kind: 'magnetics',
    name: baseName,
    note: sourceSubtitle?.trim() ?? '',
    createdAt: new Date().toISOString(),
    fits: result.fits,
    fitStatus: result.fitStatus,
    designInput: cloneDesignInput(designInput),
    sourceLabel: sourceLabel?.trim() || undefined,
    sourceSubtitle: sourceSubtitle?.trim() || undefined,
    metrics,
    lossSlices,
    chartKpis: {
      totalLoss_W: result.totalLoss_W,
      tempRise_C: result.tempRise_C,
      hotSpot_C: result.estimatedHotSpot_C,
      ku_pct: result.copperFillFactor_Ku * 100,
      bpk_mT: result.bpk_mT,
      ocpSatRatio_pct: result.ocpSaturationRatio * 100,
    },
  };
}
