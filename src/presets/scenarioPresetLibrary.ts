import {
  SCENARIO_PRESETS,
  type ScenarioPreset,
} from './devicePresets';
import { cloneInductorParams } from './inductorPresets';
import { getTopology } from '../topologies/registry';
import type { ComponentConfig } from '../types/components';

const STORAGE_KEY = 'powercalc-scenario-preset-library';
const SEEDED_TOPOLOGIES_KEY = 'powercalc-scenario-seeded-topologies';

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

import type { TopologyPlugin } from '../types/topology';

function isNum(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x);
}

export function isValidTopologyParams(
  plugin: TopologyPlugin,
  raw: unknown,
): raw is Record<string, number | string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const tp = raw as Record<string, unknown>;

  for (const field of plugin.inputSchema) {
    const val = tp[field.key];
    if (field.type === 'number' || field.type === 'phase-count') {
      if (!isNum(val)) return false;
      if (field.type === 'phase-count' && val < 1) return false;
    } else if (field.type === 'segmented' || field.type === 'select') {
      if (field.options && field.options.length > 0) {
        if (!field.options.some((opt) => opt.value === val)) return false;
      } else if (typeof val !== 'string' && !isNum(val)) {
        return false;
      }
    }
  }

  for (const val of Object.values(tp)) {
    if (typeof val !== 'string' && !isNum(val)) return false;
  }

  return true;
}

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

export function isValidScenarioPreset(x: unknown): x is ScenarioPreset {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  if (
    typeof p.id !== 'string' ||
    typeof p.label !== 'string' ||
    typeof p.description !== 'string' ||
    typeof p.topologyId !== 'string'
  ) {
    return false;
  }
  const plugin = getTopology(p.topologyId);
  if (!plugin) return false;
  if (!isValidTopologyParams(plugin, p.topologyParams)) return false;
  return isValidComponents(p.components);
}

function readSeededTopologies(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEDED_TOPOLOGIES_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

function writeSeededTopologies(ids: Iterable<string>): void {
  try {
    localStorage.setItem(SEEDED_TOPOLOGIES_KEY, JSON.stringify(Array.from(ids)));
  } catch {
    // ignore storage failure
  }
}

export function markSeededTopologies(topologyIds: Iterable<string>): void {
  const merged = readSeededTopologies();
  for (const id of topologyIds) {
    if (typeof id === 'string' && id) {
      merged.add(id);
    }
  }
  writeSeededTopologies(merged);
}

export function loadScenarioPresetLibrary(): ScenarioPreset[] {
  const factory = factoryScenarioPresets();
  const factoryTopologyIds = new Set(factory.map((p) => p.topologyId));

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      writeSeededTopologies(factoryTopologyIds);
      return factory;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      writeSeededTopologies(factoryTopologyIds);
      return factory;
    }
    const seen = new Set<string>();
    const loaded = parsed.filter(
      (p): p is ScenarioPreset =>
        isValidScenarioPreset(p) && !seen.has(p.id) && (seen.add(p.id), true),
    );

    const seeded = readSeededTopologies();
    const loadedTopologyIds = new Set(loaded.map((p) => p.topologyId));
    let changed = false;

    for (const topoId of factoryTopologyIds) {
      if (!seeded.has(topoId)) {
        seeded.add(topoId);
        changed = true;
        if (!loadedTopologyIds.has(topoId)) {
          for (const preset of factory) {
            if (preset.topologyId === topoId && !seen.has(preset.id)) {
              seen.add(preset.id);
              loaded.push(preset);
            }
          }
        }
      }
    }

    if (changed) {
      writeSeededTopologies(seeded);
    }

    return loaded;
  } catch {
    return factory;
  }
}

export function saveScenarioPresetLibrary(presets: ScenarioPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage failure
  }
}