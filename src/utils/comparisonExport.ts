import * as XLSX from 'xlsx';
import type {
  ComparisonMetricRow,
  ComparisonSnapshot,
  MagneticsComparisonSnapshot,
  TopologyComparisonSnapshot,
} from '../types/comparisonWorkspace';

export interface UnifiedMetricDescriptor {
  key: string;
  group: string;
  label: string;
  unit?: string;
  precision?: number;
  better?: ComparisonMetricRow['better'];
}

/**
 * Collects the ordered union of metric descriptors across a list of snapshots,
 * preserving group order and metric order from the first snapshot that defines each key.
 */
export function collectMetricDescriptors(
  snapshots: ComparisonSnapshot[],
): UnifiedMetricDescriptor[] {
  const seen = new Set<string>();
  const ordered: UnifiedMetricDescriptor[] = [];
  for (const snap of snapshots) {
    for (const m of snap.metrics) {
      if (seen.has(m.key)) continue;
      seen.add(m.key);
      ordered.push({
        key: m.key,
        group: m.group,
        label: m.label,
        unit: m.unit,
        precision: m.precision,
        better: m.better,
      });
    }
  }
  return ordered;
}

export function formatMetricCellValue(
  row: ComparisonMetricRow | undefined,
): string {
  if (!row || row.value === null || row.value === undefined) return '';
  if (typeof row.value === 'string') return row.value;
  if (!Number.isFinite(row.value)) return '';
  if (row.precision !== undefined) {
    return row.value.toFixed(row.precision);
  }
  return String(row.value);
}

function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  const s = String(raw);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return iso;
  }
}

function buildMatrixAoa(
  snapshots: ComparisonSnapshot[],
  baselineId?: string | null,
): (string | number)[][] {
  const descriptors = collectMetricDescriptors(snapshots);
  const metricMaps = snapshots.map((s) => {
    const map = new Map<string, ComparisonMetricRow>();
    for (const m of s.metrics) map.set(m.key, m);
    return map;
  });

  const rows: (string | number)[][] = [];
  rows.push([
    '分组',
    '指标名称',
    '单位',
    ...snapshots.map((s) =>
      s.id === baselineId ? `${s.name} [基准]` : s.name,
    ),
  ]);
  rows.push(['元信息', '备注', '', ...snapshots.map((s) => s.note || '')]);
  rows.push([
    '元信息',
    '保存时间',
    '',
    ...snapshots.map((s) => formatTimestamp(s.createdAt)),
  ]);

  for (const desc of descriptors) {
    const row: (string | number)[] = [desc.group, desc.label, desc.unit ?? ''];
    for (let i = 0; i < snapshots.length; i++) {
      const cell = metricMaps[i].get(desc.key);
      if (!cell || cell.value === null || cell.value === undefined) {
        row.push('');
      } else if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        const rounded =
          cell.precision !== undefined
            ? Number(cell.value.toFixed(cell.precision))
            : cell.value;
        row.push(rounded);
      } else {
        row.push(String(cell.value));
      }
    }
    rows.push(row);
  }
  return rows;
}

function buildLossBreakdownAoa(
  snapshots: ComparisonSnapshot[],
): (string | number)[][] {
  const sliceKeys: { key: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const snap of snapshots) {
    for (const slice of snap.lossSlices) {
      if (seen.has(slice.key)) continue;
      seen.add(slice.key);
      sliceKeys.push({ key: slice.key, label: slice.label });
    }
  }

  const header: (string | number)[] = [
    '方案名称',
    '备注',
    '总损耗 (W)',
    ...sliceKeys.flatMap((s) => [`${s.label} (W)`, `${s.label} 占比 (%)`]),
  ];
  const rows: (string | number)[][] = [header];

  for (const snap of snapshots) {
    const sliceMap = new Map(snap.lossSlices.map((s) => [s.key, s.value_W]));
    const total = snap.chartKpis.totalLoss_W;
    const row: (string | number)[] = [
      snap.name,
      snap.note || '',
      Number(total.toFixed(3)),
    ];
    for (const sk of sliceKeys) {
      const val = sliceMap.get(sk.key) ?? 0;
      const pct = total > 0 ? (val / total) * 100 : 0;
      row.push(Number(val.toFixed(3)), Number(pct.toFixed(2)));
    }
    rows.push(row);
  }
  return rows;
}

function flattenObject(
  obj: Record<string, unknown>,
  prefix = '',
): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v === null || v === undefined) {
      out[fullKey] = '';
    } else if (typeof v === 'number' || typeof v === 'string') {
      out[fullKey] = v;
    } else if (typeof v === 'boolean') {
      out[fullKey] = v ? 'true' : 'false';
    } else if (typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v as Record<string, unknown>, fullKey));
    } else {
      out[fullKey] = JSON.stringify(v);
    }
  }
  return out;
}

function buildRawInputsAoa(
  snapshots: ComparisonSnapshot[],
): (string | number)[][] {
  const flattened = snapshots.map((snap) => {
    if (snap.kind === 'topology') {
      const topoSnap = snap as TopologyComparisonSnapshot;
      return flattenObject(topoSnap.params);
    }
    const magSnap = snap as MagneticsComparisonSnapshot;
    return flattenObject(
      magSnap.designInput as unknown as Record<string, unknown>,
    );
  });

  const keys: string[] = [];
  const seen = new Set<string>();
  for (const rec of flattened) {
    for (const k of Object.keys(rec)) {
      if (seen.has(k)) continue;
      seen.add(k);
      keys.push(k);
    }
  }

  const rows: (string | number)[][] = [
    ['参数键', ...snapshots.map((s) => s.name)],
  ];
  for (const k of keys) {
    rows.push([k, ...flattened.map((rec) => rec[k] ?? '')]);
  }
  return rows;
}

function autoFitCols(aoa: (string | number)[][]): XLSX.ColInfo[] {
  const maxCols = aoa.reduce((m, r) => Math.max(m, r.length), 0);
  const cols: XLSX.ColInfo[] = [];
  for (let c = 0; c < maxCols; c++) {
    let maxLen = 10;
    for (const row of aoa) {
      const val = row[c];
      if (val === null || val === undefined) continue;
      const text = String(val);
      // CJK characters take roughly 2x width
      let width = 0;
      for (const ch of text) {
        width += ch.charCodeAt(0) > 255 ? 2 : 1;
      }
      if (width > maxLen) maxLen = width;
    }
    cols.push({ wch: Math.min(maxLen + 3, 42) });
  }
  return cols;
}

/**
 * Generates a UTF-8 BOM CSV string for the comparison matrix.
 */
export function buildComparisonCsv(
  snapshots: ComparisonSnapshot[],
  baselineId?: string | null,
): string {
  const aoa = buildMatrixAoa(snapshots, baselineId);
  const lines = aoa.map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

/**
 * Generates a multi-sheet SheetJS Workbook containing:
 * 1. 对比总览 (Grouped metric matrix)
 * 2. 损耗明细 (Loss breakdown & share %)
 * 3. 原始输入参数 (Flattened raw input parameters)
 */
export function buildComparisonWorkbook(
  snapshots: ComparisonSnapshot[],
  baselineId?: string | null,
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const matrixAoa = buildMatrixAoa(snapshots, baselineId);
  const wsMatrix = XLSX.utils.aoa_to_sheet(matrixAoa);
  wsMatrix['!cols'] = autoFitCols(matrixAoa);
  XLSX.utils.book_append_sheet(wb, wsMatrix, '对比总览');

  const lossAoa = buildLossBreakdownAoa(snapshots);
  const wsLoss = XLSX.utils.aoa_to_sheet(lossAoa);
  wsLoss['!cols'] = autoFitCols(lossAoa);
  XLSX.utils.book_append_sheet(wb, wsLoss, '损耗明细');

  const rawAoa = buildRawInputsAoa(snapshots);
  const wsRaw = XLSX.utils.aoa_to_sheet(rawAoa);
  wsRaw['!cols'] = autoFitCols(rawAoa);
  XLSX.utils.book_append_sheet(wb, wsRaw, '原始输入参数');

  return wb;
}

function sanitizeFilenamePart(s: string): string {
  return s.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
}

function dateStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

export function downloadComparisonCsv(
  snapshots: ComparisonSnapshot[],
  titlePrefix: string,
  baselineId?: string | null,
): void {
  if (snapshots.length === 0) return;
  const csv = buildComparisonCsv(snapshots, baselineId);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `powercalc-${sanitizeFilenamePart(titlePrefix)}-${dateStamp()}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadComparisonXlsx(
  snapshots: ComparisonSnapshot[],
  titlePrefix: string,
  baselineId?: string | null,
): void {
  if (snapshots.length === 0) return;
  const wb = buildComparisonWorkbook(snapshots, baselineId);
  const filename = `powercalc-${sanitizeFilenamePart(titlePrefix)}-${dateStamp()}.xlsx`;
  XLSX.writeFile(wb, filename);
}
