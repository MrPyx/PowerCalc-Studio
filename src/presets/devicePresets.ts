import {
  CYCLOCONVERTER_SCENARIOS,
  DEFAULT_CYCLOCONVERTER_PARAMS,
} from '../topologies/cycloconverter-dab/engine';
import {
  DEFAULT_FLYBACK_PARAMS,
  FLYBACK_SCENARIOS,
} from '../topologies/flyback/engine';
import {
  DEFAULT_HERIC_PARAMS,
  HERIC_SCENARIOS,
} from '../topologies/heric/engine';
import {
  DEFAULT_NPC_PARAMS,
  NPC_SCENARIOS,
} from '../topologies/npc-three-level/engine';
import {
  DEFAULT_SRDAB_PARAMS,
  SRDAB_SCENARIOS,
} from '../topologies/srdab/engine';
import type {
  CapacitorBankParams,
  ComponentConfig,
  InductorParams,
  MosfetParams,
  ThermalParams,
} from '../types/components';

export interface MosfetPreset {
  id: string;
  label: string;
  subtitle: string;
  folderId?: string;
  params: MosfetParams;
}

export const MOSFET_PRESETS: MosfetPreset[] = [
  {
    id: 'ipt015n10n5',
    label: 'Infineon IPT015N10N5 (100V / 1.5mΩ Si)',
    subtitle: 'TOLL 封装 · 低导阻同步整流主力管',
    params: {
      presetId: 'ipt015n10n5',
      name: 'Infineon IPT015N10N5',
      vdsMax_V: 100,
      rdsOn25_mOhm: 1.5,
      alpha_pctPerC: 0.65,
      tr_ns: 25,
      tf_ns: 18,
      qg_nC: 135,
      vgs_V: 10,
      vsd_V: 0.85,
      qrr_nC: 110,
      coss_pF: 1450,
      rthJA_CPerW: 12,
      rthJC_CPerW: 0.4,
      rthCS_CPerW: 0.5,
      nParallel: 1,
    },
  },
  {
    id: 'bsc014n06ns',
    label: 'Infineon BSC014N06NS (60V / 1.45mΩ Si)',
    subtitle: 'SuperSO8 · 48V 大电流高频低开关损耗',
    params: {
      presetId: 'bsc014n06ns',
      name: 'Infineon BSC014N06NS',
      vdsMax_V: 60,
      rdsOn25_mOhm: 1.45,
      alpha_pctPerC: 0.55,
      tr_ns: 12,
      tf_ns: 10,
      qg_nC: 74,
      vgs_V: 10,
      vsd_V: 0.85,
      qrr_nC: 45,
      coss_pF: 1100,
      rthJA_CPerW: 18,
      rthJC_CPerW: 0.8,
      rthCS_CPerW: 0.6,
      nParallel: 1,
    },
  },
  {
    id: 'imza65r027m1h',
    label: 'Infineon IMZA65R027M1H (650V / 27mΩ CoolSiC)',
    subtitle: 'TO-247-4 · 高压 400V 母线碳化硅 MOSFET',
    params: {
      presetId: 'imza65r027m1h',
      name: 'Infineon IMZA65R027M1H',
      vdsMax_V: 650,
      rdsOn25_mOhm: 27,
      alpha_pctPerC: 0.35,
      tr_ns: 14,
      tf_ns: 10,
      qg_nC: 55,
      vgs_V: 18,
      vsd_V: 3.8,
      qrr_nC: 130,
      coss_pF: 185,
      rthJA_CPerW: 10,
      rthJC_CPerW: 0.55,
      rthCS_CPerW: 0.5,
      nParallel: 1,
    },
  },
  {
    id: 'c3m0032120d',
    label: 'Wolfspeed C3M0032120D (1200V / 32mΩ SiC)',
    subtitle: 'TO-247-3 · 800V 平台双向功率变换器',
    params: {
      presetId: 'c3m0032120d',
      name: 'Wolfspeed C3M0032120D',
      vdsMax_V: 1200,
      rdsOn25_mOhm: 32,
      alpha_pctPerC: 0.4,
      tr_ns: 18,
      tf_ns: 12,
      qg_nC: 85,
      vgs_V: 15,
      vsd_V: 4.2,
      qrr_nC: 185,
      coss_pF: 150,
      rthJA_CPerW: 8,
      rthJC_CPerW: 0.45,
      rthCS_CPerW: 0.5,
      nParallel: 1,
    },
  },
];

export function cloneMosfetPreset(presetId: string): MosfetParams {
  const found =
    MOSFET_PRESETS.find((p) => p.id === presetId) ?? MOSFET_PRESETS[0];
  return { ...found.params };
}

export const DEFAULT_INDUCTOR_PARAMS: InductorParams = {
  dcr25_mOhm: 3.5,
  coreLossMode: 'manual',
  coreLossManual_W: 1.5,
  steinmetz: {
    k: 120,
    alpha: 1.45,
    beta: 2.1,
    ve_cm3: 10,
    ae_mm2: 120,
    turns: 10,
  },
  rth_CPerW: 15,
};

export const DEFAULT_CAPACITOR_PARAMS: CapacitorBankParams = {
  highSideEsr_mOhm: 5,
  lowSideEsr_mOhm: 3,
};

export const DEFAULT_THERMAL_PARAMS: ThermalParams = {
  model: 'ambient',
  tRef_C: 45,
};

export function createDefaultComponents(): ComponentConfig {
  return {
    syncSameMosfet: true,
    hsMosfet: cloneMosfetPreset('ipt015n10n5'),
    lsMosfet: cloneMosfetPreset('ipt015n10n5'),
    inductor: {
      ...DEFAULT_INDUCTOR_PARAMS,
      steinmetz: { ...DEFAULT_INDUCTOR_PARAMS.steinmetz },
    },
    capacitors: { ...DEFAULT_CAPACITOR_PARAMS },
    thermal: { ...DEFAULT_THERMAL_PARAMS },
  };
}

export interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  topologyId: string;
  topologyParams: Record<string, number | string>;
  components: ComponentConfig;
}

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'buck-48-24-1kw-2ph',
    label: '48V→24V 1kW 两相 Buck',
    description: 'D=0.50 交错甜蜜点，理论 100% 纹波抵消基准场景',
    topologyId: 'interleaved-bidir-half-bridge',
    topologyParams: {
      mode: 'buck',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1000,
      fsw_kHz: 100,
      inductance_uH: 10,
      deadTime_ns: 50,
      rLineIn_mOhm: 0,
      rLineOut_mOhm: 0,
    },
    components: createDefaultComponents(),
  },
  {
    id: 'buck-48-12-2kw-4ph',
    label: '48V→12V 2kW 四相 Buck',
    description: 'D=0.25 四相交错 100% 纹波抵消 · BSC014N06NS',
    topologyId: 'interleaved-bidir-half-bridge',
    topologyParams: {
      mode: 'buck',
      phaseCount: 4,
      vHigh_V: 48,
      vLow_V: 12,
      pOut_W: 2000,
      fsw_kHz: 150,
      inductance_uH: 4.7,
      deadTime_ns: 35,
      rLineIn_mOhm: 0,
      rLineOut_mOhm: 0,
    },
    components: {
      syncSameMosfet: true,
      hsMosfet: cloneMosfetPreset('bsc014n06ns'),
      lsMosfet: cloneMosfetPreset('bsc014n06ns'),
      inductor: {
        ...DEFAULT_INDUCTOR_PARAMS,
        dcr25_mOhm: 2.2,
        coreLossManual_W: 1.8,
        rth_CPerW: 14,
        steinmetz: { ...DEFAULT_INDUCTOR_PARAMS.steinmetz },
      },
      capacitors: { highSideEsr_mOhm: 4, lowSideEsr_mOhm: 2 },
      thermal: { model: 'ambient', tRef_C: 45 },
    },
  },
  {
    id: 'boost-24-48-1500w-2ph',
    label: '24V→48V 1.5kW 两相 Boost',
    description: '双向升压放电模式 · 展示下管主控与高压侧输出电容应力',
    topologyId: 'interleaved-bidir-half-bridge',
    topologyParams: {
      mode: 'boost',
      phaseCount: 2,
      vHigh_V: 48,
      vLow_V: 24,
      pOut_W: 1500,
      fsw_kHz: 100,
      inductance_uH: 8,
      deadTime_ns: 50,
      rLineIn_mOhm: 0,
      rLineOut_mOhm: 0,
    },
    components: createDefaultComponents(),
  },
  {
    id: 'buck-400-48-3kw-3ph-sic',
    label: '400V→48V 3kW 三相 SiC Buck',
    description: '高压 400V 母线车载/储能降压 · 650V CoolSiC 器件',
    topologyId: 'interleaved-bidir-half-bridge',
    topologyParams: {
      mode: 'buck',
      phaseCount: 3,
      vHigh_V: 400,
      vLow_V: 48,
      pOut_W: 3000,
      fsw_kHz: 100,
      inductance_uH: 33,
      deadTime_ns: 60,
      rLineIn_mOhm: 0,
      rLineOut_mOhm: 0,
    },
    components: {
      syncSameMosfet: true,
      hsMosfet: cloneMosfetPreset('imza65r027m1h'),
      lsMosfet: cloneMosfetPreset('imza65r027m1h'),
      inductor: {
        ...DEFAULT_INDUCTOR_PARAMS,
        dcr25_mOhm: 8,
        coreLossManual_W: 3.5,
        rth_CPerW: 10,
        steinmetz: { ...DEFAULT_INDUCTOR_PARAMS.steinmetz },
      },
      capacitors: { highSideEsr_mOhm: 12, lowSideEsr_mOhm: 4 },
      thermal: { model: 'heatsink', tRef_C: 55 },
    },
  },
  ...CYCLOCONVERTER_SCENARIOS.map<ScenarioPreset>((sc) => {
    const merged: Record<string, number | string> = {
      ...DEFAULT_CYCLOCONVERTER_PARAMS,
    };
    for (const [k, v] of Object.entries(sc.patch)) {
      if (v !== undefined) merged[k] = v;
    }
    return {
      id: `cyclo-${sc.id}`,
      label: sc.label,
      description: sc.description,
      topologyId: 'cycloconverter-dab',
      topologyParams: merged,
      components: createDefaultComponents(),
    };
  }),
  ...FLYBACK_SCENARIOS.map<ScenarioPreset>((sc) => {
    const merged: Record<string, number | string> = {
      ...DEFAULT_FLYBACK_PARAMS,
    };
    for (const [k, v] of Object.entries(sc.patch)) {
      if (v !== undefined) merged[k] = v;
    }
    return {
      id: `flyback-${sc.id}`,
      label: sc.label,
      description: sc.description,
      topologyId: 'flyback-converter',
      topologyParams: merged,
      components: createDefaultComponents(),
    };
  }),
  ...HERIC_SCENARIOS.map<ScenarioPreset>((sc) => {
    const merged: Record<string, number | string> = {
      ...DEFAULT_HERIC_PARAMS,
    };
    for (const [k, v] of Object.entries(sc.patch)) {
      if (v !== undefined) merged[k] = v;
    }
    return {
      id: `heric-${sc.id}`,
      label: sc.label,
      description: sc.description,
      topologyId: 'heric',
      topologyParams: merged,
      components: createDefaultComponents(),
    };
  }),
  ...SRDAB_SCENARIOS.map<ScenarioPreset>((sc) => {
    const merged: Record<string, number | string> = {
      ...DEFAULT_SRDAB_PARAMS,
    };
    for (const [k, v] of Object.entries(sc.patch)) {
      if (v !== undefined) merged[k] = v;
    }
    return {
      id: `srdab-${sc.id}`,
      label: sc.label,
      description: sc.description,
      topologyId: 'srdab',
      topologyParams: merged,
      components: createDefaultComponents(),
    };
  }),
  ...NPC_SCENARIOS.map<ScenarioPreset>((sc) => {
    const merged: Record<string, number | string> = {
      ...DEFAULT_NPC_PARAMS,
    };
    for (const [k, v] of Object.entries(sc.patch)) {
      if (v !== undefined) merged[k] = v;
    }
    return {
      id: `npc-${sc.id}`,
      label: sc.label,
      description: sc.description,
      topologyId: 'npc-three-level',
      topologyParams: merged,
      components: createDefaultComponents(),
    };
  }),
];
