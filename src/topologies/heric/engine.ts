import { findMaterial } from '../../data/magneticsData';
import { interpByTemp, roundWireFr, skinDepth_m } from '../../engine/magnetics';

export type HericInductorLossMode = 'catalog' | 'manual';

export interface HericParams extends Record<string, number | string> {
  // System operating conditions
  vDc_V: number;
  vGridRms_V: number;
  fGrid_Hz: number;
  pOut_W: number;
  powerFactor: number;
  fSw_kHz: number;
  tDead_ns: number;
  tAmb_C: number;

  // Main H-Bridge Q1-Q4 (high-frequency PWM)
  mainMosfetPresetId: string;
  vdsMaxMain_V: number;
  rdsOnMain_mOhm: number;
  alphaMain_pctPerC: number;
  trMain_ns: number;
  tfMain_ns: number;
  cossMain_pF: number;
  qgMain_nC: number;
  vgsMain_V: number;
  vsdMain_V: number;
  rthMain_CPerW: number;
  nParallelMain: number;

  // AC Bypass Q5-Q6 (line-frequency / freewheeling)
  bypassMosfetPresetId: string;
  vdsMaxBypass_V: number;
  rdsOnBypass_mOhm: number;
  alphaBypass_pctPerC: number;
  cossBypass_pF: number;
  qgBypass_nC: number;
  vgsBypass_V: number;
  vsdBypass_V: number;
  rthBypass_CPerW: number;
  nParallelBypass: number;

  // Symmetric output filter inductors Lf1 / Lf2 (per inductor)
  lfSingle_uH: number;
  lfLossMode: HericInductorLossMode;
  lfCoreCatalogId: string;
  lfMaterialId: string;
  lfAe_mm2: number;
  lfLe_mm: number;
  lfVe_mm3: number;
  lfTurns: number;
  lfDcr25_mOhm: number;
  lfWireDia_mm: number;
  lfCoreLossManual_W: number;
  lfRth_CPerW: number;

  // Output filter capacitor Cf
  cf_uF: number;
  cfEsr_mOhm: number;
}

export const DEFAULT_HERIC_PARAMS: HericParams = {
  vDc_V: 400,
  vGridRms_V: 220,
  fGrid_Hz: 50,
  pOut_W: 3000,
  powerFactor: 1.0,
  fSw_kHz: 20,
  tDead_ns: 300,
  tAmb_C: 45,

  // Default: Infineon IMZA65R027M1H (650V / 27mOhm CoolSiC)
  mainMosfetPresetId: 'imza65r027m1h',
  vdsMaxMain_V: 650,
  rdsOnMain_mOhm: 27,
  alphaMain_pctPerC: 0.35,
  trMain_ns: 14,
  tfMain_ns: 10,
  cossMain_pF: 185,
  qgMain_nC: 55,
  vgsMain_V: 18,
  vsdMain_V: 3.8,
  rthMain_CPerW: 10,
  nParallelMain: 1,

  // Default: Infineon IMZA65R027M1H (650V / 27mOhm CoolSiC)
  bypassMosfetPresetId: 'imza65r027m1h',
  vdsMaxBypass_V: 650,
  rdsOnBypass_mOhm: 27,
  alphaBypass_pctPerC: 0.35,
  cossBypass_pF: 185,
  qgBypass_nC: 55,
  vgsBypass_V: 18,
  vsdBypass_V: 3.8,
  rthBypass_CPerW: 10,
  nParallelBypass: 1,

  lfSingle_uH: 500,
  lfLossMode: 'catalog',
  lfCoreCatalogId: 'PQ1/PQ40/40',
  lfMaterialId: 'BP95',
  lfAe_mm2: 205.2,
  lfLe_mm: 104.9,
  lfVe_mm3: 21525.48,
  lfTurns: 36,
  lfDcr25_mOhm: 22,
  lfWireDia_mm: 0.4,
  lfCoreLossManual_W: 2.5,
  lfRth_CPerW: 8,

  cf_uF: 4.7,
  cfEsr_mOhm: 15,
};

export interface HericScenarioDef {
  id: string;
  label: string;
  description: string;
  patch: Partial<HericParams>;
}

export const HERIC_SCENARIOS: HericScenarioDef[] = [
  {
    id: '3kw-400-220',
    label: 'HERIC 3kW · 400V→220V 逆变',
    description: '标准 3kW 单相无变压器光伏逆变工况 (DC→AC) · 20kHz · 650V CoolSiC',
    patch: {
      vDc_V: 400,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pOut_W: 3000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lfSingle_uH: 500,
    },
  },
  {
    id: 'rect-3kw-220-400',
    label: 'HERIC -3kW · 220V→400V 整流充电',
    description: '双向 AC→DC 单位功率因数整流充电工况 · Q5/Q6 旁路储能 + Q1~Q4 同步整流',
    patch: {
      vDc_V: 400,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pOut_W: -3000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lfSingle_uH: 500,
    },
  },
  {
    id: '5kw-400-230',
    label: 'HERIC 5kW · 400V→230V 逆变',
    description: '5kW 户用并网逆变 · 主桥与旁路双管并联降导阻 · 24kHz',
    patch: {
      vDc_V: 400,
      vGridRms_V: 230,
      fGrid_Hz: 50,
      pOut_W: 5000,
      powerFactor: 0.98,
      fSw_kHz: 24,
      lfSingle_uH: 400,
      nParallelMain: 2,
      nParallelBypass: 2,
    },
  },
  {
    id: '1500w-380-110',
    label: 'HERIC 1.5kW · 380V→110V/60Hz',
    description: '北美 110V/60Hz 低调制度单相逆变 · 30kHz · 展示交流旁路续流占比',
    patch: {
      vDc_V: 380,
      vGridRms_V: 110,
      fGrid_Hz: 60,
      pOut_W: 1500,
      powerFactor: 1.0,
      fSw_kHz: 30,
      lfSingle_uH: 330,
    },
  },
];

export interface HericLosses {
  mainCond_W: number;
  mainSwOn_W: number;
  mainSwOff_W: number;
  mainCoss_W: number;
  mainGate_W: number;
  mainTotal_W: number;

  bypassCond_W: number;
  bypassDeadtime_W: number;
  bypassGate_W: number;
  bypassTotal_W: number;

  lfCopperDc_W: number;
  lfCopperAc_W: number;
  lfCore_W: number;
  lfTotal_W: number;

  cfEsr_W: number;
  totalLoss_W: number;
}

export interface HericThermal {
  tjMain_C: number;
  tjBypass_C: number;
  tInductor_C: number;
  rdsOnMainHot_mOhm: number;
  rdsOnBypassHot_mOhm: number;
  dcrHot_mOhm: number;
}

export interface HericMagneticsMetrics {
  lTotal_uH: number;
  deltaILMax_A: number;
  deltaILPeakAngle_A: number;
  iLRms_A: number;
  iLPeak_A: number;
  bacMax_mT: number;
  bpk_mT: number;
  bsat_mT: number;
  saturationRatio: number;
  racOverRdc: number;
}

export interface HericLineSlice {
  theta_deg: number;
  time_ms: number;
  vGrid_V: number;
  duty: number;
  iLFund_A: number;
  deltaIL_A: number;
  iLUpper_A: number;
  iLLower_A: number;
  vCm_V: number;
}

export interface HericWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface HericResult {
  valid: boolean;
  validationError?: string;
  warnings: HericWarning[];
  direction: 'inverter' | 'rectifier' | 'idle';
  modulationIndex: number;
  vGridPeak_V: number;
  iGridRms_A: number;
  iGridPeak_A: number;
  iDcAvg_A: number;
  pOut_W: number; // signed: + DC->AC inverter, - AC->DC rectifier
  pOutAbs_W: number;
  pIn_W: number;
  efficiency_pct: number;
  vCm_V: number;
  activeDutyAvg: number;
  bypassDutyAvg: number;
  losses: HericLosses;
  thermal: HericThermal;
  magnetics: HericMagneticsMetrics;
  lineSlices: HericLineSlice[];
}

export interface HericSwitchingWaveforms {
  theta_deg: number;
  duty: number;
  iLAvg_A: number;
  deltaIL_A: number;
  period_us: number;
  time_us: number[];
  vgsMain_V: number[];
  vgsBypass_V: number[];
  iL_A: number[];
  iMain_A: number[];
  iBypass_A: number[];
}

function emptyResult(validationError: string): HericResult {
  return {
    valid: false,
    validationError,
    warnings: [{ severity: 'error', message: validationError }],
    direction: 'idle',
    modulationIndex: 0,
    vGridPeak_V: 0,
    iGridRms_A: 0,
    iGridPeak_A: 0,
    iDcAvg_A: 0,
    pOut_W: 0,
    pOutAbs_W: 0,
    pIn_W: 0,
    efficiency_pct: 0,
    vCm_V: 0,
    activeDutyAvg: 0,
    bypassDutyAvg: 0,
    losses: {
      mainCond_W: 0,
      mainSwOn_W: 0,
      mainSwOff_W: 0,
      mainCoss_W: 0,
      mainGate_W: 0,
      mainTotal_W: 0,
      bypassCond_W: 0,
      bypassDeadtime_W: 0,
      bypassGate_W: 0,
      bypassTotal_W: 0,
      lfCopperDc_W: 0,
      lfCopperAc_W: 0,
      lfCore_W: 0,
      lfTotal_W: 0,
      cfEsr_W: 0,
      totalLoss_W: 0,
    },
    thermal: {
      tjMain_C: 45,
      tjBypass_C: 45,
      tInductor_C: 45,
      rdsOnMainHot_mOhm: 0,
      rdsOnBypassHot_mOhm: 0,
      dcrHot_mOhm: 0,
    },
    magnetics: {
      lTotal_uH: 0,
      deltaILMax_A: 0,
      deltaILPeakAngle_A: 0,
      iLRms_A: 0,
      iLPeak_A: 0,
      bacMax_mT: 0,
      bpk_mT: 0,
      bsat_mT: 0,
      saturationRatio: 0,
      racOverRdc: 1,
    },
    lineSlices: [],
  };
}

export function calculateHeric(params: HericParams, numSteps = 180): HericResult {
  const vDc = Number(params.vDc_V);
  const vGridRms = Number(params.vGridRms_V);
  const fGrid = Number(params.fGrid_Hz) || 50;
  const pOut = Number(params.pOut_W);
  const pf = Math.min(1, Math.max(0.1, Number(params.powerFactor) || 1));
  const fSw_kHz = Number(params.fSw_kHz);
  const fSw = fSw_kHz * 1e3;
  const tDead_s = Math.max(0, Number(params.tDead_ns)) * 1e-9;
  const tAmb = Number.isFinite(Number(params.tAmb_C)) ? Number(params.tAmb_C) : 45;
  const lfSingle_uH = Number(params.lfSingle_uH);
  const cf_F = Math.max(0, Number(params.cf_uF)) * 1e-6;
  const cfEsr_Ohm = Math.max(0, Number(params.cfEsr_mOhm)) * 1e-3;

  if (!(vDc > 0)) return emptyResult('直流母线电压 V_dc 必须大于 0 V。');
  if (!(vGridRms > 0)) return emptyResult('电网电压有效值 V_grid,rms 必须大于 0 V。');
  if (!(fSw_kHz > 0)) return emptyResult('开关频率 f_sw 必须大于 0 kHz。');
  if (!(lfSingle_uH > 0)) return emptyResult('单颗滤波电感 L_f1 必须大于 0 µH。');
  if (!Number.isFinite(pOut)) return emptyResult('传输功率 P_out 无效。');

  const isRectifier = pOut < -1e-3;
  const direction: 'inverter' | 'rectifier' | 'idle' =
    pOut > 1e-3 ? 'inverter' : isRectifier ? 'rectifier' : 'idle';
  const pOutAbs = Math.abs(pOut);
  const currentSign = isRectifier ? -1 : 1;

  const vGridPeak = Math.SQRT2 * vGridRms;
  const M = vGridPeak / vDc;
  const phi = Math.acos(pf);
  const iGridRms = pOutAbs / (vGridRms * pf);
  const iGridPeak = Math.SQRT2 * iGridRms;

  const lSingle_H = lfSingle_uH * 1e-6;
  const lTotal_H = 2 * lSingle_H;

  const nParMain = Math.max(1, Math.round(Number(params.nParallelMain) || 1));
  const nParBypass = Math.max(1, Math.round(Number(params.nParallelBypass) || 1));

  const trMain_s = Math.max(0, Number(params.trMain_ns)) * 1e-9;
  const tfMain_s = Math.max(0, Number(params.tfMain_ns)) * 1e-9;
  const cossMain_F = Math.max(0, Number(params.cossMain_pF)) * 1e-12 * nParMain;
  const qgMain_C = Math.max(0, Number(params.qgMain_nC)) * 1e-9 * nParMain;
  const vgsMain = Math.max(0, Number(params.vgsMain_V));
  const vsdMain = Math.max(0, Number(params.vsdMain_V));
  const rthMain = Math.max(0.5, Number(params.rthMain_CPerW) || 10);

  const cossBypass_F = Math.max(0, Number(params.cossBypass_pF)) * 1e-12 * nParBypass;
  const qgBypass_C = Math.max(0, Number(params.qgBypass_nC)) * 1e-9 * nParBypass;
  const vgsBypass = Math.max(0, Number(params.vgsBypass_V));
  const vsdBypass = Math.max(0, Number(params.vsdBypass_V));
  const rthBypass = Math.max(0.5, Number(params.rthBypass_CPerW) || 10);

  const lfTurns = Math.max(1, Math.round(Number(params.lfTurns) || 36));
  const lfAe_m2 = Math.max(1e-6, Number(params.lfAe_mm2) || 205.2) * 1e-6;
  const lfVe_m3 = Math.max(0, Number(params.lfVe_mm3) || 21525) * 1e-9;
  const lfDcr25_Ohm = Math.max(0, Number(params.lfDcr25_mOhm)) * 1e-3;
  const lfWireDia_m = Math.max(0.05, Number(params.lfWireDia_mm) || 0.4) * 1e-3;
  const lfRth = Math.max(0.5, Number(params.lfRth_CPerW) || 8);

  const mat = findMaterial(params.lfMaterialId);

  // Pre-integrate purely electrical quantities over half line cycle [0, pi]
  const N = Math.max(90, Math.round(numSteps));
  const dTheta = Math.PI / N;

  let sumDuty = 0;
  let sumDeltaISq = 0;
  let sumILRmsSq = 0;
  let sumMainCondFactor = 0; // d(theta) * i_L,rms^2
  let sumBypassCondFactor = 0; // (1 - d(theta) - d_dt) * i_L,rms^2
  let sumBypassDtIL = 0; // d_dt * |i_L(theta)|
  let sumBypassDtILRmsSq = 0; // d_dt * i_L,rms^2
  let sumIOn = 0;
  let sumIOff = 0;
  let deltaILMax = 0;
  let deltaILPeakAngle = 0;
  let iLPeak = 0;

  const dDtNominal = Math.min(0.25, 2 * tDead_s * fSw);
  const deltaIProfile: number[] = new Array(N);

  for (let k = 0; k < N; k++) {
    const theta = (k + 0.5) * dTheta;
    const sinT = Math.sin(theta);
    const d = Math.min(1, Math.max(0, M * sinT));
    const iFund = iGridPeak * Math.sin(theta - phi);
    const deltaI = (vDc * d * (1 - d)) / (lTotal_H * fSw);
    deltaIProfile[k] = deltaI;

    const iRmsSq = iFund * iFund + (deltaI * deltaI) / 12;
    const absIFund = Math.abs(iFund);
    const iOn = Math.max(0, absIFund - deltaI / 2);
    const iOff = absIFund + deltaI / 2;
    const iInstPk = absIFund + deltaI / 2;

    if (deltaI > deltaILMax) deltaILMax = deltaI;
    if (iInstPk > iLPeak) iLPeak = iInstPk;
    if (k === Math.floor(N / 2)) deltaILPeakAngle = deltaI;

    const dDt = Math.min(1 - d, dDtNominal);
    const dBypassSync = Math.max(0, 1 - d - dDt);

    sumDuty += d;
    sumDeltaISq += deltaI * deltaI;
    sumILRmsSq += iRmsSq;
    sumMainCondFactor += d * iRmsSq;
    sumBypassCondFactor += dBypassSync * iRmsSq;
    sumBypassDtIL += dDt * absIFund;
    sumBypassDtILRmsSq += dDt * iRmsSq;
    sumIOn += iOn;
    sumIOff += iOff;
  }

  const avgDuty = sumDuty / N;
  const avgDeltaISq = sumDeltaISq / N;
  const iLRms = Math.sqrt(sumILRmsSq / N);
  const avgMainCondFactor = sumMainCondFactor / N;
  const avgBypassCondFactor = sumBypassCondFactor / N;
  const avgBypassDtIL = sumBypassDtIL / N;
  const avgBypassDtILRmsSq = sumBypassDtILRmsSq / N;
  const avgIOn = sumIOn / N;
  const avgIOff = sumIOff / N;

  // Switching losses:
  // Inverter (DC->AC): Q1-Q4 perform hard PWM switching against V_dc/2 per switch; Q5-Q6 do synchronous freewheeling.
  // Rectifier (AC->DC): Q5-Q6 perform boost PWM switching against V_dc/2 per switch; Q1-Q4 do synchronous rectification.
  const vSwSingle = vDc / 2;
  const mainSwOn_W = isRectifier ? 0 : 2 * 0.5 * vSwSingle * avgIOn * trMain_s * fSw;
  const mainSwOff_W = isRectifier ? 0 : 2 * 0.5 * vSwSingle * avgIOff * tfMain_s * fSw;
  const mainCoss_W = isRectifier ? 0 : 2 * 0.5 * cossMain_F * vSwSingle * vSwSingle * fSw;
  const mainGate_W = 2 * qgMain_C * vgsMain * fSw;

  const bypassSw_W = isRectifier
    ? 2 * 0.5 * vSwSingle * (avgIOn * trMain_s + avgIOff * tfMain_s) * fSw +
      2 * 0.5 * cossBypass_F * vSwSingle * vSwSingle * fSw
    : 0;
  // AC bypass Q5/Q6 gate drive: one switch held ON at f_grid, complementary switch pulsed at f_sw
  const bypassGate_W = qgBypass_C * vgsBypass * (fGrid + fSw);

  // Filter capacitor Cf ESR loss (HF ripple + fundamental reactive current)
  const iCfFundRms = 2 * Math.PI * fGrid * cf_F * vGridRms;
  const iCfHfRmsSq = avgDeltaISq / 12;
  const cfEsr_W = (iCfFundRms * iCfFundRms + iCfHfRmsSq) * cfEsr_Ohm;

  // Iterative thermal-electrical coupling (4 iterations for convergence)
  let tjMain = tAmb + 20;
  let tjBypass = tAmb + 15;
  let tInd = tAmb + 20;

  let rdsOnMainHot_Ohm = 0;
  let rdsOnBypassHot_Ohm = 0;
  let dcrHot_Ohm = 0;
  let racOverRdc = 1;
  let mainCond_W = 0;
  let bypassCond_W = 0;
  let bypassDeadtime_W = 0;
  let lfCopperDc_W = 0;
  let lfCopperAc_W = 0;
  let lfCore_W = 0;

  for (let iter = 0; iter < 4; iter++) {
    const kMain = Math.max(
      0.5,
      1 + (Number(params.alphaMain_pctPerC) / 100) * (tjMain - 25),
    );
    rdsOnMainHot_Ohm = (Math.max(0, Number(params.rdsOnMain_mOhm)) * 1e-3 * kMain) / nParMain;

    const kBypass = Math.max(
      0.5,
      1 + (Number(params.alphaBypass_pctPerC) / 100) * (tjBypass - 25),
    );
    rdsOnBypassHot_Ohm =
      (Math.max(0, Number(params.rdsOnBypass_mOhm)) * 1e-3 * kBypass) / nParBypass;

    const kCu = Math.max(0.5, 1 + 0.00393 * (tInd - 25));
    dcrHot_Ohm = lfDcr25_Ohm * kCu;
    const rhoHot = 1.724e-8 * kCu;
    const deltaSkin = skinDepth_m(rhoHot, fSw);
    racOverRdc = roundWireFr(lfWireDia_m, deltaSkin);

    // 2 series MOSFETs in active state (+ deadtime body diode in rectifier sync-rect mode)
    mainCond_W =
      2 * rdsOnMainHot_Ohm * avgMainCondFactor +
      (isRectifier ? 2 * vsdMain * avgBypassDtIL : 0);
    // 2 series MOSFETs in bypass state
    bypassCond_W = 2 * rdsOnBypassHot_Ohm * avgBypassCondFactor;
    // Deadtime body diode loss (inverter freewheeling) or boost switching loss (rectifier mode)
    bypassDeadtime_W = isRectifier
      ? bypassSw_W
      : vsdBypass * avgBypassDtIL + rdsOnBypassHot_Ohm * avgBypassDtILRmsSq;

    // 2 symmetric inductors Lf1 + Lf2
    lfCopperDc_W = 2 * iGridRms * iGridRms * dcrHot_Ohm;
    lfCopperAc_W = 2 * (avgDeltaISq / 12) * dcrHot_Ohm * racOverRdc;

    if (params.lfLossMode === 'catalog' && mat && lfVe_m3 > 0) {
      const alpha = mat.steinmetz_alpha ?? 1.4;
      const beta = mat.steinmetz_beta ?? 2.6;
      const pcvAnchor = interpByTemp(mat.pcv_kW_per_m3, tInd);
      const kSt = pcvAnchor / (Math.pow(100, alpha) * Math.pow(200, beta));
      let sumCoreSingle = 0;
      for (let k = 0; k < N; k++) {
        const bac_mT = ((lSingle_H * deltaIProfile[k]) / (2 * lfTurns * lfAe_m2)) * 1e3;
        const pv = kSt * Math.pow(fSw_kHz, alpha) * Math.pow(Math.max(0, bac_mT), beta);
        sumCoreSingle += pv * 1e3 * lfVe_m3;
      }
      lfCore_W = 2 * (sumCoreSingle / N);
    } else {
      lfCore_W = 2 * Math.max(0, Number(params.lfCoreLossManual_W));
    }

    const mainTotal = mainCond_W + mainSwOn_W + mainSwOff_W + mainCoss_W + mainGate_W;
    const bypassTotal = bypassCond_W + bypassDeadtime_W + bypassGate_W;
    const lfTotal = lfCopperDc_W + lfCopperAc_W + lfCore_W;

    tjMain = tAmb + (mainTotal / (4 * nParMain)) * rthMain;
    tjBypass = tAmb + (bypassTotal / (2 * nParBypass)) * rthBypass;
    tInd = tAmb + (lfTotal / 2) * lfRth;
  }

  const mainTotal_W = mainCond_W + mainSwOn_W + mainSwOff_W + mainCoss_W + mainGate_W;
  const bypassTotal_W = bypassCond_W + bypassDeadtime_W + bypassGate_W;
  const lfTotal_W = lfCopperDc_W + lfCopperAc_W + lfCore_W;
  const totalLoss_W = mainTotal_W + bypassTotal_W + lfTotal_W + cfEsr_W;

  const pIn_W = pOutAbs + totalLoss_W;
  const efficiency_pct = pIn_W > 1e-6 ? (pOutAbs / pIn_W) * 100 : 0;
  // Positive iDcAvg_A: discharging DC bus (inverter); Negative iDcAvg_A: charging DC bus (rectifier)
  const iDcAvg_A = isRectifier ? -pOutAbs / vDc : pIn_W / vDc;

  const bacMax_mT = ((lSingle_H * deltaILMax) / (2 * lfTurns * lfAe_m2)) * 1e3;
  const bpk_mT = ((lSingle_H * iLPeak) / (lfTurns * lfAe_m2)) * 1e3;
  const bsat_mT = mat ? interpByTemp(mat.bs_mT, tInd) : 390;
  const saturationRatio = bsat_mT > 0 ? bpk_mT / bsat_mT : 0;

  // Warnings
  const warnings: HericWarning[] = [];
  if (M > 1.0) {
    warnings.push({
      severity: 'error',
      message: `调制度 M = ${M.toFixed(3)} > 1.0（V_dc = ${vDc}V 低于电网峰值 ${vGridPeak.toFixed(1)}V），将进入过调制失真区，请提高 V_dc。`,
    });
  } else if (M > 0.92) {
    warnings.push({
      severity: 'warning',
      message: `调制度 M = ${M.toFixed(3)} 偏高（>0.92），死区压降与滤波电感压降可能导致波峰削顶。`,
    });
  }
  if (Number(params.vdsMaxMain_V) < vDc * 1.25) {
    warnings.push({
      severity: 'warning',
      message: `主桥 Q1~Q4 额定耐压 ${params.vdsMaxMain_V}V 低于 1.25×V_dc (${(vDc * 1.25).toFixed(0)}V)，建议留足 25% 以上耐压裕量。`,
    });
  }
  if (Number(params.vdsMaxBypass_V) < vGridPeak * 1.25) {
    warnings.push({
      severity: 'warning',
      message: `交流旁路 Q5~Q6 额定耐压 ${params.vdsMaxBypass_V}V 低于 1.25×V_grid,pk (${(vGridPeak * 1.25).toFixed(0)}V)。`,
    });
  }
  if (params.lfLossMode === 'catalog') {
    if (saturationRatio >= 1.0) {
      warnings.push({
        severity: 'error',
        message: `滤波电感磁芯饱和风险：B_pk = ${bpk_mT.toFixed(0)} mT ≥ B_sat (${bsat_mT.toFixed(0)} mT)，建议增加匝数或选用更大截面积磁芯。`,
      });
    } else if (saturationRatio >= 0.8) {
      warnings.push({
        severity: 'warning',
        message: `滤波电感磁密偏高：B_pk = ${bpk_mT.toFixed(0)} mT 已达 B_sat 的 ${(saturationRatio * 100).toFixed(0)}%，建议留出 ≥20% 裕量。`,
      });
    }
  }
  if (tjMain > 125 || tjBypass > 125) {
    warnings.push({
      severity: 'warning',
      message: `器件估算结温过高（主桥 ${tjMain.toFixed(1)}°C / 旁路 ${tjBypass.toFixed(1)}°C），建议优化散热或增加并联管数。`,
    });
  }

  // Generate full line-cycle waveforms (0..360 deg, 181 points)
  const lineSteps = 180;
  const tGrid_ms = 1000 / fGrid;
  const lineSlices: HericLineSlice[] = [];
  for (let i = 0; i <= lineSteps; i++) {
    const theta_deg = (360 * i) / lineSteps;
    const theta = (theta_deg * Math.PI) / 180;
    const sinT = Math.sin(theta);
    const d = Math.min(1, Math.abs(M * sinT));
    const vGrid_V = vGridPeak * sinT;
    const iLFund_A = currentSign * iGridPeak * Math.sin(theta - phi);
    const deltaIL_A = (vDc * d * (1 - d)) / (lTotal_H * fSw);
    // HERIC decouples DC and AC during freewheeling, holding common-mode voltage constant at V_dc/2
    const vCm_V = vDc / 2;
    lineSlices.push({
      theta_deg,
      time_ms: (tGrid_ms * i) / lineSteps,
      vGrid_V,
      duty: d,
      iLFund_A,
      deltaIL_A,
      iLUpper_A: iLFund_A + deltaIL_A / 2,
      iLLower_A: iLFund_A - deltaIL_A / 2,
      vCm_V,
    });
  }

  return {
    valid: true,
    warnings,
    direction,
    modulationIndex: M,
    vGridPeak_V: vGridPeak,
    iGridRms_A: iGridRms,
    iGridPeak_A: iGridPeak,
    iDcAvg_A,
    pOut_W: pOut,
    pOutAbs_W: pOutAbs,
    pIn_W,
    efficiency_pct,
    vCm_V: vDc / 2,
    activeDutyAvg: avgDuty,
    bypassDutyAvg: Math.max(0, 1 - avgDuty),
    losses: {
      mainCond_W,
      mainSwOn_W,
      mainSwOff_W,
      mainCoss_W,
      mainGate_W,
      mainTotal_W,
      bypassCond_W,
      bypassDeadtime_W,
      bypassGate_W,
      bypassTotal_W,
      lfCopperDc_W,
      lfCopperAc_W,
      lfCore_W,
      lfTotal_W,
      cfEsr_W,
      totalLoss_W,
    },
    thermal: {
      tjMain_C: tjMain,
      tjBypass_C: tjBypass,
      tInductor_C: tInd,
      rdsOnMainHot_mOhm: rdsOnMainHot_Ohm * 1e3 * nParMain,
      rdsOnBypassHot_mOhm: rdsOnBypassHot_Ohm * 1e3 * nParBypass,
      dcrHot_mOhm: dcrHot_Ohm * 1e3,
    },
    magnetics: {
      lTotal_uH: lfSingle_uH * 2,
      deltaILMax_A: deltaILMax,
      deltaILPeakAngle_A: deltaILPeakAngle,
      iLRms_A: iLRms,
      iLPeak_A: iLPeak,
      bacMax_mT,
      bpk_mT,
      bsat_mT,
      saturationRatio,
      racOverRdc,
    },
    lineSlices,
  };
}

/**
 * Synthesize 2 switching periods at a given line-cycle phase angle theta_deg (e.g. 90° peak).
 */
export function synthesizeHericSwitchingWaveforms(
  params: HericParams,
  theta_deg = 90,
  cycles = 2,
  pointsPerCycle = 120,
): HericSwitchingWaveforms {
  const vDc = Math.max(1, Number(params.vDc_V));
  const vGridRms = Math.max(1, Number(params.vGridRms_V));
  const pOutSigned = Number(params.pOut_W) || 0;
  const isRectifier = pOutSigned < -1e-3;
  const pOutAbs = Math.abs(pOutSigned);
  const pf = Math.min(1, Math.max(0.1, Number(params.powerFactor) || 1));
  const fSw = Math.max(1, Number(params.fSw_kHz)) * 1e3;
  const lTotal_H = Math.max(1e-7, 2 * Number(params.lfSingle_uH) * 1e-6);
  const vgsMain = Math.max(5, Number(params.vgsMain_V) || 15);
  const vgsBypass = Math.max(5, Number(params.vgsBypass_V) || 15);

  const theta = (theta_deg * Math.PI) / 180;
  const M = (Math.SQRT2 * vGridRms) / vDc;
  const sinT = Math.sin(theta);
  const d = Math.min(0.98, Math.max(0.02, Math.abs(M * sinT)));
  const phi = Math.acos(pf);
  const iGridPeak = Math.SQRT2 * (pOutAbs / (vGridRms * pf));
  const iLAvg = (isRectifier ? -1 : 1) * iGridPeak * Math.sin(theta - phi);
  const deltaIL = (vDc * d * (1 - d)) / (lTotal_H * fSw);
  const sign = sinT >= 0 ? 1 : -1;

  const period_us = 1e6 / fSw;
  const totalPts = Math.max(60, Math.round(cycles * pointsPerCycle));
  const time_us: number[] = [];
  const vgsMain_V: number[] = [];
  const vgsBypass_V: number[] = [];
  const iL_A: number[] = [];
  const iMain_A: number[] = [];
  const iBypass_A: number[] = [];

  for (let i = 0; i <= totalPts; i++) {
    const fracTotal = (cycles * i) / totalPts;
    const t_us = fracTotal * period_us;
    const u = fracTotal - Math.floor(fracTotal); // [0, 1) within switching cycle

    // Centered triangle carrier: active state during [0, d], bypass freewheeling during (d, 1)
    const isActive = u < d;
    let iL: number;
    if (isActive) {
      const ramp = u / d; // 0 -> 1
      iL = iLAvg + sign * (-deltaIL / 2 + deltaIL * ramp);
    } else {
      const ramp = (u - d) / (1 - d); // 0 -> 1
      iL = iLAvg + sign * (deltaIL / 2 - deltaIL * ramp);
    }

    time_us.push(t_us);
    vgsMain_V.push(isActive ? vgsMain : 0);
    vgsBypass_V.push(isActive ? 0 : vgsBypass);
    iL_A.push(iL);
    iMain_A.push(isActive ? iL : 0);
    iBypass_A.push(isActive ? 0 : iL);
  }

  return {
    theta_deg,
    duty: d,
    iLAvg_A: iLAvg,
    deltaIL_A: deltaIL,
    period_us,
    time_us,
    vgsMain_V,
    vgsBypass_V,
    iL_A,
    iMain_A,
    iBypass_A,
  };
}
