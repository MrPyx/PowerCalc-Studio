import {
  INDUCTOR_PRESETS,
  cloneInductorParams,
  type InductorPreset,
} from './inductorPresets';

const STORAGE_KEY = 'powercalc-inductor-preset-library';

export function factoryInductorPresets(): InductorPreset[] {
  return INDUCTOR_PRESETS.map((p) => ({
    ...p,
    params: cloneInductorParams(p.params),
  }));
}

function isNum(x: unknown): boolean {
  return typeof x === 'number' && Number.isFinite(x);
}

export function isValidInductorPreset(x: unknown): x is InductorPreset {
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
  if (
    !isNum(params.dcr25_mOhm) ||
    !isNum(params.coreLossManual_W) ||
    !isNum(params.rth_CPerW)
  ) {
    return false;
  }
  if (!['manual', 'steinmetz', 'material'].includes(params.coreLossMode as string)) {
    return false;
  }
  const st = params.steinmetz as Record<string, unknown> | undefined;
  if (
    !st ||
    !['k', 'alpha', 'beta', 've_cm3', 'ae_mm2', 'turns'].every((k) => isNum(st[k]))
  ) {
    return false;
  }
  if (params.winding !== undefined) {
    const w = params.winding as Record<string, unknown>;
    if (
      !w ||
      !['flat', 'litz'].includes(w.type as string) ||
      !['copper', 'cca', 'aluminum'].includes(w.material as string) ||
      !['length_m', 'parallel', 'flatWidth_mm', 'flatThickness_mm', 'layers', 'litzStrandDiameter_mm', 'litzStrandCount', 'ccaCopperWeightPct'].every((k) => isNum(w[k]))
    ) {
      return false;
    }
  }
  if (params.inductance_uH !== undefined && !isNum(params.inductance_uH)) {
    return false;
  }
  if (params.airGap_mm !== undefined && !isNum(params.airGap_mm)) {
    return false;
  }
  if (params.core !== undefined) {
    const c = params.core as Record<string, unknown>;
    if (
      !c ||
      typeof c.materialId !== 'string' ||
      !['ae_mm2', 'le_mm', 've_mm3', 'turns'].every((k) => isNum(c[k]))
    ) {
      return false;
    }
  }
  if (params.bobbin !== undefined) {
    const b = params.bobbin as Record<string, unknown>;
    if (
      !b ||
      typeof b !== 'object' ||
      ![
        'bobbinWall_mm',
        'marginSide_mm',
        'interLayerTape_mm',
        'outerClearance_mm',
        'leadLength_mm',
      ].every((k) => isNum(b[k]))
    ) {
      return false;
    }
  }
  if (params.designOperating !== undefined) {
    const o = params.designOperating as Record<string, unknown>;
    if (
      !o ||
      typeof o !== 'object' ||
      !['dc_ripple', 'ac_ripple', 'hf_ac'].includes(o.currentMode as string) ||
      !['fsw_kHz', 'iDc_A', 'deltaI_A', 'iRms_A', 'iPeak_A', 'tAmb_C', 'operatingTemp_C'].every((k) =>
        isNum(o[k]),
      ) ||
      (o.iOcp_A !== undefined && !isNum(o.iOcp_A)) ||
      (o.bMaxTarget_mT !== undefined && !isNum(o.bMaxTarget_mT))
    ) {
      return false;
    }
  }
  return true;
}

export function loadInductorPresetLibrary(): InductorPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return factoryInductorPresets();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return factoryInductorPresets();
    const seen = new Set<string>();
    return parsed.filter(
      (p): p is InductorPreset =>
        isValidInductorPreset(p) && !seen.has(p.id) && (seen.add(p.id), true),
    );
  } catch {
    return factoryInductorPresets();
  }
}

export function saveInductorPresetLibrary(presets: InductorPreset[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage failure
  }
}

export type { InductorPreset };