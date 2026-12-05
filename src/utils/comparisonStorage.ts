import type {
  ComparisonMetricRow,
  MagneticsComparisonSnapshot,
  TopologyComparisonSnapshot,
} from '../types/comparisonWorkspace';

export const TOPOLOGY_COMPARISON_STORAGE_KEY =
  'powercalc-topology-comparison-workspace-v1';
export const MAGNETICS_COMPARISON_STORAGE_KEY =
  'powercalc-magnetics-comparison-workspace-v1';

function isValidMetricRow(raw: unknown): raw is ComparisonMetricRow {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.key === 'string' &&
    typeof r.group === 'string' &&
    typeof r.label === 'string'
  );
}

export function isValidTopologySnapshot(
  raw: unknown,
): raw is TopologyComparisonSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.kind === 'topology' &&
    typeof r.topologyId === 'string' &&
    typeof r.topologyName === 'string' &&
    typeof r.name === 'string' &&
    typeof r.createdAt === 'string' &&
    r.params !== null &&
    typeof r.params === 'object' &&
    Array.isArray(r.metrics) &&
    r.metrics.every(isValidMetricRow) &&
    Array.isArray(r.lossSlices) &&
    r.chartKpis !== null &&
    typeof r.chartKpis === 'object'
  );
}

export function isValidMagneticsSnapshot(
  raw: unknown,
): raw is MagneticsComparisonSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.id === 'string' &&
    r.kind === 'magnetics' &&
    typeof r.name === 'string' &&
    typeof r.createdAt === 'string' &&
    r.designInput !== null &&
    typeof r.designInput === 'object' &&
    Array.isArray(r.metrics) &&
    r.metrics.every(isValidMetricRow) &&
    Array.isArray(r.lossSlices) &&
    r.chartKpis !== null &&
    typeof r.chartKpis === 'object'
  );
}

export function loadTopologyComparisonSnapshots(): TopologyComparisonSnapshot[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(TOPOLOGY_COMPARISON_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidTopologySnapshot);
  } catch {
    return [];
  }
}

export function saveTopologyComparisonSnapshots(
  snapshots: TopologyComparisonSnapshot[],
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      TOPOLOGY_COMPARISON_STORAGE_KEY,
      JSON.stringify(snapshots),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadMagneticsComparisonSnapshots(): MagneticsComparisonSnapshot[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(MAGNETICS_COMPARISON_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidMagneticsSnapshot);
  } catch {
    return [];
  }
}

export function saveMagneticsComparisonSnapshots(
  snapshots: MagneticsComparisonSnapshot[],
): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(
      MAGNETICS_COMPARISON_STORAGE_KEY,
      JSON.stringify(snapshots),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function makeSnapshotId(prefix: 'topo' | 'mag'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
