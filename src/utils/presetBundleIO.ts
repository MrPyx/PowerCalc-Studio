import type { MosfetPreset, ScenarioPreset } from '../presets/devicePresets';
import {
  isValidInductorPreset,
  loadInductorPresetLibrary,
  saveInductorPresetLibrary,
  type InductorPreset,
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
  cloneScenarioPreset,
  isValidScenarioPreset,
  loadScenarioPresetLibrary,
  saveScenarioPresetLibrary,
} from '../presets/scenarioPresetLibrary';
import {
  isValidSliderRange,
  loadAllSliderRanges,
  saveAllSliderRanges,
  type SliderRange,
} from './sliderRanges';

export const PRESET_LIBRARIES_UPDATED_EVENT =
  'powercalc-preset-libraries-updated';

export interface PresetBundleData {
  scenarios: ScenarioPreset[];
  mosfets: MosfetPreset[];
  inductors: InductorPreset[];
  mosfetFolders?: PresetFolder[];
  inductorFolders?: PresetFolder[];
  sliderRanges: Record<string, Record<string, SliderRange>>;
}

export interface PresetBundlePayload extends PresetBundleData {
  app: 'PowerCalc Studio';
  kind: 'preset-library-bundle';
  schemaVersion: 1;
  exportedAt: string;
}

export type ParsePresetBundleResult =
  | { ok: true; data: PresetBundleData }
  | { ok: false; error: string };

export function buildPresetBundle(
  scenarios?: ScenarioPreset[],
): PresetBundlePayload {
  return {
    app: 'PowerCalc Studio',
    kind: 'preset-library-bundle',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    scenarios: (scenarios ?? loadScenarioPresetLibrary()).map(cloneScenarioPreset),
    mosfets: loadMosfetPresetLibrary(),
    inductors: loadInductorPresetLibrary(),
    mosfetFolders: loadMosfetFolders(),
    inductorFolders: loadInductorFolders(),
    sliderRanges: loadAllSliderRanges(),
  };
}

export function exportAllPresetLibraries(
  scenarios?: ScenarioPreset[],
): PresetBundlePayload {
  const payload = buildPresetBundle(scenarios);
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `powercalc-preset-library-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return payload;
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

export function parsePresetBundleJson(
  jsonText: string,
): ParsePresetBundleResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'JSON 格式解析失败，请确认备份文件内容有效。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '预设库备份文件结构无效。' };
  }

  const record = parsed as Record<string, unknown>;

  if (record.kind !== 'preset-library-bundle') {
    if (typeof record.topologyId === 'string' && record.topologyParams) {
      return {
        ok: false,
        error: '该文件是单个设计方案，请使用顶栏「导入 JSON」按钮导入。',
      };
    }
    return {
      ok: false,
      error: '未识别的预设库备份格式（缺少 preset-library-bundle 标识）。',
    };
  }

  const rawScenarios = Array.isArray(record.scenarios) ? record.scenarios : null;
  const rawMosfets = Array.isArray(record.mosfets) ? record.mosfets : null;
  const rawInductors = Array.isArray(record.inductors) ? record.inductors : null;

  if (!rawScenarios || !rawMosfets || !rawInductors) {
    return {
      ok: false,
      error: '预设库备份文件不完整（缺少 scenarios / mosfets / inductors 字段）。',
    };
  }

  const scenarios = dedupeById(
    rawScenarios
      .filter((item): item is ScenarioPreset => isValidScenarioPreset(item))
      .map(cloneScenarioPreset),
  );

  const factoryMosfets = factoryMosfetPresets();
  const mosfets = dedupeById(
    rawMosfets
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

  const inductors = dedupeById(
    rawInductors.filter((item): item is InductorPreset =>
      isValidInductorPreset(item),
    ),
  );

  const mosfetFolders = Array.isArray(record.mosfetFolders)
    ? dedupeById(
        record.mosfetFolders
          .filter((item): item is PresetFolder => isValidPresetFolder(item))
          .map(clonePresetFolder),
      )
    : undefined;

  const inductorFolders = Array.isArray(record.inductorFolders)
    ? dedupeById(
        record.inductorFolders
          .filter((item): item is PresetFolder => isValidPresetFolder(item))
          .map(clonePresetFolder),
      )
    : undefined;

  const sliderRanges: Record<string, Record<string, SliderRange>> = {};
  if (
    record.sliderRanges &&
    typeof record.sliderRanges === 'object' &&
    !Array.isArray(record.sliderRanges)
  ) {
    for (const [topoId, group] of Object.entries(
      record.sliderRanges as Record<string, unknown>,
    )) {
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
        sliderRanges[topoId] = validGroup;
      }
    }
  }

  return {
    ok: true,
    data: {
      scenarios,
      mosfets,
      inductors,
      ...(mosfetFolders !== undefined ? { mosfetFolders } : {}),
      ...(inductorFolders !== undefined ? { inductorFolders } : {}),
      sliderRanges,
    },
  };
}

export function applyPresetBundle(data: PresetBundleData): void {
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
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRESET_LIBRARIES_UPDATED_EVENT));
  }
}
