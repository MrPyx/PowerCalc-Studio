import type {
  CapacitorBankParams,
  InductorParams,
  MosfetParams,
} from '../types/components';
import type {
  CapacitorLossResult,
  InductorLossResult,
  LineResistanceLossResult,
  SwitchLossResult,
} from '../types/engine';
import type {
  CapacitorStress,
  InductorStress,
  LineResistanceStress,
  SwitchPositionStress,
} from '../types/topology';
import {
  kHzToHz,
  mm2ToM2,
  mOhmToOhm,
  nCToC,
  nsToS,
  pctPerCToPerC,
  pFToF,
  uHToH,
} from './units';
import { findMaterial } from '../data/magneticsData';
import { calcMaterialCoreLoss, calcWindingCopperLoss } from './magnetics';

const COPPER_TEMP_COEFF_PER_C = 0.00393;

export function calcRdsOnAtTj_Ohm(
  rdsOn25_mOhm: number,
  alpha_pctPerC: number,
  tj_C: number,
): number {
  const baseOhm = mOhmToOhm(Math.max(0, rdsOn25_mOhm));
  const factor = Math.max(0.2, 1 + pctPerCToPerC(alpha_pctPerC) * (tj_C - 25));
  return baseOhm * factor;
}

export interface ComplementDiodeInfo {
  qrr_nC: number;
  nParallel: number;
  name: string;
}

export function calcSwitchLossAtTj(
  stress: SwitchPositionStress,
  mosfet: MosfetParams,
  tj_C: number,
  complement?: ComplementDiodeInfo,
): SwitchLossResult {
  const nPar = Math.max(1, Math.round(mosfet.nParallel));
  const phaseCount = Math.max(1, Math.round(stress.phaseCount));
  const fsw_Hz = kHzToHz(Math.max(0, stress.fsw_kHz));

  const rdsHot_Ohm = calcRdsOnAtTj_Ohm(
    mosfet.rdsOn25_mOhm,
    mosfet.alpha_pctPerC,
    tj_C,
  );
  const rdsOnHot_mOhm = rdsHot_Ohm * 1e3;

  // Per-device currents (equal sharing among N_par parallel MOSFETs per phase)
  const iRmsDev = stress.iRms_A / nPar;
  const iAvgDev = Math.abs(stress.iAvg_A) / nPar;
  const iOnDev = stress.iOn_A / nPar;
  const iOffDev = stress.iOff_A / nPar;
  const iDtOnDev = stress.iDtOn_A / nPar;
  const iDtOffDev = stress.iDtOff_A / nPar;

  const isDiodeOnly = Boolean(stress.diodeOnly);
  const pCondDev = isDiodeOnly
    ? Math.max(0, mosfet.vsd_V) * iAvgDev
    : iRmsDev * iRmsDev * rdsHot_Ohm;
  const pOnDev =
    0.5 * stress.vds_V * iOnDev * nsToS(Math.max(0, mosfet.tr_ns)) * fsw_Hz;
  const pOffDev =
    0.5 * stress.vds_V * iOffDev * nsToS(Math.max(0, mosfet.tf_ns)) * fsw_Hz;
  const pSwDev = pOnDev + pOffDev;
  // 硬开通时换流对管体二极管：E_rr ≈ Q_rr·V_ds，损耗主要耗散在开通管沟道
  const pRrDev =
    stress.iOn_A > 0 && complement
      ? (nCToC(Math.max(0, complement.qrr_nC)) *
          Math.max(1, Math.round(complement.nParallel)) *
          stress.vds_V *
          fsw_Hz) /
        nPar
      : 0;
  const pGateDev = isDiodeOnly
    ? 0
    : nCToC(Math.max(0, mosfet.qg_nC)) * Math.max(0, mosfet.vgs_V) * fsw_Hz;
  const pDtDev = isDiodeOnly
    ? 0
    : Math.max(0, mosfet.vsd_V) *
      (iDtOnDev * nsToS(Math.max(0, stress.tDtOn_ns)) +
        iDtOffDev * nsToS(Math.max(0, stress.tDtOff_ns))) *
      fsw_Hz;
  const pCossDev =
    0.5 *
    pFToF(Math.max(0, mosfet.coss_pF)) *
    stress.vds_V *
    stress.vds_V *
    fsw_Hz *
    Math.max(0, stress.cossLossFactor);

  // Die thermal dissipation (gate drive loss mainly dissipates in driver + external Rg)
  const perDeviceDieLoss_W = pCondDev + pSwDev + pRrDev + pDtDev + pCossDev;
  const perDeviceTotalLoss_W = perDeviceDieLoss_W + pGateDev;

  const totalDevices = phaseCount * nPar;
  const conduction_W = pCondDev * totalDevices;
  const turnOn_W = pOnDev * totalDevices;
  const turnOff_W = pOffDev * totalDevices;
  const switching_W = pSwDev * totalDevices;
  const reverseRecovery_W = pRrDev * totalDevices;
  const deadTime_W = pDtDev * totalDevices;
  const gateDrive_W = pGateDev * totalDevices;
  const coss_W = pCossDev * totalDevices;
  const total_W =
    conduction_W +
    switching_W +
    reverseRecovery_W +
    deadTime_W +
    gateDrive_W +
    coss_W;

  const vdsOverRated =
    mosfet.vdsMax_V !== undefined &&
    mosfet.vdsMax_V > 0 &&
    stress.vds_V > mosfet.vdsMax_V;

  return {
    id: stress.id,
    role: stress.role,
    label: stress.label,
    phaseCount,
    nParallel: nPar,
    tj_C,
    rdsOnHot_mOhm,
    conduction_W,
    turnOn_W,
    turnOff_W,
    switching_W,
    reverseRecovery_W,
    deadTime_W,
    gateDrive_W,
    coss_W,
    total_W,
    perDeviceDieLoss_W,
    perDeviceTotalLoss_W,
    vdsOverRated,
    vdsMax_V: mosfet.vdsMax_V,
  };
}

export function calcInductorLossAtTemp(
  stress: InductorStress,
  params: InductorParams,
  temp_C: number,
): InductorLossResult {
  const phaseCount = Math.max(1, Math.round(stress.phaseCount));
  const warnings: string[] = [];

  let dcrHot_mOhm: number;
  let copperPhase_W: number;
  let dcr25_mOhm: number | undefined;
  let copperDc_W: number | undefined;
  let copperAc_W: number | undefined;
  let racOverRdc: number | undefined;
  let copperWeight_kg: number | undefined;

  if (params.copperLossMode === 'winding' && params.winding) {
    const cu = calcWindingCopperLoss(params.winding, stress, temp_C);
    dcrHot_mOhm = cu.dcrHot_mOhm;
    dcr25_mOhm = cu.dcr25_mOhm;
    copperPhase_W = cu.copper_W;
    copperDc_W = cu.copperDc_W * phaseCount;
    copperAc_W = cu.copperAc_W * phaseCount;
    racOverRdc = cu.racOverRdc;
    copperWeight_kg = cu.weight_kg;
    warnings.push(...cu.warnings);
  } else {
    const dcrHot_Ohm =
      mOhmToOhm(Math.max(0, params.dcr25_mOhm)) *
      Math.max(0.2, 1 + COPPER_TEMP_COEFF_PER_C * (temp_C - 25));
    dcrHot_mOhm = dcrHot_Ohm * 1e3;
    copperPhase_W = stress.iRms_A * stress.iRms_A * dcrHot_Ohm;
  }

  let corePhase_W = 0;
  let bac_mT: number | undefined;
  let bpk_mT: number | undefined;
  let bsat_mT: number | undefined;
  let saturationRatio: number | undefined;

  if (params.coreLossMode === 'manual') {
    corePhase_W = Math.max(0, params.coreLossManual_W);
  } else if (params.coreLossMode === 'material') {
    const mat = findMaterial(params.core?.materialId);
    if (params.core && mat) {
      const detail = calcMaterialCoreLoss(stress, params.core, mat, temp_C);
      corePhase_W = detail.core_W;
      bac_mT = detail.bac_mT;
      bpk_mT = detail.bpk_mT;
      bsat_mT = detail.bsat_mT;
      saturationRatio = detail.saturationRatio;
      warnings.push(...detail.warnings);
    } else {
      warnings.push('未选择磁芯材料，铁损按 0 计算');
    }
  } else {
    const L_H = uHToH(Math.max(0, stress.inductance_uH));
    const Ae_m2 = mm2ToM2(Math.max(1, params.steinmetz.ae_mm2));
    const turns = Math.max(1, params.steinmetz.turns);
    const bac_T = (L_H * Math.max(0, stress.deltaI_A)) / (2 * turns * Ae_m2);
    bac_mT = bac_T * 1000;

    if (bac_T > 0 && stress.fsw_kHz > 0) {
      const pv_mWPerCm3 =
        Math.max(0, params.steinmetz.k) *
        Math.pow(stress.fsw_kHz, params.steinmetz.alpha) *
        Math.pow(bac_T, params.steinmetz.beta);
      corePhase_W = Math.max(
        0,
        pv_mWPerCm3 * Math.max(0, params.steinmetz.ve_cm3) * 1e-3,
      );
    }
  }

  const perPhaseLoss_W = copperPhase_W + corePhase_W;
  const copper_W = copperPhase_W * phaseCount;
  const core_W = corePhase_W * phaseCount;
  const total_W = copper_W + core_W;

  return {
    phaseCount,
    temp_C,
    dcrHot_mOhm,
    copper_W,
    core_W,
    total_W,
    perPhaseLoss_W,
    bac_mT,
    dcr25_mOhm,
    copperDc_W,
    copperAc_W,
    racOverRdc,
    copperWeight_kg,
    bpk_mT,
    bsat_mT,
    saturationRatio,
    warnings,
  };
}

export function calcCapacitorLoss(
  capacitors: CapacitorStress[],
  params: CapacitorBankParams,
): CapacitorLossResult {
  let highSide_W = 0;
  let lowSide_W = 0;

  for (const cap of capacitors) {
    if (cap.id === 'high-side') {
      highSide_W +=
        cap.iRms_A * cap.iRms_A * mOhmToOhm(Math.max(0, params.highSideEsr_mOhm));
    } else if (cap.id === 'low-side') {
      lowSide_W +=
        cap.iRms_A * cap.iRms_A * mOhmToOhm(Math.max(0, params.lowSideEsr_mOhm));
    }
  }

  return {
    highSide_W,
    lowSide_W,
    total_W: highSide_W + lowSide_W,
  };
}

export function calcLineResistanceLoss(
  lineResistances?: LineResistanceStress[],
): LineResistanceLossResult {
  let input_W = 0;
  let output_W = 0;
  let highSide_W = 0;
  let lowSide_W = 0;

  if (lineResistances) {
    for (const line of lineResistances) {
      const r_Ohm = mOhmToOhm(Math.max(0, line.resistance_mOhm));
      const loss_W = line.iRms_A * line.iRms_A * r_Ohm;
      if (line.portRole === 'input') {
        input_W += loss_W;
      } else {
        output_W += loss_W;
      }
      if (line.side === 'high-side') {
        highSide_W += loss_W;
      } else {
        lowSide_W += loss_W;
      }
    }
  }

  return {
    input_W,
    output_W,
    highSide_W,
    lowSide_W,
    total_W: input_W + output_W,
  };
}
