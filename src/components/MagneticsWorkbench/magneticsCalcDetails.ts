import { findCore, findMaterial } from '../../data/magneticsData';
import type { CalcDetail, CalcStep } from '../Dashboard/lossCalcDetails';
import {
  calcWindingDc,
  dowellFr,
  interpByTemp,
  roundWireFr,
  skinDepth_m,
} from '../../engine/magnetics';
import {
  solveInductanceFromBmax_uH,
  type InductorDesignInput,
  type InductorDesignResult,
} from '../../engine/magneticsDesigner';
import { kHzToHz, mm2ToM2, uHToH } from '../../engine/units';

const MU0 = 4 * Math.PI * 1e-7;

export function fmt(x: number, digits = 3): string {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  const a = Math.abs(x);
  if (a >= 10000) return x.toFixed(0);
  if (a >= 1000) return x.toFixed(1);
  if (a >= 100) return x.toFixed(1);
  if (a >= 1) return x.toFixed(digits);
  if (a >= 1e-3) return Number(x.toPrecision(3)).toString();
  return fmtSci(x, 3);
}

export function fmtSci(x: number, sig = 4): string {
  if (!Number.isFinite(x)) return '∞';
  if (x === 0) return '0';
  const exp = Math.floor(Math.log10(Math.abs(x)));
  const mant = x / Math.pow(10, exp);
  const supMap: Record<string, string> = {
    '-': '⁻',
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };
  const sup = String(exp)
    .split('')
    .map((ch) => supMap[ch] ?? ch)
    .join('');
  return `${mant.toFixed(Math.max(1, sig - 1))}×10${sup}`;
}

function fmtRes(mOhm: number): string {
  if (!Number.isFinite(mOhm)) return '—';
  if (mOhm < 0.01 && mOhm > 0) return `${(mOhm * 1e3).toFixed(2)} µΩ`;
  if (mOhm >= 1000) return `${(mOhm / 1000).toFixed(3)} Ω`;
  return `${mOhm.toFixed(3)} mΩ`;
}

function describeTempInterp(
  table: Record<string, number>,
  temp_C: number,
  unit: string,
): { value: number; expr: string } {
  const pts = Object.entries(table)
    .map(([k, v]) => [Number(k), v] as const)
    .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
    .sort((a, b) => a[0] - b[0]);
  if (pts.length === 0) return { value: 0, expr: `无查表数据 → 0 ${unit}` };
  if (temp_C <= pts[0][0]) {
    return {
      value: pts[0][1],
      expr: `T = ${fmt(temp_C, 1)}°C ≤ ${pts[0][0]}°C，取下界点 = ${fmt(pts[0][1])} ${unit}`,
    };
  }
  const last = pts[pts.length - 1];
  if (temp_C >= last[0]) {
    return {
      value: last[1],
      expr: `T = ${fmt(temp_C, 1)}°C ≥ ${last[0]}°C，取上界点 = ${fmt(last[1])} ${unit}`,
    };
  }
  for (let i = 1; i < pts.length; i++) {
    if (temp_C <= pts[i][0]) {
      const [t0, v0] = pts[i - 1];
      const [t1, v1] = pts[i];
      const val = v0 + ((v1 - v0) * (temp_C - t0)) / (t1 - t0);
      if (Math.abs(temp_C - t0) < 1e-6) {
        return { value: v0, expr: `查表 ${t0}°C 点 = ${fmt(v0)} ${unit}` };
      }
      if (Math.abs(temp_C - t1) < 1e-6) {
        return { value: v1, expr: `查表 ${t1}°C 点 = ${fmt(v1)} ${unit}` };
      }
      return {
        value: val,
        expr: `${fmt(v0)} + (${fmt(v1)} − ${fmt(v0)}) × (${fmt(temp_C, 1)} − ${t0}) ÷ (${t1} − ${t0}) = ${fmt(val)} ${unit}`,
      };
    }
  }
  return { value: last[1], expr: `${fmt(last[1])} ${unit}` };
}

function describeConductorPropsSteps(
  material: InductorDesignInput['winding']['material'],
  ccaPct: number,
): CalcStep[] {
  if (material === 'copper') {
    return [
      {
        label: '纯铜材料物性（25°C）',
        expr: 'ρ₂₅ = 1.724×10⁻⁸ Ω·m，α = 0.00393 /°C，密度 = 8960 kg/m³',
      },
    ];
  }
  if (material === 'aluminum') {
    return [
      {
        label: '纯铝材料物性（25°C）',
        expr: 'ρ₂₅ = 2.650×10⁻⁸ Ω·m，α = 0.00429 /°C，密度 = 2700 kg/m³',
      },
    ];
  }
  const w = Math.min(1, Math.max(0, ccaPct / 100));
  const rhoCu = 1.724e-8;
  const rhoAl = 2.65e-8;
  const dCu = 8960;
  const dAl = 2700;
  if (w <= 0 || w >= 1) {
    return describeConductorPropsSteps(w >= 1 ? 'copper' : 'aluminum', ccaPct);
  }
  const vCu = w / dCu / (w / dCu + (1 - w) / dAl);
  const sigmaEff = vCu / rhoCu + (1 - vCu) / rhoAl;
  const rhoEff = 1 / sigmaEff;
  const density = 1 / (w / dCu + (1 - w) / dAl);
  const alphaEff =
    ((vCu / rhoCu) * 0.00393 + ((1 - vCu) / rhoAl) * 0.00429) / sigmaEff;
  return [
    {
      label: `铜包铝（铜重占比 ${fmt(ccaPct, 1)}%）体积占比换算`,
      expr: `v_Cu = (${fmt(w)}/8960) ÷ (${fmt(w)}/8960 + ${fmt(1 - w)}/2700) = ${fmt(vCu * 100, 1)}%`,
    },
    {
      label: '并联导电等效电阻率、温漂与密度',
      expr: `ρ₂₅ = 1 / (v_Cu/ρ_Cu + (1−v_Cu)/ρ_Al) = ${fmtSci(rhoEff)} Ω·m，α = ${fmt(alphaEff, 5)} /°C，密度 = ${fmt(density, 0)} kg/m³`,
    },
  ];
}

function describeWindowSource(
  input: InductorDesignInput,
  result: InductorDesignResult,
): { widthExpr: string; heightExpr: string; legExpr: string } {
  const { bobbin, core } = input;
  const cat = result.catalogCore;
  const d = cat?.dims_mm ?? {};
  const series = cat?.series ?? '';
  const eqSide = Math.sqrt(Math.max(1, core.ae_mm2));
  const eqDia = 2 * Math.sqrt(Math.max(1, core.ae_mm2) / Math.PI);

  let widthExpr: string;
  if (bobbin.windowWidthOverride_mm && bobbin.windowWidthOverride_mm > 0) {
    widthExpr = `手动覆盖 W_win = ${fmt(result.coreWindowWidth_mm, 2)} mm`;
  } else if (cat && typeof d.F === 'number' && d.F > 0) {
    if (series === 'EI' || (series === 'P' && d.B && d.F > 0.7 * d.B)) {
      widthExpr = `目录尺寸 F = ${fmt(d.F, 2)} mm → W_win = ${fmt(result.coreWindowWidth_mm, 2)} mm`;
    } else {
      widthExpr = `对称配对 2 × F = 2 × ${fmt(d.F, 2)} = ${fmt(result.coreWindowWidth_mm, 2)} mm`;
    }
  } else if (cat && typeof d.B === 'number' && d.B > 0) {
    widthExpr = `目录缺 F，按 1.25 × B = 1.25 × ${fmt(d.B, 2)} ≈ ${fmt(result.coreWindowWidth_mm, 2)} mm`;
  } else {
    widthExpr = `无目录窗口尺寸，按 max(4, 1.6×√A_e) = max(4, 1.6×${fmt(eqSide, 2)}) = ${fmt(result.coreWindowWidth_mm, 2)} mm`;
  }

  let heightExpr: string;
  if (bobbin.windowHeightOverride_mm && bobbin.windowHeightOverride_mm > 0) {
    heightExpr = `手动覆盖 H_win = ${fmt(result.coreWindowHeight_mm, 2)} mm`;
  } else if (cat && series === 'UF UU' && (d.E ?? d.E1 ?? 0) > 0) {
    heightExpr = `U 型磁芯两柱间距 E = ${fmt(result.coreWindowHeight_mm, 2)} mm`;
  } else if (
    cat &&
    (d.E ?? d.E1 ?? 0) > result.autoCoreGeometry.centerLegA_mm &&
    result.autoCoreGeometry.centerLegA_mm > 0
  ) {
    const eSpan = d.E ?? d.E1 ?? 0;
    heightExpr = `(E − D) / 2 = (${fmt(eSpan, 2)} − ${fmt(result.autoCoreGeometry.centerLegA_mm, 2)}) ÷ 2 = ${fmt(result.coreWindowHeight_mm, 2)} mm`;
  } else {
    const k = cat ? 0.65 : 0.7;
    heightExpr = `按 ${k}×√A_e 估算 = ${fmt(result.coreWindowHeight_mm, 2)} mm`;
  }

  const legOverride = Boolean(
    bobbin.centerLegShapeOverride ||
      bobbin.centerLegAOverride_mm ||
      bobbin.centerLegBOverride_mm,
  );
  const legShapeText =
    result.effectiveCenterLegShape === 'round'
      ? `圆柱 Ø${fmt(result.effectiveCenterLegA_mm, 2)} mm`
      : `矩形 ${fmt(result.effectiveCenterLegA_mm, 2)} × ${fmt(result.effectiveCenterLegB_mm, 2)} mm`;
  const legExpr = legOverride
    ? `手动覆盖中柱：${legShapeText}`
    : cat
      ? `目录系列 ${series} 解析：${legShapeText}（等效圆径 ${fmt(eqDia, 2)} mm）`
      : `自定义磁芯按 √A_e = ${fmt(eqSide, 2)} mm 估算：${legShapeText}`;

  return { widthExpr, heightExpr, legExpr };
}

export interface MagneticsCalcDetailSet {
  // Sidebar & Geometry
  coreGeometrySummary: CalcDetail;
  litzOuterDiameter: CalcDetail;
  operatingCurrents: CalcDetail;
  bmaxReverseSolve: CalcDetail;
  estimatedRth: CalcDetail;

  // KPI & Card A (Winding & Window Fit & MLT)
  windowFitOverall: CalcDetail;
  turnPitchAndLayerThickness: CalcDetail;
  widthUtilization: CalcDetail;
  heightUtilization: CalcDetail;
  coreWindowArea: CalcDetail;
  copperFillFactor: CalcDetail;
  windowCapacity: CalcDetail;
  conductorArea: CalcDetail;
  coilLengthSummary: CalcDetail;
  coilWeight: CalcDetail;
  layerDetails: CalcDetail[];

  // Card B (Electromagnetics, Saturation, Air Gap, Resistance, Losses & Thermal)
  fluxSaturation: CalcDetail;
  ocpSaturationMargin: CalcDetail;
  ungappedInductance: CalcDetail;
  airGapCalculation: CalcDetail;
  gappedAlAndEffectiveMu: CalcDetail;
  skinDepth: CalcDetail;
  racOverRdc: CalcDetail;
  coilResistance: CalcDetail;
  currentDensity: CalcDetail;
  copperDcLoss: CalcDetail;
  copperAcLoss: CalcDetail;
  coreLoss: CalcDetail;
  totalLossAndTempRise: CalcDetail;
}

export function buildMagneticsCalcDetails(
  input: InductorDesignInput,
  result: InductorDesignResult,
): MagneticsCalcDetailSet {
  const { core, winding, bobbin, operating } = input;
  const catalogCore = result.catalogCore ?? findCore(core.catalogId);
  const material = findMaterial(core.materialId);
  const temp_C = operating.operatingTemp_C;
  const fsw_kHz = Math.max(0, operating.fsw_kHz);
  const fsw_Hz = kHzToHz(fsw_kHz);
  const targetL_uH = Math.max(0, input.targetInductance_uH);
  const targetL_H = uHToH(targetL_uH);
  const ae_m2 = mm2ToM2(Math.max(1e-3, core.ae_mm2));
  const le_m = Math.max(1e-4, core.le_mm) * 1e-3;
  const muI = material?.mu_i ?? 2400;

  const dcRes = calcWindingDc(result.resolvedWinding);
  const tempFactor = Math.max(0.2, 1 + dcRes.props.alpha_perC * (temp_C - 25));
  const rhoHot = dcRes.props.rho25_OhmM * tempFactor;
  const dcrHot_Ohm = dcRes.dcr25_Ohm * tempFactor;
  const delta_m = skinDepth_m(rhoHot, fsw_Hz);

  const flatOrientation = winding.flatOrientation ?? 'flatwise';
  const flatInsulation_mm = Math.max(0, winding.flatInsulation_mm ?? 0.1);
  const litzPackingFactor = Math.max(1.0, winding.litzPackingFactor ?? 1.22);
  const parallelLayout = winding.parallelLayout ?? 'width';

  const bobbinWall = Math.max(0, bobbin.bobbinWall_mm);
  const marginSide = Math.max(0, bobbin.marginSide_mm);
  const interLayerTape = Math.max(0, bobbin.interLayerTape_mm);
  const outerClearance = Math.max(0, bobbin.outerClearance_mm);
  const leadLength = Math.max(0, bobbin.leadLength_mm);

  const winSrc = describeWindowSource(input, result);

  const basePerimeter_mm =
    result.effectiveCenterLegShape === 'round'
      ? Math.PI * result.effectiveCenterLegA_mm
      : 2 * (result.effectiveCenterLegA_mm + result.effectiveCenterLegB_mm);
  const basePerimeterExpr =
    result.effectiveCenterLegShape === 'round'
      ? `P₀ = π × Ø = π × ${fmt(result.effectiveCenterLegA_mm, 2)} = ${fmt(basePerimeter_mm, 2)} mm`
      : `P₀ = 2 × (A + B) = 2 × (${fmt(result.effectiveCenterLegA_mm, 2)} + ${fmt(result.effectiveCenterLegB_mm, 2)}) = ${fmt(basePerimeter_mm, 2)} mm`;

  // 1. Core Geometry Summary (Sidebar Sec 1)
  const catalogAl = catalogCore?.al_nH_per_N2?.[core.materialId];
  const coreGeometrySummary: CalcDetail = {
    formula: 'V_e = A_e · L_e，W_win / H_win 由磁芯外形尺寸推导，AL₀ = μ₀ · μ_i · A_e / L_e',
    steps: [
      {
        label: '有效磁路参数（Ae / Le / Ve）',
        expr: `A_e = ${fmt(core.ae_mm2, 2)} mm²，L_e = ${fmt(core.le_mm, 2)} mm，V_e = ${fmt(core.ve_mm3, 0)} mm³ = ${fmt(core.ve_mm3 / 1000, 2)} cm³`,
      },
      {
        label: '裸窗口幅宽 W_win',
        expr: winSrc.widthExpr,
      },
      {
        label: '裸窗口径向高度 H_win',
        expr: winSrc.heightExpr,
      },
      {
        label: '中柱截面尺寸（用于 MLT 基准周长）',
        expr: `${winSrc.legExpr} → ${basePerimeterExpr}`,
      },
      {
        label: '未开隙电感系数 AL₀',
        expr:
          typeof catalogAl === 'number' && catalogAl > 0
            ? `目录查表 (${catalogCore?.type} · ${core.materialId})：AL₀ = ${fmt(catalogAl, 0)} nH/N²`
            : `理论估算：AL₀ = (4π×10⁻⁷ × ${muI} × ${fmt(core.ae_mm2, 2)}×10⁻⁶) ÷ (${fmt(core.le_mm, 2)}×10⁻³) × 10⁹ = ${fmt(result.ungappedAl_nH, 0)} nH/N²`,
      },
    ],
    note:
      result.geometryNote ??
      '可在「3. 骨架、绝缘与窗口余量」中手动覆盖裸窗口与中柱尺寸，实时同步全部校核结果。',
  };

  // 2. Litz outer diameter (Sidebar Sec 2)
  const ds_mm = Math.max(0.01, winding.litzStrandDiameter_mm);
  const ns = Math.max(1, Math.round(winding.litzStrandCount));
  const estOd = ds_mm * Math.sqrt(ns) * litzPackingFactor;
  const hasOdOverride = Boolean(
    winding.litzOuterDiameterOverride_mm &&
      winding.litzOuterDiameterOverride_mm > 0,
  );
  const litzOuterDiameter: CalcDetail = {
    formula: 'Ø_est = d_s × √N_s × k_pack',
    steps: [
      {
        label: '利兹线结构参数',
        expr: `单股裸径 d_s = ${fmt(ds_mm, 3)} mm，股数 N_s = ${ns} 股，绞合包覆系数 k = ${fmt(litzPackingFactor, 2)}`,
      },
      {
        label: '经验外径估算',
        expr: `Ø_est = ${fmt(ds_mm, 3)} × √${ns} × ${fmt(litzPackingFactor, 2)} = ${fmt(ds_mm, 3)} × ${fmt(Math.sqrt(ns), 3)} × ${fmt(litzPackingFactor, 2)} = ${fmt(estOd, 3)} mm`,
      },
      {
        label: '窗口排布采用外径',
        expr: hasOdOverride
          ? `已启用实测外径覆盖：Ø_used = ${fmt(winding.litzOuterDiameterOverride_mm ?? estOd, 3)} mm（覆盖估算值 ${fmt(estOd, 3)} mm）`
          : `采用估算外径：Ø_used = ${fmt(estOd, 3)} mm`,
      },
    ],
    note: '绞合包覆系数 k 综合计入单股漆膜、多股绞合空隙及外包丝包/薄膜，常见范围 1.15–1.30；有线材规格书时建议填写实测外径覆盖。',
  };

  // 3. Operating currents (Sidebar Sec 4)
  let operatingCurrents: CalcDetail;
  if (operating.currentMode === 'dc_ripple') {
    const rippleRms = result.effectiveDeltaI_A / Math.sqrt(12);
    const iVal = result.effectiveIDc_A - result.effectiveDeltaI_A / 2;
    operatingCurrents = {
      formula: 'I_rms = √(I_dc² + ΔI² / 12)，I_pk = I_dc + ΔI / 2',
      steps: [
        {
          label: '直流分量与三角纹波有效值',
          expr: `I_dc = ${fmt(result.effectiveIDc_A, 2)} A，I_ripple,rms = ΔI / √12 = ${fmt(result.effectiveDeltaI_A, 2)} ÷ 3.464 = ${fmt(rippleRms, 3)} A`,
        },
        {
          label: '总有效值电流（用于电密 J 校核）',
          expr: `I_rms = √(${fmt(result.effectiveIDc_A, 2)}² + ${fmt(rippleRms, 3)}²) = ${fmt(result.effectiveIRms_A, 3)} A`,
        },
        {
          label: '峰值与谷值电流（用于 B_pk 饱和校核）',
          expr: `I_pk = ${fmt(result.effectiveIDc_A, 2)} + ${fmt(result.effectiveDeltaI_A, 2)} ÷ 2 = ${fmt(result.effectiveIPeak_A, 2)} A；I_val = ${fmt(iVal, 2)} A`,
        },
      ],
      note: '直流+三角纹波模式（典型 Buck/Boost/CCM 功率电感）：直流分量按 DCR(T) 算直流铜损，三角纹波按 1…19 次奇次谐波算交流铜损。',
    };
  } else if (operating.currentMode === 'ac_ripple') {
    const fundPk = result.effectiveIRms_A * Math.SQRT2;
    operatingCurrents = {
      formula: 'I_rms = I_rms,工频，I_pk = max(√2·I_rms, |I_pk,输入|)，ΔI = ΔI_高频',
      steps: [
        {
          label: '工频有效值与正弦基波峰值',
          expr: `I_rms = ${fmt(result.effectiveIRms_A, 2)} A → √2·I_rms = ${fmt(fundPk, 2)} A`,
        },
        {
          label: '高频开关纹波峰峰值',
          expr: `ΔI = ${fmt(result.effectiveDeltaI_A, 2)} A（用于计算 B_ac 铁损与高频交流铜损）`,
        },
        {
          label: '综合峰值电流',
          expr: `I_pk = max(${fmt(fundPk, 2)}, ${fmt(Math.abs(operating.iPeak_A), 2)}) = ${fmt(result.effectiveIPeak_A, 2)} A`,
        },
      ],
      note: '工频+高频纹波模式（典型 PFC/逆变器滤波电感）：工频基波有效值按热态 DCR 计算，高频开关纹波按三角波谐波叠加计算交流铜损与铁损。',
    };
  } else {
    operatingCurrents = {
      formula: 'I_rms = I_rms,高频，I_pk = max(I_rms, |I_pk,输入|)，ΔI = 2 · I_pk',
      steps: [
        {
          label: '高频交流有效值与峰值',
          expr: `I_rms = ${fmt(result.effectiveIRms_A, 2)} A，I_pk = max(${fmt(result.effectiveIRms_A, 2)}, ${fmt(Math.abs(operating.iPeak_A), 2)}) = ${fmt(result.effectiveIPeak_A, 2)} A`,
        },
        {
          label: '等效双向峰峰值摆幅',
          expr: `ΔI = 2 × I_pk = 2 × ${fmt(result.effectiveIPeak_A, 2)} = ${fmt(result.effectiveDeltaI_A, 2)} A`,
        },
      ],
      note: '纯高频交流模式（典型谐振电感 L_r / 变压器励磁）：全部有效值电流按开关频率 f_sw 乘以 R_ac/R_dc 计算铜损，双向摆幅 ΔI = 2·I_pk 用于计算 B_ac。',
    };
  }

  // 4. B_max Reverse Solve (Sidebar Sec 4)
  const bMaxTarget = operating.bMaxTarget_mT ?? 320;
  const iOcpInput = operating.iOcp_A ?? result.effectiveIOcp_A;
  const solvedL = solveInductanceFromBmax_uH(
    bMaxTarget,
    iOcpInput,
    core.turns,
    core.ae_mm2,
  );
  const bsatInterp = material
    ? describeTempInterp(material.bs_mT, temp_C, 'mT')
    : { value: 390, expr: '未选材料，取默认 B_sat = 390 mT' };
  const bmaxReverseSolve: CalcDetail = {
    formula: 'L = (B_max × 10⁻³ × N × A_e) / I_ocp  [µH]',
    steps: [
      {
        label: `参考饱和磁密 B_sat(${fmt(temp_C, 0)}°C)`,
        expr: `${material ? material.id : '默认'}：${bsatInterp.expr}`,
      },
      {
        label: '反解输入参数',
        expr: `B_max = ${fmt(bMaxTarget, 1)} mT，I_ocp = ${fmt(iOcpInput, 2)} A，N = ${result.turns} 匝，A_e = ${fmt(core.ae_mm2, 2)} mm²`,
      },
      {
        label: '由 B_max = L·I_ocp / (N·A_e) 反解电感量',
        expr:
          solvedL !== null
            ? `L = (${fmt(bMaxTarget, 1)}×10⁻³ × ${result.turns} × ${fmt(core.ae_mm2, 2)}) ÷ ${fmt(iOcpInput, 2)} = ${fmt(solvedL, 3)} µH`
            : '输入参数存在 ≤ 0 项，无法反解',
      },
      {
        label: '与当前目标电感量对比',
        expr:
          solvedL !== null
            ? `当前目标 L = ${fmt(targetL_uH, 3)} µH，反解建议上限 L = ${fmt(solvedL, 3)} µH（差值 ${fmt(solvedL - targetL_uH, 3)} µH）`
            : `当前目标 L = ${fmt(targetL_uH, 3)} µH`,
      },
    ],
    note: '单位验证：mT (10⁻³ T) × mm² (10⁻⁶ m²) = 10⁻⁹ Wb，除以 A 得 nH；乘以 10⁻³ 即 µH，因此 L[µH] = B_max[mT]·10⁻³·N·A_e[mm²] / I_ocp[A]。',
  };

  // 5. Estimated empirical R_th (Sidebar Sec 4)
  const ve_cm3 = Math.max(0.1, core.ve_mm3 / 1000);
  const rawRth = 53 * Math.pow(ve_cm3, -0.54);
  const estimatedRth: CalcDetail = {
    formula: 'R_th,est = clamp(53 × V_e(cm³)^(-0.54), 2, 80)  [°C/W]',
    steps: [
      {
        label: '磁芯有效体积换算为 cm³',
        expr: `V_e = ${fmt(core.ve_mm3, 0)} mm³ ÷ 1000 = ${fmt(ve_cm3, 3)} cm³`,
      },
      {
        label: 'Maniktala / TDK 自然对流经验公式',
        expr: `R_th,raw = 53 × (${fmt(ve_cm3, 3)})^(-0.54) = 53 × ${fmt(Math.pow(ve_cm3, -0.54), 4)} = ${fmt(rawRth, 2)} °C/W`,
      },
      {
        label: '工程有效范围限幅 [2, 80] °C/W',
        expr: `R_th,est = ${fmt(result.estimatedRth_CPerW, 2)} °C/W（当前设定 R_th = ${fmt(input.rth_CPerW, 2)} °C/W）`,
      },
    ],
    note: '该经验式对应常规自由自然对流条件；强制风冷、灌封导热或贴装冷板时实际热阻显著低于该值，可手动填写实测 R_th。',
  };

  // 6. Single conductor & turn pitch / layer thickness (Card A Header)
  const strandSteps: CalcStep[] =
    winding.type === 'flat'
      ? [
          {
            label: `铜扁线外廓（${flatOrientation === 'flatwise' ? '平绕：宽贴骨架' : '立绕：窄贴骨架'}）`,
            expr:
              flatOrientation === 'flatwise'
                ? `单根占宽 w₁ = w_cu + t_ins = ${fmt(winding.flatWidth_mm, 2)} + ${fmt(flatInsulation_mm, 2)} = ${fmt(result.singleStrandOuterWidth_mm, 2)} mm；单根层高 h₁ = t_cu + t_ins = ${fmt(winding.flatThickness_mm, 2)} + ${fmt(flatInsulation_mm, 2)} = ${fmt(result.singleStrandOuterHeight_mm, 2)} mm`
                : `单根占宽 w₁ = t_cu + t_ins = ${fmt(winding.flatThickness_mm, 2)} + ${fmt(flatInsulation_mm, 2)} = ${fmt(result.singleStrandOuterWidth_mm, 2)} mm；单根层高 h₁ = w_cu + t_ins = ${fmt(winding.flatWidth_mm, 2)} + ${fmt(flatInsulation_mm, 2)} = ${fmt(result.singleStrandOuterHeight_mm, 2)} mm`,
          },
        ]
      : [
          {
            label: '利兹线单根外径',
            expr: hasOdOverride
              ? `实测外径覆盖：w₁ = h₁ = Ø = ${fmt(result.singleStrandOuterWidth_mm, 2)} mm`
              : `估算外径：w₁ = h₁ = d_s·√N_s·k = ${fmt(ds_mm, 3)}×√${ns}×${fmt(litzPackingFactor, 2)} = ${fmt(result.singleStrandOuterWidth_mm, 2)} mm`,
          },
        ];

  strandSteps.push({
    label:
      result.parallel > 1
        ? `并绕 ${result.parallel} 根（${parallelLayout === 'width' ? '沿幅宽并排' : '沿层高叠绕'}）`
        : '单根绕制（并绕 N_par = 1）',
    expr:
      parallelLayout === 'width'
        ? `单匝占宽 W_turn = ${fmt(result.singleStrandOuterWidth_mm, 2)} × ${result.parallel} = ${fmt(result.turnPitchWidth_mm, 2)} mm；层高 H_layer = ${fmt(result.layerThickness_mm, 2)} mm`
        : `单匝占宽 W_turn = ${fmt(result.turnPitchWidth_mm, 2)} mm；层高 H_layer = ${fmt(result.singleStrandOuterHeight_mm, 2)} × ${result.parallel} = ${fmt(result.layerThickness_mm, 2)} mm`,
  });

  const turnPitchAndLayerThickness: CalcDetail = {
    formula:
      parallelLayout === 'width'
        ? 'W_turn = w₁ × N_par，H_layer = h₁'
        : 'W_turn = w₁，H_layer = h₁ × N_par',
    steps: strandSteps,
    note: '单匝占宽与单层厚度共同决定窗口幅宽/高度方向能否绕下，以及每一层绕组的径向偏置与 MLT。',
  };

  // 7. Width Utilization (Card A Bar 1)
  const widthUtilization: CalcDetail = {
    formula:
      'W_usable = W_win − 2·M_side，N_layer = ⌈N / M⌉，W_used = N_layer × W_turn',
    steps: [
      {
        label: '扣除两侧挡墙/边距后的可用幅宽',
        expr: `W_usable = ${fmt(result.coreWindowWidth_mm, 2)} − 2 × ${fmt(marginSide, 2)} = ${fmt(result.usableWindowWidth_mm, 2)} mm`,
      },
      {
        label: '每满层匝数（总匝数均分至各层并向上取整）',
        expr: `N_layer = ⌈${result.turns} ÷ ${result.layers}⌉ = ${result.turnsPerFullLayer} 匝`,
      },
      {
        label: '实际占用幅宽',
        expr: `W_used = ${result.turnsPerFullLayer} 匝 × ${fmt(result.turnPitchWidth_mm, 2)} mm/匝 = ${fmt(result.usedWidth_mm, 2)} mm`,
      },
      {
        label: '幅宽占用率与校核',
        expr:
          result.usableWindowWidth_mm > 0
            ? `W_used / W_usable = ${fmt(result.usedWidth_mm, 2)} ÷ ${fmt(result.usableWindowWidth_mm, 2)} × 100% = ${fmt(result.widthUtilPct, 1)}% → ${result.widthFits ? (result.widthUtilPct > 92 ? '偏紧可绕 (>92%)' : '通过') : '超出幅宽！'}`
            : '可用幅宽 ≤ 0 mm，无法绕制',
      },
    ],
    note: '当幅宽超限时，可增加绕线层数 M、改用立绕/更细线径、或减小单侧挡墙边距。',
  };

  // 8. Height Utilization (Card A Bar 2)
  const wireStackH = result.layers * result.layerThickness_mm;
  const tapeStackH = Math.max(0, result.layers - 1) * interLayerTape;
  const heightUtilization: CalcDetail = {
    formula:
      'H_usable = H_win − t_bobbin − t_clear，H_used = M · H_layer + (M − 1) · t_tape',
    steps: [
      {
        label: '扣除骨架壁厚与外层安全间隙后的可用高度',
        expr: `H_usable = ${fmt(result.coreWindowHeight_mm, 2)} − ${fmt(bobbinWall, 2)} − ${fmt(outerClearance, 2)} = ${fmt(result.usableWindowHeight_mm, 2)} mm`,
      },
      {
        label: '导体总叠厚与层间胶带总厚',
        expr: `导体厚 = ${result.layers} × ${fmt(result.layerThickness_mm, 2)} = ${fmt(wireStackH, 2)} mm；层间胶带 = (${result.layers} − 1) × ${fmt(interLayerTape, 2)} = ${fmt(tapeStackH, 2)} mm`,
      },
      {
        label: '总占用径向高度',
        expr: `H_used = ${fmt(wireStackH, 2)} + ${fmt(tapeStackH, 2)} = ${fmt(result.usedHeight_mm, 2)} mm`,
      },
      {
        label: '高度占用率与校核',
        expr:
          result.usableWindowHeight_mm > 0
            ? `H_used / H_usable = ${fmt(result.usedHeight_mm, 2)} ÷ ${fmt(result.usableWindowHeight_mm, 2)} × 100% = ${fmt(result.heightUtilPct, 1)}% → ${result.heightFits ? (result.heightUtilPct > 90 ? '偏紧可绕 (>90%)' : '通过') : '超出窗口高度！'}`
            : '可用窗口高度 ≤ 0 mm，无法绕制',
      },
    ],
    note: '工程上建议高度占用留出 10% 以上余量，以容纳绕线鼓包、起止引线跨层与装配公差。',
  };

  // 9. Window Fit Overall (KPI 1)
  const fitReasons: string[] = [];
  if (!result.widthFits) fitReasons.push('幅宽超限');
  if (!result.heightFits) fitReasons.push('高度超限');
  if (result.fits) {
    if (result.widthUtilPct > 92) fitReasons.push('幅宽 > 92%');
    if (result.heightUtilPct > 90) fitReasons.push('高度 > 90%');
    if (result.copperFillFactor_Ku > 0.55) fitReasons.push('K_u > 55%');
  }
  const windowFitOverall: CalcDetail = {
    formula: '可绕判定 = (W_used ≤ W_usable) ∧ (H_used ≤ H_usable)',
    steps: [
      {
        label: '幅宽方向校核',
        expr: `${fmt(result.usedWidth_mm, 2)} mm / ${fmt(result.usableWindowWidth_mm, 2)} mm = ${fmt(result.widthUtilPct, 1)}%（${result.widthFits ? '通过' : '超限'}）`,
      },
      {
        label: '径向高度方向校核',
        expr: `${fmt(result.usedHeight_mm, 2)} mm / ${fmt(result.usableWindowHeight_mm, 2)} mm = ${fmt(result.heightUtilPct, 1)}%（${result.heightFits ? '通过' : '超限'}）`,
      },
      {
        label: '裸铜窗口填充系数 K_u',
        expr: `K_u = (${result.turns} × ${fmt(result.totalConductorBareArea_mm2, 3)}) ÷ ${fmt(result.coreWindowArea_mm2, 1)} = ${fmt(result.copperFillFactor_Ku * 100, 1)}%`,
      },
      {
        label: '综合绕制状态判定',
        expr:
          result.fitStatus === 'overflow'
            ? `绕不下（原因：${fitReasons.join('、')}）`
            : result.fitStatus === 'tight'
              ? `偏紧可绕（触发偏紧阈值：${fitReasons.join('、')}）`
              : '可以绕下（幅宽 ≤ 92%、高度 ≤ 90%、K_u ≤ 55%，工艺裕量充足）',
      },
    ],
    note: '判定规则：任一方向超出可用窗口即判「绕不下」；双方向通过但幅宽 > 92%、高度 > 90% 或 K_u > 55% 时判「偏紧可绕」。',
  };

  // 10. Core Window Area (Card A Metric 1)
  const coreWindowArea: CalcDetail = {
    formula: 'A_w = W_win × H_win，A_usable = W_usable × H_usable',
    steps: [
      { label: '裸窗口幅宽 W_win', expr: winSrc.widthExpr },
      { label: '裸窗口径向高度 H_win', expr: winSrc.heightExpr },
      {
        label: '裸窗口面积 A_w',
        expr: `A_w = ${fmt(result.coreWindowWidth_mm, 2)} × ${fmt(result.coreWindowHeight_mm, 2)} = ${fmt(result.coreWindowArea_mm2, 1)} mm²`,
      },
      {
        label: '扣除骨架壁/挡墙/外层间隙后的有效绕线区',
        expr: `A_usable = ${fmt(result.usableWindowWidth_mm, 2)} × ${fmt(result.usableWindowHeight_mm, 2)} = ${fmt(result.usableWindowWidth_mm * result.usableWindowHeight_mm, 1)} mm²`,
      },
    ],
  };

  // 11. Copper Fill Factor Ku (Card A Metric 2)
  const copperFillFactor: CalcDetail = {
    formula: 'K_u = A_cu,win / A_w = (N × S_total) / (W_win × H_win)',
    steps: [
      {
        label: '单匝总裸导体截面积',
        expr: `S_total = ${fmt(result.singleConductorBareArea_mm2, 3)} × ${result.parallel} = ${fmt(result.totalConductorBareArea_mm2, 3)} mm²`,
      },
      {
        label: '窗口内裸铜总截面积',
        expr: `A_cu,win = ${result.turns} 匝 × ${fmt(result.totalConductorBareArea_mm2, 3)} mm² = ${fmt(result.bareCopperWindowArea_mm2, 2)} mm²`,
      },
      {
        label: '裸铜填充系数',
        expr: `K_u = ${fmt(result.bareCopperWindowArea_mm2, 2)} ÷ ${fmt(result.coreWindowArea_mm2, 1)} = ${fmt(result.copperFillFactor_Ku * 100, 1)}%`,
      },
    ],
    note: 'K_u 以磁芯裸窗口面积 A_w 为分母，便于和行业经验值对比：普通圆漆包线 30–40%、利兹线 25–35%、铜扁线立绕可达 45–55%。',
  };

  // 12. Window Capacity (Card A Metric 3 & Sidebar Sec 2)
  const windowCapacity: CalcDetail = {
    formula:
      'N_max,layer = ⌊W_usable / W_turn⌋，M_max = ⌊(H_usable + t_tape) / (H_layer + t_tape)⌋',
    steps: [
      {
        label: '单层最多可绕匝数',
        expr:
          result.turnPitchWidth_mm > 0
            ? `N_max,layer = ⌊${fmt(result.usableWindowWidth_mm, 2)} ÷ ${fmt(result.turnPitchWidth_mm, 2)}⌋ = ${result.maxTurnsPerLayer} 匝`
            : '单匝占宽为 0',
      },
      {
        label: '窗口最多容纳层数（含层间胶带）',
        expr:
          result.layerThickness_mm > 0
            ? `M_max = ⌊(${fmt(result.usableWindowHeight_mm, 2)} + ${fmt(interLayerTape, 2)}) ÷ (${fmt(result.layerThickness_mm, 2)} + ${fmt(interLayerTape, 2)})⌋ = ${result.maxLayersFit} 层`
            : '层高为 0',
      },
      {
        label: '窗口理论最大容纳总匝数',
        expr: `N_max,total = ${result.maxTurnsPerLayer} × ${result.maxLayersFit} = ${result.maxTotalTurnsFit} 匝`,
      },
      {
        label: `绕下当前 ${result.turns} 匝所需最少层数`,
        expr:
          result.maxTurnsPerLayer > 0
            ? `M_min = ⌈${result.turns} ÷ ${result.maxTurnsPerLayer}⌉ = ${result.minRequiredLayers} 层（当前设为 ${result.layers} 层）`
            : '单层无法绕下 1 匝，需换窄线或增大窗口',
      },
    ],
    note: '因为 M 层之间共有 M − 1 层胶带，整理 M·H_layer + (M − 1)·t_tape ≤ H_usable 即得 M_max = ⌊(H_usable + t_tape) / (H_layer + t_tape)⌋。',
  };

  // 13. Conductor Bare Area (Card A Metric 4)
  const conductorArea: CalcDetail = {
    formula:
      winding.type === 'flat'
        ? 'A₁ = w_cu × t_cu，S_total = A₁ × N_par'
        : 'A₁ = N_s × (π · d_s² / 4)，S_total = A₁ × N_par',
    steps: [
      {
        label:
          winding.type === 'flat'
            ? '单根扁线裸铜截面积'
            : '单根利兹线有效裸铜截面积',
        expr:
          winding.type === 'flat'
            ? `A₁ = ${fmt(winding.flatWidth_mm, 2)} × ${fmt(winding.flatThickness_mm, 2)} = ${fmt(result.singleConductorBareArea_mm2, 3)} mm²`
            : `A₁ = ${ns} × π × ${fmt(ds_mm, 3)}² ÷ 4 = ${fmt(result.singleConductorBareArea_mm2, 3)} mm²`,
      },
      {
        label: '并绕后总导电截面积',
        expr: `S_total = ${fmt(result.singleConductorBareArea_mm2, 3)} × ${result.parallel} 根 = ${fmt(result.totalConductorBareArea_mm2, 3)} mm²`,
      },
      {
        label: '全绕组窗口裸铜总面积',
        expr: `A_cu,win = ${fmt(result.totalConductorBareArea_mm2, 3)} × ${result.turns} 匝 = ${fmt(result.bareCopperWindowArea_mm2, 2)} mm²`,
      },
    ],
    note: '仅统计裸导体截面积（不含漆膜与绞合空隙），直接用于计算 DCR、电密 J 和裸铜填充系数 K_u。',
  };

  // 14. Per-layer MLT details (Card A Table rows)
  const layerDetails: CalcDetail[] = result.layerDetails.map((row) => {
    const idx = row.layerIndex - 1;
    const cornerDelta = 2 * Math.PI * row.radialOffset_mm;
    return {
      formula: 'r_k = t_bobbin + (k − 1)(H_layer + t_tape) + H_layer/2，MLT_k = P₀ + 2π·r_k',
      steps: [
        {
          label: `中柱基准周长（${result.effectiveCenterLegShape === 'round' ? '圆柱中柱' : '矩形中柱'}）`,
          expr: basePerimeterExpr,
        },
        {
          label: `第 ${row.layerIndex} 层中心到中柱表面径向偏置 r_${row.layerIndex}`,
          expr: `r_${row.layerIndex} = ${fmt(bobbinWall, 2)} + ${idx} × (${fmt(result.layerThickness_mm, 2)} + ${fmt(interLayerTape, 2)}) + ${fmt(result.layerThickness_mm, 2)} ÷ 2 = ${fmt(row.radialOffset_mm, 3)} mm`,
        },
        {
          label: `第 ${row.layerIndex} 层单匝平均长度 MLT_${row.layerIndex}`,
          expr: `MLT_${row.layerIndex} = ${fmt(basePerimeter_mm, 2)} + 2π × ${fmt(row.radialOffset_mm, 3)} = ${fmt(basePerimeter_mm, 2)} + ${fmt(cornerDelta, 2)} = ${fmt(row.mlt_mm, 2)} mm`,
        },
        {
          label: `第 ${row.layerIndex} 层线长（本层 ${row.turns} 匝）`,
          expr: `L_${row.layerIndex} = ${row.turns} × ${fmt(row.mlt_mm, 2)} ÷ 1000 = ${row.length_m.toFixed(4)} m`,
        },
      ],
      note: '无论是圆柱还是矩形中柱，外绕一层偏置 r_k 后转角圆弧增量均为 2π·r_k，可精确反映外层越绕越长的周长增长。',
    };
  });

  // 15. Coil Length Summary (KPI 2, Card A Metric 5, MLT Summary Row)
  const layerSumExpr =
    result.layerDetails.length <= 6
      ? result.layerDetails.map((r) => r.length_m.toFixed(4)).join(' + ')
      : `${result.layerDetails
          .slice(0, 3)
          .map((r) => r.length_m.toFixed(4))
          .join(' + ')} + … + ${result.layerDetails[result.layerDetails.length - 1].length_m.toFixed(4)}`;
  const coilLengthSummary: CalcDetail = {
    formula: 'L_net = Σ_k (N_k · MLT_k) / 1000，L_total = L_net + L_lead / 1000',
    steps: [
      {
        label: '中柱基准周长 P₀',
        expr: basePerimeterExpr,
      },
      {
        label: `逐层绕组净长累加（共 ${result.layers} 层，${result.turns} 匝）`,
        expr: `L_net = ${layerSumExpr} = ${result.windingLengthNoLeads_m.toFixed(4)} m`,
      },
      {
        label: '匝数加权平均匝长 MLT_avg',
        expr: `MLT_avg = (${result.windingLengthNoLeads_m.toFixed(4)} × 1000) ÷ ${result.turns} = ${fmt(result.avgMlt_mm, 2)} mm`,
      },
      {
        label: '计入引出线后的线圈总长',
        expr: `L_total = ${result.windingLengthNoLeads_m.toFixed(4)} + ${fmt(leadLength, 1)} ÷ 1000 = ${result.totalLength_m.toFixed(4)} m`,
      },
      {
        label: '导体估算重量',
        expr: `m_wire = ${fmt(dcRes.props.density_kgM3, 0)} kg/m³ × ${fmt(result.totalConductorBareArea_mm2, 3)}×10⁻⁶ m² × ${result.totalLength_m.toFixed(4)} m × 10³ = ${fmt(result.conductorWeight_g, 2)} g`,
      },
    ],
    note: '总长度 L_total 自动写入绕组电阻 DCR₂₅ 与铜损模型；引出线长可在左侧「3. 骨架、绝缘与窗口余量」调整。',
  };

  // 16. Coil & Total Weight (Card A Metric 6)
  const wireVol_cm3 =
    result.totalConductorBareArea_mm2 * 1e-2 * (result.totalLength_m * 100);
  const coilWeight: CalcDetail = {
    formula: 'm_wire = ρ_m × S_total × L_total，m_total = m_wire + m_core',
    steps: [
      ...describeConductorPropsSteps(
        winding.material,
        winding.ccaCopperWeightPct,
      ),
      {
        label: '导体总体积（含并绕根数与引线）',
        expr: `V_wire = ${fmt(result.totalConductorBareArea_mm2, 3)} mm² × ${fmt(result.totalLength_m * 1000, 1)} mm = ${fmt(wireVol_cm3, 3)} cm³`,
      },
      {
        label: '导体重量',
        expr: `m_wire = ${fmt(dcRes.props.density_kgM3 / 1000, 3)} g/cm³ × ${fmt(wireVol_cm3, 3)} cm³ = ${fmt(result.conductorWeight_g, 2)} g`,
      },
      {
        label: '整颗磁件重量（导体 + 磁芯）',
        expr:
          result.coreWeight_g !== null && result.totalWeight_g !== null
            ? `m_total = ${fmt(result.conductorWeight_g, 1)} g + ${fmt(result.coreWeight_g, 1)} g (目录磁芯重) = ${fmt(result.totalWeight_g, 1)} g`
            : '当前磁芯无目录重量数据，仅统计导体重量',
      },
    ],
    note: '导体重量按裸金属体积计算，未包含骨架、绝缘漆膜、胶带与灌封胶重量。',
  };

  // 17. Skin Depth (Card B Metric 1)
  const skinDepth: CalcDetail = {
    formula: 'δ = √(ρ(T) / (π · f_sw · μ₀))',
    steps: [
      ...describeConductorPropsSteps(
        winding.material,
        winding.ccaCopperWeightPct,
      ),
      {
        label: `评估温度 T = ${fmt(temp_C, 1)}°C 下的热态电阻率`,
        expr: `ρ(${fmt(temp_C, 0)}°C) = ${fmtSci(dcRes.props.rho25_OhmM)} × [1 + ${fmt(dcRes.props.alpha_perC, 5)} × (${fmt(temp_C, 1)} − 25)] = ${fmtSci(rhoHot)} Ω·m`,
      },
      {
        label: '趋肤深度计算',
        expr:
          fsw_Hz > 0
            ? `δ = √(${fmtSci(rhoHot)} ÷ (π × ${fmt(fsw_kHz, 2)}×10³ × 4π×10⁻⁷)) = ${fmt(result.skinDepth_mm, 4)} mm`
            : '开关频率 f_sw = 0，趋肤深度无穷大',
      },
    ],
    note: '温度升高导致电阻率增大，趋肤深度随之略微增大；工程上通常要求扁线厚度或利兹单股直径尽量不超过 2δ。',
  };

  // 18. R_ac / R_dc (Card B Metric 2)
  let racOverRdc: CalcDetail;
  if (winding.type === 'flat') {
    const t_m = Math.max(0, winding.flatThickness_mm) * 1e-3;
    const D = Number.isFinite(delta_m) && delta_m > 0 ? t_m / delta_m : 0;
    const m = result.layers;
    const isAsymptotic = D > 15;
    const term1 =
      D <= 0
        ? 1
        : isAsymptotic
          ? D
          : (D * (Math.sinh(2 * D) + Math.sin(2 * D))) /
            (Math.cosh(2 * D) - Math.cos(2 * D));
    const term2 =
      D <= 0 || m <= 1
        ? 0
        : isAsymptotic
          ? (D * 2 * (m * m - 1)) / 3
          : ((2 * (m * m - 1)) / 3) *
            ((D * (Math.sinh(D) - Math.sin(D))) / (Math.cosh(D) + Math.cos(D)));
    racOverRdc = {
      formula:
        'F_r = Δ·(sinh 2Δ + sin 2Δ)/(cosh 2Δ − cos 2Δ) + [2(m²−1)/3]·Δ·(sinh Δ − sin Δ)/(cosh Δ + cos Δ)',
      steps: [
        {
          label: '无量纲穿透比 Δ = t_cu / δ',
          expr: `Δ = ${fmt(winding.flatThickness_mm, 3)} mm ÷ ${fmt(result.skinDepth_mm, 4)} mm = ${fmt(D, 3)}（层数 m = ${m}）`,
        },
        {
          label: '趋肤效应项（单层自感效应）',
          expr: isAsymptotic
            ? `大 Δ 渐近：Term₁ ≈ Δ = ${fmt(term1, 3)}`
            : `Term₁ = ${fmt(term1, 4)}`,
        },
        {
          label: `邻近效应项（多层磁场叠加系数 2(m²−1)/3 = ${fmt((2 * (m * m - 1)) / 3, 2)}）`,
          expr:
            m > 1
              ? `Term₂ = ${fmt(term2, 4)}`
              : '单层绕组 (m = 1)，无层间邻近效应，Term₂ = 0',
        },
        {
          label: `基频 ${fmt(fsw_kHz, 1)} kHz 下高频电阻系数`,
          expr: `R_ac / R_dc = max(1, ${fmt(term1, 4)} + ${fmt(term2, 4)}) = ${fmt(result.racOverRdc, 3)}`,
        },
      ],
      note:
        flatOrientation === 'edgewise'
          ? 'Dowell 模型按层孔隙率 η = 1（偏保守）计算；立绕模式下仍按扁线厚度近似估算，层数越多邻近效应按 m² 剧增。'
          : 'Dowell 模型按层孔隙率 η = 1（偏保守）计算；多层扁线邻近效应按 m² 增长，高频纹波较大时建议减薄扁线或改用利兹线。',
    };
  } else {
    const d_m = ds_mm * 1e-3;
    const ratio = Number.isFinite(delta_m) && delta_m > 0 ? d_m / (2 * delta_m) : 0;
    const twoDelta_mm = result.skinDepth_mm * 2;
    racOverRdc = {
      formula: 'F_r = Re[(z / 2) · J₀(z) / J₁(z)]，z = (1 − j) · (d_s / 2δ)',
      steps: [
        {
          label: '利兹单股半径与趋肤深度比',
          expr: `a / δ = d_s / (2δ) = ${fmt(ds_mm, 3)} ÷ (2 × ${fmt(result.skinDepth_mm, 4)}) = ${fmt(ratio, 4)}`,
        },
        {
          label: '单股趋肤判据（d_s vs 2δ）',
          expr: `${fmt(ds_mm, 3)} mm ${ds_mm <= twoDelta_mm ? '≤' : '>'} 2δ (${fmt(twoDelta_mm, 3)} mm) → ${ds_mm <= twoDelta_mm ? '单股细于 2δ，趋肤效应抑制良好' : '超过 2δ，利兹效果下降'}`,
        },
        {
          label: `圆导线贝塞尔精确解 (${fmt(fsw_kHz, 1)} kHz)`,
          expr:
            ratio < 0.05
              ? `小参数展开：F_r = 1 + (d_s/δ)⁴ / 768 = ${fmt(result.racOverRdc, 4)}`
              : `复贝塞尔级数收敛解：R_ac / R_dc = ${fmt(result.racOverRdc, 4)}`,
        },
      ],
      note: '利兹线假设股间理想换位，按单股圆导线精确贝塞尔趋肤解计算 R_ac/R_dc（未额外计入气隙局部边缘磁场涡流）。',
    };
  }

  // 19. Coil Resistance (KPI 3 & Card B Metric 3)
  const coilResistance: CalcDetail = {
    formula:
      'DCR₂₅ = ρ₂₅ · L_total / (A₁ · N_par)，DCR(T) = DCR₂₅ · [1 + α · (T − 25)]',
    steps: [
      ...describeConductorPropsSteps(
        winding.material,
        winding.ccaCopperWeightPct,
      ),
      {
        label: '25°C 直流电阻 DCR₂₅',
        expr: `DCR₂₅ = ${fmtSci(dcRes.props.rho25_OhmM)} × ${result.totalLength_m.toFixed(4)} ÷ (${fmt(result.totalConductorBareArea_mm2, 3)}×10⁻⁶) = ${fmtRes(result.dcr25_mOhm)}`,
      },
      {
        label: `热态温度修正 (T = ${fmt(temp_C, 1)}°C)`,
        expr: `k_T = 1 + ${fmt(dcRes.props.alpha_perC, 5)} × (${fmt(temp_C, 1)} − 25) = ${fmt(tempFactor, 4)} → DCR(${fmt(temp_C, 0)}°C) = ${fmtRes(result.dcr25_mOhm)} × ${fmt(tempFactor, 4)} = ${fmtRes(result.dcrHot_mOhm)}`,
      },
      {
        label: `开关频率 ${fmt(fsw_kHz, 1)} kHz 处交流电阻`,
        expr: `R_ac = DCR(${fmt(temp_C, 0)}°C) × F_r = ${fmtRes(result.dcrHot_mOhm)} × ${fmt(result.racOverRdc, 3)} = ${fmtRes(result.dcrHot_mOhm * result.racOverRdc)}`,
      },
    ],
    note: '线长 L_total 来自逐层 MLT 积分并加上引出线长；温度每升高 100°C，纯铜电阻约增大 39.3%。',
  };

  // 20. Current Density J (KPI 4)
  const jLevelDesc =
    result.currentDensityLevel === 'low'
      ? '< 4 A/mm²（自然冷裕量足）'
      : result.currentDensityLevel === 'normal'
        ? '4–6 A/mm²（常规自然/微风冷）'
        : result.currentDensityLevel === 'high'
          ? '6–8 A/mm²（建议风冷散热）'
          : '> 8 A/mm²（偏高，需强冷或加粗导体）';
  const currentDensity: CalcDetail = {
    formula: 'J = I_rms / S_total = I_rms / (A₁ × N_par)',
    steps: [
      {
        label: '有效值电流 I_rms',
        expr: `I_rms = ${fmt(result.effectiveIRms_A, 3)} A`,
      },
      {
        label: '有效导电截面积 S_total',
        expr: `S_total = ${fmt(result.singleConductorBareArea_mm2, 3)} mm² × ${result.parallel} 根 = ${fmt(result.totalConductorBareArea_mm2, 3)} mm²`,
      },
      {
        label: '电流密度 J 与热设计分级',
        expr: `J = ${fmt(result.effectiveIRms_A, 3)} ÷ ${fmt(result.totalConductorBareArea_mm2, 3)} = ${fmt(result.currentDensity_A_per_mm2, 2)} A/mm² → ${jLevelDesc}`,
      },
    ],
    note: '电密 J 是快速评估绕组热负荷的经验指标，最终温升仍以 DC+AC 铜损、铁损及实际热阻 R_th 为准。',
  };

  // 21. Flux Saturation (Card B Flux Bar)
  const fluxSaturation: CalcDetail = {
    formula: 'B_ac = L · ΔI / (2 · N · A_e)，B_pk = L · I_pk / (N · A_e)',
    steps: [
      {
        label: '交流磁通密度摆幅 B_ac（决定磁芯铁损）',
        expr: `B_ac = (${fmt(targetL_uH, 3)} µH × ${fmt(result.effectiveDeltaI_A, 2)} A) ÷ (2 × ${result.turns} × ${fmt(core.ae_mm2, 2)} mm²) = ${fmt(result.bac_mT, 2)} mT`,
      },
      {
        label: '正常工况峰值磁通密度 B_pk',
        expr: `B_pk = (${fmt(targetL_uH, 3)} µH × ${fmt(result.effectiveIPeak_A, 2)} A) ÷ (${result.turns} × ${fmt(core.ae_mm2, 2)} mm²) = ${fmt(result.bpk_mT, 2)} mT`,
      },
      {
        label: `评估温度 ${fmt(temp_C, 0)}°C 下材料饱和磁密 B_sat`,
        expr: `${material ? material.id : '默认'}：${bsatInterp.expr}`,
      },
      {
        label: '饱和利用率与正常裕量',
        expr: `B_pk / B_sat = ${fmt(result.bpk_mT, 1)} ÷ ${fmt(result.bsat_mT, 1)} = ${fmt(result.saturationRatio * 100, 1)}%（裕量 ${fmt(result.bsat_mT - result.bpk_mT, 1)} mT）`,
      },
    ],
    note: '工程上通常控制正常峰值磁密 B_pk ≤ 80%·B_sat(T_max)，并为高温 B_sat 衰减及瞬态过流留出充足余量。',
  };

  // 22. OCP Saturation Margin (Card B OCP Chart)
  const ocpMultiple =
    result.effectiveIPeak_A > 0
      ? result.effectiveIOcp_A / result.effectiveIPeak_A
      : 0;
  const ocpMarginPct = (1 - result.ocpSaturationRatio) * 100;
  const ocpIsDefault =
    operating.iOcp_A === undefined || !Number.isFinite(operating.iOcp_A);
  const ocpSaturationMargin: CalcDetail = {
    formula: 'B_max(OCP) = L · I_ocp / (N · A_e)，裕量 = B_sat(T) − B_max(OCP)',
    steps: [
      {
        label: '过流保护电流 I_ocp 与过流倍数',
        expr: ocpIsDefault
          ? `未手动指定，默认 1.3 × I_pk = 1.3 × ${fmt(result.effectiveIPeak_A, 2)} = ${fmt(result.effectiveIOcp_A, 2)} A`
          : `I_ocp = ${fmt(result.effectiveIOcp_A, 2)} A，I_ocp / I_pk = ${fmt(result.effectiveIOcp_A, 2)} ÷ ${fmt(result.effectiveIPeak_A, 2)} = ${fmt(ocpMultiple, 2)}×`,
      },
      {
        label: '过流峰值磁通密度 B_max(OCP)',
        expr: `B_max = (${fmt(targetL_uH, 3)} µH × ${fmt(result.effectiveIOcp_A, 2)} A) ÷ (${result.turns} × ${fmt(core.ae_mm2, 2)} mm²) = ${fmt(result.bMaxOcp_mT, 2)} mT`,
      },
      {
        label: `材料饱和磁密 B_sat(${fmt(temp_C, 0)}°C)`,
        expr: `${material ? material.id : '默认'}：${bsatInterp.expr}`,
      },
      {
        label: '过流饱和利用率与裕量',
        expr: `利用率 = ${fmt(result.bMaxOcp_mT, 1)} ÷ ${fmt(result.bsat_mT, 1)} = ${fmt(result.ocpSaturationRatio * 100, 1)}%；裕量 = ${fmt(result.bsat_mT, 1)} − ${fmt(result.bMaxOcp_mT, 1)} = ${result.ocpMargin_mT >= 0 ? '+' : ''}${fmt(result.ocpMargin_mT, 1)} mT (${fmt(ocpMarginPct, 1)}%)`,
      },
    ],
    note: '确保过流保护动作点 I_ocp 下 B_max < B_sat(T_max)，防止电感提前深度饱和导致 di/dt 失控、保护来不及关断功率管。',
  };

  // 23. Ungapped Max Inductance (Card B Gap Card 1)
  const ungappedInductance: CalcDetail = {
    formula: 'AL₀ = μ₀ · μ_i · A_e / L_e (或目录值)，L_max = AL₀ · N² / 1000',
    steps: [
      {
        label: '未开隙电感系数 AL₀',
        expr:
          typeof catalogAl === 'number' && catalogAl > 0
            ? `目录查表 (${catalogCore?.type} · ${core.materialId})：AL₀ = ${fmt(catalogAl, 0)} nH/N²`
            : `AL₀ = (4π×10⁻⁷ × ${muI} × ${fmt(core.ae_mm2, 2)}×10⁻⁶) ÷ (${fmt(core.le_mm, 2)}×10⁻³) × 10⁹ = ${fmt(result.ungappedAl_nH, 1)} nH/N²`,
      },
      {
        label: `当前 ${result.turns} 匝对应的未开隙最大电感`,
        expr: `L_max = ${fmt(result.ungappedAl_nH, 1)} nH/N² × ${result.turns}² ÷ 1000 = ${fmt(result.ungappedL_uH, 2)} µH`,
      },
      {
        label: '与目标电感量比对',
        expr: result.needsMoreTurnsForL
          ? `L_max (${fmt(result.ungappedL_uH, 2)} µH) < 目标 L (${fmt(targetL_uH, 2)} µH) → 匝数不足，需增匝数或换大磁芯！`
          : `L_max (${fmt(result.ungappedL_uH, 2)} µH) ≥ 目标 L (${fmt(targetL_uH, 2)} µH) → 可通过开气隙精确获得目标感量`,
      },
    ],
    note: '未开隙最大电感代表磁芯本身所能提供的电感上限；实际储能电感需要足够气隙来防止直流偏置饱和。',
  };

  // 24. Air Gap Calculation (KPI 5 & Card B Gap Card 2)
  const rTotal = targetL_H > 0 ? (result.turns * result.turns) / targetL_H : 0;
  const rCore = le_m / (MU0 * Math.max(1, muI) * ae_m2);
  const rGapReq = Math.max(0, rTotal - rCore);
  const sqrtAe_mm = Math.sqrt(Math.max(1e-3, core.ae_mm2));
  const G_mm = Math.max(result.coreWindowWidth_mm, 2 * sqrtAe_mm);
  const airGapCalculation: CalcDetail = result.needsMoreTurnsForL
    ? {
        formula: 'R_total = N² / L，R_core = L_e / (μ₀ · μ_i · A_e)',
        steps: [
          {
            label: '未开隙最大电感不足',
            expr: `L_max = ${fmt(result.ungappedL_uH, 2)} µH < 目标 L = ${fmt(targetL_uH, 2)} µH`,
          },
          {
            label: '磁阻对比',
            expr: `R_total = ${fmtSci(rTotal)} A/Wb < R_core = ${fmtSci(rCore)} A/Wb → 即使不开气隙也无法达到目标电感量`,
          },
        ],
        note: '请增加线圈匝数 N 或更换更大截面积 A_e / 更高 μ_i 的磁芯。',
      }
    : {
        formula:
          'l_g0 = (N²/L − L_e/(μ₀·μ_i·A_e))·μ₀·A_e，F_f = 1 + (l_g/√A_e)·ln(2G/l_g)，l_g = l_g0·F_f',
        steps: [
          {
            label: '目标总磁阻与磁芯本体磁阻',
            expr: `R_total = ${result.turns}² ÷ ${fmtSci(targetL_H)} = ${fmtSci(rTotal)} A/Wb；R_core = ${fmt(core.le_mm, 2)}×10⁻³ ÷ (4π×10⁻⁷ × ${muI} × ${fmt(core.ae_mm2, 2)}×10⁻⁶) = ${fmtSci(rCore)} A/Wb`,
          },
          {
            label: '理想气隙长度 l_g0（忽略边缘磁通）',
            expr: `l_g0 = (${fmtSci(rGapReq)}) × 4π×10⁻⁷ × ${fmt(core.ae_mm2, 2)}×10⁻⁶ × 10³ = ${fmt(result.idealGap_mm, 3)} mm`,
          },
          {
            label: 'McLyman 边缘磁通扩散系数 F_f（不动点迭代收敛）',
            expr:
              result.requiredGap_mm > 0
                ? `G = max(W_win, 2√A_e) = max(${fmt(result.coreWindowWidth_mm, 2)}, ${fmt(2 * sqrtAe_mm, 2)}) = ${fmt(G_mm, 2)} mm → F_f = 1 + (${fmt(result.requiredGap_mm, 3)}/${fmt(sqrtAe_mm, 2)})·ln(${fmt((2 * G_mm) / Math.max(1e-6, result.requiredGap_mm), 2)}) = ${fmt(result.fringingFactor, 4)}`
                : '无需开气隙，F_f = 1.000',
          },
          {
            label: '计入边缘磁通后的所需总气隙 l_g',
            expr: `l_g = l_g0 × F_f = ${fmt(result.idealGap_mm, 3)} × ${fmt(result.fringingFactor, 4)} = ${fmt(result.requiredGap_mm, 3)} mm`,
          },
          {
            label: '峰值磁密与饱和校验',
            expr: `B_pk = ${fmt(result.bpk_mT, 1)} mT / B_sat(${fmt(temp_C, 0)}°C) = ${fmt(result.bsat_mT, 0)} mT → ${fmt(result.saturationRatio * 100, 1)}%`,
          },
        ],
        note: '此处 l_g 为磁路串联总气隙：若仅磨中柱则中柱磨去 l_g；若在磁芯全垫片垫高，则单侧垫片厚度为 l_g / 2。',
      };

  // 25. Gapped AL & Effective Mu (Card B Gap Card 3)
  const gappedAlAndEffectiveMu: CalcDetail = {
    formula: 'AL_g = L × 1000 / N²，μ_e = (AL_g × 10⁻⁹ × L_e) / (μ₀ × A_e)',
    steps: [
      {
        label: '目标开隙后电感系数 AL_g',
        expr: `AL_g = ${fmt(targetL_uH, 3)} µH × 1000 ÷ ${result.turns}² = ${fmt(result.gappedAl_nH, 2)} nH/N²`,
      },
      {
        label: '开隙后等效相对磁导率 μ_e',
        expr: `μ_e = (${fmt(result.gappedAl_nH, 2)}×10⁻⁹ × ${fmt(core.le_mm, 2)}×10⁻³) ÷ (4π×10⁻⁷ × ${fmt(core.ae_mm2, 2)}×10⁻⁶) = ${fmt(result.effectiveMu, 2)}`,
      },
      {
        label: '与材料初始磁导率 μ_i 对比',
        expr: `μ_i = ${muI} → 开隙后 μ_e = ${fmt(result.effectiveMu, 2)}（等效折减 ${muI > 0 ? fmt(muI / Math.max(1e-6, result.effectiveMu), 1) : '—'} 倍）`,
      },
    ],
    note: 'μ_e 远小于 μ_i 说明磁阻由气隙主导，电感量对磁芯温度漂移和批次离散度的敏感性大幅降低。',
  };

  // 26. Copper DC Loss (Card B Metric 4)
  let copperDcLoss: CalcDetail;
  if (operating.currentMode === 'dc_ripple') {
    copperDcLoss = {
      formula: 'P_cu,dc = I_dc² × DCR(T)',
      steps: [
        {
          label: '直流电流分量',
          expr: `I_dc = ${fmt(result.effectiveIDc_A, 2)} A`,
        },
        {
          label: `热态直流电阻 (T = ${fmt(temp_C, 1)}°C)`,
          expr: `DCR(${fmt(temp_C, 0)}°C) = ${fmtRes(result.dcrHot_mOhm)} = ${fmtSci(dcrHot_Ohm)} Ω`,
        },
        {
          label: '直流铜损',
          expr: `P_cu,dc = ${fmt(result.effectiveIDc_A, 2)}² × ${fmtSci(dcrHot_Ohm)} = ${fmt(result.copperDc_W, 3)} W`,
        },
      ],
      note: '直流+纹波模式下，仅直流分量 I_dc 按热态直流电阻计入 P_cu,dc；交流纹波分量全部计入 P_cu,ac。',
    };
  } else if (operating.currentMode === 'ac_ripple') {
    copperDcLoss = {
      formula: 'P_cu,dc = I_rms,工频² × DCR(T)',
      steps: [
        {
          label: '工频基波有效值电流',
          expr: `I_rms = ${fmt(result.effectiveIRms_A, 2)} A`,
        },
        {
          label: `热态直流电阻 (T = ${fmt(temp_C, 1)}°C)`,
          expr: `DCR(${fmt(temp_C, 0)}°C) = ${fmtRes(result.dcrHot_mOhm)} = ${fmtSci(dcrHot_Ohm)} Ω`,
        },
        {
          label: '工频基波铜损',
          expr: `P_cu,dc = ${fmt(result.effectiveIRms_A, 2)}² × ${fmtSci(dcrHot_Ohm)} = ${fmt(result.copperDc_W, 3)} W`,
        },
      ],
      note: '工频 (50/60 Hz) 趋肤深度约 9 mm，趋肤效应可忽略，基波有效值损耗按热态 DCR 计入本项。',
    };
  } else {
    copperDcLoss = {
      formula: 'P_cu,dc = I_rms² × DCR(T)（高频总铜损的直流基准分量）',
      steps: [
        {
          label: '高频交流有效值电流',
          expr: `I_rms = ${fmt(result.effectiveIRms_A, 2)} A`,
        },
        {
          label: `热态直流电阻 (T = ${fmt(temp_C, 1)}°C)`,
          expr: `DCR(${fmt(temp_C, 0)}°C) = ${fmtRes(result.dcrHot_mOhm)} = ${fmtSci(dcrHot_Ohm)} Ω`,
        },
        {
          label: '直流基准铜损分量',
          expr: `P_cu,dc = ${fmt(result.effectiveIRms_A, 2)}² × ${fmtSci(dcrHot_Ohm)} = ${fmt(result.copperDc_W, 3)} W`,
        },
      ],
      note: '纯高频交流模式下将总铜损 I_rms²·DCR·F_r 拆分为基准项 I_rms²·DCR（本项）和高频附加项 I_rms²·DCR·(F_r − 1)（交流铜损项）。',
    };
  }

  // 27. Copper AC Loss (Card B Metric 5)
  let copperAcLoss: CalcDetail;
  if (operating.currentMode === 'hf_ac') {
    const totalHf =
      result.effectiveIRms_A *
      result.effectiveIRms_A *
      dcrHot_Ohm *
      result.racOverRdc;
    copperAcLoss = {
      formula: 'P_cu,ac = I_rms² × DCR(T) × (F_r(f_sw) − 1)',
      steps: [
        {
          label: `开关频率 ${fmt(fsw_kHz, 1)} kHz 下高频总铜损`,
          expr: `P_hf = ${fmt(result.effectiveIRms_A, 2)}² × ${fmtSci(dcrHot_Ohm)} × ${fmt(result.racOverRdc, 3)} = ${fmt(totalHf, 3)} W`,
        },
        {
          label: '高频趋肤与邻近附加铜损',
          expr: `P_cu,ac = P_hf − P_cu,dc = ${fmt(totalHf, 3)} − ${fmt(result.copperDc_W, 3)} = ${fmt(result.copperAc_W, 3)} W`,
        },
      ],
      note: '纯高频交流模式下全有效值电流均处于开关频率 f_sw，高频附加损耗直接与 (F_r − 1) 成正比。',
    };
  } else {
    const amp = Math.max(0, result.effectiveDeltaI_A) / 2;
    const frAt = (fHzN: number): number => {
      const dn = skinDepth_m(rhoHot, fHzN);
      return result.resolvedWinding.type === 'flat'
        ? dowellFr(
            Math.max(0, result.resolvedWinding.flatThickness_mm) * 1e-3,
            dn,
            result.layers,
          )
        : roundWireFr(
            Math.max(0, result.resolvedWinding.litzStrandDiameter_mm) * 1e-3,
            dn,
          );
    };
    const harmonicTerms: { n: number; iRms: number; fr: number; pW: number }[] =
      [];
    if (amp > 0 && fsw_Hz > 0) {
      for (let n = 1; n <= 19; n += 2) {
        const iRms = (8 * amp) / (Math.PI * Math.PI * n * n) / Math.SQRT2;
        const fr = frAt(fsw_Hz * n);
        harmonicTerms.push({ n, iRms, fr, pW: iRms * iRms * dcrHot_Ohm * fr });
      }
    }
    const lead3 = harmonicTerms.slice(0, 3);
    const restSum = harmonicTerms
      .slice(3)
      .reduce((acc, item) => acc + item.pW, 0);
    const acSteps: CalcStep[] = [
      {
        label: '三角纹波半峰幅值与傅里叶奇次谐波展开',
        expr: `I_amp = ΔI / 2 = ${fmt(amp, 2)} A；I_n,rms = 8·I_amp / (π²·n²·√2) (n = 1, 3, 5, …, 19)`,
      },
      ...lead3.map((h) => ({
        label: `第 ${h.n} 次谐波 (${fmt(fsw_kHz * h.n, 1)} kHz)`,
        expr: `I_${h.n},rms = ${fmt(h.iRms, 3)} A，F_r(${h.n}f) = ${fmt(h.fr, 3)} → P_${h.n} = ${fmt(h.pW, 4)} W`,
      })),
      {
        label: '高次谐波合计 (n = 7…19) 与交流铜损总计',
        expr:
          harmonicTerms.length > 0
            ? `P_{7..19} = ${fmt(restSum, 4)} W → P_cu,ac = Σ P_n = ${fmt(result.copperAc_W, 3)} W`
            : 'ΔI = 0 或 f_sw = 0 → P_cu,ac = 0 W',
      },
    ];
    copperAcLoss = {
      formula: 'P_cu,ac = Σ_{n=1,3,…,19} I_n,rms² × DCR(T) × F_r(n · f_sw)',
      steps: acSteps,
      note: `对称三角纹波的奇次谐波幅值按 1/n² 快速衰减；各谐波分别按对应频率 n·f_sw 下的 ${winding.type === 'flat' ? 'Dowell 扁线公式' : '圆导线贝塞尔精确解'} 计算 F_r。`,
    };
  }

  // 28. Core Loss (Card B Metric 6)
  let coreLoss: CalcDetail;
  if (material) {
    const alpha = material.steinmetz_alpha ?? 1.4;
    const beta = material.steinmetz_beta ?? 2.6;
    const pcvInterp = describeTempInterp(
      material.pcv_kW_per_m3,
      temp_C,
      'kW/m³',
    );
    const pcvAnchor = interpByTemp(material.pcv_kW_per_m3, temp_C);
    const kAnchor = pcvAnchor / (Math.pow(100, alpha) * Math.pow(200, beta));
    const pv_kW_per_m3 =
      kAnchor *
      Math.pow(fsw_kHz, alpha) *
      Math.pow(Math.max(0, result.bac_mT), beta);
    coreLoss = {
      formula: 'P_core = k(T) × f_sw^α × B_ac^β × V_e',
      steps: [
        {
          label: '交流磁通密度摆幅 B_ac',
          expr: `B_ac = (${fmt(targetL_uH, 3)} µH × ${fmt(result.effectiveDeltaI_A, 2)} A) ÷ (2 × ${result.turns} × ${fmt(core.ae_mm2, 2)} mm²) = ${fmt(result.bac_mT, 2)} mT`,
        },
        {
          label: `材料 ${material.id} 厂家基准点温度插值 (100kHz / 200mT @ ${fmt(temp_C, 0)}°C)`,
          expr: pcvInterp.expr,
        },
        {
          label: 'Steinmetz 锚定系数 k(T)',
          expr: `α = ${fmt(alpha, 2)}，β = ${fmt(beta, 2)} → k(T) = ${fmt(pcvAnchor, 1)} ÷ (100^${fmt(alpha, 2)} × 200^${fmt(beta, 2)}) = ${fmtSci(kAnchor)}`,
        },
        {
          label: '工况体积损耗密度 P_v',
          expr: `P_v = ${fmtSci(kAnchor)} × ${fmt(fsw_kHz, 1)}^${fmt(alpha, 2)} × ${fmt(result.bac_mT, 2)}^${fmt(beta, 2)} = ${fmt(pv_kW_per_m3, 2)} kW/m³`,
        },
        {
          label: '磁芯总铁损 P_core',
          expr: `P_core = ${fmt(pv_kW_per_m3, 2)}×10³ W/m³ × ${fmt(core.ve_mm3, 0)}×10⁻⁹ m³ = ${fmt(result.coreLoss_W, 3)} W`,
        },
      ],
      note: '按厂家 100kHz/200mT 实测损耗曲线随温度插值锚定 Steinmetz 系数 k(T)，更贴近真实功率铁氧体损耗谷值温度特性。',
    };
  } else {
    coreLoss = {
      formula: 'P_core = 0（未选择磁芯材料）',
      steps: [{ label: '材料缺失', expr: '请在左侧「1. 磁芯选型与材料库」选择磁芯材料' }],
    };
  }

  // 29. Total Loss & Temperature Rise (KPI 6 & Card B Loss Share Bar)
  const rthUsed = Math.max(0.1, input.rth_CPerW);
  const dcPct =
    result.totalLoss_W > 0 ? (result.copperDc_W / result.totalLoss_W) * 100 : 0;
  const acPct =
    result.totalLoss_W > 0 ? (result.copperAc_W / result.totalLoss_W) * 100 : 0;
  const corePct =
    result.totalLoss_W > 0 ? (result.coreLoss_W / result.totalLoss_W) * 100 : 0;
  const totalLossAndTempRise: CalcDetail = {
    formula:
      'P_total = P_cu,dc + P_cu,ac + P_core，ΔT = P_total × R_th，T_hot = T_amb + ΔT',
    steps: [
      {
        label: '总铜损（直流 + 交流）',
        expr: `P_cu = ${fmt(result.copperDc_W, 3)} W + ${fmt(result.copperAc_W, 3)} W = ${fmt(result.copperTotal_W, 3)} W`,
      },
      {
        label: '磁件总损耗与各项占比',
        expr: `P_total = ${fmt(result.copperDc_W, 3)} (${fmt(dcPct, 1)}%) + ${fmt(result.copperAc_W, 3)} (${fmt(acPct, 1)}%) + ${fmt(result.coreLoss_W, 3)} (${fmt(corePct, 1)}%) = ${fmt(result.totalLoss_W, 3)} W`,
      },
      {
        label: '估算温升 ΔT',
        expr: `ΔT = ${fmt(result.totalLoss_W, 3)} W × ${fmt(rthUsed, 2)} °C/W = ${fmt(result.tempRise_C, 1)} °C（磁芯体积经验热阻 ≈ ${fmt(result.estimatedRth_CPerW, 1)} °C/W）`,
      },
      {
        label: '估算热点温度 T_hot',
        expr: `T_hot = T_amb + ΔT = ${fmt(operating.tAmb_C, 1)} + ${fmt(result.tempRise_C, 1)} = ${fmt(result.estimatedHotSpot_C, 1)} °C`,
      },
    ],
    note: `当前电阻与磁芯损耗按设定评估温度 ${fmt(temp_C, 0)}°C 计算；若估算热点 ${fmt(result.estimatedHotSpot_C, 0)}°C 与评估温度相差较大，建议同步调整左侧「评估温度 T」做热态自洽复核。`,
  };

  return {
    coreGeometrySummary,
    litzOuterDiameter,
    operatingCurrents,
    bmaxReverseSolve,
    estimatedRth,

    windowFitOverall,
    turnPitchAndLayerThickness,
    widthUtilization,
    heightUtilization,
    coreWindowArea,
    copperFillFactor,
    windowCapacity,
    conductorArea,
    coilLengthSummary,
    coilWeight,
    layerDetails,

    fluxSaturation,
    ocpSaturationMargin,
    ungappedInductance,
    airGapCalculation,
    gappedAlAndEffectiveMu,
    skinDepth,
    racOverRdc,
    coilResistance,
    currentDensity,
    copperDcLoss,
    copperAcLoss,
    coreLoss,
    totalLossAndTempRise,
  };
}
