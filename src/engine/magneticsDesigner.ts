import { findCore, findMaterial } from '../data/magneticsData';
import type { InductorParams } from '../types/components';
import type {
  BobbinGeometrySpec,
  CenterLegShape,
  CoreCatalogEntry,
  CoreSpec,
  FlatWindingOrientation,
  InductorDesignOperatingSpec,
  ParallelLayout,
  WindingSpec,
} from '../types/magnetics';
import type { InductorStress } from '../types/topology';
import {
  calcMaterialCoreLoss,
  calcWindingCopperLoss,
  calcWindingDc,
  dowellFr,
  interpByTemp,
  roundWireFr,
  skinDepth_m,
  windingCrossSection_m2,
} from './magnetics';
import { kHzToHz, mm2ToM2, uHToH } from './units';

const MU0 = 4 * Math.PI * 1e-7;

const ROUND_LEG_SERIES = new Set([
  'PQ1',
  'PQ2',
  'ETD',
  'EC',
  'ER.EQ',
  'EQ',
  'RM',
  'PM',
  'EP',
  'EP.',
  'POT',
  'EIE',
  'ECW',
  'ECY',
  'P',
  'QP',
  'EEC',
  'LP',
  'LRS',
  'ATQ',
]);

export const DEFAULT_BOBBIN_GEOMETRY: BobbinGeometrySpec = {
  bobbinWall_mm: 0.8,
  marginSide_mm: 1.0,
  interLayerTape_mm: 0.06,
  outerClearance_mm: 0.5,
  leadLength_mm: 20,
  windowWidthOverride_mm: null,
  windowHeightOverride_mm: null,
  centerLegShapeOverride: null,
  centerLegAOverride_mm: null,
  centerLegBOverride_mm: null,
};

export const DEFAULT_OPERATING_SPEC: InductorDesignOperatingSpec = {
  fsw_kHz: 100,
  currentMode: 'dc_ripple',
  iDc_A: 20,
  deltaI_A: 6,
  iRms_A: 20.1,
  iPeak_A: 23,
  iOcp_A: 30,
  bMaxTarget_mT: 320,
  tAmb_C: 45,
  operatingTemp_C: 85,
};

export interface CoreWindowGeometry {
  centerLegShape: CenterLegShape;
  /** Round leg diameter (mm), or rectangular leg width A along window span E (mm). */
  centerLegA_mm: number;
  /** Rectangular leg depth B (mm). Equal to centerLegA_mm when round. */
  centerLegB_mm: number;
  /** Raw core axial winding width (mm), e.g. 2*F for symmetric E/PQ pairs or F for EI. */
  windowWidth_mm: number;
  /** Raw core radial winding height (mm), e.g. (E - D)/2. */
  windowHeight_mm: number;
  windowArea_mm2: number;
  source: 'catalog' | 'estimated';
  note?: string;
}

export function extractCoreWindowGeometry(
  core: CoreCatalogEntry | undefined,
  ae_mm2: number,
): CoreWindowGeometry {
  const safeAe = Math.max(1, ae_mm2 || core?.ae_mm2 || 50);
  const eqDia = 2 * Math.sqrt(safeAe / Math.PI);
  const eqSide = Math.sqrt(safeAe);

  if (!core || !core.dims_mm || Object.keys(core.dims_mm).length === 0) {
    const w = Math.max(4, eqSide * 1.6);
    const h = Math.max(2.5, eqSide * 0.7);
    return {
      centerLegShape: 'rectangular',
      centerLegA_mm: eqSide,
      centerLegB_mm: eqSide,
      windowWidth_mm: w,
      windowHeight_mm: h,
      windowArea_mm2: w * h,
      source: 'estimated',
      note: '自定义磁芯无目录尺寸，已按 Ae 估算窗口与中柱尺寸，建议在骨架/窗口设置中手动输入实测尺寸',
    };
  }

  const d = core.dims_mm;
  const series = core.series;
  const isRound = ROUND_LEG_SERIES.has(series);
  const notes: string[] = [];
  let estimated = false;

  const eSpan = d.E ?? d.E1 ?? 0;
  let legA = 0;
  let legB = 0;

  if (isRound) {
    let dia = d.D ?? d.D1 ?? 0;
    // 部分 POT/PM 型号（如 PM62/49）的 D 是中心螺栓孔径，实际中柱直径在 G 或反推自 Ae
    if (dia > 0 && dia < 0.55 * eqDia) {
      if (d.G && d.G > dia && d.G < eSpan && d.G <= 1.6 * eqDia) {
        dia = d.G;
      } else {
        dia = eqDia;
        estimated = true;
        notes.push('目录 D 为中心孔径，中柱直径已按 Ae 等效换算');
      }
    }
    if (dia <= 0) {
      dia = eqDia;
      estimated = true;
      notes.push('目录缺中柱直径 D，已按 Ae 估算');
    }
    legA = dia;
    legB = dia;
  } else if (series === 'EFD' || series === 'EPC' || series === 'EOP') {
    legA = d.D1 ?? d.D ?? eqSide;
    legB = d.D2 ?? (d.C ?? safeAe / Math.max(1, legA));
    if (!d.D1 && !d.D) {
      estimated = true;
      notes.push('目录缺 D1/D2，中柱截面已按 Ae 估算');
    }
  } else if (series === 'UF UU') {
    legA = d.D ?? eqSide;
    legB = d.C ?? safeAe / Math.max(1, legA);
    if (!d.D || !d.C) {
      estimated = true;
      notes.push('目录缺 U 型磁柱尺寸，已按 Ae 估算');
    }
  } else {
    // EE, EI, ED, EED, etc.
    legA = d.D ?? d.D1 ?? eqSide;
    legB = d.C ?? d.C2 ?? d.D2 ?? safeAe / Math.max(1, legA);
    if (!d.D && !d.D1) {
      estimated = true;
      notes.push('目录缺中柱宽 D，已按 Ae 估算');
    }
  }

  // Axial window width
  let winW = 0;
  if (typeof d.F === 'number' && d.F > 0) {
    if (series === 'EI') {
      winW = d.F;
    } else if (series === 'P' && d.B && d.F > 0.7 * d.B) {
      winW = d.F;
    } else {
      winW = 2 * d.F;
    }
  } else if (typeof d.B === 'number' && d.B > 0) {
    winW = Math.max(2, d.B * 1.25);
    estimated = true;
    notes.push('目录缺窗口深 F，绕线幅宽已按 B 近似，请核对实测骨架幅宽');
  } else {
    winW = Math.max(4, eqSide * 1.6);
    estimated = true;
    notes.push('目录缺窗口幅宽 F，已按 Ae 估算，请手动覆盖');
  }

  // Radial window height
  let winH = 0;
  if (series === 'UF UU') {
    if (eSpan > 0) {
      winH = eSpan;
      notes.push('U 型磁芯窗口高度按两柱间距 E 计（单柱绕制）');
    } else {
      winH = Math.max(2, eqSide * 0.8);
      estimated = true;
      notes.push('目录缺两柱间距 E，窗口高度已估算');
    }
  } else if (eSpan > legA && legA > 0) {
    winH = (eSpan - legA) / 2;
  } else {
    winH = Math.max(2, eqSide * 0.65);
    estimated = true;
    notes.push('目录缺窗口外跨 E 或中柱宽 D，窗口高度已估算，请手动覆盖');
  }

  return {
    centerLegShape: isRound ? 'round' : 'rectangular',
    centerLegA_mm: legA,
    centerLegB_mm: legB,
    windowWidth_mm: winW,
    windowHeight_mm: winH,
    windowArea_mm2: winW * winH,
    source: estimated ? 'estimated' : 'catalog',
    note: notes.length > 0 ? notes.join('；') : undefined,
  };
}

export interface InductorDesignInput {
  targetInductance_uH: number;
  core: CoreSpec;
  winding: WindingSpec;
  bobbin: BobbinGeometrySpec;
  operating: InductorDesignOperatingSpec;
  rth_CPerW: number;
}

export interface LayerDetail {
  layerIndex: number; // 1-based
  turns: number;
  radialOffset_mm: number; // distance from core leg surface to layer center
  mlt_mm: number;
  length_m: number;
}

export interface DesignWarning {
  severity: 'error' | 'warn' | 'info';
  text: string;
}

export interface InductorDesignResult {
  // Resolved core geometry
  catalogCore?: CoreCatalogEntry;
  autoCoreGeometry: CoreWindowGeometry;
  effectiveCenterLegShape: CenterLegShape;
  effectiveCenterLegA_mm: number;
  effectiveCenterLegB_mm: number;
  coreWindowWidth_mm: number;
  coreWindowHeight_mm: number;
  coreWindowArea_mm2: number;
  usableWindowWidth_mm: number;
  usableWindowHeight_mm: number;
  geometryIsEstimated: boolean;
  geometryNote?: string;

  // Resolved conductor & turn geometry
  singleConductorBareArea_mm2: number;
  totalConductorBareArea_mm2: number;
  singleStrandOuterWidth_mm: number;
  singleStrandOuterHeight_mm: number;
  litzEstimatedOd_mm: number | null;
  turnPitchWidth_mm: number;
  layerThickness_mm: number;

  // Winding layout & fit check
  turns: number;
  layers: number;
  parallel: number;
  turnsPerFullLayer: number;
  layerDetails: LayerDetail[];
  maxTurnsPerLayer: number;
  maxLayersFit: number;
  maxTotalTurnsFit: number;
  minRequiredLayers: number;
  usedWidth_mm: number;
  usedHeight_mm: number;
  widthUtilPct: number;
  heightUtilPct: number;
  widthFits: boolean;
  heightFits: boolean;
  fits: boolean;
  fitStatus: 'ok' | 'tight' | 'overflow';
  bareCopperWindowArea_mm2: number;
  copperFillFactor_Ku: number;

  // Length & Weight
  avgMlt_mm: number;
  windingLengthNoLeads_m: number;
  totalLength_m: number;
  conductorWeight_g: number;
  coreWeight_g: number | null;
  totalWeight_g: number | null;

  // Resistance & Current Density
  dcr25_mOhm: number;
  dcrHot_mOhm: number;
  skinDepth_mm: number;
  racOverRdc: number;
  effectiveIRms_A: number;
  effectiveIPeak_A: number;
  effectiveIDc_A: number;
  effectiveDeltaI_A: number;
  currentDensity_A_per_mm2: number;
  currentDensityLevel: 'low' | 'normal' | 'high' | 'critical';

  // Magnetic circuit & air gap
  ungappedAl_nH: number;
  ungappedL_uH: number;
  needsMoreTurnsForL: boolean;
  idealGap_mm: number;
  fringingFactor: number;
  requiredGap_mm: number;
  effectiveMu: number;
  gappedAl_nH: number;
  bac_mT: number;
  bpk_mT: number;
  bsat_mT: number;
  saturationRatio: number;
  /** Effective over-current protection current (A). */
  effectiveIOcp_A: number;
  /** Peak flux density at I_ocp: B_max = L * I_ocp / (N * Ae) in mT. */
  bMaxOcp_mT: number;
  /** Saturation ratio at I_ocp: B_max(OCP) / B_sat(T). */
  ocpSaturationRatio: number;
  /** Saturation margin at I_ocp: B_sat(T) - B_max(OCP) in mT (negative when saturated). */
  ocpMargin_mT: number;

  // Losses & Thermal
  copperDc_W: number;
  copperAc_W: number;
  copperTotal_W: number;
  coreLoss_W: number;
  totalLoss_W: number;
  estimatedRth_CPerW: number;
  tempRise_C: number;
  estimatedHotSpot_C: number;

  // Derived WindingSpec with calculated length_m
  resolvedWinding: WindingSpec;
  warnings: DesignWarning[];
}

/**
 * Reverse-solves inductance L (µH) from target B_max (mT), OCP current I_ocp (A),
 * turns N, and effective core area Ae (mm²):
 *   L [µH] = (B_max [mT] * 1e-3 * N * Ae [mm²]) / I_ocp [A]
 */
export function solveInductanceFromBmax_uH(
  bMax_mT: number,
  iOcp_A: number,
  turns: number,
  ae_mm2: number,
): number | null {
  const n = Math.round(turns);
  if (
    !Number.isFinite(bMax_mT) ||
    !Number.isFinite(iOcp_A) ||
    !Number.isFinite(n) ||
    !Number.isFinite(ae_mm2) ||
    bMax_mT <= 0 ||
    iOcp_A <= 0 ||
    n <= 0 ||
    ae_mm2 <= 0
  ) {
    return null;
  }
  return (bMax_mT * 1e-3 * n * ae_mm2) / iOcp_A;
}

export function estimateInductorRth_CPerW(ve_mm3: number): number {
  const ve_cm3 = Math.max(0.1, ve_mm3 / 1000);
  // 经验公式（Maniktala / TDK 磁芯自然对流热阻估算）：R_th ≈ 53 · Ve(cm³)^(-0.54)
  return Math.max(2, Math.min(80, 53 * Math.pow(ve_cm3, -0.54)));
}

function solveAirGapWithFringing(
  targetL_H: number,
  turns: number,
  ae_m2: number,
  le_m: number,
  muI: number,
  windowLength_m: number,
): { idealGap_m: number; gap_m: number; fringingFactor: number } {
  if (targetL_H <= 0 || turns <= 0 || ae_m2 <= 0) {
    return { idealGap_m: 0, gap_m: 0, fringingFactor: 1 };
  }
  const rTotal = (turns * turns) / targetL_H;
  const rCore = le_m / (MU0 * Math.max(1, muI) * ae_m2);
  const rGapReq = Math.max(0, rTotal - rCore);
  const idealGap_m = rGapReq * MU0 * ae_m2;
  if (idealGap_m <= 1e-9) {
    return { idealGap_m: 0, gap_m: 0, fringingFactor: 1 };
  }

  const sqrtAe = Math.sqrt(ae_m2);
  const G = Math.max(windowLength_m, 2 * sqrtAe);

  const fringingAt = (lg: number): number => {
    if (lg <= 1e-9) return 1;
    const ratio = (2 * G) / lg;
    if (ratio <= 1.05) return 1 + (lg / sqrtAe) * Math.log(1.05);
    return 1 + (lg / sqrtAe) * Math.log(ratio);
  };

  // Fixed-point iteration: lg = idealGap * F_f(lg)
  let lg = idealGap_m;
  for (let i = 0; i < 20; i++) {
    const ff = fringingAt(lg);
    const next = idealGap_m * ff;
    if (Math.abs(next - lg) < 1e-9) {
      lg = next;
      break;
    }
    // Damped update for guaranteed stability even at large gaps
    lg = 0.6 * next + 0.4 * lg;
  }
  const ffFinal = fringingAt(lg);
  return { idealGap_m, gap_m: lg, fringingFactor: ffFinal };
}

export function calculateInductorDesign(
  input: InductorDesignInput,
): InductorDesignResult {
  const { core, winding, bobbin, operating } = input;
  const catalogCore = findCore(core.catalogId);
  const material = findMaterial(core.materialId);

  const turns = Math.max(1, Math.round(core.turns));
  const layers = Math.max(1, Math.round(winding.layers));
  const parallel = Math.max(1, Math.round(winding.parallel));
  const targetL_uH = Math.max(0, input.targetInductance_uH);
  const targetL_H = uHToH(targetL_uH);

  // 1. Core window & center leg geometry
  const autoCoreGeometry = extractCoreWindowGeometry(catalogCore, core.ae_mm2);
  const effectiveCenterLegShape: CenterLegShape =
    bobbin.centerLegShapeOverride ?? autoCoreGeometry.centerLegShape;
  const effectiveCenterLegA_mm = Math.max(
    0.5,
    bobbin.centerLegAOverride_mm && bobbin.centerLegAOverride_mm > 0
      ? bobbin.centerLegAOverride_mm
      : autoCoreGeometry.centerLegA_mm,
  );
  const effectiveCenterLegB_mm =
    effectiveCenterLegShape === 'round'
      ? effectiveCenterLegA_mm
      : Math.max(
          0.5,
          bobbin.centerLegBOverride_mm && bobbin.centerLegBOverride_mm > 0
            ? bobbin.centerLegBOverride_mm
            : autoCoreGeometry.centerLegB_mm,
        );
  const coreWindowWidth_mm = Math.max(
    0.5,
    bobbin.windowWidthOverride_mm && bobbin.windowWidthOverride_mm > 0
      ? bobbin.windowWidthOverride_mm
      : autoCoreGeometry.windowWidth_mm,
  );
  const coreWindowHeight_mm = Math.max(
    0.5,
    bobbin.windowHeightOverride_mm && bobbin.windowHeightOverride_mm > 0
      ? bobbin.windowHeightOverride_mm
      : autoCoreGeometry.windowHeight_mm,
  );
  const coreWindowArea_mm2 = coreWindowWidth_mm * coreWindowHeight_mm;

  const hasWindowOverride = Boolean(
    (bobbin.windowWidthOverride_mm && bobbin.windowWidthOverride_mm > 0) ||
      (bobbin.windowHeightOverride_mm && bobbin.windowHeightOverride_mm > 0),
  );
  const geometryIsEstimated =
    !hasWindowOverride && autoCoreGeometry.source === 'estimated';

  const bobbinWall_mm = Math.max(0, bobbin.bobbinWall_mm);
  const marginSide_mm = Math.max(0, bobbin.marginSide_mm);
  const interLayerTape_mm = Math.max(0, bobbin.interLayerTape_mm);
  const outerClearance_mm = Math.max(0, bobbin.outerClearance_mm);
  const leadLength_mm = Math.max(0, bobbin.leadLength_mm);

  const usableWindowWidth_mm = Math.max(0, coreWindowWidth_mm - 2 * marginSide_mm);
  const usableWindowHeight_mm = Math.max(
    0,
    coreWindowHeight_mm - bobbinWall_mm - outerClearance_mm,
  );

  // 2. Single conductor outer dimensions
  const flatOrientation: FlatWindingOrientation =
    winding.flatOrientation ?? 'flatwise';
  const flatInsulation_mm = Math.max(0, winding.flatInsulation_mm ?? 0.1);
  const litzPackingFactor = Math.max(1.0, winding.litzPackingFactor ?? 1.22);
  const parallelLayout: ParallelLayout = winding.parallelLayout ?? 'width';

  let singleStrandOuterWidth_mm = 0;
  let singleStrandOuterHeight_mm = 0;
  let litzEstimatedOd_mm: number | null = null;

  if (winding.type === 'flat') {
    const wCu = Math.max(0.05, winding.flatWidth_mm);
    const tCu = Math.max(0.02, winding.flatThickness_mm);
    if (flatOrientation === 'flatwise') {
      singleStrandOuterWidth_mm = wCu + flatInsulation_mm;
      singleStrandOuterHeight_mm = tCu + flatInsulation_mm;
    } else {
      singleStrandOuterWidth_mm = tCu + flatInsulation_mm;
      singleStrandOuterHeight_mm = wCu + flatInsulation_mm;
    }
  } else {
    const ds = Math.max(0.01, winding.litzStrandDiameter_mm);
    const ns = Math.max(1, Math.round(winding.litzStrandCount));
    litzEstimatedOd_mm = ds * Math.sqrt(ns) * litzPackingFactor;
    const od =
      winding.litzOuterDiameterOverride_mm &&
      winding.litzOuterDiameterOverride_mm > 0
        ? winding.litzOuterDiameterOverride_mm
        : litzEstimatedOd_mm;
    singleStrandOuterWidth_mm = od;
    singleStrandOuterHeight_mm = od;
  }

  const turnPitchWidth_mm =
    parallelLayout === 'width'
      ? singleStrandOuterWidth_mm * parallel
      : singleStrandOuterWidth_mm;
  const layerThickness_mm =
    parallelLayout === 'height'
      ? singleStrandOuterHeight_mm * parallel
      : singleStrandOuterHeight_mm;

  // 3. Winding arrangement & window fit check
  const turnsPerFullLayer = Math.ceil(turns / layers);
  const maxTurnsPerLayer =
    turnPitchWidth_mm > 0 && usableWindowWidth_mm > 0
      ? Math.floor((usableWindowWidth_mm + 1e-9) / turnPitchWidth_mm)
      : 0;
  const maxLayersFit =
    layerThickness_mm > 0 && usableWindowHeight_mm > 0
      ? Math.floor(
          (usableWindowHeight_mm + interLayerTape_mm + 1e-9) /
            (layerThickness_mm + interLayerTape_mm),
        )
      : 0;
  const maxTotalTurnsFit = maxTurnsPerLayer * maxLayersFit;
  const minRequiredLayers =
    maxTurnsPerLayer > 0 ? Math.ceil(turns / maxTurnsPerLayer) : Infinity;

  const usedWidth_mm = turnsPerFullLayer * turnPitchWidth_mm;
  const usedHeight_mm =
    layers * layerThickness_mm + Math.max(0, layers - 1) * interLayerTape_mm;

  const widthUtilPct =
    usableWindowWidth_mm > 0 ? (usedWidth_mm / usableWindowWidth_mm) * 100 : Infinity;
  const heightUtilPct =
    usableWindowHeight_mm > 0
      ? (usedHeight_mm / usableWindowHeight_mm) * 100
      : Infinity;

  const widthFits =
    usableWindowWidth_mm > 0 && usedWidth_mm <= usableWindowWidth_mm + 1e-6;
  const heightFits =
    usableWindowHeight_mm > 0 && usedHeight_mm <= usableWindowHeight_mm + 1e-6;
  const fits = widthFits && heightFits;

  const singleConductorBareArea_mm2 = windingCrossSection_m2(winding) * 1e6;
  const totalConductorBareArea_mm2 = singleConductorBareArea_mm2 * parallel;
  const bareCopperWindowArea_mm2 = totalConductorBareArea_mm2 * turns;
  const copperFillFactor_Ku =
    coreWindowArea_mm2 > 0 ? bareCopperWindowArea_mm2 / coreWindowArea_mm2 : 0;

  let fitStatus: 'ok' | 'tight' | 'overflow' = 'ok';
  if (!fits) {
    fitStatus = 'overflow';
  } else if (widthUtilPct > 92 || heightUtilPct > 90 || copperFillFactor_Ku > 0.55) {
    fitStatus = 'tight';
  }

  // 4. Layer-by-layer MLT and coil length integration
  const basePerimeter_mm =
    effectiveCenterLegShape === 'round'
      ? Math.PI * effectiveCenterLegA_mm
      : 2 * (effectiveCenterLegA_mm + effectiveCenterLegB_mm);

  const layerDetails: LayerDetail[] = [];
  let remainingTurns = turns;
  let totalWindingMm = 0;

  for (let k = 0; k < layers; k++) {
    const nLayer = Math.min(turnsPerFullLayer, Math.max(0, remainingTurns));
    remainingTurns -= nLayer;
    const radialOffset_mm =
      bobbinWall_mm +
      k * (layerThickness_mm + interLayerTape_mm) +
      layerThickness_mm / 2;
    const mlt_mm = basePerimeter_mm + 2 * Math.PI * radialOffset_mm;
    const length_m = (nLayer * mlt_mm) / 1000;
    totalWindingMm += nLayer * mlt_mm;
    layerDetails.push({
      layerIndex: k + 1,
      turns: nLayer,
      radialOffset_mm,
      mlt_mm,
      length_m,
    });
  }

  const avgMlt_mm = turns > 0 ? totalWindingMm / turns : basePerimeter_mm;
  const windingLengthNoLeads_m = totalWindingMm / 1000;
  const totalLength_m = (totalWindingMm + leadLength_mm) / 1000;

  const resolvedWinding: WindingSpec = {
    ...winding,
    layers,
    parallel,
    length_m: Number(totalLength_m.toFixed(4)),
    flatOrientation,
    flatInsulation_mm,
    litzPackingFactor,
    parallelLayout,
  };

  // 5. DC resistance, weight, operating currents & current density
  const dcRes = calcWindingDc(resolvedWinding);
  const dcr25_mOhm = dcRes.dcr25_Ohm * 1e3;
  const temp_C = operating.operatingTemp_C;
  const tempFactor = Math.max(0.2, 1 + dcRes.props.alpha_perC * (temp_C - 25));
  const rhoHot = dcRes.props.rho25_OhmM * tempFactor;
  const dcrHot_Ohm = dcRes.dcr25_Ohm * tempFactor;
  const dcrHot_mOhm = dcrHot_Ohm * 1e3;

  const conductorWeight_g = dcRes.weight_kg * 1e3;
  const coreWeight_g = catalogCore?.weight_g_per_set ?? null;
  const totalWeight_g =
    coreWeight_g !== null ? conductorWeight_g + coreWeight_g : null;

  const fsw_kHz = Math.max(0, operating.fsw_kHz);
  const fsw_Hz = kHzToHz(fsw_kHz);
  const delta_m = skinDepth_m(rhoHot, fsw_Hz);
  const skinDepth_mm = Number.isFinite(delta_m) ? delta_m * 1e3 : 0;

  // Effective currents according to currentMode
  let effectiveIDc_A = 0;
  let effectiveDeltaI_A = 0;
  let effectiveIRms_A = 0;
  let effectiveIPeak_A = 0;

  if (operating.currentMode === 'dc_ripple') {
    effectiveIDc_A = Math.abs(operating.iDc_A);
    effectiveDeltaI_A = Math.max(0, operating.deltaI_A);
    effectiveIRms_A = Math.hypot(
      effectiveIDc_A,
      effectiveDeltaI_A / Math.sqrt(12),
    );
    effectiveIPeak_A = effectiveIDc_A + effectiveDeltaI_A / 2;
  } else if (operating.currentMode === 'ac_ripple') {
    effectiveIDc_A = 0;
    effectiveIRms_A = Math.max(0, operating.iRms_A);
    effectiveDeltaI_A = Math.max(0, operating.deltaI_A);
    effectiveIPeak_A = Math.max(
      effectiveIRms_A * Math.SQRT2,
      Math.abs(operating.iPeak_A),
    );
  } else {
    // hf_ac: pure high-frequency AC (e.g. resonant inductor Lr)
    effectiveIDc_A = 0;
    effectiveIRms_A = Math.max(0, operating.iRms_A);
    effectiveIPeak_A = Math.max(
      effectiveIRms_A,
      Math.abs(operating.iPeak_A),
    );
    effectiveDeltaI_A = 2 * effectiveIPeak_A;
  }

  const currentDensity_A_per_mm2 =
    totalConductorBareArea_mm2 > 0
      ? effectiveIRms_A / totalConductorBareArea_mm2
      : Infinity;
  let currentDensityLevel: 'low' | 'normal' | 'high' | 'critical' = 'low';
  if (currentDensity_A_per_mm2 > 8) currentDensityLevel = 'critical';
  else if (currentDensity_A_per_mm2 > 6) currentDensityLevel = 'high';
  else if (currentDensity_A_per_mm2 >= 4) currentDensityLevel = 'normal';

  // 6. Copper loss (DC + AC)
  const racOverRdc =
    resolvedWinding.type === 'flat'
      ? dowellFr(
          Math.max(0, resolvedWinding.flatThickness_mm) * 1e-3,
          delta_m,
          layers,
        )
      : roundWireFr(
          Math.max(0, resolvedWinding.litzStrandDiameter_mm) * 1e-3,
          delta_m,
        );

  let copperDc_W = 0;
  let copperAc_W = 0;
  let copperWarnings: string[] = [];

  if (operating.currentMode === 'dc_ripple') {
    const stress: InductorStress = {
      phaseCount: 1,
      inductance_uH: targetL_uH,
      fsw_kHz,
      iAvg_A: effectiveIDc_A,
      iRms_A: effectiveIRms_A,
      iPeak_A: effectiveIPeak_A,
      iValley_A: effectiveIDc_A - effectiveDeltaI_A / 2,
      deltaI_A: effectiveDeltaI_A,
      totalDeltaI_A: effectiveDeltaI_A,
      rippleCancelPct: 0,
      rippleCancelVsInPhasePct: 0,
    };
    const cuRes = calcWindingCopperLoss(resolvedWinding, stress, temp_C);
    copperDc_W = cuRes.copperDc_W;
    copperAc_W = cuRes.copperAc_W;
    copperWarnings = cuRes.warnings;
  } else if (operating.currentMode === 'ac_ripple') {
    // 工频基波按 DCR_hot，高频开关纹波按三角波谐波逐次乘以 Fr(n·fsw)
    copperDc_W = effectiveIRms_A * effectiveIRms_A * dcrHot_Ohm;
    const hfStress: InductorStress = {
      phaseCount: 1,
      inductance_uH: targetL_uH,
      fsw_kHz,
      iAvg_A: 0,
      iRms_A: effectiveDeltaI_A / Math.sqrt(12),
      iPeak_A: effectiveDeltaI_A / 2,
      iValley_A: -effectiveDeltaI_A / 2,
      deltaI_A: effectiveDeltaI_A,
      totalDeltaI_A: effectiveDeltaI_A,
      rippleCancelPct: 0,
      rippleCancelVsInPhasePct: 0,
    };
    const hfRes = calcWindingCopperLoss(resolvedWinding, hfStress, temp_C);
    copperAc_W = hfRes.copperAc_W;
    copperWarnings = hfRes.warnings;
  } else {
    // hf_ac: full RMS current at switching frequency
    const totalHf_W = effectiveIRms_A * effectiveIRms_A * dcrHot_Ohm * racOverRdc;
    copperDc_W = effectiveIRms_A * effectiveIRms_A * dcrHot_Ohm;
    copperAc_W = Math.max(0, totalHf_W - copperDc_W);
    if (
      resolvedWinding.type === 'litz' &&
      Number.isFinite(delta_m) &&
      resolvedWinding.litzStrandDiameter_mm * 1e-3 > 2 * delta_m
    ) {
      copperWarnings.push(
        `利兹线单股直径 ${resolvedWinding.litzStrandDiameter_mm.toFixed(3)}mm 超过 2 倍趋肤深度 ${(2 * delta_m * 1e3).toFixed(3)}mm，利兹效果失效，建议减小股径`,
      );
    }
  }
  const copperTotal_W = copperDc_W + copperAc_W;

  // 7. Magnetic circuit, air gap & core loss
  const ae_m2 = mm2ToM2(Math.max(1e-3, core.ae_mm2));
  const le_m = Math.max(1e-4, core.le_mm) * 1e-3;
  const muI = material?.mu_i ?? 2400;

  const catalogAl = catalogCore?.al_nH_per_N2?.[core.materialId];
  const ungappedAl_nH =
    typeof catalogAl === 'number' && catalogAl > 0
      ? catalogAl
      : ((MU0 * muI * ae_m2) / le_m) * 1e9;
  const ungappedL_uH = (ungappedAl_nH * turns * turns) / 1000;
  const needsMoreTurnsForL = targetL_uH > ungappedL_uH * 1.001 && targetL_uH > 0;

  const gapRes = solveAirGapWithFringing(
    targetL_H,
    turns,
    ae_m2,
    le_m,
    muI,
    coreWindowWidth_mm * 1e-3,
  );
  const idealGap_mm = gapRes.idealGap_m * 1e3;
  const requiredGap_mm = gapRes.gap_m * 1e3;
  const fringingFactor = gapRes.fringingFactor;

  const gappedAl_nH = turns > 0 ? (targetL_uH * 1000) / (turns * turns) : 0;
  const effectiveMu =
    ae_m2 > 0 ? (gappedAl_nH * 1e-9 * le_m) / (MU0 * ae_m2) : 0;

  const coreStress: InductorStress = {
    phaseCount: 1,
    inductance_uH: targetL_uH,
    fsw_kHz,
    iAvg_A: effectiveIDc_A,
    iRms_A: effectiveIRms_A,
    iPeak_A: effectiveIPeak_A,
    iValley_A:
      operating.currentMode === 'dc_ripple'
        ? effectiveIDc_A - effectiveDeltaI_A / 2
        : -effectiveIPeak_A,
    deltaI_A: effectiveDeltaI_A,
    totalDeltaI_A: effectiveDeltaI_A,
    rippleCancelPct: 0,
    rippleCancelVsInPhasePct: 0,
  };

  let bac_mT = ((targetL_H * effectiveDeltaI_A) / (2 * turns * ae_m2)) * 1e3;
  let bpk_mT = ((targetL_H * effectiveIPeak_A) / (turns * ae_m2)) * 1e3;
  let bsat_mT = material ? interpByTemp(material.bs_mT, temp_C) : 390;
  let saturationRatio = bsat_mT > 0 ? bpk_mT / bsat_mT : 0;
  let coreLoss_W = 0;
  let coreWarnings: string[] = [];

  if (material) {
    const coreRes = calcMaterialCoreLoss(
      coreStress,
      { ...core, turns },
      material,
      temp_C,
    );
    bac_mT = coreRes.bac_mT;
    bpk_mT = coreRes.bpk_mT;
    bsat_mT = coreRes.bsat_mT;
    saturationRatio = coreRes.saturationRatio;
    coreLoss_W = coreRes.core_W;
    coreWarnings = coreRes.warnings;
  }

  // Over-current protection (OCP) peak flux density B_max & saturation margin
  const effectiveIOcp_A =
    operating.iOcp_A !== undefined && Number.isFinite(operating.iOcp_A)
      ? Math.max(0, operating.iOcp_A)
      : Number((effectiveIPeak_A * 1.3).toFixed(2));
  const bMaxOcp_mT = ((targetL_H * effectiveIOcp_A) / (turns * ae_m2)) * 1e3;
  const ocpSaturationRatio = bsat_mT > 0 ? bMaxOcp_mT / bsat_mT : 0;
  const ocpMargin_mT = bsat_mT - bMaxOcp_mT;

  // 8. Total loss & thermal estimate
  const totalLoss_W = copperTotal_W + coreLoss_W;
  const estimatedRth_CPerW = estimateInductorRth_CPerW(core.ve_mm3);
  const rthUsed = Math.max(0.1, input.rth_CPerW);
  const tempRise_C = totalLoss_W * rthUsed;
  const estimatedHotSpot_C = operating.tAmb_C + tempRise_C;

  // 9. Consolidate warnings
  const warnings: DesignWarning[] = [];
  if (!widthFits) {
    warnings.push({
      severity: 'error',
      text: `幅宽绕不下：单层 ${turnsPerFullLayer} 匝占宽 ${usedWidth_mm.toFixed(2)}mm > 可用幅宽 ${usableWindowWidth_mm.toFixed(2)}mm（单层最多可绕 ${maxTurnsPerLayer} 匝${Number.isFinite(minRequiredLayers) ? `，至少需 ${minRequiredLayers} 层` : ''}）`,
    });
  }
  if (!heightFits) {
    warnings.push({
      severity: 'error',
      text: `高度绕不下：${layers} 层总高 ${usedHeight_mm.toFixed(2)}mm > 可用窗口高度 ${usableWindowHeight_mm.toFixed(2)}mm（最多容纳 ${maxLayersFit} 层）`,
    });
  }
  if (fits && fitStatus === 'tight') {
    warnings.push({
      severity: 'warn',
      text: `窗口偏紧：幅宽占用 ${widthUtilPct.toFixed(0)}%、高度占用 ${heightUtilPct.toFixed(0)}%、裸铜填充系数 Ku = ${(copperFillFactor_Ku * 100).toFixed(1)}%，实际工艺绕制可能偏紧`,
    });
  }
  if (needsMoreTurnsForL) {
    warnings.push({
      severity: 'error',
      text: `电感量不足：当前 ${turns} 匝未开气隙最大电感仅 ${ungappedL_uH.toFixed(2)}µH < 目标 ${targetL_uH.toFixed(2)}µH，需增加匝数或换更大磁芯`,
    });
  }
  if (currentDensityLevel === 'critical') {
    warnings.push({
      severity: 'warn',
      text: `线圈电流密度偏高：J = ${currentDensity_A_per_mm2.toFixed(2)} A/mm²（> 8 A/mm²），建议增大导线截面积、增加并绕或采用强制风冷`,
    });
  } else if (currentDensityLevel === 'high') {
    warnings.push({
      severity: 'info',
      text: `线圈电流密度较高：J = ${currentDensity_A_per_mm2.toFixed(2)} A/mm²（6–8 A/mm²），建议配合风冷散热`,
    });
  }
  if (winding.type === 'flat' && flatOrientation === 'edgewise') {
    warnings.push({
      severity: 'info',
      text: '铜扁线当前为立绕模式，高频 Rac/Rdc 仍按扁线厚度 Dowell 模型近似估算',
    });
  }
  for (const w of coreWarnings) {
    warnings.push({
      severity: w.includes('饱和') && !w.includes('接近') ? 'error' : 'warn',
      text: w,
    });
  }
  if (effectiveIOcp_A > 0) {
    if (ocpSaturationRatio >= 1) {
      warnings.push({
        severity: 'error',
        text: `过流保护饱和：I_ocp ${effectiveIOcp_A.toFixed(1)}A 时 B_max = ${bMaxOcp_mT.toFixed(1)}mT ≥ B_sat ${bsat_mT.toFixed(0)}mT（${temp_C.toFixed(0)}°C），过流保护触发前磁芯将饱和`,
      });
    } else if (ocpSaturationRatio >= 0.85) {
      warnings.push({
        severity: 'warn',
        text: `过流保护裕量偏紧：I_ocp ${effectiveIOcp_A.toFixed(1)}A 时 B_max = ${bMaxOcp_mT.toFixed(1)}mT 已达 B_sat 的 ${(ocpSaturationRatio * 100).toFixed(0)}%（余量 ${ocpMargin_mT.toFixed(1)}mT）`,
      });
    }
  }
  for (const w of copperWarnings) {
    warnings.push({ severity: 'warn', text: w });
  }
  if (requiredGap_mm > 0 && core.ae_mm2 > 0 && requiredGap_mm > 0.4 * Math.sqrt(core.ae_mm2)) {
    warnings.push({
      severity: 'warn',
      text: `气隙偏大（${requiredGap_mm.toFixed(2)}mm，Fringing F_f = ${fringingFactor.toFixed(2)}），气隙边缘磁通可能引起邻近绕组额外涡流损耗，建议采用分布式气隙或适当避让气隙区`,
    });
  }

  return {
    catalogCore,
    autoCoreGeometry,
    effectiveCenterLegShape,
    effectiveCenterLegA_mm,
    effectiveCenterLegB_mm,
    coreWindowWidth_mm,
    coreWindowHeight_mm,
    coreWindowArea_mm2,
    usableWindowWidth_mm,
    usableWindowHeight_mm,
    geometryIsEstimated,
    geometryNote: autoCoreGeometry.note,

    singleConductorBareArea_mm2,
    totalConductorBareArea_mm2,
    singleStrandOuterWidth_mm,
    singleStrandOuterHeight_mm,
    litzEstimatedOd_mm,
    turnPitchWidth_mm,
    layerThickness_mm,

    turns,
    layers,
    parallel,
    turnsPerFullLayer,
    layerDetails,
    maxTurnsPerLayer,
    maxLayersFit,
    maxTotalTurnsFit,
    minRequiredLayers,
    usedWidth_mm,
    usedHeight_mm,
    widthUtilPct,
    heightUtilPct,
    widthFits,
    heightFits,
    fits,
    fitStatus,
    bareCopperWindowArea_mm2,
    copperFillFactor_Ku,

    avgMlt_mm,
    windingLengthNoLeads_m,
    totalLength_m,
    conductorWeight_g,
    coreWeight_g,
    totalWeight_g,

    dcr25_mOhm,
    dcrHot_mOhm,
    skinDepth_mm,
    racOverRdc,
    effectiveIRms_A,
    effectiveIPeak_A,
    effectiveIDc_A,
    effectiveDeltaI_A,
    currentDensity_A_per_mm2,
    currentDensityLevel,

    ungappedAl_nH,
    ungappedL_uH,
    needsMoreTurnsForL,
    idealGap_mm,
    fringingFactor,
    requiredGap_mm,
    effectiveMu,
    gappedAl_nH,
    bac_mT,
    bpk_mT,
    bsat_mT,
    saturationRatio,
    effectiveIOcp_A,
    bMaxOcp_mT,
    ocpSaturationRatio,
    ocpMargin_mT,

    copperDc_W,
    copperAc_W,
    copperTotal_W,
    coreLoss_W,
    totalLoss_W,
    estimatedRth_CPerW,
    tempRise_C,
    estimatedHotSpot_C,

    resolvedWinding,
    warnings,
  };
}

export function buildInductorParamsFromDesign(
  input: InductorDesignInput,
  result: InductorDesignResult,
  meta: { presetId?: string; name?: string },
): InductorParams {
  const mat = findMaterial(input.core.materialId);
  const alpha = mat?.steinmetz_alpha ?? 1.4;
  const beta = mat?.steinmetz_beta ?? 2.6;
  const pcv100 = mat ? interpByTemp(mat.pcv_kW_per_m3, 100) : 300;
  const kAnchor = pcv100 / (Math.pow(100, alpha) * Math.pow(200, beta));

  return {
    presetId: meta.presetId ?? 'custom',
    name: meta.name ?? '自定义电感',
    inductance_uH: Number(input.targetInductance_uH.toFixed(3)),
    airGap_mm: Number(result.requiredGap_mm.toFixed(3)),
    dcr25_mOhm: Number(result.dcr25_mOhm.toFixed(3)),
    copperLossMode: 'winding',
    winding: { ...result.resolvedWinding },
    coreLossMode: 'material',
    coreLossManual_W: Number(result.coreLoss_W.toFixed(3)),
    steinmetz: {
      k: Number((kAnchor * 1e6).toFixed(3)),
      alpha,
      beta,
      ve_cm3: Number((input.core.ve_mm3 / 1000).toFixed(3)),
      ae_mm2: input.core.ae_mm2,
      turns: result.turns,
    },
    core: { ...input.core, turns: result.turns },
    rth_CPerW: input.rth_CPerW,
    bobbin: { ...input.bobbin },
    designOperating: { ...input.operating },
  };
}

export function extractDesignInputFromInductorParams(
  params: InductorParams,
  fallbackCore: CoreSpec,
  fallbackWinding: WindingSpec,
): InductorDesignInput {
  const core: CoreSpec = params.core
    ? { ...params.core }
    : { ...fallbackCore, turns: params.steinmetz?.turns ?? fallbackCore.turns };
  const winding: WindingSpec = params.winding
    ? {
        ...fallbackWinding,
        ...params.winding,
      }
    : { ...fallbackWinding };
  const bobbin: BobbinGeometrySpec = params.bobbin
    ? { ...DEFAULT_BOBBIN_GEOMETRY, ...params.bobbin }
    : { ...DEFAULT_BOBBIN_GEOMETRY };
  const operating: InductorDesignOperatingSpec = params.designOperating
    ? {
        ...DEFAULT_OPERATING_SPEC,
        ...params.designOperating,
        iOcp_A:
          params.designOperating.iOcp_A ??
          Number((Math.max(1, params.designOperating.iPeak_A) * 1.3).toFixed(1)),
      }
    : { ...DEFAULT_OPERATING_SPEC };

  return {
    targetInductance_uH:
      params.inductance_uH && params.inductance_uH > 0
        ? params.inductance_uH
        : 10,
    core,
    winding,
    bobbin,
    operating,
    rth_CPerW: params.rth_CPerW > 0 ? params.rth_CPerW : 15,
  };
}

export function autoDescribeInductorDesign(
  input: InductorDesignInput,
  result: InductorDesignResult,
): { label: string; subtitle: string } {
  const coreName = result.catalogCore
    ? result.catalogCore.type
    : `自定义磁芯(${input.core.ae_mm2}mm²)`;
  const wireShort =
    input.winding.type === 'flat'
      ? `扁线 ${input.winding.flatWidth_mm}×${input.winding.flatThickness_mm}mm${
          input.winding.flatOrientation === 'edgewise' ? '(立绕)' : ''
        }`
      : `利兹线 ${input.winding.litzStrandDiameter_mm}×${input.winding.litzStrandCount}`;
  const parStr = input.winding.parallel > 1 ? `×${input.winding.parallel}并` : '';
  const lStr =
    input.targetInductance_uH >= 1000
      ? `${(input.targetInductance_uH / 1000).toFixed(2)}mH`
      : `${input.targetInductance_uH}µH`;

  return {
    label: `${lStr} · ${coreName} · ${input.core.materialId} · ${wireShort}${parStr}`,
    subtitle: `${result.turns}匝/${result.layers}层 · 气隙 ${result.requiredGap_mm.toFixed(2)}mm · DCR ${result.dcr25_mOhm.toFixed(2)}mΩ · 长 ${result.totalLength_m.toFixed(2)}m`,
  };
}

export interface DcBiasPoint {
  iDc_A: number;
  inductance_uH: number;
  retentionPct: number;
  b_mT: number;
  muDiffCore: number;
}

export interface DcBiasOperatingSample {
  i_A: number;
  l_uH: number;
  retentionPct: number;
  b_mT: number;
}

export interface DcBiasCurveOptions {
  xMin_A?: number;
  xMax_A?: number;
  sampleCount?: number;
  /** Ferrite B-H knee sharpness exponent (typ. 2.5–3.5 for MnZn power ferrite). Defaults to 3.0. */
  kneeSharpness?: number;
}

export interface DcBiasCurveResult {
  l0_uH: number;
  lAir_uH: number;
  bsatOp_mT: number;
  bsat25_mT: number;
  operatingTemp_C: number;
  hasTemp25Ref: boolean;
  /** DC current where incremental inductance drops to 80% of L0 (-20%). */
  iSat20_A: number | null;
  /** DC current where incremental inductance drops to 70% of L0 (-30%). */
  iSat30_A: number | null;
  /** 25°C reference DC current where L drops to 70% of L0 (-30%). */
  iSat30At25_A: number | null;
  atIDc: DcBiasOperatingSample;
  atIPeak: DcBiasOperatingSample;
  atIOcp: DcBiasOperatingSample;
  xMin_A: number;
  xMax_A: number;
  suggestedXMax_A: number;
  suggestedYMax_uH: number;
  pointsOp: DcBiasPoint[];
  points25: DcBiasPoint[];
}

function niceAxisCeiling(val: number): number {
  if (!Number.isFinite(val) || val <= 0) return 10;
  const exp = Math.floor(Math.log10(val));
  const base = Math.pow(10, exp);
  const norm = val / base;
  let step: number;
  if (norm <= 1.2) step = 1.2;
  else if (norm <= 1.5) step = 1.5;
  else if (norm <= 2) step = 2;
  else if (norm <= 2.5) step = 2.5;
  else if (norm <= 3) step = 3;
  else if (norm <= 4) step = 4;
  else if (norm <= 5) step = 5;
  else if (norm <= 6) step = 6;
  else if (norm <= 8) step = 8;
  else step = 10;
  return Number((step * base).toPrecision(4));
}

/**
 * Computes the incremental inductance DC bias characteristic L(I_dc) for a gapped or ungapped
 * ferrite inductor using a smooth algebraic MnZn saturation B(H) model:
 *   B(H_c) = μ0·H_c + B_sat(T) · x / (1 + x^p)^(1/p),  x = μ0·(μ_i - 1)·H_c / B_sat(T)
 *   μ_diff,core(H_c) = 1 + (μ_i - 1) / (1 + x^p)^(1 + 1/p)
 *   N·I = H_c·l_e + (B(H_c)/μ0)·l_g,eff
 *   L_inc(I) = μ0·N²·A_e / (l_e / μ_diff,core(H_c) + l_g,eff)
 */
export function calculateInductorDcBiasCurve(
  input: InductorDesignInput,
  result: InductorDesignResult,
  options: DcBiasCurveOptions = {},
): DcBiasCurveResult {
  const material = findMaterial(input.core.materialId);
  const turns = Math.max(1, result.turns);
  const ae_m2 = mm2ToM2(Math.max(1e-3, input.core.ae_mm2));
  const le_m = Math.max(1e-4, input.core.le_mm) * 1e-3;
  const p = Math.max(1.2, options.kneeSharpness ?? 3.0);

  const rawMuI = material?.mu_i ?? 2400;
  const muFromAl =
    result.ungappedAl_nH > 0
      ? (result.ungappedAl_nH * 1e-9 * le_m) / (MU0 * ae_m2)
      : rawMuI;
  const muI = Math.max(2, Number.isFinite(muFromAl) && muFromAl > 1 ? muFromAl : rawMuI);

  const targetL_uH = Math.max(0, input.targetInductance_uH);
  const l0_uH =
    targetL_uH > 0 && !result.needsMoreTurnsForL
      ? targetL_uH
      : Math.max(0, result.ungappedL_uH);
  const l0_H = uHToH(l0_uH);

  const rCore0 = le_m / (MU0 * muI * ae_m2);
  const rTotal0 = l0_H > 0 ? (turns * turns) / l0_H : rCore0;
  const rGap = Math.max(0, rTotal0 - rCore0);
  const lgEff_m = rGap * MU0 * ae_m2;
  const lAir_uH = ((MU0 * turns * turns * ae_m2) / (le_m + lgEff_m)) * 1e6;

  const operatingTemp_C = input.operating.operatingTemp_C;
  const bsatOp_mT = Math.max(10, result.bsat_mT);
  const bsat25_mT = Math.max(
    10,
    material ? interpByTemp(material.bs_mT, 25) : bsatOp_mT,
  );
  const hasTemp25Ref = Math.abs(bsat25_mT - bsatOp_mT) >= 5;

  const evalAtCurrent = (i_A: number, bsat_mT: number): DcBiasPoint => {
    const iClamped = Math.max(0, i_A);
    const bsat_T = bsat_mT * 1e-3;
    const denomBase = le_m / muI + lgEff_m;
    const lZero_uH = denomBase > 0 ? ((MU0 * turns * turns * ae_m2) / denomBase) * 1e6 : 0;

    if (iClamped <= 1e-12 || lZero_uH <= 0) {
      return {
        iDc_A: iClamped,
        inductance_uH: lZero_uH,
        retentionPct: 100,
        b_mT: 0,
        muDiffCore: muI,
      };
    }

    const mmfTarget = turns * iClamped;
    const bOfH = (hc: number): number => {
      const x = (MU0 * (muI - 1) * hc) / bsat_T;
      const xp = Math.pow(x, p);
      return MU0 * hc + (bsat_T * x) / Math.pow(1 + xp, 1 / p);
    };
    const mmfOfH = (hc: number): number =>
      hc * le_m + (bOfH(hc) / MU0) * lgEff_m;

    // Proven upper bracket: since B(H) >= μ0*H, mmfOfH(H_hi) >= mmfTarget
    let lo = 0;
    let hi = mmfTarget / (le_m + lgEff_m);
    for (let iter = 0; iter < 52; iter++) {
      const mid = 0.5 * (lo + hi);
      if (mmfOfH(mid) < mmfTarget) lo = mid;
      else hi = mid;
    }
    const hc = 0.5 * (lo + hi);
    const x = (MU0 * (muI - 1) * hc) / bsat_T;
    const xp = Math.pow(x, p);
    const b_T = MU0 * hc + (bsat_T * x) / Math.pow(1 + xp, 1 / p);
    const muDiffCore = 1 + (muI - 1) / Math.pow(1 + xp, 1 + 1 / p);
    const l_uH =
      ((MU0 * turns * turns * ae_m2) / (le_m / muDiffCore + lgEff_m)) * 1e6;
    const retentionPct = lZero_uH > 0 ? (l_uH / lZero_uH) * 100 : 0;

    return {
      iDc_A: iClamped,
      inductance_uH: l_uH,
      retentionPct,
      b_mT: b_T * 1e3,
      muDiffCore,
    };
  };

  const solveISat = (fraction: number, bsat_mT: number): number | null => {
    if (l0_uH <= 0 || fraction <= 0 || fraction >= 1) return null;
    const targetDenom = (le_m / muI + lgEff_m) / fraction;
    const reqCoreTerm = targetDenom - lgEff_m;
    if (reqCoreTerm <= 0) return null;
    const muDiffTarget = le_m / reqCoreTerm;
    if (muDiffTarget <= 1 + 1e-9 || muDiffTarget >= muI) return null;
    const ratio = (muI - 1) / (muDiffTarget - 1);
    const xp = Math.pow(ratio, p / (p + 1)) - 1;
    if (xp <= 0) return null;
    const x = Math.pow(xp, 1 / p);
    const bsat_T = bsat_mT * 1e-3;
    const hc = (x * bsat_T) / (MU0 * (muI - 1));
    const b_T = MU0 * hc + (bsat_T * x) / Math.pow(1 + xp, 1 / p);
    return (hc * le_m + (b_T / MU0) * lgEff_m) / turns;
  };

  const iSat20_A = solveISat(0.8, bsatOp_mT);
  const iSat30_A = solveISat(0.7, bsatOp_mT);
  const iSat30At25_A = hasTemp25Ref ? solveISat(0.7, bsat25_mT) : null;

  const sampleOp = (i_A: number): DcBiasOperatingSample => {
    const pt = evalAtCurrent(i_A, bsatOp_mT);
    return {
      i_A: pt.iDc_A,
      l_uH: pt.inductance_uH,
      retentionPct: pt.retentionPct,
      b_mT: pt.b_mT,
    };
  };

  const atIDc = sampleOp(result.effectiveIDc_A);
  const atIPeak = sampleOp(result.effectiveIPeak_A);
  const atIOcp = sampleOp(result.effectiveIOcp_A);

  const refMaxI = Math.max(
    (iSat30At25_A ?? iSat30_A ?? 10) * 1.4,
    (iSat30_A ?? 10) * 1.5,
    result.effectiveIOcp_A * 1.25,
    result.effectiveIPeak_A * 1.4,
    result.effectiveIDc_A * 1.6,
    1,
  );
  const suggestedXMax_A = niceAxisCeiling(refMaxI);
  const suggestedYMax_uH = niceAxisCeiling(Math.max(0.1, l0_uH * 1.15));

  const xMin_A = Math.max(
    0,
    options.xMin_A !== undefined && Number.isFinite(options.xMin_A)
      ? options.xMin_A
      : 0,
  );
  const rawXMax =
    options.xMax_A !== undefined && Number.isFinite(options.xMax_A)
      ? options.xMax_A
      : suggestedXMax_A;
  const xMax_A = rawXMax > xMin_A ? rawXMax : xMin_A + Math.max(1, suggestedXMax_A);

  const sampleCount = Math.max(40, Math.min(300, Math.round(options.sampleCount ?? 120)));

  // Build non-uniform dense sampling around the saturation knee + uniform grid for crisp curves
  const xGridSet = new Set<number>();
  for (let k = 0; k <= sampleCount; k++) {
    xGridSet.add(xMin_A + ((xMax_A - xMin_A) * k) / sampleCount);
  }
  const keyCurrents = [
    result.effectiveIDc_A,
    result.effectiveIPeak_A,
    result.effectiveIOcp_A,
    iSat20_A,
    iSat30_A,
    iSat30At25_A,
  ];
  for (const kc of keyCurrents) {
    if (kc !== null && Number.isFinite(kc) && kc >= xMin_A && kc <= xMax_A) {
      xGridSet.add(kc);
    }
  }
  const sortedI = Array.from(xGridSet).sort((a, b) => a - b);

  const pointsOp = sortedI.map((i) => evalAtCurrent(i, bsatOp_mT));
  const points25 = hasTemp25Ref
    ? sortedI.map((i) => evalAtCurrent(i, bsat25_mT))
    : [];

  return {
    l0_uH,
    lAir_uH,
    bsatOp_mT,
    bsat25_mT,
    operatingTemp_C,
    hasTemp25Ref,
    iSat20_A,
    iSat30_A,
    iSat30At25_A,
    atIDc,
    atIPeak,
    atIOcp,
    xMin_A,
    xMax_A,
    suggestedXMax_A,
    suggestedYMax_uH,
    pointsOp,
    points25,
  };
}

