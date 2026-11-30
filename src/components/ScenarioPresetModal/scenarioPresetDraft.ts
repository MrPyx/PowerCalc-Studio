import type { ScenarioPreset } from '../../presets/devicePresets';
import { cloneComponents } from '../../presets/scenarioPresetLibrary';
import { parseSecondaryWindings } from '../../topologies/flyback/engine';
import { getTopology } from '../../topologies/registry';
import type { ComponentConfig } from '../../types/components';
import type { TopologyPlugin } from '../../types/topology';

export interface ScenarioDraft {
  label: string;
  description: string;
  topologyId: string;
  topologyParams: Record<string, number | string>;
  components: ComponentConfig;
}

export interface PresetSummary {
  badge?: string;
  tags: string[];
}

export function draftFromPreset(p: ScenarioPreset): ScenarioDraft {
  return {
    label: p.label,
    description: p.description,
    topologyId: p.topologyId,
    topologyParams: { ...p.topologyParams },
    components: cloneComponents(p.components),
  };
}

export function nextCustomName(presets: ScenarioPreset[]): string {
  let n = 1;
  while (presets.some((p) => p.label === `自定义工况 ${n}`)) n += 1;
  return `自定义工况 ${n}`;
}

export function createNewDraft(
  presets: ScenarioPreset[],
  topologyId: string,
  seedParams: Record<string, number | string>,
  seedComponents: ComponentConfig,
): ScenarioDraft {
  return {
    label: nextCustomName(presets),
    description: '自定义典型工况预设',
    topologyId,
    topologyParams: { ...seedParams },
    components: cloneComponents(seedComponents),
  };
}

export function makePresetId(): string {
  return `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function isDraftDirty(
  mode: 'edit' | 'new',
  draft: ScenarioDraft,
  selectedPreset: ScenarioPreset | null,
  plugin: TopologyPlugin | undefined,
): boolean {
  if (mode === 'new' || !selectedPreset) return true;
  if (
    draft.label !== selectedPreset.label ||
    draft.description !== selectedPreset.description ||
    draft.topologyId !== selectedPreset.topologyId
  ) {
    return true;
  }

  const keys = Array.from(
    new Set([
      ...(plugin ? plugin.inputSchema.map((f) => f.key) : []),
      ...Object.keys(draft.topologyParams),
      ...Object.keys(selectedPreset.topologyParams),
    ]),
  );

  for (const key of keys) {
    if (draft.topologyParams[key] !== selectedPreset.topologyParams[key]) {
      return true;
    }
  }

  return (
    JSON.stringify(draft.components) !==
    JSON.stringify(selectedPreset.components)
  );
}

export function formatPresetSummary(preset: ScenarioPreset): PresetSummary {
  const tp = preset.topologyParams;
  const plugin = getTopology(preset.topologyId);

  if (
    typeof tp.mode === 'string' &&
    typeof tp.vHigh_V === 'number' &&
    typeof tp.vLow_V === 'number' &&
    typeof tp.phaseCount === 'number'
  ) {
    return {
      badge: tp.mode,
      tags: [`${tp.vHigh_V}→${tp.vLow_V}V`, `${tp.phaseCount}相`],
    };
  }

  if (
    typeof tp.vDc_V === 'number' &&
    typeof tp.vGridRms_V === 'number' &&
    typeof tp.pRated_W === 'number'
  ) {
    const kw = Math.abs(tp.pRated_W) / 1000;
    const kwLabel = Number.isInteger(kw) ? `${kw}kW` : `${kw.toFixed(1)}kW`;
    return {
      badge: tp.pRated_W >= 0 ? '逆变' : '整流',
      tags: [`${tp.vDc_V}V/${tp.vGridRms_V}V`, kwLabel],
    };
  }

  if (
    preset.topologyId === 'flyback-converter' &&
    typeof tp.vInNom_V === 'number'
  ) {
    const windings = parseSecondaryWindings(tp);
    const totalW = windings.reduce((s, w) => s + Math.max(0, w.vOut_V * w.iOut_A), 0);
    const nS = Math.max(1, Math.round(Number(tp.nSeries) || 1));
    const nP = Math.max(1, Math.round(Number(tp.nParallel) || 1));
    return {
      badge: `${nS}S${nP}P`,
      tags: [
        `${tp.vInNom_V}V`,
        `${windings.length}路 ${totalW.toFixed(0)}W`,
      ],
    };
  }

  if (!plugin) {
    return { badge: preset.topologyId, tags: [] };
  }

  const tags: string[] = [];
  for (const field of plugin.inputSchema) {
    if (tags.length >= 2) break;
    if (field.type !== 'number' && field.type !== 'phase-count') continue;
    const val = tp[field.key];
    if (typeof val !== 'number') continue;
    const short = field.shortLabel ?? field.label;
    tags.push(`${short} ${val}${field.unit ?? ''}`);
  }

  return {
    badge: plugin.topologyType ?? plugin.shortName,
    tags,
  };
}
