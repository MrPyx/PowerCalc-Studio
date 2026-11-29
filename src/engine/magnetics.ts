import type { InductorStress } from '../types/topology';
import type {
  ConductorMaterialId,
  CoreMaterial,
  CoreSpec,
  WindingSpec,
} from '../types/magnetics';
import { kHzToHz, mm2ToM2, uHToH } from './units';

const MU0 = 4 * Math.PI * 1e-7;

const BASE_CONDUCTORS: Record<'copper' | 'aluminum', ConductorProps> = {
  copper: { rho25_OhmM: 1.724e-8, density_kgM3: 8960, alpha_perC: 0.00393 },
  aluminum: { rho25_OhmM: 2.65e-8, density_kgM3: 2700, alpha_perC: 0.00429 },
};

export interface ConductorProps {
  rho25_OhmM: number;
  density_kgM3: number;
  alpha_perC: number;
}

export function conductorProps(
  material: ConductorMaterialId,
  ccaCopperWeightPct: number,
): ConductorProps {
  if (material === 'copper') return { ...BASE_CONDUCTORS.copper };
  if (material === 'aluminum') return { ...BASE_CONDUCTORS.aluminum };
  const w = Math.min(1, Math.max(0, ccaCopperWeightPct / 100));
  if (w <= 0) return { ...BASE_CONDUCTORS.aluminum };
  if (w >= 1) return { ...BASE_CONDUCTORS.copper };
  const cu = BASE_CONDUCTORS.copper;
  const al = BASE_CONDUCTORS.aluminum;
  // 铜层与铝芯并联导电：按截面积占比加权电导率，重量占比先用密度换算成体积占比
  const vCu =
    w / cu.density_kgM3 / (w / cu.density_kgM3 + (1 - w) / al.density_kgM3);
  const sigmaEff = vCu / cu.rho25_OhmM + (1 - vCu) / al.rho25_OhmM;
  const density = 1 / (w / cu.density_kgM3 + (1 - w) / al.density_kgM3);
  const alpha =
    ((vCu / cu.rho25_OhmM) * cu.alpha_perC +
      ((1 - vCu) / al.rho25_OhmM) * al.alpha_perC) /
    sigmaEff;
  return { rho25_OhmM: 1 / sigmaEff, density_kgM3: density, alpha_perC: alpha };
}

export function windingCrossSection_m2(w: WindingSpec): number {
  if (w.type === 'flat') {
    return Math.max(0, w.flatWidth_mm) * Math.max(0, w.flatThickness_mm) * 1e-6;
  }
  const d = Math.max(0, w.litzStrandDiameter_mm) * 1e-3;
  return Math.max(0, Math.round(w.litzStrandCount)) * (Math.PI * d * d) / 4;
}

export interface WindingDcResult {
  props: ConductorProps;
  area_m2: number;
  dcr25_Ohm: number;
  weight_kg: number;
}

export function calcWindingDc(w: WindingSpec): WindingDcResult {
  const props = conductorProps(w.material, w.ccaCopperWeightPct);
  const area = Math.max(1e-12, windingCrossSection_m2(w));
  const parallel = Math.max(1, Math.round(w.parallel));
  const length = Math.max(0, w.length_m);
  return {
    props,
    area_m2: area,
    dcr25_Ohm: (props.rho25_OhmM * length) / (area * parallel),
    weight_kg: props.density_kgM3 * area * length * parallel,
  };
}

export function skinDepth_m(rho_OhmM: number, f_Hz: number): number {
  if (f_Hz <= 0 || rho_OhmM <= 0) return Infinity;
  return Math.sqrt(rho_OhmM / (Math.PI * f_Hz * MU0));
}

type Cx = [number, number];
const cxMul = (a: Cx, b: Cx): Cx => [
  a[0] * b[0] - a[1] * b[1],
  a[0] * b[1] + a[1] * b[0],
];
const cxDiv = (a: Cx, b: Cx): Cx => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};

// 圆导线精确趋肤效应系数：Fr = Re[(z/2)·J0(z)/J1(z)]，z = (1-j)·a/δ
export function roundWireFr(diameter_m: number, delta_m: number): number {
  if (diameter_m <= 0 || !Number.isFinite(delta_m) || delta_m <= 0) return 1;
  const mag = diameter_m / 2 / delta_m;
  if (mag < 0.05) return 1 + Math.pow(diameter_m / delta_m, 4) / 768;
  if (mag > 20) return mag / 2 + 0.25;
  const z: Cx = [mag, -mag];
  const z2over4: Cx = cxMul(z, z).map((v) => -v / 4) as Cx;
  let j0: Cx = [1, 0];
  let j1: Cx = [z[0] / 2, z[1] / 2];
  let t0: Cx = [1, 0];
  let t1: Cx = [z[0] / 2, z[1] / 2];
  for (let m = 1; m <= 120; m++) {
    t0 = cxMul(t0, z2over4).map((v) => v / (m * m)) as Cx;
    t1 = cxMul(t1, z2over4).map((v) => v / (m * (m + 1))) as Cx;
    j0 = [j0[0] + t0[0], j0[1] + t0[1]];
    j1 = [j1[0] + t1[0], j1[1] + t1[1]];
    if (m > mag && Math.hypot(...t0) + Math.hypot(...t1) < 1e-14) break;
  }
  const fr = cxDiv(cxMul([z[0] / 2, z[1] / 2], j0), j1)[0];
  return Math.max(1, fr);
}

// Dowell 公式（孔隙率取 1，偏保守）：Δ = 厚度/δ，m = 层数
export function dowellFr(thickness_m: number, delta_m: number, layers: number): number {
  if (thickness_m <= 0 || !Number.isFinite(delta_m) || delta_m <= 0) return 1;
  const m = Math.max(1, Math.round(layers));
  const D = thickness_m / delta_m;
  if (D > 15) return D * (1 + (2 * (m * m - 1)) / 3);
  const term1 =
    (D * (Math.sinh(2 * D) + Math.sin(2 * D))) /
    (Math.cosh(2 * D) - Math.cos(2 * D));
  const term2 =
    m > 1
      ? ((2 * (m * m - 1)) / 3) *
        (D * (Math.sinh(D) - Math.sin(D))) /
        (Math.cosh(D) + Math.cos(D))
      : 0;
  return Math.max(1, term1 + term2);
}

export interface CopperLossDetail {
  dcr25_mOhm: number;
  dcrHot_mOhm: number;
  racOverRdc: number;
  copperDc_W: number;
  copperAc_W: number;
  copper_W: number;
  weight_kg: number;
  skinDepth_mm: number;
  warnings: string[];
}

export function calcWindingCopperLoss(
  w: WindingSpec,
  stress: InductorStress,
  temp_C: number,
): CopperLossDetail {
  const dc = calcWindingDc(w);
  const tempFactor = Math.max(0.2, 1 + dc.props.alpha_perC * (temp_C - 25));
  const rhoHot = dc.props.rho25_OhmM * tempFactor;
  const rdcHot = dc.dcr25_Ohm * tempFactor;
  const f_Hz = kHzToHz(Math.max(0, stress.fsw_kHz));
  const delta = skinDepth_m(rhoHot, f_Hz);

  const frAt = (f_Hz_n: number): number => {
    const dn = skinDepth_m(rhoHot, f_Hz_n);
    return w.type === 'flat'
      ? dowellFr(Math.max(0, w.flatThickness_mm) * 1e-3, dn, w.layers)
      : roundWireFr(Math.max(0, w.litzStrandDiameter_mm) * 1e-3, dn);
  };

  const pdc = stress.iAvg_A * stress.iAvg_A * rdcHot;

  // 纹波按对称三角波分解为奇次谐波（幅值∝1/n²），逐次乘以该频率下的 Rac
  const amp = Math.max(0, stress.deltaI_A) / 2;
  let pac = 0;
  if (amp > 0 && f_Hz > 0) {
    for (let n = 1; n <= 19; n += 2) {
      const inRms = (8 * amp) / (Math.PI * Math.PI * n * n) / Math.SQRT2;
      pac += inRms * inRms * rdcHot * frAt(f_Hz * n);
    }
  }

  const warnings: string[] = [];
  if (
    w.type === 'litz' &&
    Number.isFinite(delta) &&
    w.litzStrandDiameter_mm * 1e-3 > 2 * delta
  ) {
    warnings.push(
      `利兹线单股直径 ${(w.litzStrandDiameter_mm).toFixed(3)}mm 超过 2 倍趋肤深度 ${(2 * delta * 1e3).toFixed(3)}mm，利兹效果失效，建议减小股径`,
    );
  }
  if (windingCrossSection_m2(w) <= 1e-12 || w.length_m <= 0) {
    warnings.push('绕组截面积或长度为 0，请检查线规参数');
  }

  return {
    dcr25_mOhm: dc.dcr25_Ohm * 1e3,
    dcrHot_mOhm: rdcHot * 1e3,
    racOverRdc: frAt(f_Hz),
    copperDc_W: pdc,
    copperAc_W: pac,
    copper_W: pdc + pac,
    weight_kg: dc.weight_kg,
    skinDepth_mm: Number.isFinite(delta) ? delta * 1e3 : 0,
    warnings,
  };
}

export function interpByTemp(table: Record<string, number>, temp_C: number): number {
  const pts = Object.entries(table)
    .map(([k, v]) => [Number(k), v] as const)
    .filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v))
    .sort((a, b) => a[0] - b[0]);
  if (pts.length === 0) return 0;
  if (temp_C <= pts[0][0]) return pts[0][1];
  if (temp_C >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) {
    if (temp_C <= pts[i][0]) {
      const [t0, v0] = pts[i - 1];
      const [t1, v1] = pts[i];
      return v0 + ((v1 - v0) * (temp_C - t0)) / (t1 - t0);
    }
  }
  return pts[pts.length - 1][1];
}

export interface MaterialCoreLossDetail {
  bac_mT: number;
  bpk_mT: number;
  bsat_mT: number;
  saturationRatio: number;
  pv_kW_per_m3: number;
  core_W: number;
  warnings: string[];
}

export function calcMaterialCoreLoss(
  stress: InductorStress,
  core: CoreSpec,
  mat: CoreMaterial,
  temp_C: number,
): MaterialCoreLossDetail {
  const L_H = uHToH(Math.max(0, stress.inductance_uH));
  const turns = Math.max(1, Math.round(core.turns));
  const Ae_m2 = mm2ToM2(Math.max(1e-3, core.ae_mm2));
  const bac_mT =
    ((L_H * Math.max(0, stress.deltaI_A)) / (2 * turns * Ae_m2)) * 1e3;
  const iPk = Math.max(Math.abs(stress.iPeak_A), Math.abs(stress.iValley_A));
  const bpk_mT = ((L_H * iPk) / (turns * Ae_m2)) * 1e3;
  const bsat_mT = interpByTemp(mat.bs_mT, temp_C);

  const alpha = mat.steinmetz_alpha ?? 1.4;
  const beta = mat.steinmetz_beta ?? 2.6;
  const pcvAnchor = interpByTemp(mat.pcv_kW_per_m3, temp_C);
  // k 由厂家 100kHz/200mT 单点按温度反推锚定
  const k = pcvAnchor / (Math.pow(100, alpha) * Math.pow(200, beta));
  const pv =
    k *
    Math.pow(Math.max(0, stress.fsw_kHz), alpha) *
    Math.pow(Math.max(0, bac_mT), beta);
  const ve_m3 = Math.max(0, core.ve_mm3) * 1e-9;
  const core_W = pv * 1e3 * ve_m3;

  const saturationRatio = bsat_mT > 0 ? bpk_mT / bsat_mT : 0;
  const warnings: string[] = [];
  if (saturationRatio >= 1) {
    warnings.push(
      `磁芯饱和：B_pk ${bpk_mT.toFixed(0)}mT ≥ B_sat ${bsat_mT.toFixed(0)}mT（${temp_C.toFixed(0)}°C），电感量将骤降，需增匝数/换大磁芯/开气隙`,
    );
  } else if (saturationRatio >= 0.8) {
    warnings.push(
      `接近饱和：B_pk ${bpk_mT.toFixed(0)}mT 已达 B_sat 的 ${(saturationRatio * 100).toFixed(0)}%，建议留 20% 以上裕量`,
    );
  }
  if (mat.class === 'high_mu') {
    warnings.push('高导磁材料（滤波/EMI 用途），不建议用于功率电感');
  }
  if (core.ve_mm3 <= 0) {
    warnings.push('缺少磁芯体积 Ve，铁损按 0 计算');
  }

  return {
    bac_mT,
    bpk_mT,
    bsat_mT,
    saturationRatio,
    pv_kW_per_m3: pv,
    core_W,
    warnings,
  };
}