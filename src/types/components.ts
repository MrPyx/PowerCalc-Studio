import type {
  BobbinGeometrySpec,
  CoreSpec,
  InductorDesignOperatingSpec,
  WindingSpec,
} from './magnetics';

export interface MosfetParams {
  presetId: string;
  name: string;
  vdsMax_V?: number;
  rdsOn25_mOhm: number;
  alpha_pctPerC: number;
  tr_ns: number;
  tf_ns: number;
  qg_nC: number;
  vgs_V: number;
  vsd_V: number;
  qrr_nC?: number;
  coss_pF: number;
  rthJA_CPerW: number;
  rthJC_CPerW: number;
  rthCS_CPerW: number;
  nParallel: number;
}

export type CoreLossMode = 'manual' | 'steinmetz' | 'material';
export type CopperLossMode = 'manual' | 'winding';

export interface SteinmetzParams {
  k: number;
  alpha: number;
  beta: number;
  ve_cm3: number;
  ae_mm2: number;
  turns: number;
}

export interface InductorParams {
  presetId?: string;
  name?: string;
  /** Optional target inductance designed in Magnetics Workbench (µH). */
  inductance_uH?: number;
  /** Optional calculated total air gap (mm). */
  airGap_mm?: number;
  dcr25_mOhm: number;
  copperLossMode?: CopperLossMode;
  winding?: WindingSpec;
  coreLossMode: CoreLossMode;
  coreLossManual_W: number;
  steinmetz: SteinmetzParams;
  core?: CoreSpec;
  rth_CPerW: number;
  /** Optional bobbin & window geometry settings for Magnetics Workbench round-trip editing. */
  bobbin?: BobbinGeometrySpec;
  /** Optional operating condition snapshot saved from Magnetics Workbench. */
  designOperating?: InductorDesignOperatingSpec;
}

export interface CapacitorBankParams {
  highSideEsr_mOhm: number;
  lowSideEsr_mOhm: number;
}

export type ThermalModelType = 'ambient' | 'heatsink';

export interface ThermalParams {
  model: ThermalModelType;
  tRef_C: number;
}

export interface ComponentConfig {
  syncSameMosfet: boolean;
  hsMosfet: MosfetParams;
  lsMosfet: MosfetParams;
  inductor: InductorParams;
  capacitors: CapacitorBankParams;
  thermal: ThermalParams;
}
