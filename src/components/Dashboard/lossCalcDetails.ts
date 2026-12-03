import { findMaterial } from '../../data/magneticsData';
import {
  calcMaterialCoreLoss,
  calcWindingCopperLoss,
} from '../../engine/magnetics';
import type {
  ComponentConfig,
  InductorParams,
  MosfetParams,
} from '../../types/components';
import type {
  InductorLossResult,
  SwitchLossResult,
} from '../../types/engine';
import type {
  CapacitorStress,
  InductorStress,
  LineResistanceStress,
  SwitchPositionStress,
} from '../../types/topology';

export interface CalcStep {
  label: string;
  expr: string;
}

export interface CalcDetail {
  formula: string;
  steps: CalcStep[];
  note?: string;
}

export function f(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 1000) return x.toFixed(0);
  if (a >= 100) return x.toFixed(1);
  if (a >= 1) return x.toFixed(digits);
  return Number(x.toPrecision(3)).toString();
}

const COPPER_ALPHA = 0.00393;

export interface MosfetDetailSet {
  perDeviceTotal: CalcDetail;
  turnOn: CalcDetail;
  turnOff: CalcDetail;
  cond: CalcDetail;
  rr: CalcDetail;
  dt: CalcDetail;
  coss: CalcDetail;
  gate: CalcDetail;
}

export function buildMosfetDetails(
  stress: SwitchPositionStress,
  loss: SwitchLossResult,
  fet: MosfetParams,
  complement: { fet: MosfetParams; stress: SwitchPositionStress } | undefined,
): MosfetDetailSet {
  const nPar = loss.nParallel;
  const phases = loss.phaseCount;
  const totalDevices = nPar * phases;
  const vds = stress.vds_V;
  const fsw = stress.fsw_kHz;
  const iRmsDev = stress.iRms_A / nPar;
  const iOnDev = stress.iOn_A / nPar;
  const iOffDev = stress.iOff_A / nPar;
  const iDtOnDev = stress.iDtOn_A / nPar;
  const iDtOffDev = stress.iDtOff_A / nPar;

  const scaleStep = (pDev: number, total: number): CalcStep => ({
    label: nPar > 1 ? '并联与多相合计' : '多相合计',
    expr:
      nPar > 1
        ? `P_合计 = ${f(pDev)} W × ${nPar} 并联 × ${phases} 相 = ${f(total)} W`
        : `P_合计 = ${f(pDev)} W × ${phases} 相 = ${f(total)} W`,
  });

  const isDiodeOnly = Boolean(stress.diodeOnly);
  const iAvgDev = Math.abs(stress.iAvg_A) / nPar;

  const cond: CalcDetail = isDiodeOnly
    ? {
        formula: 'P_cond = V_sd × I_avg,dev',
        steps: [
          {
            label: '单管续流平均电流（体二极管导通）',
            expr: `I_avg,dev = ${f(Math.abs(stress.iAvg_A))} A ÷ ${nPar} = ${f(iAvgDev)} A`,
          },
          {
            label: '单管体二极管续流损耗',
            expr: `P_cond,dev = ${f(fet.vsd_V)} V × ${f(iAvgDev)} A = ${f(loss.conduction_W / totalDevices)} W`,
          },
          scaleStep(loss.conduction_W / totalDevices, loss.conduction_W),
        ],
        note: '当前处于非同步 DCM 模式：续流管保持关断，电感续流电流全程经体二极管自然续流，导通损耗按 V_sd × I_avg 计算。',
      }
    : {
        formula: 'P_cond = I_rms,dev² × R_ds(on)(T_j)',
        steps: [
          {
            label: '并联均流后的单管有效值电流',
            expr: `I_rms,dev = ${f(stress.iRms_A)} A ÷ ${nPar} = ${f(iRmsDev)} A`,
          },
          {
            label: `热态导通电阻修正 (T_j = ${f(loss.tj_C, 1)}°C)`,
            expr: `R_ds(on) = ${f(fet.rdsOn25_mOhm)} mΩ × (1 + ${f(fet.alpha_pctPerC)}%/°C × (${f(loss.tj_C, 1)} − 25)) = ${f(loss.rdsOnHot_mOhm)} mΩ`,
          },
          {
            label: '单管导通损耗',
            expr: `P_cond,dev = ${f(iRmsDev)}² A² × ${f(loss.rdsOnHot_mOhm)}×10⁻³ Ω = ${f(loss.conduction_W / totalDevices)} W`,
          },
          scaleStep(loss.conduction_W / totalDevices, loss.conduction_W),
        ],
        note: 'R_ds(on) 随结温升高而增大，此处采用电热耦合迭代收敛后的结温值。',
      };

  const turnOn: CalcDetail = {
    formula: 'P_on = ½ × V_ds × I_on,dev × t_r × f_sw',
    steps: [
      {
        label: '开通瞬间电流（电感谷值）均流到单管',
        expr: `I_on,dev = ${f(stress.iOn_A)} A ÷ ${nPar} = ${f(iOnDev)} A`,
      },
      {
        label: '单次开通能量（电压/电流线性交叠近似）',
        expr: `E_on = ½ × ${f(vds)} V × ${f(iOnDev)} A × ${f(fet.tr_ns)}×10⁻⁹ s = ${f(0.5 * vds * iOnDev * fet.tr_ns * 1e-9, 4)} J`,
      },
      {
        label: '单管开通损耗',
        expr: `P_on,dev = E_on × ${f(fsw)}×10³ Hz = ${f(loss.turnOn_W / totalDevices)} W`,
      },
      scaleStep(loss.turnOn_W / totalDevices, loss.turnOn_W),
    ],
    note:
      stress.iOn_A > 0
        ? '硬开关近似：t_r 期间电压从 V_ds 线性下降、电流线性上升，取交叠面积 ½·V·I·t_r。'
        : '当前工况该管实现 ZVS/ZCS 软开通（I_on = 0），开通损耗为 0。',
  };

  const turnOff: CalcDetail = {
    formula: 'P_off = ½ × V_ds × I_off,dev × t_f × f_sw',
    steps: [
      {
        label: '关断瞬间电流（电感峰值）均流到单管',
        expr: `I_off,dev = ${f(stress.iOff_A)} A ÷ ${nPar} = ${f(iOffDev)} A`,
      },
      {
        label: '单次关断能量（电压/电流线性交叠近似）',
        expr: `E_off = ½ × ${f(vds)} V × ${f(iOffDev)} A × ${f(fet.tf_ns)}×10⁻⁹ s = ${f(0.5 * vds * iOffDev * fet.tf_ns * 1e-9, 4)} J`,
      },
      {
        label: '单管关断损耗',
        expr: `P_off,dev = E_off × ${f(fsw)}×10³ Hz = ${f(loss.turnOff_W / totalDevices)} W`,
      },
      scaleStep(loss.turnOff_W / totalDevices, loss.turnOff_W),
    ],
    note: 't_f 期间电流从 I_off 线性下降、电压线性上升至 V_ds，取交叠面积 ½·V·I·t_f。',
  };

  const compFet = complement?.fet;
  const compQrr = Math.max(0, compFet?.qrr_nC ?? 0);
  const compNPar = Math.max(1, Math.round(compFet?.nParallel ?? 1));
  const rrPerPhase = compQrr * 1e-9 * compNPar * vds * fsw * 1e3;
  const rr: CalcDetail = {
    formula: 'P_rr = Q_rr,对管 × N_par,对管 × V_ds × f_sw',
    steps:
      stress.iOn_A > 0 && complement
        ? [
            {
              label: `对管体二极管反向恢复电荷 (${compFet?.name ?? '对管'})`,
              expr: `Q_rr = ${f(compQrr)} nC/颗 × ${compNPar} 并联 = ${f(compQrr * compNPar)} nC/相`,
            },
            {
              label: '每相每周期恢复能量',
              expr: `E_rr = ${f(compQrr * compNPar)}×10⁻⁹ C × ${f(vds)} V = ${f(compQrr * compNPar * 1e-9 * vds, 4)} J`,
            },
            {
              label: '每相恢复损耗（耗散在本管沟道）',
              expr: `P_rr,相 = E_rr × ${f(fsw)}×10³ Hz = ${f(rrPerPhase)} W`,
            },
            {
              label: '单管分摊与全部合计',
              expr: `P_rr,dev = ${f(rrPerPhase)} ÷ ${nPar} = ${f(loss.reverseRecovery_W / totalDevices)} W；合计 = ${f(loss.reverseRecovery_W)} W`,
            },
          ]
        : [
            {
              label: '硬开通判据',
              expr: `I_on = ${f(stress.iOn_A)} A → ${stress.iOn_A > 0 ? '硬开通' : 'ZVS 开通，无二极管硬换流'}`,
            },
            {
              label: '反向恢复损耗',
              expr: 'P_rr = 0 W',
            },
          ],
    note:
      stress.iOn_A > 0
        ? '本管硬开通时强制换流对管体二极管，其反向恢复电荷 Q_rr 在 V_ds 电压下抽取，损耗主要耗散在本管沟道，计入本管结温。'
        : '同步整流管在死区后由体二极管续流实现 ZVS 开通，不存在反向恢复硬换流，该项为 0。',
  };

  const dt: CalcDetail = isDiodeOnly
    ? {
        formula: 'P_dt = 0（非同步体二极管续流）',
        steps: [
          {
            label: '死区损耗',
            expr: 'P_dt = 0 W',
          },
        ],
        note: '非同步 DCM 模式下续流管不驱动，全程由体二极管自然续流，损耗已全部计入导通损耗，无额外死区损耗。',
      }
    : {
        formula: 'P_dt = V_sd × (I_dtOn,dev + I_dtOff,dev) × t_dt × f_sw',
        steps: [
          {
            label: '死区续流电流均流到单管',
            expr: `I_dtOn,dev = ${f(iDtOnDev)} A，I_dtOff,dev = ${f(iDtOffDev)} A`,
          },
          {
            label: '单管体二极管死区导通损耗',
            expr: `P_dt,dev = ${f(fet.vsd_V)} V × (${f(iDtOnDev)} + ${f(iDtOffDev)}) A × ${f(stress.tDtOn_ns)}×10⁻⁹ s × ${f(fsw)}×10³ Hz = ${f(loss.deadTime_W / totalDevices)} W`,
          },
          scaleStep(loss.deadTime_W / totalDevices, loss.deadTime_W),
        ],
        note: '死区期间沟道关断，电感电流经体二极管续流，压降 V_sd 远大于沟道 I×R_ds(on)，缩短死区可显著降低该项。',
      };

  const coss: CalcDetail = {
    formula: 'P_coss = ½ × C_oss × V_ds² × f_sw × k',
    steps: [
      {
        label: '单管输出电容储能',
        expr: `E_oss = ½ × ${f(fet.coss_pF)}×10⁻¹² F × ${f(vds)}² V² = ${f(0.5 * fet.coss_pF * 1e-12 * vds * vds, 4)} J`,
      },
      {
        label: '单管 Coss 损耗',
        expr: `P_coss,dev = E_oss × ${f(fsw)}×10³ Hz × k(${f(stress.cossLossFactor)}) = ${f(loss.coss_W / totalDevices)} W`,
      },
      scaleStep(loss.coss_W / totalDevices, loss.coss_W),
    ],
    note: '硬开关时 Coss 储能在沟道内耗散；ZVS 工况该能量被谐振转移，k 为拓扑给出的耗散系数。',
  };

  const gate: CalcDetail = isDiodeOnly
    ? {
        formula: 'P_gate = 0（续流管关闭驱动）',
        steps: [
          {
            label: '栅极驱动损耗',
            expr: 'P_gate = 0 W',
          },
        ],
        note: '非同步 DCM 模式下续流管不触发栅极驱动，因此无栅极充放电损耗。',
      }
    : {
        formula: 'P_gate = Q_g × V_gs × f_sw',
        steps: [
          {
            label: '单管栅极驱动损耗',
            expr: `P_gate,dev = ${f(fet.qg_nC)}×10⁻⁹ C × ${f(fet.vgs_V)} V × ${f(fsw)}×10³ Hz = ${f(loss.gateDrive_W / totalDevices)} W`,
          },
          scaleStep(loss.gateDrive_W / totalDevices, loss.gateDrive_W),
        ],
        note: '栅极驱动损耗主要耗散在驱动器输出级与外部栅极电阻上，不计入 MOSFET 结温，但计入系统总损耗与效率。',
      };

  const pOnDev = loss.turnOn_W / totalDevices;
  const pOffDev = loss.turnOff_W / totalDevices;
  const pCondDev = loss.conduction_W / totalDevices;
  const pRrDev = loss.reverseRecovery_W / totalDevices;
  const pDtDev = loss.deadTime_W / totalDevices;
  const pCossDev = loss.coss_W / totalDevices;
  const pGateDev = loss.gateDrive_W / totalDevices;

  const perDeviceTotal: CalcDetail = {
    formula:
      'P_dev = P_on,dev + P_off,dev + P_cond,dev + P_rr,dev + P_dt,dev + P_coss,dev + P_gate,dev',
    steps: [
      {
        label: '单管芯片热耗散（计入结温 T_j）',
        expr: `P_die,dev = ${f(pOnDev)} + ${f(pOffDev)} + ${f(pCondDev)} + ${f(pRrDev)} + ${f(pDtDev)} + ${f(pCossDev)} = ${f(loss.perDeviceDieLoss_W)} W`,
      },
      {
        label: '单管总损耗（含栅极驱动损耗）',
        expr: `P_dev = ${f(loss.perDeviceDieLoss_W)} W + ${f(pGateDev)} W = ${f(loss.perDeviceTotalLoss_W)} W`,
      },
      scaleStep(loss.perDeviceTotalLoss_W, loss.total_W),
    ],
    note: '芯片热耗散 P_die,dev 决定 MOSFET 结温温升；栅极驱动损耗 P_gate,dev 主要耗散于驱动器与外部栅极电阻，但计入单管与系统总损耗。',
  };

  return { perDeviceTotal, turnOn, turnOff, cond, rr, dt, coss, gate };
}

export interface InductorDetailSet {
  copper: CalcDetail;
  core: CalcDetail;
}

export function buildInductorDetails(
  stress: InductorStress,
  params: InductorParams,
  loss: InductorLossResult,
): InductorDetailSet {
  const phases = loss.phaseCount;
  const copperPhase = loss.copper_W / phases;
  const corePhase = loss.core_W / phases;

  let copper: CalcDetail;
  if (params.copperLossMode === 'winding' && params.winding) {
    const cu = calcWindingCopperLoss(params.winding, stress, loss.temp_C);
    copper = {
      formula: 'P_cu = I_avg² × R_dc(T) + Σₙ I_n,rms² × R_dc(T) × F_r(n·f_sw)',
      steps: [
        {
          label: '绕组直流电阻（ρ·l / A，含并绕股数）',
          expr: `DCR₂₅ = ${f(cu.dcr25_mOhm)} mΩ`,
        },
        {
          label: `温度修正 (T_L = ${f(loss.temp_C, 1)}°C)`,
          expr: `DCR(T_L) = ${f(cu.dcr25_mOhm)} × (1 + α × (${f(loss.temp_C, 1)} − 25)) = ${f(cu.dcrHot_mOhm)} mΩ`,
        },
        {
          label: '直流铜损（每相）',
          expr: `P_dc = ${f(stress.iAvg_A)}² A² × ${f(cu.dcrHot_mOhm)}×10⁻³ Ω = ${f(cu.copperDc_W)} W`,
        },
        {
          label: '趋肤深度与 AC 电阻系数',
          expr: `δ = √(ρ/(π·f·μ₀)) = ${f(cu.skinDepth_mm)} mm @ ${f(stress.fsw_kHz)} kHz → F_r = ${f(cu.racOverRdc)}`,
        },
        {
          label: '交流铜损（三角纹波奇次谐波 1…19 次逐次叠加）',
          expr: `I_n,rms = 8·(ΔI/2)/(π²n²√2)，P_ac = Σ I_n,rms²·R_dc·F_r(n·f) = ${f(cu.copperAc_W)} W`,
        },
        {
          label: '每相铜损与多相合计',
          expr: `P_cu,相 = ${f(cu.copperDc_W)} + ${f(cu.copperAc_W)} = ${f(copperPhase)} W；合计 × ${phases} 相 = ${f(loss.copper_W)} W`,
        },
      ],
      note: `绕组铜重 ${f((cu.weight_kg ?? 0) * 1000)} g。AC 电阻按 ${params.winding.type === 'flat' ? 'Dowell 扁线公式' : '圆导线贝塞尔精确解'} 计算，含邻近效应。`,
    };
  } else {
    copper = {
      formula: 'P_cu = I_L,rms² × DCR(T_L)',
      steps: [
        {
          label: `热态直流电阻修正 (T_L = ${f(loss.temp_C, 1)}°C)`,
          expr: `DCR(T_L) = ${f(params.dcr25_mOhm)} mΩ × (1 + ${COPPER_ALPHA} × (${f(loss.temp_C, 1)} − 25)) = ${f(loss.dcrHot_mOhm)} mΩ`,
        },
        {
          label: '每相铜损（含纹波有效值）',
          expr: `P_cu,相 = ${f(stress.iRms_A)}² A² × ${f(loss.dcrHot_mOhm)}×10⁻³ Ω = ${f(copperPhase)} W`,
        },
        {
          label: '多相合计',
          expr: `P_cu = ${f(copperPhase)} W × ${phases} 相 = ${f(loss.copper_W)} W`,
        },
      ],
      note: '手动 DCR 模式：I_L,rms 已包含三角纹波贡献（I_rms² = I_avg² + ΔI²/12），未单独拆分趋肤/邻近效应。',
    };
  }

  let core: CalcDetail;
  if (params.coreLossMode === 'manual') {
    core = {
      formula: 'P_fe = 手动估算值（每相）',
      steps: [
        {
          label: '每相铁损输入',
          expr: `P_fe,相 = ${f(params.coreLossManual_W)} W`,
        },
        {
          label: '多相合计',
          expr: `P_fe = ${f(params.coreLossManual_W)} W × ${phases} 相 = ${f(loss.core_W)} W`,
        },
      ],
      note: '手动模式不做磁通密度校核，建议切换到 Steinmetz 或磁芯材料库模式获得物理一致的估算。',
    };
  } else if (params.coreLossMode === 'material' && params.core) {
    const mat = findMaterial(params.core.materialId);
    if (mat) {
      const d = calcMaterialCoreLoss(stress, params.core, mat, loss.temp_C);
      core = {
        formula: 'P_fe = k(T) × f_sw^α × B_ac^β × V_e',
        steps: [
          {
            label: '交流磁通密度摆幅',
            expr: `B_ac = L·ΔI/(2·N·A_e) = ${f(stress.inductance_uH)}µH × ${f(stress.deltaI_A)}A ÷ (2 × ${params.core.turns} × ${f(params.core.ae_mm2)}mm²) = ${f(d.bac_mT)} mT`,
          },
          {
            label: '峰值磁通密度与饱和校核',
            expr: `B_pk = L·I_pk/(N·A_e) = ${f(d.bpk_mT)} mT，B_sat(${f(loss.temp_C, 0)}°C) = ${f(d.bsat_mT)} mT → 利用率 ${f(d.saturationRatio * 100, 1)}%`,
          },
          {
            label: `材料 ${mat.id} 损耗系数锚定 (厂家 100kHz/200mT 点，温度插值)`,
            expr: `k = Pcv(T)/(100^α × 200^β)，α = ${f(mat.steinmetz_alpha ?? 1.4)}，β = ${f(mat.steinmetz_beta ?? 2.6)}`,
          },
          {
            label: '体积损耗密度',
            expr: `P_v = k × ${f(stress.fsw_kHz)}^α × ${f(d.bac_mT)}^β = ${f(d.pv_kW_per_m3)} kW/m³`,
          },
          {
            label: '每相铁损与多相合计',
            expr: `P_fe,相 = ${f(d.pv_kW_per_m3)}×10³ W/m³ × ${f(params.core.ve_mm3)}×10⁻⁹ m³ = ${f(corePhase)} W；合计 × ${phases} 相 = ${f(loss.core_W)} W`,
          },
        ],
        note: d.warnings.length ? d.warnings.join('；') : '磁芯损耗按厂家 Pcv 曲线温度插值锚定，比固定 Steinmetz 系数更贴近实际材料。',
      };
    } else {
      core = {
        formula: 'P_fe = 0（未选择磁芯材料）',
        steps: [{ label: '材料缺失', expr: '请在左侧电感配置中选择磁芯材料' }],
      };
    }
  } else {
    const s = params.steinmetz;
    core = {
      formula: 'P_fe = k × f_sw^α × B_ac^β × V_e',
      steps: [
        {
          label: '交流磁通密度摆幅',
          expr: `B_ac = L·ΔI/(2·N·A_e) = ${f(stress.inductance_uH)}µH × ${f(stress.deltaI_A)}A ÷ (2 × ${s.turns} × ${f(s.ae_mm2)}mm²) = ${f(loss.bac_mT ?? 0)} mT`,
        },
        {
          label: 'Steinmetz 体积损耗密度 (f 单位 kHz，B 单位 T)',
          expr: `P_v = ${f(s.k)} × ${f(stress.fsw_kHz)}^${f(s.alpha)} × ${f((loss.bac_mT ?? 0) / 1000, 4)}^${f(s.beta)} = ${f(s.k * Math.pow(stress.fsw_kHz, s.alpha) * Math.pow((loss.bac_mT ?? 0) / 1000, s.beta))} mW/cm³`,
        },
        {
          label: '每相铁损与多相合计',
          expr: `P_fe,相 = P_v × ${f(s.ve_cm3)} cm³ × 10⁻³ = ${f(corePhase)} W；合计 × ${phases} 相 = ${f(loss.core_W)} W`,
        },
      ],
      note: '经典 Steinmetz 方程适用于正弦激励近似，三角波激励下偏保守；iGSE 修正可进一步提高精度。',
    };
  }

  return { copper, core };
}

export function buildCapacitorDetail(
  cap: CapacitorStress,
  esr_mOhm: number,
  loss_W: number,
): CalcDetail {
  return {
    formula: 'P_cap = I_C,rms² × ESR',
    steps: [
      {
        label: '纹波电流有效值（开关周期波形合成，去直流分量）',
        expr: `I_C,rms = ${f(cap.iRms_A)} A @ ${f(cap.voltage_V)} V 母线`,
      },
      {
        label: '电容组等效串联电阻',
        expr: `ESR = ${f(esr_mOhm)} mΩ = ${f(esr_mOhm * 1e-3, 4)} Ω`,
      },
      {
        label: 'ESR 损耗',
        expr: `P_cap = ${f(cap.iRms_A)}² A² × ${f(esr_mOhm)}×10⁻³ Ω = ${f(loss_W)} W`,
      },
    ],
    note:
      cap.portRole === 'input'
        ? '输入电容承受开关管斩波电流的交流分量；多相交错可显著降低该纹波（纹波抵消效应）。'
        : '输出电容承受电感电流的交流纹波；交错并联在甜蜜占空比点可实现近似完全抵消。',
  };
}

export function buildLineResistanceDetail(
  line: LineResistanceStress,
  loss_W: number,
): CalcDetail {
  const r_Ohm = Math.max(0, line.resistance_mOhm) * 1e-3;
  const pDc = line.iDc_A * line.iDc_A * r_Ohm;
  const pRipple = line.iRippleRms_A * line.iRippleRms_A * r_Ohm;
  return {
    formula: 'P_line = I_line,rms² × R_line = (I_dc² + I_ripple,rms²) × R_line',
    steps: [
      {
        label: '线路总有效值电流（直流分量 + 开关纹波合成）',
        expr: `I_line,rms = √(${f(line.iDc_A)}² + ${f(line.iRippleRms_A)}²) = ${f(line.iRms_A)} A`,
      },
      {
        label: '线路等效电阻',
        expr: `R_line = ${f(line.resistance_mOhm)} mΩ = ${f(r_Ohm, 4)} Ω`,
      },
      {
        label: '直流分量损耗与纹波分量损耗拆分',
        expr: `P_dc = ${f(line.iDc_A)}² × R = ${f(pDc)} W；P_ripple = ${f(line.iRippleRms_A)}² × R = ${f(pRipple)} W`,
      },
      {
        label: '线路电阻总损耗',
        expr: `P_line = ${f(line.iRms_A)}² A² × ${f(line.resistance_mOhm)}×10⁻³ Ω = ${f(loss_W)} W`,
      },
    ],
    note:
      line.portRole === 'input'
        ? '输入线路电阻串联在输入电容与同步半桥电路之间，同时流过直流电流与开关纹波电流；多相交错纹波抵消可减小纹波损耗分量。'
        : '输出线路电阻串联在同步半桥电路与输出电容之间，同时流过直流电流与电感合成纹波电流；交错甜蜜点可使纹波分量趋近于 0。',
  };
}

export function resolveMosfetFor(
  role: string,
  id: string,
  components: ComponentConfig,
): MosfetParams {
  if (components.syncSameMosfet) return components.hsMosfet;
  return role === 'low-side' || id === 'ls'
    ? components.lsMosfet
    : components.hsMosfet;
}