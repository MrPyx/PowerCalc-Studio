import {
  createDefaultComponents,
  type MosfetPreset,
  type ScenarioPreset,
} from '../presets/devicePresets';
import {
  DEFAULT_CORE,
  DEFAULT_WINDING,
  cloneInductorParams,
  type InductorPreset,
} from '../presets/inductorPresets';
import {
  isValidInductorPreset,
  loadInductorPresetLibrary,
  saveInductorPresetLibrary,
} from '../presets/inductorPresetLibrary';
import {
  clonePresetFolder,
  isValidPresetFolder,
  loadInductorFolders,
  loadMosfetFolders,
  saveInductorFolders,
  saveMosfetFolders,
  type PresetFolder,
} from '../presets/presetFolders';
import {
  factoryPresets as factoryMosfetPresets,
  isValidMosfetPreset,
  loadMosfetPresetLibrary,
  saveMosfetPresetLibrary,
} from '../presets/presetLibrary';
import {
  cloneComponents,
  cloneScenarioPreset,
  isValidScenarioPreset,
  loadScenarioPresetLibrary,
  markSeededTopologies,
  saveScenarioPresetLibrary,
} from '../presets/scenarioPresetLibrary';
import { getTopology, listTopologies } from '../topologies/registry';
import type {
  ComponentConfig,
  CopperLossMode,
  CoreLossMode,
  InductorParams,
  MosfetParams,
} from '../types/components';
import type {
  ConductorMaterialId,
  CoreSpec,
  WindingSpec,
  WindingType,
} from '../types/magnetics';
import type { TopologyPlugin } from '../types/topology';
import type {
  MagneticsComparisonSnapshot,
  TopologyComparisonSnapshot,
} from '../types/comparisonWorkspace';
import {
  isValidMagneticsSnapshot,
  isValidTopologySnapshot,
  loadMagneticsComparisonSnapshots,
  loadTopologyComparisonSnapshots,
  saveMagneticsComparisonSnapshots,
  saveTopologyComparisonSnapshots,
} from './comparisonStorage';
import {
  PRESET_LIBRARIES_UPDATED_EVENT,
  parsePresetBundleJson,
  type PresetBundleData,
} from './presetBundleIO';
import {
  isValidSliderRange,
  loadAllSliderRanges,
  saveAllSliderRanges,
  type SliderRange,
} from './sliderRanges';

const WORKSPACE_STORAGE_KEY = 'powercalc-workspace-state';

export interface DesignFilePayload {
  app: 'PowerCalc Studio';
  schemaVersion: 1;
  exportedAt: string;
  topologyId: string;
  topologyParams: Record<string, number | string>;
  components: ComponentConfig;
}

export type ConfigSnapshotScope = 'all' | 'selected';

export interface ConfigSnapshotLibraries {
  scenarios: ScenarioPreset[];
  mosfets: MosfetPreset[];
  inductors?: InductorPreset[];
  mosfetFolders?: PresetFolder[];
  inductorFolders?: PresetFolder[];
  sliderRanges: Record<string, Record<string, SliderRange>>;
  topologyComparisons?: TopologyComparisonSnapshot[];
  magneticsComparisons?: MagneticsComparisonSnapshot[];
}

export interface ConfigSnapshotPayload {
  app: 'PowerCalc Studio';
  kind: 'powercalc-config-snapshot';
  schemaVersion: 2;
  exportedAt: string;
  scope: ConfigSnapshotScope;
  topologyIds: string[];
  activeTopologyId?: string;
  paramsByTopology: Record<string, Record<string, number | string>>;
  activeScenarioByTopology: Record<string, string>;
  components?: ComponentConfig;
  libraries: ConfigSnapshotLibraries;
}

export interface WorkspaceState {
  topologyId: string;
  paramsByTopology: Record<string, Record<string, number | string>>;
  components: ComponentConfig;
  activeScenarioByTopology: Record<string, string>;
}

export type ParseDesignResult =
  | {
      ok: true;
      data: {
        topologyId: string;
        topologyParams: Record<string, number | string>;
        components: ComponentConfig;
      };
    }
  | { ok: false; error: string };

export type ParseConfigResult =
  | {
      ok: true;
      format: 'snapshot';
      data: ConfigSnapshotPayload;
    }
  | {
      ok: true;
      format: 'legacy-design';
      data: {
        topologyId: string;
        topologyParams: Record<string, number | string>;
        components: ComponentConfig;
      };
    }
  | {
      ok: true;
      format: 'legacy-preset-bundle';
      data: PresetBundleData;
    }
  | { ok: false; error: string };

function numOr(val: unknown, fallback: number): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function mergeMosfet(raw: unknown, fallback: MosfetParams): MosfetParams {
  if (!raw || typeof raw !== 'object') {
    return { ...fallback };
  }
  const obj = raw as Record<string, unknown>;
  const num = (k: keyof MosfetParams, def: number): number =>
    numOr(obj[k], def);
  return {
    presetId: typeof obj.presetId === 'string' ? obj.presetId : fallback.presetId,
    name: typeof obj.name === 'string' ? obj.name : fallback.name,
    vdsMax_V:
      obj.vdsMax_V !== undefined && Number.isFinite(Number(obj.vdsMax_V))
        ? Number(obj.vdsMax_V)
        : fallback.vdsMax_V,
    rdsOn25_mOhm: num('rdsOn25_mOhm', fallback.rdsOn25_mOhm),
    alpha_pctPerC: num('alpha_pctPerC', fallback.alpha_pctPerC),
    tr_ns: num('tr_ns', fallback.tr_ns),
    tf_ns: num('tf_ns', fallback.tf_ns),
    qg_nC: num('qg_nC', fallback.qg_nC),
    vgs_V: num('vgs_V', fallback.vgs_V),
    vsd_V: num('vsd_V', fallback.vsd_V),
    qrr_nC:
      obj.qrr_nC !== undefined && Number.isFinite(Number(obj.qrr_nC))
        ? Number(obj.qrr_nC)
        : fallback.qrr_nC,
    coss_pF: num('coss_pF', fallback.coss_pF),
    rthJA_CPerW: num('rthJA_CPerW', fallback.rthJA_CPerW),
    rthJC_CPerW: num('rthJC_CPerW', fallback.rthJC_CPerW),
    rthCS_CPerW: num('rthCS_CPerW', fallback.rthCS_CPerW),
    nParallel: Math.max(1, Math.round(num('nParallel', fallback.nParallel))),
  };
}

function sanitizeWinding(
  raw: unknown,
  fallback?: WindingSpec,
): WindingSpec | undefined {
  if (!raw || typeof raw !== 'object') {
    return fallback ? { ...fallback } : undefined;
  }
  const obj = raw as Record<string, unknown>;
  const base = fallback ?? DEFAULT_WINDING;
  const type: WindingType =
    obj.type === 'flat' || obj.type === 'litz' ? obj.type : base.type;
  const material: ConductorMaterialId =
    obj.material === 'copper' ||
    obj.material === 'cca' ||
    obj.material === 'aluminum'
      ? obj.material
      : base.material;
  return {
    type,
    material,
    ccaCopperWeightPct: numOr(obj.ccaCopperWeightPct, base.ccaCopperWeightPct),
    length_m: numOr(obj.length_m, base.length_m),
    parallel: Math.max(1, Math.round(numOr(obj.parallel, base.parallel))),
    flatWidth_mm: numOr(obj.flatWidth_mm, base.flatWidth_mm),
    flatThickness_mm: numOr(obj.flatThickness_mm, base.flatThickness_mm),
    layers: Math.max(1, Math.round(numOr(obj.layers, base.layers))),
    litzStrandDiameter_mm: numOr(
      obj.litzStrandDiameter_mm,
      base.litzStrandDiameter_mm,
    ),
    litzStrandCount: Math.max(
      1,
      Math.round(numOr(obj.litzStrandCount, base.litzStrandCount)),
    ),
  };
}

function sanitizeCore(raw: unknown, fallback?: CoreSpec): CoreSpec | undefined {
  if (!raw || typeof raw !== 'object') {
    return fallback ? { ...fallback } : undefined;
  }
  const obj = raw as Record<string, unknown>;
  const base = fallback ?? DEFAULT_CORE;
  const catalogId =
    obj.catalogId === null
      ? null
      : typeof obj.catalogId === 'string'
        ? obj.catalogId
        : base.catalogId;
  return {
    catalogId,
    materialId:
      typeof obj.materialId === 'string' && obj.materialId
        ? obj.materialId
        : base.materialId,
    ae_mm2: numOr(obj.ae_mm2, base.ae_mm2),
    le_mm: numOr(obj.le_mm, base.le_mm),
    ve_mm3: numOr(obj.ve_mm3, base.ve_mm3),
    turns: Math.max(1, Math.round(numOr(obj.turns, base.turns))),
  };
}

function sanitizeInductor(
  raw: unknown,
  fallback: InductorParams,
): InductorParams {
  if (!raw || typeof raw !== 'object') {
    return cloneInductorParams(fallback);
  }
  const rawInd = raw as Record<string, unknown>;
  const rawStein =
    rawInd.steinmetz && typeof rawInd.steinmetz === 'object'
      ? (rawInd.steinmetz as Record<string, unknown>)
      : {};

  const coreLossMode: CoreLossMode =
    rawInd.coreLossMode === 'material' ||
    rawInd.coreLossMode === 'steinmetz' ||
    rawInd.coreLossMode === 'manual'
      ? rawInd.coreLossMode
      : fallback.coreLossMode;

  const copperLossMode: CopperLossMode | undefined =
    rawInd.copperLossMode === 'winding' || rawInd.copperLossMode === 'manual'
      ? rawInd.copperLossMode
      : fallback.copperLossMode;

  return {
    presetId:
      typeof rawInd.presetId === 'string' ? rawInd.presetId : fallback.presetId,
    name: typeof rawInd.name === 'string' ? rawInd.name : fallback.name,
    dcr25_mOhm: numOr(rawInd.dcr25_mOhm, fallback.dcr25_mOhm),
    copperLossMode,
    winding: sanitizeWinding(rawInd.winding, fallback.winding),
    coreLossMode,
    coreLossManual_W: numOr(rawInd.coreLossManual_W, fallback.coreLossManual_W),
    rth_CPerW: numOr(rawInd.rth_CPerW, fallback.rth_CPerW),
    steinmetz: {
      k: numOr(rawStein.k, fallback.steinmetz.k),
      alpha: numOr(rawStein.alpha, fallback.steinmetz.alpha),
      beta: numOr(rawStein.beta, fallback.steinmetz.beta),
      ve_cm3: numOr(rawStein.ve_cm3, fallback.steinmetz.ve_cm3),
      ae_mm2: numOr(rawStein.ae_mm2, fallback.steinmetz.ae_mm2),
      turns: numOr(rawStein.turns, fallback.steinmetz.turns),
    },
    core: sanitizeCore(rawInd.core, fallback.core),
  };
}

export function sanitizeComponents(
  raw: unknown,
  fallback: ComponentConfig = createDefaultComponents(),
): ComponentConfig {
  const rawComp =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawCap =
    rawComp.capacitors && typeof rawComp.capacitors === 'object'
      ? (rawComp.capacitors as Record<string, unknown>)
      : {};
  const rawTherm =
    rawComp.thermal && typeof rawComp.thermal === 'object'
      ? (rawComp.thermal as Record<string, unknown>)
      : {};

  return {
    syncSameMosfet:
      typeof rawComp.syncSameMosfet === 'boolean'
        ? rawComp.syncSameMosfet
        : fallback.syncSameMosfet,
    hsMosfet: mergeMosfet(rawComp.hsMosfet, fallback.hsMosfet),
    lsMosfet: mergeMosfet(rawComp.lsMosfet, fallback.lsMosfet),
    inductor: sanitizeInductor(rawComp.inductor, fallback.inductor),
    capacitors: {
      highSideEsr_mOhm: numOr(
        rawCap.highSideEsr_mOhm,
        fallback.capacitors.highSideEsr_mOhm,
      ),
      lowSideEsr_mOhm: numOr(
        rawCap.lowSideEsr_mOhm,
        fallback.capacitors.lowSideEsr_mOhm,
      ),
    },
    thermal: {
      model: rawTherm.model === 'heatsink' ? 'heatsink' : 'ambient',
      tRef_C: numOr(rawTherm.tRef_C, fallback.thermal.tRef_C),
    },
  };
}

export function mergeTopologyParams(
  plugin: TopologyPlugin,
  raw: unknown,
): Record<string, number | string> {
  const mergedParams: Record<string, number | string> = {
    ...plugin.defaultParams,
  };
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rawParams = raw as Record<string, unknown>;
    for (const [k, defaultVal] of Object.entries(plugin.defaultParams)) {
      const candidate = rawParams[k];
      if (typeof defaultVal === 'number') {
        const n = Number(candidate);
        if (candidate !== null && candidate !== undefined && candidate !== '' && Number.isFinite(n)) {
          mergedParams[k] = n;
        }
      } else if (typeof candidate === 'string') {
        mergedParams[k] = candidate;
      }
    }
  }
  return mergedParams;
}

function sanitizeMosfetPresets(raw: unknown): MosfetPreset[] {
  if (!Array.isArray(raw)) return [];
  const factoryMosfets = factoryMosfetPresets();
  return dedupeById(
    raw
      .filter((item): item is MosfetPreset => isValidMosfetPreset(item))
      .map((p) => {
        if (
          typeof p.params.qrr_nC === 'number' &&
          Number.isFinite(p.params.qrr_nC)
        ) {
          return { ...p, params: { ...p.params } };
        }
        const qrr =
          factoryMosfets.find((f) => f.id === p.id)?.params.qrr_nC ?? 0;
        return { ...p, params: { ...p.params, qrr_nC: qrr } };
      }),
  );
}

function sanitizeInductorPresets(raw: unknown): InductorPreset[] {
  if (!Array.isArray(raw)) return [];
  return dedupeById(
    raw
      .filter((item): item is InductorPreset => isValidInductorPreset(item))
      .map((p) => ({
        ...p,
        params: cloneInductorParams(p.params),
      })),
  );
}

function sanitizeSliderRangesMap(
  raw: unknown,
  allowedTopologyIds?: Set<string>,
): Record<string, Record<string, SliderRange>> {
  const out: Record<string, Record<string, SliderRange>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [topoId, group] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (allowedTopologyIds && !allowedTopologyIds.has(topoId)) continue;
    if (!group || typeof group !== 'object' || Array.isArray(group)) continue;
    const validGroup: Record<string, SliderRange> = {};
    for (const [key, range] of Object.entries(
      group as Record<string, unknown>,
    )) {
      if (isValidSliderRange(range)) {
        validGroup[key] = { min: range.min, max: range.max };
      }
    }
    if (Object.keys(validGroup).length > 0) {
      out[topoId] = validGroup;
    }
  }
  return out;
}

export interface BuildConfigSnapshotOptions {
  scope: ConfigSnapshotScope;
  selectedTopologyIds?: string[];
  activeTopologyId: string;
  paramsByTopology: Record<string, Record<string, number | string>>;
  activeScenarioByTopology: Record<string, string>;
  components: ComponentConfig;
  scenarios?: ScenarioPreset[];
  mosfets?: MosfetPreset[];
  inductors?: InductorPreset[];
  mosfetFolders?: PresetFolder[];
  inductorFolders?: PresetFolder[];
  sliderRanges?: Record<string, Record<string, SliderRange>>;
  topologyComparisons?: TopologyComparisonSnapshot[];
  magneticsComparisons?: MagneticsComparisonSnapshot[];
  topologies?: TopologyPlugin[];
}

export function buildConfigSnapshot(
  options: BuildConfigSnapshotOptions,
): ConfigSnapshotPayload {
  const allTopologies = options.topologies ?? listTopologies();
  const registeredIds = new Set(allTopologies.map((t) => t.id));

  const topologyIds =
    options.scope === 'all'
      ? allTopologies.map((t) => t.id)
      : Array.from(
          new Set(
            (options.selectedTopologyIds ?? [options.activeTopologyId]).filter(
              (id) => registeredIds.has(id),
            ),
          ),
        );

  const selectedSet = new Set(topologyIds);
  const includesSharedDeviceTopology =
    options.scope === 'all' ||
    topologyIds.some((id) => {
      const plugin = allTopologies.find((t) => t.id === id);
      return plugin ? plugin.usesSharedDevicePanel !== false : false;
    });

  const paramsByTopology: Record<string, Record<string, number | string>> = {};
  const activeScenarioByTopology: Record<string, string> = {};

  for (const id of topologyIds) {
    const plugin = allTopologies.find((t) => t.id === id);
    if (!plugin) continue;
    paramsByTopology[id] = {
      ...plugin.defaultParams,
      ...(options.paramsByTopology[id] ?? {}),
    };
    activeScenarioByTopology[id] = options.activeScenarioByTopology[id] ?? '';
  }

  const allScenarios = options.scenarios ?? loadScenarioPresetLibrary();
  const scenarios = allScenarios
    .filter((s) => selectedSet.has(s.topologyId))
    .map(cloneScenarioPreset);

  const mosfets = (options.mosfets ?? loadMosfetPresetLibrary()).map((p) => ({
    ...p,
    params: { ...p.params },
  }));

  const inductors = includesSharedDeviceTopology
    ? (options.inductors ?? loadInductorPresetLibrary()).map((p) => ({
        ...p,
        params: cloneInductorParams(p.params),
      }))
    : undefined;

  const mosfetFolders = (options.mosfetFolders ?? loadMosfetFolders()).map(
    clonePresetFolder,
  );
  const inductorFolders = includesSharedDeviceTopology
    ? (options.inductorFolders ?? loadInductorFolders()).map(clonePresetFolder)
    : undefined;

  const allSliderRanges = options.sliderRanges ?? loadAllSliderRanges();
  const sliderRanges: Record<string, Record<string, SliderRange>> = {};
  for (const id of topologyIds) {
    const group = allSliderRanges[id];
    if (group && Object.keys(group).length > 0) {
      const clonedGroup: Record<string, SliderRange> = {};
      for (const [k, r] of Object.entries(group)) {
        if (isValidSliderRange(r)) {
          clonedGroup[k] = { min: r.min, max: r.max };
        }
      }
      if (Object.keys(clonedGroup).length > 0) {
        sliderRanges[id] = clonedGroup;
      }
    }
  }

  const allTopologyComparisons =
    options.topologyComparisons ?? loadTopologyComparisonSnapshots();
  const topologyComparisons = allTopologyComparisons.filter((s) =>
    selectedSet.has(s.topologyId),
  );
  const magneticsComparisons =
    options.scope === 'all'
      ? (options.magneticsComparisons ?? loadMagneticsComparisonSnapshots())
      : undefined;

  return {
    app: 'PowerCalc Studio',
    kind: 'powercalc-config-snapshot',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    scope: options.scope,
    topologyIds,
    activeTopologyId: selectedSet.has(options.activeTopologyId)
      ? options.activeTopologyId
      : topologyIds[0],
    paramsByTopology,
    activeScenarioByTopology,
    ...(includesSharedDeviceTopology
      ? { components: cloneComponents(options.components) }
      : {}),
    libraries: {
      scenarios,
      mosfets,
      ...(inductors !== undefined ? { inductors } : {}),
      ...(mosfetFolders.length > 0 ? { mosfetFolders } : {}),
      ...(inductorFolders && inductorFolders.length > 0
        ? { inductorFolders }
        : {}),
      sliderRanges,
      ...(topologyComparisons.length > 0 ? { topologyComparisons } : {}),
      ...(magneticsComparisons && magneticsComparisons.length > 0
        ? { magneticsComparisons }
        : {}),
    },
  };
}

export function downloadConfigSnapshot(payload: ConfigSnapshotPayload): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const scopeTag =
    payload.scope === 'all'
      ? 'all'
      : payload.topologyIds.length === 1
        ? payload.topologyIds[0]
        : `selected-${payload.topologyIds.length}topos`;
  a.href = url;
  a.download = `powercalc-${scopeTag}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportDesignJson(
  topologyId: string,
  topologyParams: Record<string, number | string>,
  components: ComponentConfig,
): void {
  const payload: DesignFilePayload = {
    app: 'PowerCalc Studio',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    topologyId,
    topologyParams,
    components,
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `powercalc-${topologyId}-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseDesignJson(jsonText: string): ParseDesignResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式解析失败，请确认文件内容有效。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '配置文件根结构无效。' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.kind === 'preset-library-bundle') {
    return {
      ok: false,
      error: '该文件是旧版预设库备份，请使用统一「导入配置」导入。',
    };
  }
  const topologyId =
    typeof record.topologyId === 'string' ? record.topologyId : '';
  const plugin = getTopology(topologyId);

  if (!plugin) {
    return {
      ok: false,
      error: `未找到已注册的拓扑插件: "${topologyId || '空'}"。`,
    };
  }

  return {
    ok: true,
    data: {
      topologyId,
      topologyParams: mergeTopologyParams(plugin, record.topologyParams),
      components: sanitizeComponents(record.components),
    },
  };
}

function parseSnapshotRecord(
  record: Record<string, unknown>,
  topologies: TopologyPlugin[],
): ParseConfigResult {
  const pluginById = new Map(topologies.map((t) => [t.id, t]));
  const scope: ConfigSnapshotScope =
    record.scope === 'selected' ? 'selected' : 'all';

  const rawTopoIds = Array.isArray(record.topologyIds)
    ? record.topologyIds.filter((id): id is string => typeof id === 'string')
    : [];

  const validTopologyIds = Array.from(
    new Set(rawTopoIds.filter((id) => pluginById.has(id))),
  );

  if (validTopologyIds.length === 0) {
    return {
      ok: false,
      error: '配置文件中未包含当前已注册的有效拓扑插件。',
    };
  }

  const allowedSet = new Set(validTopologyIds);

  const rawParamsMap =
    record.paramsByTopology &&
    typeof record.paramsByTopology === 'object' &&
    !Array.isArray(record.paramsByTopology)
      ? (record.paramsByTopology as Record<string, unknown>)
      : {};

  const paramsByTopology: Record<string, Record<string, number | string>> = {};
  for (const id of validTopologyIds) {
    const plugin = pluginById.get(id)!;
    paramsByTopology[id] = mergeTopologyParams(plugin, rawParamsMap[id]);
  }

  const rawActiveScenarioMap =
    record.activeScenarioByTopology &&
    typeof record.activeScenarioByTopology === 'object' &&
    !Array.isArray(record.activeScenarioByTopology)
      ? (record.activeScenarioByTopology as Record<string, unknown>)
      : {};

  const activeScenarioByTopology: Record<string, string> = {};
  for (const id of validTopologyIds) {
    const sc = rawActiveScenarioMap[id];
    activeScenarioByTopology[id] = typeof sc === 'string' ? sc : '';
  }

  const rawLibs =
    record.libraries &&
    typeof record.libraries === 'object' &&
    !Array.isArray(record.libraries)
      ? (record.libraries as Record<string, unknown>)
      : {};

  const scenarios = dedupeById(
    (Array.isArray(rawLibs.scenarios) ? rawLibs.scenarios : [])
      .filter(
        (item): item is ScenarioPreset =>
          isValidScenarioPreset(item) && allowedSet.has(item.topologyId),
      )
      .map(cloneScenarioPreset),
  );

  const mosfets = sanitizeMosfetPresets(rawLibs.mosfets);
  const inductors =
    rawLibs.inductors !== undefined
      ? sanitizeInductorPresets(rawLibs.inductors)
      : undefined;
  const mosfetFolders = Array.isArray(rawLibs.mosfetFolders)
    ? dedupeById(
        rawLibs.mosfetFolders
          .filter((item): item is PresetFolder => isValidPresetFolder(item))
          .map(clonePresetFolder),
      )
    : undefined;
  const inductorFolders = Array.isArray(rawLibs.inductorFolders)
    ? dedupeById(
        rawLibs.inductorFolders
          .filter((item): item is PresetFolder => isValidPresetFolder(item))
          .map(clonePresetFolder),
      )
    : undefined;
  const sliderRanges = sanitizeSliderRangesMap(
    rawLibs.sliderRanges,
    allowedSet,
  );
  const topologyComparisons = Array.isArray(rawLibs.topologyComparisons)
    ? dedupeById(
        rawLibs.topologyComparisons.filter(
          (item): item is TopologyComparisonSnapshot =>
            isValidTopologySnapshot(item) && allowedSet.has(item.topologyId),
        ),
      )
    : undefined;
  const magneticsComparisons = Array.isArray(rawLibs.magneticsComparisons)
    ? dedupeById(
        rawLibs.magneticsComparisons.filter(isValidMagneticsSnapshot),
      )
    : undefined;

  const components =
    record.components !== undefined
      ? sanitizeComponents(record.components)
      : undefined;

  const activeTopologyId =
    typeof record.activeTopologyId === 'string' &&
    allowedSet.has(record.activeTopologyId)
      ? record.activeTopologyId
      : validTopologyIds[0];

  return {
    ok: true,
    format: 'snapshot',
    data: {
      app: 'PowerCalc Studio',
      kind: 'powercalc-config-snapshot',
      schemaVersion: 2,
      exportedAt:
        typeof record.exportedAt === 'string'
          ? record.exportedAt
          : new Date().toISOString(),
      scope,
      topologyIds: validTopologyIds,
      activeTopologyId,
      paramsByTopology,
      activeScenarioByTopology,
      ...(components ? { components } : {}),
      libraries: {
        scenarios,
        mosfets,
        ...(inductors !== undefined ? { inductors } : {}),
        ...(mosfetFolders !== undefined ? { mosfetFolders } : {}),
        ...(inductorFolders !== undefined ? { inductorFolders } : {}),
        sliderRanges,
        ...(topologyComparisons !== undefined ? { topologyComparisons } : {}),
        ...(magneticsComparisons !== undefined ? { magneticsComparisons } : {}),
      },
    },
  };
}

export function parseConfigJson(
  jsonText: string,
  topologies: TopologyPlugin[] = listTopologies(),
): ParseConfigResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式解析失败，请确认文件内容有效。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '配置文件根结构无效。' };
  }

  const record = parsed as Record<string, unknown>;

  if (record.kind === 'powercalc-config-snapshot') {
    return parseSnapshotRecord(record, topologies);
  }

  if (record.kind === 'preset-library-bundle') {
    const bundleResult = parsePresetBundleJson(jsonText);
    if (!bundleResult.ok) return bundleResult;
    return {
      ok: true,
      format: 'legacy-preset-bundle',
      data: bundleResult.data,
    };
  }

  if (typeof record.topologyId === 'string') {
    const designResult = parseDesignJson(jsonText);
    if (!designResult.ok) return designResult;
    return {
      ok: true,
      format: 'legacy-design',
      data: designResult.data,
    };
  }

  return {
    ok: false,
    error: '未识别的 PowerCalc Studio 配置文件格式。',
  };
}

export interface SnapshotMergeInput {
  snapshot: ConfigSnapshotPayload;
  current: {
    topologyId: string;
    paramsByTopology: Record<string, Record<string, number | string>>;
    activeScenarioByTopology: Record<string, string>;
    components: ComponentConfig;
    scenarios: ScenarioPreset[];
    mosfets: MosfetPreset[];
    inductors: InductorPreset[];
    mosfetFolders?: PresetFolder[];
    inductorFolders?: PresetFolder[];
    sliderRanges: Record<string, Record<string, SliderRange>>;
    topologyComparisons?: TopologyComparisonSnapshot[];
    magneticsComparisons?: MagneticsComparisonSnapshot[];
  };
  allTopologyIds?: string[];
}

export interface SnapshotMergeResult {
  topologyId: string;
  paramsByTopology: Record<string, Record<string, number | string>>;
  activeScenarioByTopology: Record<string, string>;
  components: ComponentConfig;
  scenarios: ScenarioPreset[];
  mosfets: MosfetPreset[];
  inductors: InductorPreset[];
  mosfetFolders?: PresetFolder[];
  inductorFolders?: PresetFolder[];
  sliderRanges: Record<string, Record<string, SliderRange>>;
  topologyComparisons?: TopologyComparisonSnapshot[];
  magneticsComparisons?: MagneticsComparisonSnapshot[];
  seededTopologyIds: string[];
}

/**
 * Pure state-merge function for applying a v2 ConfigSnapshotPayload.
 * - scope === 'all': 100% mirror replacement across all topologies & libraries.
 * - scope === 'selected': replaces only the selected topologies' params, scenarios,
 *   sliderRanges, activeScenario, (and shared components/inductors if included),
 *   upserts MOSFET presets so snapshot presets take precedence, and preserves
 *   unselected topologies on the target machine.
 */
export function mergeImportedSnapshotState(
  input: SnapshotMergeInput,
): SnapshotMergeResult {
  const { snapshot, current } = input;
  const isAll = snapshot.scope === 'all';
  const importedTopoSet = new Set(snapshot.topologyIds);

  const nextParamsByTopology: Record<string, Record<string, number | string>> =
    {
      ...current.paramsByTopology,
    };
  for (const id of snapshot.topologyIds) {
    if (snapshot.paramsByTopology[id]) {
      nextParamsByTopology[id] = { ...snapshot.paramsByTopology[id] };
    }
  }

  const nextScenarios: ScenarioPreset[] = isAll
    ? snapshot.libraries.scenarios.map(cloneScenarioPreset)
    : dedupeById([
        ...current.scenarios
          .filter((s) => !importedTopoSet.has(s.topologyId))
          .map(cloneScenarioPreset),
        ...snapshot.libraries.scenarios.map(cloneScenarioPreset),
      ]);

  const validScenarioIds = new Set(nextScenarios.map((s) => s.id));
  const nextActiveScenarioByTopology: Record<string, string> = {
    ...current.activeScenarioByTopology,
  };
  for (const id of snapshot.topologyIds) {
    const candidate = snapshot.activeScenarioByTopology[id] ?? '';
    nextActiveScenarioByTopology[id] =
      candidate && validScenarioIds.has(candidate) ? candidate : '';
  }

  let nextMosfets: MosfetPreset[];
  if (isAll) {
    nextMosfets = snapshot.libraries.mosfets.map((p) => ({
      ...p,
      params: { ...p.params },
    }));
  } else {
    // Snapshot presets take precedence; preserve extra local MOSFET presets
    const snapshotIds = new Set(snapshot.libraries.mosfets.map((p) => p.id));
    nextMosfets = [
      ...snapshot.libraries.mosfets.map((p) => ({
        ...p,
        params: { ...p.params },
      })),
      ...current.mosfets
        .filter((p) => !snapshotIds.has(p.id))
        .map((p) => ({ ...p, params: { ...p.params } })),
    ];
  }

  const nextInductors: InductorPreset[] =
    snapshot.libraries.inductors !== undefined
      ? snapshot.libraries.inductors.map((p) => ({
          ...p,
          params: cloneInductorParams(p.params),
        }))
      : current.inductors.map((p) => ({
          ...p,
          params: cloneInductorParams(p.params),
        }));

  const currentMosfetFolders = current.mosfetFolders ?? [];
  const nextMosfetFolders: PresetFolder[] | undefined =
    snapshot.libraries.mosfetFolders !== undefined
      ? isAll
        ? snapshot.libraries.mosfetFolders.map(clonePresetFolder)
        : dedupeById([
            ...snapshot.libraries.mosfetFolders.map(clonePresetFolder),
            ...currentMosfetFolders.map(clonePresetFolder),
          ])
      : isAll
        ? []
        : current.mosfetFolders?.map(clonePresetFolder);

  const currentInductorFolders = current.inductorFolders ?? [];
  const nextInductorFolders: PresetFolder[] | undefined =
    snapshot.libraries.inductorFolders !== undefined
      ? snapshot.libraries.inductorFolders.map(clonePresetFolder)
      : snapshot.libraries.inductors !== undefined && isAll
        ? []
        : current.inductorFolders?.map(clonePresetFolder) ??
          (currentInductorFolders.length > 0
            ? currentInductorFolders.map(clonePresetFolder)
            : undefined);

  let nextSliderRanges: Record<string, Record<string, SliderRange>>;
  if (isAll) {
    nextSliderRanges = {};
    for (const [topoId, group] of Object.entries(
      snapshot.libraries.sliderRanges,
    )) {
      nextSliderRanges[topoId] = { ...group };
    }
  } else {
    nextSliderRanges = {};
    for (const [topoId, group] of Object.entries(current.sliderRanges)) {
      if (!importedTopoSet.has(topoId)) {
        nextSliderRanges[topoId] = { ...group };
      }
    }
    for (const [topoId, group] of Object.entries(
      snapshot.libraries.sliderRanges,
    )) {
      if (importedTopoSet.has(topoId)) {
        nextSliderRanges[topoId] = { ...group };
      }
    }
  }

  const nextComponents = snapshot.components
    ? cloneComponents(snapshot.components)
    : cloneComponents(current.components);

  const nextTopologyId =
    snapshot.activeTopologyId && importedTopoSet.has(snapshot.activeTopologyId)
      ? snapshot.activeTopologyId
      : snapshot.topologyIds[0] ?? current.topologyId;

  const seededTopologyIds = isAll
    ? Array.from(
        new Set([...(input.allTopologyIds ?? []), ...snapshot.topologyIds]),
      )
    : [...snapshot.topologyIds];

  const currentTopoComparisons = current.topologyComparisons ?? [];
  const nextTopologyComparisons: TopologyComparisonSnapshot[] | undefined =
    snapshot.libraries.topologyComparisons !== undefined
      ? isAll
        ? snapshot.libraries.topologyComparisons
        : dedupeById([
            ...currentTopoComparisons.filter(
              (s) => !importedTopoSet.has(s.topologyId),
            ),
            ...snapshot.libraries.topologyComparisons,
          ])
      : current.topologyComparisons;

  const nextMagneticsComparisons: MagneticsComparisonSnapshot[] | undefined =
    snapshot.libraries.magneticsComparisons !== undefined
      ? snapshot.libraries.magneticsComparisons
      : current.magneticsComparisons;

  return {
    topologyId: nextTopologyId,
    paramsByTopology: nextParamsByTopology,
    activeScenarioByTopology: nextActiveScenarioByTopology,
    components: nextComponents,
    scenarios: nextScenarios,
    mosfets: nextMosfets,
    inductors: nextInductors,
    ...(nextMosfetFolders !== undefined
      ? { mosfetFolders: nextMosfetFolders }
      : {}),
    ...(nextInductorFolders !== undefined
      ? { inductorFolders: nextInductorFolders }
      : {}),
    sliderRanges: nextSliderRanges,
    ...(nextTopologyComparisons !== undefined
      ? { topologyComparisons: nextTopologyComparisons }
      : {}),
    ...(nextMagneticsComparisons !== undefined
      ? { magneticsComparisons: nextMagneticsComparisons }
      : {}),
    seededTopologyIds,
  };
}

export function persistImportedLibraries(data: {
  scenarios: ScenarioPreset[];
  mosfets: MosfetPreset[];
  inductors: InductorPreset[];
  mosfetFolders?: PresetFolder[];
  inductorFolders?: PresetFolder[];
  sliderRanges: Record<string, Record<string, SliderRange>>;
  topologyComparisons?: TopologyComparisonSnapshot[];
  magneticsComparisons?: MagneticsComparisonSnapshot[];
  seededTopologyIds?: string[];
}): void {
  if (data.seededTopologyIds && data.seededTopologyIds.length > 0) {
    markSeededTopologies(data.seededTopologyIds);
  }
  saveScenarioPresetLibrary(data.scenarios);
  saveMosfetPresetLibrary(data.mosfets);
  saveInductorPresetLibrary(data.inductors);
  if (data.mosfetFolders !== undefined) {
    saveMosfetFolders(data.mosfetFolders);
  }
  if (data.inductorFolders !== undefined) {
    saveInductorFolders(data.inductorFolders);
  }
  saveAllSliderRanges(data.sliderRanges);
  if (data.topologyComparisons !== undefined) {
    saveTopologyComparisonSnapshots(data.topologyComparisons);
  }
  if (data.magneticsComparisons !== undefined) {
    saveMagneticsComparisonSnapshots(data.magneticsComparisons);
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRESET_LIBRARIES_UPDATED_EVENT));
  }
}

export function loadWorkspaceState(
  topologies: TopologyPlugin[],
  scenarios: ScenarioPreset[],
  defaultScenarioIdFor: (
    topologyId: string,
    presets: ScenarioPreset[],
  ) => string,
): WorkspaceState {
  const defaultTopology = topologies[0];
  const fallbackParams: Record<string, Record<string, number | string>> = {};
  const fallbackActiveScenario: Record<string, string> = {};
  for (const topo of topologies) {
    fallbackParams[topo.id] = { ...topo.defaultParams };
    fallbackActiveScenario[topo.id] = defaultScenarioIdFor(topo.id, scenarios);
  }
  const fallback: WorkspaceState = {
    topologyId: defaultTopology.id,
    paramsByTopology: fallbackParams,
    components: createDefaultComponents(),
    activeScenarioByTopology: fallbackActiveScenario,
  };

  if (typeof localStorage === 'undefined') return fallback;

  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return fallback;
    }
    const obj = parsed as Record<string, unknown>;
    const pluginById = new Map(topologies.map((t) => [t.id, t]));
    const topologyId =
      typeof obj.topologyId === 'string' && pluginById.has(obj.topologyId)
        ? obj.topologyId
        : fallback.topologyId;

    const rawParamsMap =
      obj.paramsByTopology &&
      typeof obj.paramsByTopology === 'object' &&
      !Array.isArray(obj.paramsByTopology)
        ? (obj.paramsByTopology as Record<string, unknown>)
        : {};
    const paramsByTopology: Record<string, Record<string, number | string>> = {};
    for (const topo of topologies) {
      paramsByTopology[topo.id] = mergeTopologyParams(
        topo,
        rawParamsMap[topo.id],
      );
    }

    const validScenarioIds = new Set(scenarios.map((s) => s.id));
    const rawActiveSc =
      obj.activeScenarioByTopology &&
      typeof obj.activeScenarioByTopology === 'object' &&
      !Array.isArray(obj.activeScenarioByTopology)
        ? (obj.activeScenarioByTopology as Record<string, unknown>)
        : {};
    const activeScenarioByTopology: Record<string, string> = {};
    for (const topo of topologies) {
      const candidate = rawActiveSc[topo.id];
      if (typeof candidate === 'string') {
        activeScenarioByTopology[topo.id] =
          candidate && validScenarioIds.has(candidate) ? candidate : '';
      } else {
        activeScenarioByTopology[topo.id] = fallbackActiveScenario[topo.id];
      }
    }

    return {
      topologyId,
      paramsByTopology,
      components: sanitizeComponents(obj.components, fallback.components),
      activeScenarioByTopology,
    };
  } catch {
    return fallback;
  }
}

export function saveWorkspaceState(state: WorkspaceState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage failure
  }
}
