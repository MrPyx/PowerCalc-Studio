import {
  SCENARIO_PRESETS,
  type ScenarioPreset,
} from './devicePresets';
import { cloneInductorParams } from './inductorPresets';
import { getTopology } from '../topologies/registry';
import type { ComponentConfig } from '../types/components';

const STORAGE_KEY = 'powercalc-scenario-preset-library';

export function cloneComponents(c: ComponentConfig): ComponentConfig {
  return {
    syncSameMosfet: c.syncSameMosfet,
    hsMosfet: { ...c.hsMosfet },
    lsMosfet: { ...c.lsMosfet },
    inductor: cloneInductorParams(c.inductor),
    capacitors: { ...c.capacitors },
    thermal: { ...c.thermal },
  };
}

export function cloneScenarioPreset(p: ScenarioPreset): ScenarioPreset {
  return {
    ...p,
    topologyParams: { ...p.topologyParams },
    components: cloneComponents(p.components),
  };
}

export function factoryScenarioPresets(): ScenarioPreset[] {
  return SCENARIO_PRESETS.map(cloneScenarioPreset);
}

function isNum(x: unknown): boolean {
  return typeof x === 'number' && Number.isFinite(x);
}

const TOPOLOGY_NUM_KEYS = [
  'phaseCount',
  'vHigh_V',
  'vLow_V',
  'pOut_W',
  'fsw_kHz',
  'inductance_uH',
  'deadTime_ns',
];

const MOSFET_NUM_KEYS = [
  'rdsOn25_mOhm',
  'alpha_pctPerC',
  'tr_ns',
  'tf_ns',
  'qg_nC',
  'vgs_V',
  'vsd_V',
  'coss_pF',
  'rthJA_CPerW',
  'rthJC_CPerW',
  'rthCS_CPerW',
  'nParallel',
];

function isValidMosfet(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return (
    typeof p.presetId === 'string' &&
    typeof p.name === 'string' &&
    MOSFET_NUM_KEYS.every((k) => isNum(p[k]))
  );
}

function isValidComponents(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  const c = x as Record<string, unknown>;
  if (typeof c.syncSameMosfet !== 'boolean') return false;
  if (!isValidMosfet(c.hsMosfet) || !isValidMosfet(c.lsMosfet)) return false;

  const ind = c.inductor as Record<string, unknown> | undefined;
  if (!ind || typeof ind !== 'object') return false;
  if (
    !isNum(ind.dcr25_mOhm) ||
    !isNum(ind.coreLossManual_W) ||
    !isNum(ind.rth_CPerW) ||
    !['manual', 'steinmetz', 'material'].includes(ind.coreLossMode as string)
  ) {
    return false;
  }
  const st = ind.steinmetz as Record<string, unknown> | undefined;
  if (
    !st ||
    !['k', 'alpha', 'beta', 've_cm3', 'ae_mm2', 'turns'].every((k) => isNum(st[k]))
  ) {
    return false;
  }

  const cap = c.capacitors as Record<string, unknown> | undefined;
  if (!cap || !isNum(cap.highSideEsr_mOhm) || !isNum(cap.lowSideEsr_mOhm)) {
    return false;
  }
  const th = c.thermal as Record<string, unknown> | undefined;
  if (
    !th ||
    !['ambient', 'heatsink'].includes(th.model as string) ||
    !isNum(th.tRef_C)
  ) {
    return false;
  }
  return true;
}

function isValidPreset(x: unknown): x is ScenarioPreset {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  if (
    typeof p.id !== 'string' ||
    typeof p.label !== 'string' ||
    typeof p.description !== 'string' ||
    typeof p.topologyId !== 'string' ||
    !getTopology(p.topologyId)
  ) {
    return false;
  }
  const tp = p.topologyParams as Record<string, unknown> | undefined;
  if (!tp || typeof tp !== 'object') return false;
  if (!['buck', 'boost'].includes(tp.mode as string)) return false;
  if (!TOPOLOGY_NUM_KEYS.every((k) => isNum(tp[k]))) return false;
  return isValidComponents(p.components);
}

export function loadScenarioPresetLibrary(): ScenarioPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return factoryScenarioPresets();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return factoryScenarioPresets();
    const seen = new Set<string>();
    return parsed.filter(
      (p): p is ScenarioPreset =>
        isValidPreset(p) && !seen.has(p.id) && (seen.add(p.id), true),
    );
  } catch {
    return factoryScenarioPresets();
  }
}

export function saveScenarioPresetLibrary(presets: ScenarioPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage failure
  }
}