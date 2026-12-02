import { findMaterial } from '../../data/magneticsData';
import { interpByTemp, roundWireFr, skinDepth_m } from '../../engine/magnetics';

export type NpcVariant = 'tnpc' | 'inpc' | 'anpc';
export type NpcPhaseMode = 'three-phase' | 'single-phase';
export type NpcModulationMode = 'svpwm' | 'spwm';
export type NpcInductorLossMode = 'catalog' | 'manual';

export interface NpcParams extends Record<string, number | string> {
  // Topology & system operating conditions
  npcVariant: NpcVariant;
  phaseMode: NpcPhaseMode;
  modulationMode: NpcModulationMode;
  vDc_V: number;
  vGridRms_V: number; // 3Φ: line-to-line RMS (e.g. 380V); 1Φ: phase RMS (e.g. 220V)
  fGrid_Hz: number;
  pOut_W: number; // signed: + DC->AC inverter, - AC->DC rectifier
  powerFactor: number;
  fSw_kHz: number;
  tDead_ns: number;
  tAmb_C: number;

  // Outer MOSFETs Q1 / Q4 (TNPC blocks V_dc; INPC & ANPC block V_dc/2)
  outerMosfetPresetId: string;
  vdsMaxOuter_V: number;
  rdsOnOuter_mOhm: number;
  alphaOuter_pctPerC: number;
  trOuter_ns: number;
  tfOuter_ns: number;
  cossOuter_pF: number;
  qgOuter_nC: number;
  vgsOuter_V: number;
  vsdOuter_V: number;
  qrrOuter_nC: number;
  rthOuter_CPerW: number;
  nParallelOuter: number;

  // Inner MOSFETs Q2 / Q3 (TNPC neutral T-branch; INPC/ANPC inner stack; all block V_dc/2)
  innerMosfetPresetId: string;
  vdsMaxInner_V: number;
  rdsOnInner_mOhm: number;
  alphaInner_pctPerC: number;
  trInner_ns: number;
  tfInner_ns: number;
  cossInner_pF: number;
  qgInner_nC: number;
  vgsInner_V: number;
  vsdInner_V: number;
  qrrInner_nC: number;
  rthInner_CPerW: number;
  nParallelInner: number;

  // ANPC Active Clamping MOSFETs Q5 / Q6 (block V_dc/2)
  clampMosfetPresetId: string;
  vdsMaxClamp_V: number;
  rdsOnClamp_mOhm: number;
  alphaClamp_pctPerC: number;
  trClamp_ns: number;
  tfClamp_ns: number;
  cossClamp_pF: number;
  qgClamp_nC: number;
  vgsClamp_V: number;
  vsdClamp_V: number;
  qrrClamp_nC: number;
  rthClamp_CPerW: number;
  nParallelClamp: number;

  // INPC Clamping Diodes D5 / D6 (block V_dc/2)
  diodeVmax_V: number;
  diodeVf_V: number;
  diodeRd_mOhm: number;
  diodeQrr_nC: number;
  diodeRth_CPerW: number;
  nParallelDiode: number;

  // Per-phase AC filter inductor L_f (3 inductors in 3Φ, 1 inductor in 1Φ)
  lf_uH: number;
  lfLossMode: NpcInductorLossMode;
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

  // Split DC-link capacitors C_dc+ / C_dc- (per half-bus) & AC filter capacitor C_f (per phase)
  cDcHalf_uF: number;
  cDcEsr_mOhm: number;
  cf_uF: number;
  cfEsr_mOhm: number;
}

export const DEFAULT_NPC_PARAMS: NpcParams = {
  npcVariant: 'tnpc',
  phaseMode: 'three-phase',
  modulationMode: 'svpwm',
  vDc_V: 800,
  vGridRms_V: 380,
  fGrid_Hz: 50,
  pOut_W: 10000,
  powerFactor: 1.0,
  fSw_kHz: 20,
  tDead_ns: 300,
  tAmb_C: 45,

  // Outer Q1/Q4 default: Wolfspeed C3M0032120D (1200V / 32mOhm SiC) for TNPC 800V bus
  outerMosfetPresetId: 'c3m0032120d',
  vdsMaxOuter_V: 1200,
  rdsOnOuter_mOhm: 32,
  alphaOuter_pctPerC: 0.4,
  trOuter_ns: 18,
  tfOuter_ns: 12,
  cossOuter_pF: 150,
  qgOuter_nC: 85,
  vgsOuter_V: 15,
  vsdOuter_V: 4.2,
  qrrOuter_nC: 185,
  rthOuter_CPerW: 8,
  nParallelOuter: 1,

  // Inner Q2/Q3 default: Infineon IMZA65R027M1H (650V / 27mOhm CoolSiC)
  innerMosfetPresetId: 'imza65r027m1h',
  vdsMaxInner_V: 650,
  rdsOnInner_mOhm: 27,
  alphaInner_pctPerC: 0.35,
  trInner_ns: 14,
  tfInner_ns: 10,
  cossInner_pF: 185,
  qgInner_nC: 55,
  vgsInner_V: 18,
  vsdInner_V: 3.8,
  qrrInner_nC: 130,
  rthInner_CPerW: 10,
  nParallelInner: 1,

  // ANPC Active Clamping Q5/Q6 default: Infineon IMZA65R027M1H (650V / 27mOhm CoolSiC)
  clampMosfetPresetId: 'imza65r027m1h',
  vdsMaxClamp_V: 650,
  rdsOnClamp_mOhm: 27,
  alphaClamp_pctPerC: 0.35,
  trClamp_ns: 14,
  tfClamp_ns: 10,
  cossClamp_pF: 185,
  qgClamp_nC: 55,
  vgsClamp_V: 18,
  vsdClamp_V: 3.8,
  qrrClamp_nC: 130,
  rthClamp_CPerW: 10,
  nParallelClamp: 1,

  // INPC Clamping Diode D5/D6 default: 650V SiC Schottky / Fast Diode
  diodeVmax_V: 650,
  diodeVf_V: 1.35,
  diodeRd_mOhm: 35,
  diodeQrr_nC: 45,
  diodeRth_CPerW: 9,
  nParallelDiode: 1,

  // Per-phase AC filter inductor L_f
  lf_uH: 600,
  lfLossMode: 'catalog',
  lfCoreCatalogId: 'PQ1/PQ40/40',
  lfMaterialId: 'BP95',
  lfAe_mm2: 205.2,
  lfLe_mm: 104.9,
  lfVe_mm3: 21525.48,
  lfTurns: 44,
  lfDcr25_mOhm: 18,
  lfWireDia_mm: 0.4,
  lfCoreLossManual_W: 4.0,
  lfRth_CPerW: 7,

  // Split DC-link capacitors (C_dc+ / C_dc- each) & AC filter cap C_f
  cDcHalf_uF: 1000,
  cDcEsr_mOhm: 25,
  cf_uF: 6.8,
  cfEsr_mOhm: 12,
};

export const NPC_VARIANT_LABELS: Record<
  NpcVariant,
  { short: string; full: string; subtitle: string; switchesPerLeg: string }
> = {
  tnpc: {
    short: 'TNPC',
    full: 'T型三电平 (T-Type NPC)',
    subtitle: '外管 Q1/Q4 耐压 V_dc，中点背靠背 Q2/Q3 耐压 V_dc/2；有效态单管导通，导通损耗最低',
    switchesPerLeg: '4 MOS / 相 (2×V_dc + 2×V_dc/2)',
  },
  inpc: {
    short: 'INPC',
    full: 'I型二极管钳位 (I-Type Diode NPC)',
    subtitle: '四管串联 Q1~Q4 + 钳位二极管 D5/D6，全器件仅承压 V_dc/2；结构成熟但内外管热分布不均',
    switchesPerLeg: '4 MOS + 2 Diode / 相 (全 V_dc/2)',
  },
  anpc: {
    short: 'ANPC',
    full: '有源中点钳位 (Active NPC)',
    subtitle: '六管全控 Q1~Q6 仅承压 V_dc/2；零电平双通路并联续流，消除二极管压降并均衡结温分布',
    switchesPerLeg: '6 MOS / 相 (全 V_dc/2)',
  },
};

export interface NpcScenarioDef {
  id: string;
  label: string;
  description: string;
  patch: Partial<NpcParams>;
}

export const NPC_SCENARIOS: NpcScenarioDef[] = [
  {
    id: 'tnpc-10kw-800-380',
    label: 'TNPC 10kW · 800V→380V 三相逆变',
    description: '标准 10kW 三相 T型三电平并网逆变 (DC→AC) · SVPWM · 1200V 外管 + 650V 中点管',
    patch: {
      npcVariant: 'tnpc',
      phaseMode: 'three-phase',
      modulationMode: 'svpwm',
      vDc_V: 800,
      vGridRms_V: 380,
      fGrid_Hz: 50,
      pOut_W: 10000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lf_uH: 600,
    },
  },
  {
    id: 'inpc-10kw-800-380',
    label: 'INPC 10kW · 800V→380V 三相逆变',
    description: '10kW 三相 I型二极管钳位逆变 · 全 650V CoolSiC + 650V SiC 钳位二极管',
    patch: {
      npcVariant: 'inpc',
      phaseMode: 'three-phase',
      modulationMode: 'svpwm',
      vDc_V: 800,
      vGridRms_V: 380,
      fGrid_Hz: 50,
      pOut_W: 10000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lf_uH: 600,
      outerMosfetPresetId: 'imza65r027m1h',
      vdsMaxOuter_V: 650,
      rdsOnOuter_mOhm: 27,
      alphaOuter_pctPerC: 0.35,
      trOuter_ns: 14,
      tfOuter_ns: 10,
      cossOuter_pF: 185,
      qgOuter_nC: 55,
      vgsOuter_V: 18,
      vsdOuter_V: 3.8,
      qrrOuter_nC: 130,
      rthOuter_CPerW: 10,
    },
  },
  {
    id: 'anpc-10kw-800-380',
    label: 'ANPC 10kW · 800V→380V 三相逆变',
    description: '10kW 三相有源中点钳位逆变 · 6 管全 650V CoolSiC 双路径零态续流 · 高效热均衡',
    patch: {
      npcVariant: 'anpc',
      phaseMode: 'three-phase',
      modulationMode: 'svpwm',
      vDc_V: 800,
      vGridRms_V: 380,
      fGrid_Hz: 50,
      pOut_W: 10000,
      powerFactor: 1.0,
      fSw_kHz: 24,
      lf_uH: 500,
      outerMosfetPresetId: 'imza65r027m1h',
      vdsMaxOuter_V: 650,
      rdsOnOuter_mOhm: 27,
      alphaOuter_pctPerC: 0.35,
      trOuter_ns: 14,
      tfOuter_ns: 10,
      cossOuter_pF: 185,
      qgOuter_nC: 55,
      vgsOuter_V: 18,
      vsdOuter_V: 3.8,
      qrrOuter_nC: 130,
      rthOuter_CPerW: 10,
    },
  },
  {
    id: 'tnpc-rect-10kw-380-800',
    label: 'TNPC -10kW · 380V→800V 三相整流',
    description: '双向 AC→DC 单位功率因数同步整流充电工况 · 展示中点钳位管硬开关与母线充电电流',
    patch: {
      npcVariant: 'tnpc',
      phaseMode: 'three-phase',
      modulationMode: 'svpwm',
      vDc_V: 800,
      vGridRms_V: 380,
      fGrid_Hz: 50,
      pOut_W: -10000,
      powerFactor: 1.0,
      fSw_kHz: 20,
      lf_uH: 600,
    },
  },
  {
    id: 'anpc-1ph-5kw-750-220',
    label: 'ANPC 5kW · 750V→220V 单相半桥',
    description: '单相半桥无漏电流三电平逆变 · 中点直连电网零线 · 观察工频母线中点纹波电流',
    patch: {
      npcVariant: 'anpc',
      phaseMode: 'single-phase',
      modulationMode: 'spwm',
      vDc_V: 750,
      vGridRms_V: 220,
      fGrid_Hz: 50,
      pOut_W: 5000,
      powerFactor: 1.0,
      fSw_kHz: 24,
      lf_uH: 650,
      cDcHalf_uF: 1500,
      outerMosfetPresetId: 'imza65r027m1h',
      vdsMaxOuter_V: 650,
      rdsOnOuter_mOhm: 27,
      alphaOuter_pctPerC: 0.35,
      trOuter_ns: 14,
      tfOuter_ns: 10,
      cossOuter_pF: 185,
      qgOuter_nC: 55,
      vgsOuter_V: 18,
      vsdOuter_V: 3.8,
      qrrOuter_nC: 130,
      rthOuter_CPerW: 10,
    },
  },
];

export interface NpcDeviceGroupLoss {
  label: string;
  deviceCountTotal: number; // total physical dies across all phases
  positionsPerLeg: number;
  nParallel: number;
  vBlock_V: number;
  vSw_V: number;
  vRated_V: number;
  cond_W: number;
  swOn_W: number;
  swOff_W: number;
  coss_W: number;
  qrr_W: number;
  deadTime_W: number;
  gate_W: number;
  dieLossTotal_W: number; // excludes gate drive
  total_W: number; // includes gate drive
  perDeviceDieLoss_W: number;
  tj_C: number;
  rdsHot_mOhm: number; // or r_d for diode
  iRmsPerPos_A: number;
}

export interface NpcLosses {
  outer: NpcDeviceGroupLoss;
  inner: NpcDeviceGroupLoss;
  clamp: NpcDeviceGroupLoss | null; // null for TNPC, Diode D5/D6 for INPC, Active MOSFET Q5/Q6 for ANPC
  semiconductorTotal_W: number;
  lfCopperDc_W: number; // fundamental line-frequency copper loss
  lfCopperAc_W: number; // HF switching ripple copper loss (with Fr)
  lfCore_W: number;
  lfTotal_W: number;
  cDcEsr_W: number; // split DC-link capacitors C_dc+ and C_dc- ESR loss
  cfEsr_W: number; // AC output filter capacitors C_f ESR loss
  capacitorTotal_W: number;
  totalLoss_W: number;
}

export interface NpcThermal {
  tjOuter_C: number;
  tjInner_C: number;
  tjClamp_C: number | null;
  tInductor_C: number;
  maxSemiconductorTj_C: number;
  tjSpread_C: number; // max - min across active semiconductor groups (thermal balance metric!)
  overTempWarning125: boolean;
  overTempCritical150: boolean;
  overTempRunaway175: boolean;
  rdsOnOuterHot_mOhm: number;
  rdsOnInnerHot_mOhm: number;
  rdsOnClampHot_mOhm: number;
  dcrHot_mOhm: number;
}

export interface NpcMagneticsMetrics {
  phaseCount: number;
  lf_uH: number;
  deltaILMax_A: number;
  deltaILPeakAngle_A: number;
  iLRms_A: number;
  iLPeak_A: number;
  iLHfRms_A: number;
  bacMax_mT: number;
  bpk_mT: number;
  bsat_mT: number;
  saturationRatio: number;
  racOverRdc: number;
}

export interface NpcBusRippleMetrics {
  iDcAvg_A: number; // + discharging DC bus (inverter), - charging DC bus (rectifier)
  iCdcPosRms_A: number; // Total RMS ripple current in C_dc+
  iCdcNegRms_A: number; // Total RMS ripple current in C_dc-
  iCdcPosHfRms_A: number; // Switching-frequency component of C_dc+ ripple current
  iCdcPosLfRms_A: number; // Low-frequency component of C_dc+ ripple current
  iNpRms_A: number; // Neutral-point (O) total RMS current
  iNpLfRms_A: number; // Neutral-point low-frequency RMS current (3*f_grid in 3Φ, 1*f_grid in 1Φ)
  deltaVnpPp_V: number; // Peak-to-peak neutral-point voltage oscillation
  deltaVdcPp_V: number; // Peak-to-peak total DC-link voltage ripple
}

export interface NpcLineSlice {
  theta_deg: number;
  time_ms: number;
  vGridA_V: number; // Phase A grid voltage
  vRefA_V: number; // Average bridge-leg A output voltage relative to O (includes 3rd harmonic in SVPWM)
  mA: number; // Normalized modulation signal [-1, 1]
  dutyActive: number; // |mA|
  iLFundA_A: number;
  deltaILA_A: number;
  iLUpperA_A: number;
  iLLowerA_A: number;
  // Bus ripple currents at this line phase angle
  iCdcPosLf_A: number; // Low-frequency (cycle-avg) current into C_dc+
  iCdcNegLf_A: number; // Low-frequency (cycle-avg) current into C_dc-
  iNpLf_A: number; // Low-frequency (cycle-avg) neutral-point current
  iCdcPosRms_A: number; // Switching-cycle RMS ripple current in C_dc+
  iNpRms_A: number; // Switching-cycle RMS neutral-point current
  deltaVnp_V: number; // Instantaneous neutral-point voltage deviation
  deltaVdc_V: number; // Instantaneous total DC-link voltage deviation
}

export interface NpcWarning {
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export interface NpcResult {
  valid: boolean;
  validationError?: string;
  warnings: NpcWarning[];
  variant: NpcVariant;
  phaseMode: NpcPhaseMode;
  phaseCount: number;
  effectiveModulation: NpcModulationMode;
  direction: 'inverter' | 'rectifier' | 'idle';
  modulationIndex: number;
  modulationLimit: number;
  vPhaseRms_V: number;
  vPhasePeak_V: number;
  iPhaseRms_A: number;
  iPhasePeak_A: number;
  pOut_W: number;
  pOutAbs_W: number;
  pIn_W: number;
  efficiency_pct: number;
  activeDutyAvg: number;
  zeroDutyAvg: number;
  losses: NpcLosses;
  thermal: NpcThermal;
  magnetics: NpcMagneticsMetrics;
  busRipple: NpcBusRippleMetrics;
  lineSlices: NpcLineSlice[];
}

export interface NpcHfWaveforms {
  theta_deg: number;
  vGridA_V: number;
  mA: number;
  dutyActive: number;
  iLAvgA_A: number;
  deltaILA_A: number;
  period_us: number;
  commutationDesc: string;
  iCdcPosRmsLocal_A: number;
  iNpRmsLocal_A: number;
  time_us: number[];
  vPoleA_V: number[]; // Bridge leg A voltage v_AO ∈ {+Vdc/2, 0, -Vdc/2}
  vLoadA_V: number[]; // Effective phase voltage v_AN = v_AO - v_cm
  iLA_A: number[]; // Exact piecewise-linear phase A inductor current
  iOuterA_A: number[]; // Outer MOSFET (Q1 or Q4) current magnitude/signed in phase A
  iClampA_A: number[]; // Neutral zero-state path current in phase A
  iCdcPos_A: number[]; // Instantaneous C_dc+ ripple current (I_dc - i_P)
  iCdcNeg_A: number[]; // Instantaneous C_dc- ripple current (I_dc + i_N)
  iNp_A: number[]; // Instantaneous neutral-point current i_NP
  iDcBusP_A: number[]; // Instantaneous upper DC rail current i_P drawn by bridge
}

export interface NpcLoadSweepPoint {
  loadPct: number;
  pOut_W: number;
  efficiency_pct: number;
  totalLoss_W: number;
  mosLoss_W: number;
  inductorLoss_W: number;
  maxTj_C: number;
  iCdcRms_A: number;
}

export interface NpcVariantComparisonItem {
  variant: NpcVariant;
  label: string;
  efficiency_pct: number;
  totalLoss_W: number;
  semiconductorLoss_W: number;
  inductorLoss_W: number;
  capacitorLoss_W: number;
  maxTj_C: number;
  tjSpread_C: number;
  note: string;
}

interface SwitchCycleResult {
  m: number[]; // normalized references per phase
  iFund: number[]; // fundamental currents per phase
  deltaIA: number; // exact peak-to-peak inductor ripple in phase A
  iAPeak: number;
  iAValley: number;
  iAHfSq: number; // mean of (i_A - i_A,fund)^2 over switching cycle
  iAActiveSq: number; // integral of i_A^2 over active state (P or N)
  iAZeroSq: number; // integral of i_A^2 over zero state (O)
  iAActiveAbs: number; // integral of |i_A| over active state
  iAZeroAbs: number; // integral of |i_A| over zero state
  iAAtEnterActive: number; // signed i_A at O -> P/N transition
  iAAtLeaveActive: number; // signed i_A at P/N -> O transition
  // Bus current integrals over full switching cycle [0, 1]
  iPMean: number;
  iNMean: number;
  iNpMean: number;
  iPSqMean: number;
  iNSqMean: number;
  iNpSqMean: number;
}

function computePhaseRefs(
  theta: number,
  M: number,
  phaseCount: number,
  effMod: NpcModulationMode,
): { m: number[]; vGrid: number[] } {
  const halfVdcNorm = 1; // normalized to Vdc/2
  if (phaseCount === 1) {
    const u0 = M * Math.sin(theta);
    return {
      m: [Math.max(-1, Math.min(1, u0))],
      vGrid: [u0 * halfVdcNorm],
    };
  }
  const u0 = M * Math.sin(theta);
  const u1 = M * Math.sin(theta - (2 * Math.PI) / 3);
  const u2 = M * Math.sin(theta + (2 * Math.PI) / 3);
  if (effMod === 'svpwm') {
    const uMax = Math.max(u0, u1, u2);
    const uMin = Math.min(u0, u1, u2);
    const uZs = -0.5 * (uMax + uMin);
    return {
      m: [
        Math.max(-1, Math.min(1, u0 + uZs)),
        Math.max(-1, Math.min(1, u1 + uZs)),
        Math.max(-1, Math.min(1, u2 + uZs)),
      ],
      vGrid: [u0, u1, u2],
    };
  }
  return {
    m: [
      Math.max(-1, Math.min(1, u0)),
      Math.max(-1, Math.min(1, u1)),
      Math.max(-1, Math.min(1, u2)),
    ],
    vGrid: [u0, u1, u2],
  };
}

/**
 * Exact piecewise-linear PD-PWM switching cycle solver on u ∈ [0, 1].
 * Exploits carrier even symmetry around u = 0.5:
 *   c_+(u) = 2u on [0, 0.5], 2(1-u) on [0.5, 1]
 *   c_-(u) = c_+(u) - 1
 * On [0, 0.5], phase k switches once at u_k = m_k >= 0 ? m_k/2 : (1+m_k)/2.
 * Because v_Lk(u) is even around 0.5 with zero mean, Δi_k(u) is odd around 0.5 (Δi_k(1-u) = -Δi_k(u))!
 */
function solvePdPwmSwitchingCycle(
  theta: number,
  M: number,
  vDc: number,
  lf_H: number,
  fSw_Hz: number,
  iPeak: number,
  phi: number,
  currentSign: number,
  phaseCount: number,
  effMod: NpcModulationMode,
): SwitchCycleResult {
  const { m, vGrid } = computePhaseRefs(theta, M, phaseCount, effMod);
  const halfVdc = vDc / 2;
  const ts = 1 / fSw_Hz;

  const iFund: number[] = [];
  const uEdge: number[] = [];
  for (let k = 0; k < phaseCount; k++) {
    const thK = theta - (k * 2 * Math.PI) / 3;
    iFund.push(currentSign * iPeak * Math.sin(thK - phi));
    uEdge.push(m[k] >= 0 ? m[k] / 2 : (1 + m[k]) / 2);
  }

  // Unique sorted breakpoints on [0, 0.5]
  const rawPts = [0, ...uEdge, 0.5].sort((a, b) => a - b);
  const pts: number[] = [rawPts[0]];
  for (let i = 1; i < rawPts.length; i++) {
    if (rawPts[i] - pts[pts.length - 1] > 1e-12) {
      pts.push(rawPts[i]);
    }
  }

  // Track exact Δi_k(u) across [0, 0.5]
  const diCurr = new Array<number>(phaseCount).fill(0);
  let diAStart = 0;
  let diAMax = 0;
  let diAMin = 0;
  let diAAtEdge = 0;
  let edgeRecorded = false;

  // Integrals over FULL cycle [0, 1] via mirroring each interval [u0, u1] with [1-u1, 1-u0]:
  // On mirrored interval [1-u1, 1-u0], switching states s_k are IDENTICAL, while Δi_k changes sign!
  // Let i1(u) = iF + Δi(u) on [u0, u1], and i2(u) = iF - Δi(u) on mirrored interval.
  // Sum of integrals over both intervals:
  //   ∫(i1 + i2) = 2 * iF * du
  //   ∫(i1^2 + i2^2) = 2 * (iF^2 * du + ∫ Δi^2 du)  (cross term 2*iF*Δi cancels identically!)
  let iAHfSq = 0;
  let iAActiveSq = 0;
  let iAZeroSq = 0;
  let iAActiveAbs = 0;
  let iAZeroAbs = 0;

  let iPMean = 0;
  let iNMean = 0;
  let iNpMean = 0;
  let iPSqMean = 0;
  let iNSqMean = 0;
  let iNpSqMean = 0;

  const evalAbsLinear = (a: number, b: number, du: number): number => {
    if ((a >= 0 && b >= 0) || (a <= 0 && b <= 0)) {
      return 0.5 * (Math.abs(a) + Math.abs(b)) * du;
    }
    const frac = Math.abs(a) / (Math.abs(a) + Math.abs(b));
    return 0.5 * Math.abs(a) * frac * du + 0.5 * Math.abs(b) * (1 - frac) * du;
  };

  for (let r = 0; r < pts.length - 1; r++) {
    const u0 = pts[r];
    const u1 = pts[r + 1];
    const du = u1 - u0;
    const uMid = 0.5 * (u0 + u1);

    // Determine switching states s_k ∈ {+1, 0, -1} on (u0, u1)
    const s = new Array<number>(phaseCount);
    let vCm = 0;
    for (let k = 0; k < phaseCount; k++) {
      if (m[k] >= 0) {
        s[k] = uMid < uEdge[k] ? 1 : 0;
      } else {
        s[k] = uMid < uEdge[k] ? 0 : -1;
      }
      if (phaseCount === 3) {
        vCm += (s[k] * halfVdc) / 3;
      }
    }

    const diNext = new Array<number>(phaseCount);
    for (let k = 0; k < phaseCount; k++) {
      const vLk = s[k] * halfVdc - vCm - vGrid[k] * halfVdc;
      diNext[k] = diCurr[k] + (vLk / lf_H) * (du * ts);
    }

    // Phase A ripple and state integrals (combining [u0, u1] and mirrored [1-u1, 1-u0])
    const d0 = diCurr[0];
    const d1 = diNext[0];
    const diSqInt = (du / 3) * (d0 * d0 + d0 * d1 + d1 * d1);
    const iF0 = iFund[0];
    const pairSq = 2 * (iF0 * iF0 * du + diSqInt);
    const pairAbs =
      evalAbsLinear(iF0 + d0, iF0 + d1, du) +
      evalAbsLinear(iF0 - d0, iF0 - d1, du);

    iAHfSq += 2 * diSqInt;
    if (s[0] !== 0) {
      iAActiveSq += pairSq;
      iAActiveAbs += pairAbs;
    } else {
      iAZeroSq += pairSq;
      iAZeroAbs += pairAbs;
    }

    if (d1 > diAMax) diAMax = d1;
    if (d1 < diAMin) diAMin = d1;
    if (!edgeRecorded && Math.abs(u1 - uEdge[0]) < 1e-11) {
      diAAtEdge = d1;
      edgeRecorded = true;
    }

    // Bus currents on [u0, u1] (linear from start -> end) and mirrored [1-u1, 1-u0]
    // On [u0, u1]: i_P(u) = sum_{s_k=+1} (iFund[k] + di_k(u))
    // On mirrored: i_P_mir(u) = sum_{s_k=+1} (iFund[k] - di_k(u))
    let iPF = 0;
    let iPd0 = 0;
    let iPd1 = 0;
    let iNF = 0;
    let iNd0 = 0;
    let iNd1 = 0;

    for (let k = 0; k < phaseCount; k++) {
      if (s[k] === 1) {
        iPF += iFund[k];
        iPd0 += diCurr[k];
        iPd1 += diNext[k];
      } else if (s[k] === -1) {
        iNF += iFund[k];
        iNd0 += diCurr[k];
        iNd1 += diNext[k];
      }
    }

    // Neutral-point net current leaving O into bridge (+AC neutral for 1Φ): i_NP = -(i_P + i_N)
    const iNpF = -(iPF + iNF);
    const iNpd0 = -(iPd0 + iNd0);
    const iNpd1 = -(iPd1 + iNd1);

    iPMean += 2 * iPF * du;
    iNMean += 2 * iNF * du;
    iNpMean += 2 * iNpF * du;

    iPSqMean +=
      2 * (iPF * iPF * du + (du / 3) * (iPd0 * iPd0 + iPd0 * iPd1 + iPd1 * iPd1));
    iNSqMean +=
      2 * (iNF * iNF * du + (du / 3) * (iNd0 * iNd0 + iNd0 * iNd1 + iNd1 * iNd1));
    iNpSqMean +=
      2 *
      (iNpF * iNpF * du +
        (du / 3) * (iNpd0 * iNpd0 + iNpd0 * iNpd1 + iNpd1 * iNpd1));

    for (let k = 0; k < phaseCount; k++) {
      diCurr[k] = diNext[k];
    }
  }

  // Because Δi(1-u) = -Δi(u), the extreme values over [0, 1] are ±max(|diAMax|, |diAMin|)
  const halfPkPk = Math.max(Math.abs(diAMax), Math.abs(diAMin), Math.abs(diAStart));
  const deltaIA = 2 * halfPkPk;

  // Commutation edge currents for phase A:
  // If m[0] >= 0: [0, uEdge] is P, so uEdge is P -> O (leaveActive), and 1-uEdge is O -> P (enterActive, Δi = -diAAtEdge).
  // If m[0] < 0: [0, uEdge] is O, so uEdge is O -> N (enterActive), and 1-uEdge is N -> O (leaveActive, Δi = -diAAtEdge).
  const iAAtEnterActive =
    m[0] >= 0 ? iFund[0] - diAAtEdge : iFund[0] + diAAtEdge;
  const iAAtLeaveActive =
    m[0] >= 0 ? iFund[0] + diAAtEdge : iFund[0] - diAAtEdge;

  return {
    m,
    iFund,
    deltaIA,
    iAPeak: iFund[0] + halfPkPk,
    iAValley: iFund[0] - halfPkPk,
    iAHfSq,
    iAActiveSq,
    iAZeroSq,
    iAActiveAbs,
    iAZeroAbs,
    iAAtEnterActive,
    iAAtLeaveActive,
    iPMean,
    iNMean,
    iNpMean,
    iPSqMean,
    iNSqMean,
    iNpSqMean,
  };
}

function emptyGroup(label: string): NpcDeviceGroupLoss {
  return {
    label,
    deviceCountTotal: 0,
    positionsPerLeg: 2,
    nParallel: 1,
    vBlock_V: 0,
    vSw_V: 0,
    vRated_V: 0,
    cond_W: 0,
    swOn_W: 0,
    swOff_W: 0,
    coss_W: 0,
    qrr_W: 0,
    deadTime_W: 0,
    gate_W: 0,
    dieLossTotal_W: 0,
    total_W: 0,
    perDeviceDieLoss_W: 0,
    tj_C: 45,
    rdsHot_mOhm: 0,
    iRmsPerPos_A: 0,
  };
}

function emptyResult(params: NpcParams, validationError: string): NpcResult {
  const phaseCount = params.phaseMode === 'single-phase' ? 1 : 3;
  const effMod: NpcModulationMode =
    phaseCount === 1 ? 'spwm' : params.modulationMode;
  return {
    valid: false,
    validationError,
    warnings: [{ severity: 'error', message: validationError }],
    variant: params.npcVariant,
    phaseMode: params.phaseMode,
    phaseCount,
    effectiveModulation: effMod,
    direction: 'idle',
    modulationIndex: 0,
    modulationLimit: effMod === 'svpwm' ? 2 / Math.sqrt(3) : 1,
    vPhaseRms_V: 0,
    vPhasePeak_V: 0,
    iPhaseRms_A: 0,
    iPhasePeak_A: 0,
    pOut_W: 0,
    pOutAbs_W: 0,
    pIn_W: 0,
    efficiency_pct: 0,
    activeDutyAvg: 0,
    zeroDutyAvg: 0,
    losses: {
      outer: emptyGroup('外管 Q1/Q4'),
      inner: emptyGroup('内管 Q2/Q3'),
      clamp: null,
      semiconductorTotal_W: 0,
      lfCopperDc_W: 0,
      lfCopperAc_W: 0,
      lfCore_W: 0,
      lfTotal_W: 0,
      cDcEsr_W: 0,
      cfEsr_W: 0,
      capacitorTotal_W: 0,
      totalLoss_W: 0,
    },
    thermal: {
      tjOuter_C: 45,
      tjInner_C: 45,
      tjClamp_C: null,
      tInductor_C: 45,
      maxSemiconductorTj_C: 45,
      tjSpread_C: 0,
      overTempWarning125: false,
      overTempCritical150: false,
      overTempRunaway175: false,
      rdsOnOuterHot_mOhm: 0,
      rdsOnInnerHot_mOhm: 0,
      rdsOnClampHot_mOhm: 0,
      dcrHot_mOhm: 0,
    },
    magnetics: {
      phaseCount,
      lf_uH: 0,
      deltaILMax_A: 0,
      deltaILPeakAngle_A: 0,
      iLRms_A: 0,
      iLPeak_A: 0,
      iLHfRms_A: 0,
      bacMax_mT: 0,
      bpk_mT: 0,
      bsat_mT: 0,
      saturationRatio: 0,
      racOverRdc: 1,
    },
    busRipple: {
      iDcAvg_A: 0,
      iCdcPosRms_A: 0,
      iCdcNegRms_A: 0,
      iCdcPosHfRms_A: 0,
      iCdcPosLfRms_A: 0,
      iNpRms_A: 0,
      iNpLfRms_A: 0,
      deltaVnpPp_V: 0,
      deltaVdcPp_V: 0,
    },
    lineSlices: [],
  };
}

export function calculateNpc(params: NpcParams, numSteps = 180): NpcResult {
  const variant: NpcVariant =
    params.npcVariant === 'inpc' || params.npcVariant === 'anpc'
      ? params.npcVariant
      : 'tnpc';
  const phaseMode: NpcPhaseMode =
    params.phaseMode === 'single-phase' ? 'single-phase' : 'three-phase';
  const phaseCount = phaseMode === 'single-phase' ? 1 : 3;
  const effMod: NpcModulationMode =
    phaseCount === 1
      ? 'spwm'
      : params.modulationMode === 'spwm'
        ? 'spwm'
        : 'svpwm';

  const vDc = Number(params.vDc_V);
  const vGridRms = Number(params.vGridRms_V);
  const fGrid = Number(params.fGrid_Hz) || 50;
  const pOut = Number(params.pOut_W);
  const pf = Math.min(1, Math.max(0.1, Number(params.powerFactor) || 1));
  const fSw_kHz = Number(params.fSw_kHz);
  const fSw = fSw_kHz * 1e3;
  const tDead_s = Math.max(0, Number(params.tDead_ns)) * 1e-9;
  const tAmb = Number.isFinite(Number(params.tAmb_C)) ? Number(params.tAmb_C) : 45;
  const lf_uH = Number(params.lf_uH);
  const cDcHalf_F = Math.max(1e-6, (Number(params.cDcHalf_uF) || 1000) * 1e-6);
  const cDcEsr_Ohm = Math.max(0, Number(params.cDcEsr_mOhm)) * 1e-3;
  const cf_F = Math.max(0, Number(params.cf_uF)) * 1e-6;
  const cfEsr_Ohm = Math.max(0, Number(params.cfEsr_mOhm)) * 1e-3;

  if (!(vDc > 0)) return emptyResult(params, '直流母线电压 V_dc 必须大于 0 V。');
  if (!(vGridRms > 0)) return emptyResult(params, '交流电网电压 V_ac,rms 必须大于 0 V。');
  if (!(fSw_kHz > 0)) return emptyResult(params, '开关频率 f_sw 必须大于 0 kHz。');
  if (!(lf_uH > 0)) return emptyResult(params, '单相滤波电感 L_f 必须大于 0 µH。');
  if (!Number.isFinite(pOut)) return emptyResult(params, '传输功率 P_out 无效。');

  const isRectifier = pOut < -1e-3;
  const direction: 'inverter' | 'rectifier' | 'idle' =
    pOut > 1e-3 ? 'inverter' : isRectifier ? 'rectifier' : 'idle';
  const pOutAbs = Math.abs(pOut);
  const currentSign = isRectifier ? -1 : 1;

  const vPhaseRms = phaseCount === 3 ? vGridRms / Math.sqrt(3) : vGridRms;
  const vPhasePeak = Math.SQRT2 * vPhaseRms;
  const M = vPhasePeak / (vDc / 2);
  const modLimit = effMod === 'svpwm' ? 2 / Math.sqrt(3) : 1.0;

  const phi = Math.acos(pf);
  const iPhaseRms = pOutAbs / (phaseCount * vPhaseRms * pf);
  const iPhasePeak = Math.SQRT2 * iPhaseRms;
  const lf_H = lf_uH * 1e-6;

  // Device parameters
  const nParOuter = Math.max(1, Math.round(Number(params.nParallelOuter) || 1));
  const nParInner = Math.max(1, Math.round(Number(params.nParallelInner) || 1));
  const nParClamp = Math.max(1, Math.round(Number(params.nParallelClamp) || 1));
  const nParDiode = Math.max(1, Math.round(Number(params.nParallelDiode) || 1));

  const trOuter_s = Math.max(0, Number(params.trOuter_ns)) * 1e-9;
  const tfOuter_s = Math.max(0, Number(params.tfOuter_ns)) * 1e-9;
  const cossOuter_F = Math.max(0, Number(params.cossOuter_pF)) * 1e-12 * nParOuter;
  const qgOuter_C = Math.max(0, Number(params.qgOuter_nC)) * 1e-9 * nParOuter;
  const vgsOuter = Math.max(0, Number(params.vgsOuter_V));
  const vsdOuter = Math.max(0, Number(params.vsdOuter_V));
  const qrrOuter_C = Math.max(0, Number(params.qrrOuter_nC)) * 1e-9 * nParOuter;
  const rthOuter = Math.max(0.5, Number(params.rthOuter_CPerW) || 8);

  const trInner_s = Math.max(0, Number(params.trInner_ns)) * 1e-9;
  const tfInner_s = Math.max(0, Number(params.tfInner_ns)) * 1e-9;
  const cossInner_F = Math.max(0, Number(params.cossInner_pF)) * 1e-12 * nParInner;
  const qgInner_C = Math.max(0, Number(params.qgInner_nC)) * 1e-9 * nParInner;
  const vgsInner = Math.max(0, Number(params.vgsInner_V));
  const vsdInner = Math.max(0, Number(params.vsdInner_V));
  const qrrInner_C = Math.max(0, Number(params.qrrInner_nC)) * 1e-9 * nParInner;
  const rthInner = Math.max(0.5, Number(params.rthInner_CPerW) || 10);

  const trClamp_s = Math.max(0, Number(params.trClamp_ns)) * 1e-9;
  const tfClamp_s = Math.max(0, Number(params.tfClamp_ns)) * 1e-9;
  const cossClamp_F = Math.max(0, Number(params.cossClamp_pF)) * 1e-12 * nParClamp;
  const qgClamp_C = Math.max(0, Number(params.qgClamp_nC)) * 1e-9 * nParClamp;
  const vgsClamp = Math.max(0, Number(params.vgsClamp_V));
  const vsdClamp = Math.max(0, Number(params.vsdClamp_V));
  const qrrClamp_C = Math.max(0, Number(params.qrrClamp_nC)) * 1e-9 * nParClamp;
  const rthClamp = Math.max(0.5, Number(params.rthClamp_CPerW) || 10);

  const diodeVf = Math.max(0, Number(params.diodeVf_V));
  const diodeRd_Ohm = (Math.max(0, Number(params.diodeRd_mOhm)) * 1e-3) / nParDiode;
  const diodeQrr_C = Math.max(0, Number(params.diodeQrr_nC)) * 1e-9 * nParDiode;
  const diodeRth = Math.max(0.5, Number(params.diodeRth_CPerW) || 9);

  // Inductor magnetics parameters
  const lfTurns = Math.max(1, Math.round(Number(params.lfTurns) || 44));
  const lfAe_m2 = Math.max(1e-6, Number(params.lfAe_mm2) || 205.2) * 1e-6;
  const lfVe_m3 = Math.max(0, Number(params.lfVe_mm3) || 21525) * 1e-9;
  const lfDcr25_Ohm = Math.max(0, Number(params.lfDcr25_mOhm)) * 1e-3;
  const lfWireDia_m = Math.max(0.05, Number(params.lfWireDia_mm) || 0.4) * 1e-3;
  const lfRth = Math.max(0.5, Number(params.lfRth_CPerW) || 7);
  const mat = findMaterial(params.lfMaterialId);

  // Integrate over FULL line cycle [0, 2*pi) with N slices
  const N = Math.max(120, Math.round(numSteps));
  const dTheta = (2 * Math.PI) / N;
  const vSw = vDc / 2;
  const dDtFull = Math.min(0.25, 2 * tDead_s * fSw); // 2 transitions per switching period

  // Per-leg electrical accumulators (averaged over full cycle, later multiplied by phaseCount)
  let sumDutyActive = 0;
  let sumILRmsSq = 0;
  let sumILHfSq = 0;
  let deltaILMax = 0;
  let deltaILPeakAngle = 0;
  let iLPeak = 0;

  // Conduction integral accumulators (per leg, total for both positions in each group)
  let sumOuterI2 = 0; // ∫ i_outer^2 (active-state conduction of Q1+Q4)
  let sumInnerI2 = 0; // ∫ i_inner^2 (Q2+Q3)
  let sumClampI2 = 0; // ∫ i_clamp^2 (D5+D6 or Q5+Q6)
  let sumDiodeAbs = 0; // ∫ |i_diode| for INPC D5+D6

  // Dead-time body-diode accumulators (per leg, sum of |i| * d_dt)
  let sumDtOuterAbs = 0;
  let sumDtInnerAbs = 0;
  let sumDtClampAbs = 0;

  // Switching current & event accumulators (per leg)
  let sumOuterOnI = 0;
  let sumOuterOffI = 0;
  let sumOuterHardEvents = 0; // fraction of line cycle where outer switches hard
  let sumOuterQrrEvents = 0; // fraction of line cycle where complement diode recovers into outer

  let sumInnerOnI = 0;
  let sumInnerOffI = 0;
  let sumInnerHardEvents = 0;
  let sumInnerQrrEvents = 0;

  let sumClampOnI = 0;
  let sumClampOffI = 0;
  let sumClampHardEvents = 0;
  let sumClampQrrEvents = 0;

  // Store slice data for waveforms & core loss integration & bus ripple
  const deltaIProfile = new Array<number>(N);
  const cycleCache: SwitchCycleResult[] = new Array(N);

  for (let k = 0; k < N; k++) {
    const theta = (k + 0.5) * dTheta;
    const cyc = solvePdPwmSwitchingCycle(
      theta,
      M,
      vDc,
      lf_H,
      fSw,
      iPhasePeak,
      phi,
      currentSign,
      phaseCount,
      effMod,
    );
    cycleCache[k] = cyc;

    const mA = cyc.m[0];
    const dAct = Math.abs(mA);
    const dZero = Math.max(0, 1 - dAct);
    const posHalf = mA >= 0;

    deltaIProfile[k] = cyc.deltaIA;
    if (cyc.deltaIA > deltaILMax) deltaILMax = cyc.deltaIA;
    const instPk = Math.max(Math.abs(cyc.iAPeak), Math.abs(cyc.iAValley));
    if (instPk > iLPeak) iLPeak = instPk;
    if (k === Math.floor(N / 4)) deltaILPeakAngle = cyc.deltaIA;

    sumDutyActive += dAct;
    sumILHfSq += cyc.iAHfSq;
    sumILRmsSq += cyc.iFund[0] * cyc.iFund[0] + cyc.iAHfSq;

    // Dead-time fraction applied to freewheeling interval
    const dDt = Math.min(dZero, dAct, dDtFull);
    const syncZeroScale = dZero > 1e-9 ? Math.max(0, (dZero - dDt) / dZero) : 0;
    const syncActScale = dAct > 1e-9 ? Math.max(0, (dAct - dDt) / dAct) : 0;

    // Effective signed power flow current in phase A at this slice:
    // > 0 means power leaving DC rail into AC (inverter quadrant); < 0 means AC feeding DC rail (rectifier quadrant)
    const signHalf = posHalf ? 1 : -1;
    const iEffFund = signHalf * cyc.iFund[0];
    const iEffEnter = signHalf * cyc.iAAtEnterActive;
    const iEffLeave = signHalf * cyc.iAAtLeaveActive;
    const iAbsAvg = Math.abs(cyc.iFund[0]);
    const hasCurrent = iAbsAvg > 1e-4 || cyc.deltaIA > 1e-4;

    if (variant === 'tnpc') {
      // TNPC:
      // State P/N: 1 outer switch (Q1 or Q4) carries i_L
      // State O: 2 series inner switches (Q2 + Q3) carry i_L (during dead-time, 1 channel + 1 body diode)
      if (iEffFund >= 0) {
        // Inverter quadrant: Q1/Q4 hard switches; Q2/Q3 synchronous freewheeling
        sumOuterI2 += cyc.iAActiveSq;
        // 2 series switches during sync zero state + 1 channel during deadtime
        sumInnerI2 += 2 * cyc.iAZeroSq * syncZeroScale + cyc.iAZeroSq * (1 - syncZeroScale);
        sumDtInnerAbs += dDt * iAbsAvg;

        if (hasCurrent) {
          sumOuterOnI += Math.max(0, iEffEnter);
          sumOuterOffI += Math.max(0, iEffLeave);
          sumOuterHardEvents += 1;
          if (iEffEnter > 1e-4) sumOuterQrrEvents += 1;
        }
      } else {
        // Rectifier quadrant: Q3/Q2 hard switches; Q1/Q4 synchronous rectification
        sumOuterI2 += cyc.iAActiveSq * syncActScale;
        sumDtOuterAbs += dDt * iAbsAvg;
        sumInnerI2 += 2 * cyc.iAZeroSq;

        if (hasCurrent) {
          sumInnerOnI += Math.max(0, -iEffLeave);
          sumInnerOffI += Math.max(0, -iEffEnter);
          sumInnerHardEvents += 1;
          if (-iEffLeave > 1e-4) sumInnerQrrEvents += 1;
        }
      }
    } else if (variant === 'inpc') {
      // INPC:
      // State P/N: 2 series MOSFETs (Q1+Q2 or Q3+Q4) -> 1 outer + 1 inner
      // State O: 1 inner MOSFET + 1 clamping diode (D5+Q2 if i_L>0, D6+Q3 if i_L<0)
      sumClampI2 += cyc.iAZeroSq; // R_d * i^2 on D5/D6
      sumDiodeAbs += cyc.iAZeroAbs; // V_f * |i| on D5/D6

      if (iEffFund >= 0) {
        // Inverter quadrant: Q1/Q4 hard switches against D5/D6; Q2/Q3 conducts in BOTH active & zero states!
        sumOuterI2 += cyc.iAActiveSq;
        sumInnerI2 += cyc.iAActiveSq + cyc.iAZeroSq;
        if (hasCurrent) {
          sumOuterOnI += Math.max(0, iEffEnter);
          sumOuterOffI += Math.max(0, iEffLeave);
          sumOuterHardEvents += 1;
          if (iEffEnter > 1e-4) sumOuterQrrEvents += 1;
        }
      } else {
        // Rectifier quadrant:
        // State O: Q3+D6 (in pos half) -> inner MOSFET Q3 switches hard against Q1/Q2!
        // State P: Q1+Q2 synchronous rectification (during dead-time, Q1 & Q2 body diodes conduct!)
        sumOuterI2 += cyc.iAActiveSq * syncActScale;
        sumInnerI2 += cyc.iAActiveSq * syncActScale + cyc.iAZeroSq;
        sumDtOuterAbs += dDt * iAbsAvg;
        sumDtInnerAbs += dDt * iAbsAvg;
        if (hasCurrent) {
          sumInnerOnI += Math.max(0, -iEffLeave);
          sumInnerOffI += Math.max(0, -iEffEnter);
          sumInnerHardEvents += 1;
          if (-iEffLeave > 1e-4) sumInnerQrrEvents += 1;
        }
      }
    } else {
      // ANPC (Dual-path active zero-state clamping):
      // State P/N: 1 outer + 1 inner (Q1+Q2 or Q3+Q4)
      // State O: BOTH upper (Q5+Q2) and lower (Q6+Q3) zero paths conduct in parallel!
      //   Each branch carries i_L / 2 -> 2 * (i_L/2)^2 * R = 0.5 * i_L^2 * R for inner AND 0.5 * i_L^2 * R for clamp!
      if (iEffFund >= 0) {
        // Inverter quadrant: Q1/Q4 hard switches; Q5/Q6 & Q2/Q3 dual-path synchronous freewheeling
        sumOuterI2 += cyc.iAActiveSq;
        sumInnerI2 += cyc.iAActiveSq + 0.5 * cyc.iAZeroSq * syncZeroScale + cyc.iAZeroSq * (1 - syncZeroScale);
        sumClampI2 += 0.5 * cyc.iAZeroSq * syncZeroScale;
        sumDtClampAbs += dDt * iAbsAvg; // Q5/Q6 body diode during dead-time
        if (hasCurrent) {
          sumOuterOnI += Math.max(0, iEffEnter);
          sumOuterOffI += Math.max(0, iEffLeave);
          sumOuterHardEvents += 1;
          if (iEffEnter > 1e-4) sumOuterQrrEvents += 1;
        }
      } else {
        // Rectifier quadrant: Q5/Q6 active clamp hard switches; Q1/Q4 & Q2/Q3 synchronous rectification
        sumOuterI2 += cyc.iAActiveSq * syncActScale;
        sumInnerI2 += cyc.iAActiveSq + 0.5 * cyc.iAZeroSq;
        sumClampI2 += 0.5 * cyc.iAZeroSq;
        sumDtOuterAbs += dDt * iAbsAvg; // Q1/Q4 body diode during dead-time
        if (hasCurrent) {
          sumClampOnI += Math.max(0, -iEffLeave);
          sumClampOffI += Math.max(0, -iEffEnter);
          sumClampHardEvents += 1;
          if (-iEffLeave > 1e-4) sumClampQrrEvents += 1;
        }
      }
    }
  }

  // Average per-leg electrical quantities
  const avgDutyActive = sumDutyActive / N;
  const iLRms = Math.sqrt(sumILRmsSq / N);
  const iLHfRms = Math.sqrt(sumILHfSq / N);

  const avgOuterI2 = sumOuterI2 / N;
  const avgInnerI2 = sumInnerI2 / N;
  const avgClampI2 = sumClampI2 / N;
  const avgDiodeAbs = sumDiodeAbs / N;

  const avgDtOuterAbs = sumDtOuterAbs / N;
  const avgDtInnerAbs = sumDtInnerAbs / N;
  const avgDtClampAbs = sumDtClampAbs / N;

  const avgOuterOnI = sumOuterOnI / N;
  const avgOuterOffI = sumOuterOffI / N;
  const outerHardFrac = sumOuterHardEvents / N;
  const outerQrrFrac = sumOuterQrrEvents / N;

  const avgInnerOnI = sumInnerOnI / N;
  const avgInnerOffI = sumInnerOffI / N;
  const innerHardFrac = sumInnerHardEvents / N;
  const innerQrrFrac = sumInnerQrrEvents / N;

  const avgClampOnI = sumClampOnI / N;
  const avgClampOffI = sumClampOffI / N;
  const clampHardFrac = sumClampHardEvents / N;
  const clampQrrFrac = sumClampQrrEvents / N;

  // Temperature-independent switching, Coss, Qrr, dead-time, and gate-drive losses (total across all phases)
  // Outer Q1/Q4
  const outerSwOn_W = phaseCount * (0.5 * vSw * avgOuterOnI * trOuter_s * fSw);
  const outerSwOff_W = phaseCount * (0.5 * vSw * avgOuterOffI * tfOuter_s * fSw);
  const compCossForOuter =
    variant === 'tnpc'
      ? cossInner_F
      : variant === 'anpc'
        ? cossClamp_F
        : 0;
  const outerCoss_W =
    phaseCount * (0.5 * (cossOuter_F + compCossForOuter) * vSw * vSw * fSw * outerHardFrac);
  const compQrrForOuter =
    variant === 'tnpc'
      ? qrrInner_C
      : variant === 'inpc'
        ? diodeQrr_C
        : qrrClamp_C;
  const outerQrr_W = phaseCount * (compQrrForOuter * vSw * fSw * outerQrrFrac);
  const outerDt_W = phaseCount * (vsdOuter * avgDtOuterAbs);
  const outerGate_W = phaseCount * (qgOuter_C * vgsOuter * fSw);

  // Inner Q2/Q3
  const innerSwOn_W = phaseCount * (0.5 * vSw * avgInnerOnI * trInner_s * fSw);
  const innerSwOff_W = phaseCount * (0.5 * vSw * avgInnerOffI * tfInner_s * fSw);
  const innerCoss_W =
    phaseCount * (0.5 * (cossInner_F + cossOuter_F) * vSw * vSw * fSw * innerHardFrac);
  const innerQrr_W = phaseCount * (qrrOuter_C * vSw * fSw * innerQrrFrac);
  const innerDt_W = phaseCount * (vsdInner * avgDtInnerAbs);
  const innerGate_W = phaseCount * (qgInner_C * vgsInner * (fSw + 2 * fGrid));

  // Clamp group (D5/D6 for INPC, Q5/Q6 for ANPC, null for TNPC)
  const clampSwOn_W =
    variant === 'anpc' ? phaseCount * (0.5 * vSw * avgClampOnI * trClamp_s * fSw) : 0;
  const clampSwOff_W =
    variant === 'anpc' ? phaseCount * (0.5 * vSw * avgClampOffI * tfClamp_s * fSw) : 0;
  const clampCoss_W =
    variant === 'anpc'
      ? phaseCount * (0.5 * (cossClamp_F + cossOuter_F) * vSw * vSw * fSw * clampHardFrac)
      : 0;
  const clampQrr_W =
    variant === 'anpc' ? phaseCount * (qrrOuter_C * vSw * fSw * clampQrrFrac) : 0;
  const clampDt_W = variant === 'anpc' ? phaseCount * (vsdClamp * avgDtClampAbs) : 0;
  const clampGate_W =
    variant === 'anpc' ? phaseCount * (qgClamp_C * vgsClamp * (fSw + 2 * fGrid)) : 0;

  // AC filter capacitor Cf ESR loss (per phase * phaseCount)
  const iCfFundRms = 2 * Math.PI * fGrid * cf_F * vPhaseRms;
  const cfEsr_W = phaseCount * (iCfFundRms * iCfFundRms + sumILHfSq / N) * cfEsr_Ohm;

  // Pre-compute initial DC bus current estimate for capacitor ESR loss (refined after thermal convergence)
  let iDcAvgEst = pOut / vDc;
  const computeBusRippleMetrics = (iDcAvg: number) => {
    let sumCdcPosSq = 0;
    let sumCdcNegSq = 0;
    let sumCdcPosLfSq = 0;
    let sumNpSq = 0;
    let sumNpLfSq = 0;

    for (let k = 0; k < N; k++) {
      const cyc = cycleCache[k];
      // i_Cdc+ = I_dc - i_P -> E[i_Cdc+^2] = I_dc^2 - 2*I_dc*E[i_P] + E[i_P^2]
      const cPosSq = Math.max(0, iDcAvg * iDcAvg - 2 * iDcAvg * cyc.iPMean + cyc.iPSqMean);
      // i_Cdc- = I_dc + i_N -> E[i_Cdc-^2] = I_dc^2 + 2*I_dc*E[i_N] + E[i_N^2]
      const cNegSq = Math.max(0, iDcAvg * iDcAvg + 2 * iDcAvg * cyc.iNMean + cyc.iNSqMean);
      const cPosLf = iDcAvg - cyc.iPMean;

      sumCdcPosSq += cPosSq;
      sumCdcNegSq += cNegSq;
      sumCdcPosLfSq += cPosLf * cPosLf;
      sumNpSq += cyc.iNpSqMean;
      sumNpLfSq += cyc.iNpMean * cyc.iNpMean;
    }

    const iCdcPosRms = Math.sqrt(sumCdcPosSq / N);
    const iCdcNegRms = Math.sqrt(sumCdcNegSq / N);
    const iCdcPosLfRms = Math.sqrt(sumCdcPosLfSq / N);
    const iCdcPosHfRms = Math.sqrt(Math.max(0, sumCdcPosSq / N - sumCdcPosLfSq / N));
    const iNpRms = Math.sqrt(sumNpSq / N);
    const iNpLfRms = Math.sqrt(sumNpLfSq / N);
    return {
      iCdcPosRms,
      iCdcNegRms,
      iCdcPosLfRms,
      iCdcPosHfRms,
      iNpRms,
      iNpLfRms,
    };
  };

  // Electro-thermal coupled iteration (6 iterations for tight convergence)
  let tjOuter = tAmb + 20;
  let tjInner = tAmb + 20;
  let tjClamp = tAmb + 15;
  let tInd = tAmb + 20;

  let rdsOuterHot_Ohm = 0;
  let rdsInnerHot_Ohm = 0;
  let rdsClampHot_Ohm = 0;
  let dcrHot_Ohm = 0;
  let racOverRdc = 1;

  let outerCond_W = 0;
  let innerCond_W = 0;
  let clampCond_W = 0;
  let lfCopperDc_W = 0;
  let lfCopperAc_W = 0;
  let lfCore_W = 0;

  const totalOuterDevices = 2 * phaseCount * nParOuter;
  const totalInnerDevices = 2 * phaseCount * nParInner;
  const totalClampDevices =
    variant === 'inpc'
      ? 2 * phaseCount * nParDiode
      : variant === 'anpc'
        ? 2 * phaseCount * nParClamp
        : 0;

  for (let iter = 0; iter < 6; iter++) {
    const kOut = Math.max(
      0.5,
      1 + (Number(params.alphaOuter_pctPerC) / 100) * (tjOuter - 25),
    );
    rdsOuterHot_Ohm =
      (Math.max(0, Number(params.rdsOnOuter_mOhm)) * 1e-3 * kOut) / nParOuter;

    const kIn = Math.max(
      0.5,
      1 + (Number(params.alphaInner_pctPerC) / 100) * (tjInner - 25),
    );
    rdsInnerHot_Ohm =
      (Math.max(0, Number(params.rdsOnInner_mOhm)) * 1e-3 * kIn) / nParInner;

    const kCl = Math.max(
      0.5,
      1 + (Number(params.alphaClamp_pctPerC) / 100) * (tjClamp - 25),
    );
    rdsClampHot_Ohm =
      (Math.max(0, Number(params.rdsOnClamp_mOhm)) * 1e-3 * kCl) / nParClamp;

    const kCu = Math.max(0.5, 1 + 0.00393 * (tInd - 25));
    dcrHot_Ohm = lfDcr25_Ohm * kCu;
    const rhoHot = 1.724e-8 * kCu;
    const deltaSkin = skinDepth_m(rhoHot, fSw);
    racOverRdc = roundWireFr(lfWireDia_m, deltaSkin);

    outerCond_W = phaseCount * avgOuterI2 * rdsOuterHot_Ohm;
    innerCond_W = phaseCount * avgInnerI2 * rdsInnerHot_Ohm;

    if (variant === 'inpc') {
      clampCond_W = phaseCount * (diodeVf * avgDiodeAbs + diodeRd_Ohm * avgClampI2);
    } else if (variant === 'anpc') {
      clampCond_W = phaseCount * avgClampI2 * rdsClampHot_Ohm;
    } else {
      clampCond_W = 0;
    }

    // Inductor copper (fundamental + HF ripple with Fr) & core loss
    lfCopperDc_W = phaseCount * iPhaseRms * iPhaseRms * dcrHot_Ohm;
    lfCopperAc_W = phaseCount * (sumILHfSq / N) * dcrHot_Ohm * racOverRdc;

    if (params.lfLossMode === 'catalog' && mat && lfVe_m3 > 0) {
      const alpha = mat.steinmetz_alpha ?? 1.4;
      const beta = mat.steinmetz_beta ?? 2.6;
      const pcvAnchor = interpByTemp(mat.pcv_kW_per_m3, tInd);
      const kSt = pcvAnchor / (Math.pow(100, alpha) * Math.pow(200, beta));
      let sumCoreSingle = 0;
      for (let k = 0; k < N; k++) {
        const bac_mT = ((lf_H * deltaIProfile[k]) / (2 * lfTurns * lfAe_m2)) * 1e3;
        const pv =
          kSt * Math.pow(fSw_kHz, alpha) * Math.pow(Math.max(0, bac_mT), beta);
        sumCoreSingle += pv * 1e3 * lfVe_m3;
      }
      lfCore_W = phaseCount * (sumCoreSingle / N);
    } else {
      lfCore_W = phaseCount * Math.max(0, Number(params.lfCoreLossManual_W));
    }

    const outerDieTotal =
      outerCond_W + outerSwOn_W + outerSwOff_W + outerCoss_W + outerQrr_W + outerDt_W;
    const innerDieTotal =
      innerCond_W + innerSwOn_W + innerSwOff_W + innerCoss_W + innerQrr_W + innerDt_W;
    const clampDieTotal =
      clampCond_W + clampSwOn_W + clampSwOff_W + clampCoss_W + clampQrr_W + clampDt_W;
    const lfTotal = lfCopperDc_W + lfCopperAc_W + lfCore_W;

    tjOuter = Math.min(250, tAmb + (outerDieTotal / totalOuterDevices) * rthOuter);
    tjInner = Math.min(250, tAmb + (innerDieTotal / totalInnerDevices) * rthInner);
    if (variant === 'inpc') {
      tjClamp = Math.min(250, tAmb + (clampDieTotal / totalClampDevices) * diodeRth);
    } else if (variant === 'anpc') {
      tjClamp = Math.min(250, tAmb + (clampDieTotal / totalClampDevices) * rthClamp);
    } else {
      tjClamp = tAmb;
    }
    tInd = Math.min(250, tAmb + (lfTotal / phaseCount) * lfRth);
  }

  // Finalize semiconductor group summaries
  const outerDieTotal_W =
    outerCond_W + outerSwOn_W + outerSwOff_W + outerCoss_W + outerQrr_W + outerDt_W;
  const outerTotal_W = outerDieTotal_W + outerGate_W;
  const innerDieTotal_W =
    innerCond_W + innerSwOn_W + innerSwOff_W + innerCoss_W + innerQrr_W + innerDt_W;
  const innerTotal_W = innerDieTotal_W + innerGate_W;
  const clampDieTotal_W =
    clampCond_W + clampSwOn_W + clampSwOff_W + clampCoss_W + clampQrr_W + clampDt_W;
  const clampTotal_W = clampDieTotal_W + clampGate_W;

  const outerGroup: NpcDeviceGroupLoss = {
    label: variant === 'tnpc' ? '外管 Q1/Q4 (耐压 V_dc)' : '外管 Q1/Q4 (耐压 V_dc/2)',
    deviceCountTotal: totalOuterDevices,
    positionsPerLeg: 2,
    nParallel: nParOuter,
    vBlock_V: variant === 'tnpc' ? vDc : vDc / 2,
    vSw_V: vSw,
    vRated_V: Number(params.vdsMaxOuter_V) || 650,
    cond_W: outerCond_W,
    swOn_W: outerSwOn_W,
    swOff_W: outerSwOff_W,
    coss_W: outerCoss_W,
    qrr_W: outerQrr_W,
    deadTime_W: outerDt_W,
    gate_W: outerGate_W,
    dieLossTotal_W: outerDieTotal_W,
    total_W: outerTotal_W,
    perDeviceDieLoss_W: outerDieTotal_W / totalOuterDevices,
    tj_C: tjOuter,
    rdsHot_mOhm: rdsOuterHot_Ohm * 1e3 * nParOuter,
    iRmsPerPos_A: Math.sqrt(avgOuterI2 / 2),
  };

  const innerGroup: NpcDeviceGroupLoss = {
    label: variant === 'tnpc' ? '中点钳位管 Q2/Q3 (耐压 V_dc/2)' : '内管 Q2/Q3 (耐压 V_dc/2)',
    deviceCountTotal: totalInnerDevices,
    positionsPerLeg: 2,
    nParallel: nParInner,
    vBlock_V: vDc / 2,
    vSw_V: vSw,
    vRated_V: Number(params.vdsMaxInner_V) || 650,
    cond_W: innerCond_W,
    swOn_W: innerSwOn_W,
    swOff_W: innerSwOff_W,
    coss_W: innerCoss_W,
    qrr_W: innerQrr_W,
    deadTime_W: innerDt_W,
    gate_W: innerGate_W,
    dieLossTotal_W: innerDieTotal_W,
    total_W: innerTotal_W,
    perDeviceDieLoss_W: innerDieTotal_W / totalInnerDevices,
    tj_C: tjInner,
    rdsHot_mOhm: rdsInnerHot_Ohm * 1e3 * nParInner,
    iRmsPerPos_A: Math.sqrt(avgInnerI2 / 2),
  };

  const clampGroup: NpcDeviceGroupLoss | null =
    variant === 'tnpc'
      ? null
      : {
          label:
            variant === 'inpc'
              ? '钳位二极管 D5/D6 (耐压 V_dc/2)'
              : '有源钳位管 Q5/Q6 (耐压 V_dc/2)',
          deviceCountTotal: totalClampDevices,
          positionsPerLeg: 2,
          nParallel: variant === 'inpc' ? nParDiode : nParClamp,
          vBlock_V: vDc / 2,
          vSw_V: vSw,
          vRated_V:
            variant === 'inpc'
              ? Number(params.diodeVmax_V) || 650
              : Number(params.vdsMaxClamp_V) || 650,
          cond_W: clampCond_W,
          swOn_W: clampSwOn_W,
          swOff_W: clampSwOff_W,
          coss_W: clampCoss_W,
          qrr_W: clampQrr_W,
          deadTime_W: clampDt_W,
          gate_W: clampGate_W,
          dieLossTotal_W: clampDieTotal_W,
          total_W: clampTotal_W,
          perDeviceDieLoss_W: clampDieTotal_W / totalClampDevices,
          tj_C: tjClamp,
          rdsHot_mOhm:
            variant === 'inpc'
              ? diodeRd_Ohm * 1e3 * nParDiode
              : rdsClampHot_Ohm * 1e3 * nParClamp,
          iRmsPerPos_A: Math.sqrt(avgClampI2 / 2),
        };

  const semiconductorTotal_W =
    outerTotal_W + innerTotal_W + (clampGroup ? clampGroup.total_W : 0);
  const lfTotal_W = lfCopperDc_W + lfCopperAc_W + lfCore_W;

  // Bus ripple & DC-link capacitor ESR loss (one refinement pass with loss-adjusted I_dc)
  const preBus = computeBusRippleMetrics(iDcAvgEst);
  const preCdcEsr =
    (preBus.iCdcPosRms * preBus.iCdcPosRms + preBus.iCdcNegRms * preBus.iCdcNegRms) *
    cDcEsr_Ohm;
  const preTotalLoss = semiconductorTotal_W + lfTotal_W + preCdcEsr + cfEsr_W;
  const iDcAvgFinal = isRectifier
    ? -pOutAbs / vDc
    : direction === 'idle'
      ? 0
      : (pOutAbs + preTotalLoss) / vDc;
  // Note: for exact power balance of the ideal lossless bridge currents i_P, i_N vs DC source I_dc:
  // Mean of i_P over a line cycle equals P_out / V_dc (ideal power transfer); use exact mean of i_P for zero-DC-offset capacitor ripple!
  let meanIPBridge = 0;
  let meanINBridge = 0;
  for (let k = 0; k < N; k++) {
    meanIPBridge += cycleCache[k].iPMean;
    meanINBridge += cycleCache[k].iNMean;
  }
  meanIPBridge /= N;
  meanINBridge /= N;
  const iDcForCap = 0.5 * (meanIPBridge - meanINBridge); // exact DC component balancing split capacitors!
  const finalBus = computeBusRippleMetrics(iDcForCap);
  const cDcEsr_W =
    (finalBus.iCdcPosRms * finalBus.iCdcPosRms +
      finalBus.iCdcNegRms * finalBus.iCdcNegRms) *
    cDcEsr_Ohm;
  const capacitorTotal_W = cDcEsr_W + cfEsr_W;
  const totalLoss_W = semiconductorTotal_W + lfTotal_W + capacitorTotal_W;

  const pIn_W = pOutAbs + totalLoss_W;
  const efficiency_pct = pIn_W > 1e-6 && pOutAbs > 1e-6 ? (pOutAbs / pIn_W) * 100 : 0;

  // Compute low-frequency capacitor voltage ripples Δv_Cdc+, Δv_Cdc-, Δv_NP over 0..360°
  const dtSlice_s = 1 / (fGrid * N);
  const vCdcPosRaw = new Array<number>(N);
  const vCdcNegRaw = new Array<number>(N);
  let accPos = 0;
  let accNeg = 0;
  for (let k = 0; k < N; k++) {
    const cyc = cycleCache[k];
    const iCpos = iDcForCap - cyc.iPMean;
    const iCneg = iDcForCap + cyc.iNMean;
    accPos += (iCpos * dtSlice_s) / cDcHalf_F;
    accNeg += (iCneg * dtSlice_s) / cDcHalf_F;
    vCdcPosRaw[k] = accPos;
    vCdcNegRaw[k] = accNeg;
  }
  const meanVpos = vCdcPosRaw.reduce((s, v) => s + v, 0) / N;
  const meanVneg = vCdcNegRaw.reduce((s, v) => s + v, 0) / N;
  let vNpMin = Infinity;
  let vNpMax = -Infinity;
  let vDcMin = Infinity;
  let vDcMax = -Infinity;

  const tGrid_ms = 1000 / fGrid;
  const lineSlices: NpcLineSlice[] = [];
  for (let k = 0; k < N; k++) {
    const cyc = cycleCache[k];
    const theta_deg = ((k + 0.5) * 360) / N;
    const theta = (theta_deg * Math.PI) / 180;
    const dvPos = vCdcPosRaw[k] - meanVpos;
    const dvNeg = vCdcNegRaw[k] - meanVneg;
    const dvNp = 0.5 * (dvNeg - dvPos);
    const dvDc = dvPos + dvNeg;
    if (dvNp < vNpMin) vNpMin = dvNp;
    if (dvNp > vNpMax) vNpMax = dvNp;
    if (dvDc < vDcMin) vDcMin = dvDc;
    if (dvDc > vDcMax) vDcMax = dvDc;

    const iCposLf = iDcForCap - cyc.iPMean;
    const iCnegLf = iDcForCap + cyc.iNMean;
    const iCposRms = Math.sqrt(
      Math.max(0, iDcForCap * iDcForCap - 2 * iDcForCap * cyc.iPMean + cyc.iPSqMean),
    );
    const iNpRmsLocal = Math.sqrt(Math.max(0, cyc.iNpSqMean));

    lineSlices.push({
      theta_deg,
      time_ms: ((k + 0.5) * tGrid_ms) / N,
      vGridA_V: vPhasePeak * Math.sin(theta),
      vRefA_V: cyc.m[0] * (vDc / 2),
      mA: cyc.m[0],
      dutyActive: Math.abs(cyc.m[0]),
      iLFundA_A: cyc.iFund[0],
      deltaILA_A: cyc.deltaIA,
      iLUpperA_A: cyc.iAPeak,
      iLLowerA_A: cyc.iAValley,
      iCdcPosLf_A: iCposLf,
      iCdcNegLf_A: iCnegLf,
      iNpLf_A: cyc.iNpMean,
      iCdcPosRms_A: iCposRms,
      iNpRms_A: iNpRmsLocal,
      deltaVnp_V: dvNp,
      deltaVdc_V: dvDc,
    });
  }
  const deltaVnpPp_V = vNpMax > vNpMin ? vNpMax - vNpMin : 0;
  const deltaVdcPp_V = vDcMax > vDcMin ? vDcMax - vDcMin : 0;

  // Magnetics saturation metrics
  const bacMax_mT = ((lf_H * deltaILMax) / (2 * lfTurns * lfAe_m2)) * 1e3;
  const bpk_mT = ((lf_H * iLPeak) / (lfTurns * lfAe_m2)) * 1e3;
  const bsat_mT = mat ? interpByTemp(mat.bs_mT, tInd) : 390;
  const saturationRatio = bsat_mT > 0 ? bpk_mT / bsat_mT : 0;

  // Thermal summary
  const activeTjs =
    clampGroup !== null ? [tjOuter, tjInner, tjClamp] : [tjOuter, tjInner];
  const maxSemiconductorTj_C = Math.max(...activeTjs);
  const minSemiconductorTj_C = Math.min(...activeTjs);
  const tjSpread_C = maxSemiconductorTj_C - minSemiconductorTj_C;

  // Engineering warnings
  const warnings: NpcWarning[] = [];
  if (M > modLimit + 1e-4) {
    warnings.push({
      severity: 'error',
      message: `调制度 M = ${M.toFixed(3)} 超过线性调制上限 ${modLimit.toFixed(3)}（${effMod.toUpperCase()}），将进入过调制波形畸变区，请提高 V_dc 或切换 SVPWM。`,
    });
  } else if (M > modLimit * 0.94) {
    warnings.push({
      severity: 'warning',
      message: `调制度 M = ${M.toFixed(3)} 接近上限 ${modLimit.toFixed(3)}，死区与滤波电感压降可能导致波峰削顶。`,
    });
  }

  // Voltage blocking margin checks (TNPC outer blocks V_dc; all others block V_dc/2)
  const checkVoltageMargin = (grp: NpcDeviceGroupLoss) => {
    if (grp.vRated_V < grp.vBlock_V) {
      warnings.push({
        severity: 'error',
        message: `${grp.label} 额定耐压 ${grp.vRated_V}V 低于关断阻断电压 ${grp.vBlock_V.toFixed(0)}V（耐压超限！），请更换更高耐压器件。`,
      });
    } else if (grp.vRated_V < grp.vBlock_V * 1.25) {
      warnings.push({
        severity: 'warning',
        message: `${grp.label} 额定耐压 ${grp.vRated_V}V 低于 1.25×阻断电压 (${(grp.vBlock_V * 1.25).toFixed(0)}V)，建议保留 ≥25% 耐压裕量。`,
      });
    }
  };
  checkVoltageMargin(outerGroup);
  checkVoltageMargin(innerGroup);
  if (clampGroup) checkVoltageMargin(clampGroup);

  if (params.lfLossMode === 'catalog') {
    if (saturationRatio >= 1.0) {
      warnings.push({
        severity: 'error',
        message: `滤波电感磁芯饱和风险：B_pk = ${bpk_mT.toFixed(0)} mT ≥ B_sat (${bsat_mT.toFixed(0)} mT)，建议增加匝数或选用更大磁芯。`,
      });
    } else if (saturationRatio >= 0.8) {
      warnings.push({
        severity: 'warning',
        message: `滤波电感磁密偏高：B_pk = ${bpk_mT.toFixed(0)} mT 已达 B_sat 的 ${(saturationRatio * 100).toFixed(0)}%，建议保留 ≥20% 饱和裕量。`,
      });
    }
  }

  if (maxSemiconductorTj_C >= 175) {
    warnings.push({
      severity: 'error',
      message: `功率器件严重过温/热失控风险（最高结温 ${maxSemiconductorTj_C.toFixed(1)}°C ≥ 175°C），请增加并联管数或降低热阻 R_thJA！`,
    });
  } else if (maxSemiconductorTj_C >= 150) {
    warnings.push({
      severity: 'warning',
      message: `功率器件结温超限（最高 ${maxSemiconductorTj_C.toFixed(1)}°C ≥ 150°C），建议优化散热或增加并联管数。`,
    });
  } else if (maxSemiconductorTj_C >= 125) {
    warnings.push({
      severity: 'warning',
      message: `功率器件估算结温偏高（最高 ${maxSemiconductorTj_C.toFixed(1)}°C，外管 ${tjOuter.toFixed(1)}°C / 内管 ${tjInner.toFixed(1)}°C${clampGroup ? ` / 钳位 ${tjClamp.toFixed(1)}°C` : ''}）。`,
    });
  }

  return {
    valid: true,
    warnings,
    variant,
    phaseMode,
    phaseCount,
    effectiveModulation: effMod,
    direction,
    modulationIndex: M,
    modulationLimit: modLimit,
    vPhaseRms_V: vPhaseRms,
    vPhasePeak_V: vPhasePeak,
    iPhaseRms_A: iPhaseRms,
    iPhasePeak_A: iPhasePeak,
    pOut_W: pOut,
    pOutAbs_W: pOutAbs,
    pIn_W,
    efficiency_pct,
    activeDutyAvg: avgDutyActive,
    zeroDutyAvg: Math.max(0, 1 - avgDutyActive),
    losses: {
      outer: outerGroup,
      inner: innerGroup,
      clamp: clampGroup,
      semiconductorTotal_W,
      lfCopperDc_W,
      lfCopperAc_W,
      lfCore_W,
      lfTotal_W,
      cDcEsr_W,
      cfEsr_W,
      capacitorTotal_W,
      totalLoss_W,
    },
    thermal: {
      tjOuter_C: tjOuter,
      tjInner_C: tjInner,
      tjClamp_C: clampGroup ? tjClamp : null,
      tInductor_C: tInd,
      maxSemiconductorTj_C,
      tjSpread_C,
      overTempWarning125: maxSemiconductorTj_C >= 125,
      overTempCritical150: maxSemiconductorTj_C >= 150,
      overTempRunaway175: maxSemiconductorTj_C >= 175,
      rdsOnOuterHot_mOhm: rdsOuterHot_Ohm * 1e3 * nParOuter,
      rdsOnInnerHot_mOhm: rdsInnerHot_Ohm * 1e3 * nParInner,
      rdsOnClampHot_mOhm: rdsClampHot_Ohm * 1e3 * nParClamp,
      dcrHot_mOhm: dcrHot_Ohm * 1e3,
    },
    magnetics: {
      phaseCount,
      lf_uH,
      deltaILMax_A: deltaILMax,
      deltaILPeakAngle_A: deltaILPeakAngle,
      iLRms_A: iLRms,
      iLPeak_A: iLPeak,
      iLHfRms_A: iLHfRms,
      bacMax_mT,
      bpk_mT,
      bsat_mT,
      saturationRatio,
      racOverRdc,
    },
    busRipple: {
      iDcAvg_A: iDcAvgFinal,
      iCdcPosRms_A: finalBus.iCdcPosRms,
      iCdcNegRms_A: finalBus.iCdcNegRms,
      iCdcPosHfRms_A: finalBus.iCdcPosHfRms,
      iCdcPosLfRms_A: finalBus.iCdcPosLfRms,
      iNpRms_A: finalBus.iNpRms,
      iNpLfRms_A: finalBus.iNpLfRms,
      deltaVnpPp_V,
      deltaVdcPp_V,
    },
    lineSlices,
  };
}

/**
 * High-Frequency Microscope: synthesize exact 2 switching cycles at a given line-cycle phase angle theta_deg.
 * Computes exact PD-PWM 3-level pole voltage, inductor current, device currents, and DC-link / neutral-point ripple currents!
 */
export function synthesizeNpcHfWaveforms(
  params: NpcParams,
  theta_deg = 90,
  cycles = 2,
  pointsPerCycle = 160,
): NpcHfWaveforms {
  const variant: NpcVariant =
    params.npcVariant === 'inpc' || params.npcVariant === 'anpc'
      ? params.npcVariant
      : 'tnpc';
  const phaseCount = params.phaseMode === 'single-phase' ? 1 : 3;
  const effMod: NpcModulationMode =
    phaseCount === 1
      ? 'spwm'
      : params.modulationMode === 'spwm'
        ? 'spwm'
        : 'svpwm';

  const vDc = Math.max(1, Number(params.vDc_V));
  const halfVdc = vDc / 2;
  const vGridRms = Math.max(1, Number(params.vGridRms_V));
  const pOut = Number(params.pOut_W) || 0;
  const isRectifier = pOut < -1e-3;
  const currentSign = isRectifier ? -1 : 1;
  const pOutAbs = Math.abs(pOut);
  const pf = Math.min(1, Math.max(0.1, Number(params.powerFactor) || 1));
  const fSw = Math.max(1, Number(params.fSw_kHz)) * 1e3;
  const lf_H = Math.max(1e-7, Number(params.lf_uH) * 1e-6);

  const vPhaseRms = phaseCount === 3 ? vGridRms / Math.sqrt(3) : vGridRms;
  const vPhasePeak = Math.SQRT2 * vPhaseRms;
  const M = vPhasePeak / halfVdc;
  const phi = Math.acos(pf);
  const iPhasePeak = Math.SQRT2 * (pOutAbs / (phaseCount * vPhaseRms * pf));

  const theta = (theta_deg * Math.PI) / 180;
  const { m, vGrid } = computePhaseRefs(theta, M, phaseCount, effMod);
  const iFund: number[] = [];
  for (let k = 0; k < phaseCount; k++) {
    const thK = theta - (k * 2 * Math.PI) / 3;
    iFund.push(currentSign * iPhasePeak * Math.sin(thK - phi));
  }

  // Average DC current (ideal power balance for clean zero-mean capacitor ripple waveform)
  const iDcIdeal = pOut / vDc;

  const period_us = 1e6 / fSw;
  const ts = 1 / fSw;
  const totalPts = Math.max(80, Math.round(cycles * pointsPerCycle));
  const dt_s = (cycles * ts) / totalPts;

  // Integrate exact Δi_k(t) over 1 cycle first to get exact zero-mean periodic ripple
  const oneCyclePts = Math.max(80, Math.round(pointsPerCycle));
  const dtOne = ts / oneCyclePts;
  const diOne: number[][] = Array.from({ length: phaseCount }, () =>
    new Array<number>(oneCyclePts + 1).fill(0),
  );

  const evalStates = (u: number): number[] => {
    const cPlus = u <= 0.5 ? 2 * u : 2 * (1 - u);
    const cMinus = cPlus - 1;
    const states = new Array<number>(phaseCount);
    for (let k = 0; k < phaseCount; k++) {
      if (m[k] >= 0) {
        states[k] = m[k] > cPlus ? 1 : 0;
      } else {
        states[k] = m[k] > cMinus ? 0 : -1;
      }
    }
    return states;
  };

  for (let i = 0; i < oneCyclePts; i++) {
    const uMid = (i + 0.5) / oneCyclePts;
    const s = evalStates(uMid);
    const vCm =
      phaseCount === 3 ? ((s[0] + s[1] + s[2]) * halfVdc) / 3 : 0;
    for (let k = 0; k < phaseCount; k++) {
      const vLk = s[k] * halfVdc - vCm - vGrid[k] * halfVdc;
      diOne[k][i + 1] = diOne[k][i] + (vLk / lf_H) * dtOne;
    }
  }

  // Remove any tiny numerical DC offset from Δi_k
  for (let k = 0; k < phaseCount; k++) {
    let sum = 0;
    for (let i = 0; i < oneCyclePts; i++) sum += diOne[k][i];
    const mean = sum / oneCyclePts;
    for (let i = 0; i <= oneCyclePts; i++) diOne[k][i] -= mean;
  }

  const time_us: number[] = [];
  const vPoleA_V: number[] = [];
  const vLoadA_V: number[] = [];
  const iLA_A: number[] = [];
  const iOuterA_A: number[] = [];
  const iClampA_A: number[] = [];
  const iCdcPos_A: number[] = [];
  const iCdcNeg_A: number[] = [];
  const iNp_A: number[] = [];
  const iDcBusP_A: number[] = [];

  let iAMin = Infinity;
  let iAMax = -Infinity;
  let sumCdcPosSq = 0;
  let sumNpSq = 0;

  for (let i = 0; i <= totalPts; i++) {
    const t_us = (i * dt_s) * 1e6;
    const fracTotal = (cycles * i) / totalPts;
    const u = fracTotal - Math.floor(fracTotal);
    const idxFloat = u * oneCyclePts;
    const idx0 = Math.min(oneCyclePts - 1, Math.floor(idxFloat));
    const alpha = idxFloat - idx0;

    const s = evalStates(u === 1 ? 0 : u);
    const vCm =
      phaseCount === 3 ? ((s[0] + s[1] + s[2]) * halfVdc) / 3 : 0;

    const iInst = new Array<number>(phaseCount);
    for (let k = 0; k < phaseCount; k++) {
      const di = diOne[k][idx0] * (1 - alpha) + diOne[k][idx0 + 1] * alpha;
      iInst[k] = iFund[k] + di;
    }

    const iA = iInst[0];
    if (iA < iAMin) iAMin = iA;
    if (iA > iAMax) iAMax = iA;

    let iP = 0;
    let iN = 0;
    for (let k = 0; k < phaseCount; k++) {
      if (s[k] === 1) iP += iInst[k];
      else if (s[k] === -1) iN += iInst[k];
    }
    const iNp = -(iP + iN);
    const iCpos = iDcIdeal - iP;
    const iCneg = iDcIdeal + iN;

    if (i < totalPts) {
      sumCdcPosSq += iCpos * iCpos;
      sumNpSq += iNp * iNp;
    }

    time_us.push(t_us);
    vPoleA_V.push(s[0] * halfVdc);
    vLoadA_V.push(s[0] * halfVdc - vCm);
    iLA_A.push(iA);
    iOuterA_A.push(s[0] !== 0 ? iA : 0);
    iClampA_A.push(s[0] === 0 ? iA : 0);
    iCdcPos_A.push(iCpos);
    iCdcNeg_A.push(iCneg);
    iNp_A.push(iNp);
    iDcBusP_A.push(iP);
  }

  const posHalf = m[0] >= 0;
  const iEff = (posHalf ? 1 : -1) * iFund[0];
  let commutationDesc: string;
  if (variant === 'tnpc') {
    commutationDesc = posHalf
      ? iEff >= 0
        ? '正半周逆变: Q1 硬开关 ↔ Q2/Q3 同步续流'
        : '正半周整流: Q3 硬开关 ↔ Q1 同步整流'
      : iEff >= 0
        ? '负半周逆变: Q4 硬开关 ↔ Q2/Q3 同步续流'
        : '负半周整流: Q2 硬开关 ↔ Q4 同步整流';
  } else if (variant === 'inpc') {
    commutationDesc = posHalf
      ? iEff >= 0
        ? '正半周逆变: Q1 硬开关 ↔ D5+Q2 钳位续流'
        : '正半周整流: Q3 硬开关 ↔ Q1+Q2 同步整流 (D6 储能)'
      : iEff >= 0
        ? '负半周逆变: Q4 硬开关 ↔ D6+Q3 钳位续流'
        : '负半周整流: Q2 硬开关 ↔ Q3+Q4 同步整流 (D5 储能)';
  } else {
    commutationDesc = posHalf
      ? iEff >= 0
        ? '正半周逆变: Q1 硬开关 ↔ (Q5+Q2 ∥ Q6+Q3) 双路续流'
        : '正半周整流: Q5 硬开关 ↔ Q1+Q2 同步整流'
      : iEff >= 0
        ? '负半周逆变: Q4 硬开关 ↔ (Q6+Q3 ∥ Q5+Q2) 双路续流'
        : '负半周整流: Q6 硬开关 ↔ Q3+Q4 同步整流';
  }

  return {
    theta_deg,
    vGridA_V: vPhasePeak * Math.sin(theta),
    mA: m[0],
    dutyActive: Math.abs(m[0]),
    iLAvgA_A: iFund[0],
    deltaILA_A: iAMax > iAMin ? iAMax - iAMin : 0,
    period_us,
    commutationDesc,
    iCdcPosRmsLocal_A: Math.sqrt(sumCdcPosSq / totalPts),
    iNpRmsLocal_A: Math.sqrt(sumNpSq / totalPts),
    time_us,
    vPoleA_V,
    vLoadA_V,
    iLA_A,
    iOuterA_A,
    iClampA_A,
    iCdcPos_A,
    iCdcNeg_A,
    iNp_A,
    iDcBusP_A,
  };
}

/**
 * Sweep load power from 10% to 100% of current |P_out| preserving direction (inverter or rectifier).
 */
export function sweepNpcLoadPower(
  params: NpcParams,
  steps = 10,
): NpcLoadSweepPoint[] {
  const pRated = Number(params.pOut_W);
  if (!Number.isFinite(pRated) || Math.abs(pRated) < 10) return [];

  const count = Math.max(5, Math.round(steps));
  const out: NpcLoadSweepPoint[] = [];
  for (let i = 1; i <= count; i++) {
    const frac = i / count;
    const pTest = pRated * frac;
    const res = calculateNpc({ ...params, pOut_W: pTest }, 90);
    if (!res.valid) continue;
    out.push({
      loadPct: frac * 100,
      pOut_W: pTest,
      efficiency_pct: res.efficiency_pct,
      totalLoss_W: res.losses.totalLoss_W,
      mosLoss_W: res.losses.semiconductorTotal_W,
      inductorLoss_W: res.losses.lfTotal_W,
      maxTj_C: res.thermal.maxSemiconductorTj_C,
      iCdcRms_A: res.busRipple.iCdcPosRms_A,
    });
  }
  return out;
}

/**
 * Compare TNPC, INPC, and ANPC side-by-side at the current operating point.
 * Automatically adapts outer MOSFET voltage class when comparing TNPC (V_dc) vs INPC/ANPC (V_dc/2)
 * so the comparison reflects realistic engineering device selection.
 */
export function compareNpcVariants(
  params: NpcParams,
): NpcVariantComparisonItem[] {
  const variants: NpcVariant[] = ['tnpc', 'inpc', 'anpc'];
  const vDc = Number(params.vDc_V) || 800;

  return variants.map((v) => {
    let candidate: NpcParams = { ...params, npcVariant: v };
    let note = '当前器件配置';

    if (v === 'tnpc' && params.npcVariant !== 'tnpc') {
      if (Number(params.vdsMaxOuter_V) < vDc * 1.1) {
        // Auto-substitute 1200V SiC outer MOSFET for fair TNPC comparison
        candidate = {
          ...candidate,
          outerMosfetPresetId: 'c3m0032120d',
          vdsMaxOuter_V: 1200,
          rdsOnOuter_mOhm: 32,
          alphaOuter_pctPerC: 0.4,
          trOuter_ns: 18,
          tfOuter_ns: 12,
          cossOuter_pF: 150,
          qgOuter_nC: 85,
          vgsOuter_V: 15,
          vsdOuter_V: 4.2,
          qrrOuter_nC: 185,
          rthOuter_CPerW: 8,
        };
        note = '外管自动匹配 1200V SiC';
      }
    } else if (v !== 'tnpc' && params.npcVariant === 'tnpc') {
      // INPC/ANPC outer switches only need V_dc/2 -> match inner MOSFET class
      if (Number(params.vdsMaxOuter_V) > Number(params.vdsMaxInner_V)) {
        candidate = {
          ...candidate,
          outerMosfetPresetId: params.innerMosfetPresetId,
          vdsMaxOuter_V: params.vdsMaxInner_V,
          rdsOnOuter_mOhm: params.rdsOnInner_mOhm,
          alphaOuter_pctPerC: params.alphaInner_pctPerC,
          trOuter_ns: params.trInner_ns,
          tfOuter_ns: params.tfInner_ns,
          cossOuter_pF: params.cossInner_pF,
          qgOuter_nC: params.qgInner_nC,
          vgsOuter_V: params.vgsInner_V,
          vsdOuter_V: params.vsdInner_V,
          qrrOuter_nC: params.qrrInner_nC,
          rthOuter_CPerW: params.rthInner_CPerW,
        };
        note = '外管自动降档为内管同级 (V_dc/2)';
      }
    }

    const res = calculateNpc(candidate, 90);
    return {
      variant: v,
      label: NPC_VARIANT_LABELS[v].short,
      efficiency_pct: res.valid ? res.efficiency_pct : 0,
      totalLoss_W: res.valid ? res.losses.totalLoss_W : 0,
      semiconductorLoss_W: res.valid ? res.losses.semiconductorTotal_W : 0,
      inductorLoss_W: res.valid ? res.losses.lfTotal_W : 0,
      capacitorLoss_W: res.valid ? res.losses.capacitorTotal_W : 0,
      maxTj_C: res.valid ? res.thermal.maxSemiconductorTj_C : 0,
      tjSpread_C: res.valid ? res.thermal.tjSpread_C : 0,
      note,
    };
  });
}
