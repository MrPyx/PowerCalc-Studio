import type { MosfetParams } from '../types/components';
import { MOSFET_PRESETS, type MosfetPreset } from './devicePresets';

const STORAGE_KEY = 'powercalc-mosfet-preset-library';

export function factoryPresets(): MosfetPreset[] {
  return MOSFET_PRESETS.map((p) => ({ ...p, params: { ...p.params } }));
}

const NUMERIC_KEYS: (keyof MosfetParams)[] = [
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

export function isValidMosfetPreset(x: unknown): x is MosfetPreset {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  if (
    typeof p.id !== 'string' ||
    typeof p.label !== 'string' ||
    typeof p.subtitle !== 'string' ||
    (p.folderId !== undefined && typeof p.folderId !== 'string')
  ) {
    return false;
  }
  const params = p.params as Record<string, unknown> | undefined;
  if (!params || typeof params !== 'object') return false;
  if (typeof params.presetId !== 'string' || typeof params.name !== 'string') {
    return false;
  }
  return NUMERIC_KEYS.every(
    (k) => typeof params[k] === 'number' && Number.isFinite(params[k]),
  );
}

export function loadMosfetPresetLibrary(): MosfetPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return factoryPresets();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return factoryPresets();
    const seen = new Set<string>();
    const factory = factoryPresets();
    return parsed
      .filter(
        (p): p is MosfetPreset =>
          isValidMosfetPreset(p) && !seen.has(p.id) && (seen.add(p.id), true),
      )
      .map((p) => {
        if (typeof p.params.qrr_nC === 'number' && Number.isFinite(p.params.qrr_nC)) {
          return p;
        }
        // 旧版本预设缺少 Q_rr：按出厂同型号回填，自定义器件回退 0
        const qrr = factory.find((f) => f.id === p.id)?.params.qrr_nC ?? 0;
        return { ...p, params: { ...p.params, qrr_nC: qrr } };
      });
  } catch {
    return factoryPresets();
  }
}

export function saveMosfetPresetLibrary(presets: MosfetPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage failure
  }
}