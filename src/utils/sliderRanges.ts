export interface SliderRange {
  min: number;
  max: number;
}

const STORAGE_KEY = 'powercalc-slider-ranges';

type RangeStore = Record<string, Record<string, SliderRange>>;

function isValidRange(x: unknown): x is SliderRange {
  if (!x || typeof x !== 'object') return false;
  const r = x as Record<string, unknown>;
  return (
    typeof r.min === 'number' &&
    Number.isFinite(r.min) &&
    typeof r.max === 'number' &&
    Number.isFinite(r.max) &&
    r.min < r.max
  );
}

function readStore(): RangeStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as RangeStore;
  } catch {
    return {};
  }
}

export function loadSliderRanges(
  topologyId: string,
): Record<string, SliderRange> {
  const group = readStore()[topologyId];
  if (!group || typeof group !== 'object') return {};
  const out: Record<string, SliderRange> = {};
  for (const [key, range] of Object.entries(group)) {
    if (isValidRange(range)) out[key] = { min: range.min, max: range.max };
  }
  return out;
}

export function saveSliderRanges(
  topologyId: string,
  ranges: Record<string, SliderRange>,
): void {
  try {
    const store = readStore();
    store[topologyId] = ranges;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage failure
  }
}