import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Flag,
  Layers,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ComparisonMetricRow,
  ComparisonSnapshot,
  WorkspaceExportScope,
} from '../../types/comparisonWorkspace';
import {
  collectMetricDescriptors,
  downloadComparisonCsv,
  downloadComparisonXlsx,
  formatMetricCellValue,
} from '../../utils/comparisonExport';
import { ComparisonCharts } from './ComparisonCharts';

export interface PoolOption {
  id: string;
  label: string;
  count: number;
}

interface ComparisonDrawerProps<T extends ComparisonSnapshot> {
  kind: 'topology' | 'magnetics';
  title: string;
  accentTone?: 'cyan' | 'indigo';
  /** All snapshots in the currently viewed pool. */
  snapshots: T[];
  /** Total snapshots across all pools (for badge display). */
  totalCount: number;
  /** Optional pool switcher (used in Topology mode to view other topology pools). */
  poolOptions?: PoolOption[];
  activePoolId?: string;
  onChangePool?: (poolId: string) => void;
  /** File name prefix for CSV/XLSX export. */
  exportPrefix: string;
  isDark: boolean;
  onSaveCurrent: () => void;
  saveCurrentLabel: string;
  onRename: (id: string, name: string) => void;
  onUpdateNote: (id: string, note: string) => void;
  onDelete: (id: string) => void;
  onClearPool: () => void;
  onLoadSnapshot: (snapshot: T) => void;
  onNotify?: (kind: 'success' | 'error', text: string) => void;
}

type DrawerTab = 'table' | 'charts' | 'both';

const MIN_DRAWER_HEIGHT = 280;
const DEFAULT_DRAWER_HEIGHT = 440;

export function ComparisonDrawer<T extends ComparisonSnapshot>({
  kind,
  title,
  accentTone = 'cyan',
  snapshots,
  totalCount,
  poolOptions,
  activePoolId,
  onChangePool,
  exportPrefix,
  isDark,
  onSaveCurrent,
  saveCurrentLabel,
  onRename,
  onUpdateNote,
  onDelete,
  onClearPool,
  onLoadSnapshot,
  onNotify,
}: ComparisonDrawerProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawerHeight, setDrawerHeight] = useState(DEFAULT_DRAWER_HEIGHT);
  const [activeTab, setActiveTab] = useState<DrawerTab>('table');
  const [exportScope, setExportScope] = useState<WorkspaceExportScope>('selected');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [baselineId, setBaselineId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [editNoteDraft, setEditNoteDraft] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const prevSnapshotIdsRef = useRef<Set<string>>(new Set());

  // Automatically select newly added snapshots and prune deleted ones
  useEffect(() => {
    const currentIds = new Set(snapshots.map((s) => s.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (currentIds.has(id)) next.add(id);
      }
      for (const s of snapshots) {
        if (!prevSnapshotIdsRef.current.has(s.id)) {
          next.add(s.id);
        }
      }
      return next;
    });
    setBaselineId((prev) => (prev && currentIds.has(prev) ? prev : null));
    prevSnapshotIdsRef.current = currentIds;
  }, [snapshots]);

  // Reset confirmClear when pool changes or closes
  useEffect(() => {
    setConfirmClear(false);
  }, [activePoolId, isOpen]);

  // Drag-to-resize handler
  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isFullscreen) return;
    const startY = e.clientY;
    const startH = drawerHeight;
    const maxH = Math.max(400, window.innerHeight - 100);

    const onMove = (ev: MouseEvent) => {
      const delta = startY - ev.clientY;
      setDrawerHeight(Math.max(MIN_DRAWER_HEIGHT, Math.min(maxH, startH + delta)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const selectedSnapshots = useMemo(
    () => snapshots.filter((s) => selectedIds.has(s.id)),
    [snapshots, selectedIds],
  );

  const baselineSnapshot = useMemo(
    () => selectedSnapshots.find((s) => s.id === baselineId) ?? null,
    [selectedSnapshots, baselineId],
  );

  // Build grouped descriptors for the comparison matrix
  const groupedDescriptors = useMemo(() => {
    const descriptors = collectMetricDescriptors(selectedSnapshots);
    const groups: { group: string; items: typeof descriptors }[] = [];
    const map = new Map<string, typeof descriptors>();
    for (const d of descriptors) {
      let arr = map.get(d.group);
      if (!arr) {
        arr = [];
        map.set(d.group, arr);
        groups.push({ group: d.group, items: arr });
      }
      arr.push(d);
    }
    return groups;
  }, [selectedSnapshots]);

  const metricMaps = useMemo(() => {
    return selectedSnapshots.map((snap) => {
      const m = new Map<string, ComparisonMetricRow>();
      for (const row of snap.metrics) m.set(row.key, row);
      return m;
    });
  }, [selectedSnapshots]);

  const baselineMetricMap = useMemo(() => {
    if (!baselineSnapshot) return null;
    const m = new Map<string, ComparisonMetricRow>();
    for (const row of baselineSnapshot.metrics) m.set(row.key, row);
    return m;
  }, [baselineSnapshot]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedIds.size === snapshots.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(snapshots.map((s) => s.id)));
    }
  };

  const startEdit = (snap: T) => {
    setEditingId(snap.id);
    setEditNameDraft(snap.name);
    setEditNoteDraft(snap.note);
  };

  const commitEdit = () => {
    if (!editingId) return;
    const trimmed = editNameDraft.trim();
    if (trimmed) onRename(editingId, trimmed);
    onUpdateNote(editingId, editNoteDraft.trim());
    setEditingId(null);
  };

  const handleExport = (format: 'csv' | 'xlsx') => {
    const target = exportScope === 'selected' ? selectedSnapshots : snapshots;
    if (target.length === 0) {
      onNotify?.('error', '没有可导出的记录，请先保存或勾选条目。');
      return;
    }
    try {
      if (format === 'csv') {
        downloadComparisonCsv(target, exportPrefix, baselineId);
      } else {
        downloadComparisonXlsx(target, exportPrefix, baselineId);
      }
      onNotify?.(
        'success',
        `已导出 ${target.length} 条对比记录为 ${format.toUpperCase()} 文件`,
      );
    } catch (err) {
      onNotify?.(
        'error',
        `导出失败：${err instanceof Error ? err.message : '未知错误'}`,
      );
    }
  };

  const toggleGroup = (groupName: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupName)) next.delete(groupName);
      else next.add(groupName);
      return next;
    });
  };

  const accentBadge =
    accentTone === 'indigo'
      ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
      : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30';

  const accentBtn =
    accentTone === 'indigo'
      ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
      : 'bg-cyan-600 hover:bg-cyan-500 text-white';

  const effectiveHeight = isFullscreen ? '90vh' : `${drawerHeight}px`;

  return (
    <>
      {/* Spacer so page bottom content isn't hidden behind the sticky dock */}
      <div className="h-14 shrink-0" />

      <section
        aria-label={title}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-8px_28px_rgba(15,23,42,0.12)] backdrop-blur dark:border-slate-700/90 dark:bg-surface-card/95 dark:shadow-[0_-10px_34px_rgba(0,0,0,0.45)]"
      >
        {/* Resize handle when open and not fullscreen */}
        {isOpen && !isFullscreen ? (
          <div
            role="separator"
            aria-orientation="horizontal"
            title="上下拖动调整工作区高度"
            onMouseDown={startResize}
            className="group flex h-2 cursor-ns-resize items-center justify-center border-b border-slate-100 bg-slate-50/70 transition hover:bg-cyan-500/15 dark:border-slate-800 dark:bg-slate-900/60"
          >
            <span className="h-0.5 w-12 rounded-full bg-slate-300 transition group-hover:bg-cyan-500 dark:bg-slate-600" />
          </div>
        ) : null}

        {/* Dock Header Bar (always visible) */}
        <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-2 px-4 py-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 transition hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Layers
                className={`h-4 w-4 ${
                  accentTone === 'indigo'
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-cyan-600 dark:text-cyan-400'
                }`}
              />
              <span>{title}</span>
              <span
                className={`rounded-full border px-2 py-px font-mono text-2xs font-bold ${accentBadge}`}
              >
                {snapshots.length}
                {totalCount > snapshots.length ? ` / 共${totalCount}` : ''}
              </span>
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>

            {poolOptions && poolOptions.length > 0 && onChangePool ? (
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-2xs dark:border-slate-700 dark:bg-slate-900">
                <span className="text-slate-500 dark:text-slate-400">拓扑池:</span>
                <select
                  aria-label="切换拓扑对比池"
                  value={activePoolId}
                  onChange={(e) => onChangePool(e.target.value)}
                  className="bg-transparent font-semibold text-slate-800 outline-none dark:text-slate-100"
                >
                  {poolOptions.map((opt) => (
                    <option
                      key={opt.id}
                      value={opt.id}
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {opt.label} ({opt.count})
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            {/* Quick preview pills when collapsed */}
            {!isOpen && snapshots.length > 0 ? (
              <div className="hidden items-center gap-1.5 xl:flex">
                {snapshots.slice(-3).map((s) => (
                  <span
                    key={s.id}
                    className="max-w-[200px] truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-2xs text-slate-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {s.name}
                  </span>
                ))}
                {snapshots.length > 3 ? (
                  <span className="text-2xs text-slate-400">
                    +{snapshots.length - 3}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSaveCurrent}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-sm transition ${accentBtn}`}
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              <span>{saveCurrentLabel}</span>
            </button>

            {isOpen ? (
              <>
                <div
                  role="tablist"
                  aria-label="对比视图切换"
                  className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'table'}
                    onClick={() => setActiveTab('table')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-semibold transition ${
                      activeTab === 'table'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Table2 className="h-3 w-3" />
                    矩阵表
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'charts'}
                    onClick={() => setActiveTab('charts')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-semibold transition ${
                      activeTab === 'charts'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <BarChart3 className="h-3 w-3" />
                    对比图
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'both'}
                    onClick={() => setActiveTab('both')}
                    className={`hidden items-center gap-1 rounded-md px-2 py-1 text-2xs font-semibold transition sm:inline-flex ${
                      activeTab === 'both'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    表 + 图
                  </button>
                </div>

                {/* Export Controls */}
                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900">
                  <select
                    aria-label="导出范围"
                    value={exportScope}
                    onChange={(e) =>
                      setExportScope(e.target.value as WorkspaceExportScope)
                    }
                    className="bg-transparent px-1.5 py-0.5 text-2xs font-medium text-slate-600 outline-none dark:text-slate-300"
                  >
                    <option value="selected" className="bg-white dark:bg-slate-900">
                      已勾选 ({selectedSnapshots.length})
                    </option>
                    <option value="all" className="bg-white dark:bg-slate-900">
                      当前池全部 ({snapshots.length})
                    </option>
                  </select>
                  <button
                    type="button"
                    disabled={snapshots.length === 0}
                    onClick={() => handleExport('csv')}
                    title="导出带 UTF-8 BOM 的 CSV 文件（Excel 直接打开无乱码）"
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-2xs font-semibold text-slate-700 shadow-sm transition hover:text-cyan-600 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-cyan-300"
                  >
                    <Download className="h-3 w-3" />
                    CSV
                  </button>
                  <button
                    type="button"
                    disabled={snapshots.length === 0}
                    onClick={() => handleExport('xlsx')}
                    title="导出多 Sheet 原生 Excel (.xlsx)（含对比总览、损耗明细、原始参数）"
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-1 text-2xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-40"
                  >
                    <FileSpreadsheet className="h-3 w-3" />
                    XLSX
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  title={isFullscreen ? '还原抽屉高度' : '全屏展开对比'}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-cyan-500/50 hover:text-cyan-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <span>展开对比</span>
                <ChevronUp className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Expanded Workspace Content */}
        {isOpen ? (
          <div
            style={{ height: effectiveHeight }}
            className="mx-auto flex max-w-[1920px] flex-col border-t border-slate-200/80 dark:border-slate-800"
          >
            {snapshots.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                <Layers className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  当前对比池暂无记录
                </div>
                <p className="max-w-md text-xs text-slate-500 dark:text-slate-400">
                  点击「{saveCurrentLabel}」将当前方案的参数与计算结果存入工作区；更换工况或设计参数后再次保存，即可在此进行多方案对比、差值分析与
                  CSV / XLSX 导出。
                </p>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                {/* Saved Snapshots Strip */}
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2 dark:border-slate-800/80 dark:bg-slate-900/50">
                  <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-2xs font-semibold text-slate-600 transition hover:border-cyan-500/50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {selectedIds.size === snapshots.length ? '取消全选' : '全选'}
                    </button>

                    {snapshots.map((snap) => {
                      const isSelected = selectedIds.has(snap.id);
                      const isBase = baselineId === snap.id;
                      const isEditing = editingId === snap.id;

                      return (
                        <div
                          key={snap.id}
                          className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-2xs transition ${
                            isBase
                              ? 'border-amber-400/70 bg-amber-500/10 dark:border-amber-400/60 dark:bg-amber-500/15'
                              : isSelected
                                ? 'border-cyan-500/40 bg-white dark:border-cyan-500/40 dark:bg-slate-800/90'
                                : 'border-slate-200 bg-slate-100/70 opacity-65 dark:border-slate-700/70 dark:bg-slate-900'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelect(snap.id)}
                            aria-label={`勾选对比 ${snap.name}`}
                            className="h-3.5 w-3.5 rounded accent-cyan-600"
                          />

                          {isEditing ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editNameDraft}
                                onChange={(e) => setEditNameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEdit();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder="方案名称"
                                className="w-36 rounded border border-cyan-500 bg-white px-1.5 py-0.5 text-2xs text-slate-900 outline-none dark:bg-slate-950 dark:text-slate-100"
                                autoFocus
                              />
                              <input
                                type="text"
                                value={editNoteDraft}
                                onChange={(e) => setEditNoteDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitEdit();
                                  if (e.key === 'Escape') setEditingId(null);
                                }}
                                placeholder="备注(可选)"
                                className="w-28 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-2xs text-slate-700 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                              />
                              <button
                                type="button"
                                onClick={commitEdit}
                                title="保存名称与备注"
                                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-500/15"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                title="取消"
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="max-w-[180px]">
                                <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                  {snap.name}
                                </div>
                                {snap.note ? (
                                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                                    {snap.note}
                                  </div>
                                ) : null}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  setBaselineId(isBase ? null : snap.id)
                                }
                                title={isBase ? '取消基准列' : '设为基准列（计算 Δ 差值）'}
                                className={`rounded p-0.5 transition ${
                                  isBase
                                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                                    : 'text-slate-400 hover:text-amber-500'
                                }`}
                              >
                                <Flag className="h-3 w-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onLoadSnapshot(snap)}
                                title="载入此记录的参数到当前界面回溯调试"
                                className="rounded p-0.5 text-slate-400 transition hover:text-cyan-600 dark:hover:text-cyan-300"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => startEdit(snap)}
                                title="重命名 / 填写备注"
                                className="rounded p-0.5 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => onDelete(snap.id)}
                                title="删除此条记录"
                                className="rounded p-0.5 text-slate-400 transition hover:text-rose-500"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Clear Pool Button */}
                  <div className="shrink-0">
                    {confirmClear ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            onClearPool();
                            setConfirmClear(false);
                          }}
                          className="rounded-md bg-rose-600 px-2 py-1 text-2xs font-semibold text-white hover:bg-rose-500"
                        >
                          确认清空
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="rounded-md border border-slate-200 px-2 py-1 text-2xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClear(true)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-2xs font-medium text-slate-500 transition hover:border-rose-400 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400"
                      >
                        <Trash2 className="h-3 w-3" />
                        清空当前池
                      </button>
                    )}
                  </div>
                </div>

                {/* Main Scrollable Comparison Body */}
                <div className="lab-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
                  {(activeTab === 'charts' || activeTab === 'both') && (
                    <ComparisonCharts
                      kind={kind}
                      snapshots={selectedSnapshots}
                      isDark={isDark}
                    />
                  )}

                  {(activeTab === 'table' || activeTab === 'both') && (
                    selectedSnapshots.length === 0 ? (
                      <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400 dark:border-slate-700">
                        请勾选至少 1 条记录进行对比展示
                      </div>
                    ) : (
                      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                        <table className="w-full border-collapse text-left text-xs">
                          <thead className="sticky top-0 z-10 bg-slate-100/95 text-2xs font-semibold text-slate-600 dark:bg-slate-900/95 dark:text-slate-300">
                            <tr className="border-b border-slate-200 dark:border-slate-800">
                              <th className="sticky left-0 z-20 min-w-[190px] bg-slate-100/95 px-3 py-2 dark:bg-slate-900/95">
                                指标名称
                              </th>
                              <th className="w-16 px-2 py-2 text-center">单位</th>
                              {selectedSnapshots.map((snap) => {
                                const isBase = baselineId === snap.id;
                                return (
                                  <th
                                    key={snap.id}
                                    className={`min-w-[155px] px-3 py-2 font-semibold ${
                                      isBase
                                        ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
                                        : ''
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate">{snap.name}</span>
                                      {isBase ? (
                                        <span className="shrink-0 rounded bg-amber-500/20 px-1 py-px text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                          基准
                                        </span>
                                      ) : null}
                                    </div>
                                    {snap.note ? (
                                      <div className="mt-0.5 truncate text-[10px] font-normal text-slate-500 dark:text-slate-400">
                                        {snap.note}
                                      </div>
                                    ) : null}
                                  </th>
                                );
                              })}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                            {groupedDescriptors.map(({ group, items }) => {
                              const isCollapsed = collapsedGroups.has(group);
                              return (
                                <GroupRows
                                  key={group}
                                  group={group}
                                  items={items}
                                  isCollapsed={isCollapsed}
                                  onToggle={() => toggleGroup(group)}
                                  selectedSnapshots={selectedSnapshots}
                                  metricMaps={metricMaps}
                                  baselineId={baselineId}
                                  baselineMetricMap={baselineMetricMap}
                                />
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </section>
    </>
  );
}

interface GroupRowsProps {
  group: string;
  items: ReturnType<typeof collectMetricDescriptors>;
  isCollapsed: boolean;
  onToggle: () => void;
  selectedSnapshots: ComparisonSnapshot[];
  metricMaps: Map<string, ComparisonMetricRow>[];
  baselineId: string | null;
  baselineMetricMap: Map<string, ComparisonMetricRow> | null;
}

function GroupRows({
  group,
  items,
  isCollapsed,
  onToggle,
  selectedSnapshots,
  metricMaps,
  baselineId,
  baselineMetricMap,
}: GroupRowsProps) {
  return (
    <>
      <tr
        onClick={onToggle}
        className="cursor-pointer bg-slate-50/90 hover:bg-slate-100/90 dark:bg-slate-900/70 dark:hover:bg-slate-800/70"
      >
        <td
          colSpan={2 + selectedSnapshots.length}
          className="px-3 py-1.5 text-2xs font-bold tracking-wide text-slate-700 dark:text-slate-200"
        >
          <span className="inline-flex items-center gap-1.5">
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>{group}</span>
            <span className="font-normal text-slate-400">({items.length})</span>
          </span>
        </td>
      </tr>

      {!isCollapsed &&
        items.map((desc) => {
          // Determine best numeric value across selected snapshots when >= 2 valid numbers
          let bestVal: number | null = null;
          if (desc.better && desc.better !== 'none' && selectedSnapshots.length >= 2) {
            const nums: number[] = [];
            for (const m of metricMaps) {
              const cell = m.get(desc.key);
              if (cell && typeof cell.value === 'number' && Number.isFinite(cell.value)) {
                nums.push(cell.value);
              }
            }
            if (nums.length >= 2) {
              const minV = Math.min(...nums);
              const maxV = Math.max(...nums);
              if (Math.abs(maxV - minV) > 1e-9) {
                bestVal = desc.better === 'higher' ? maxV : minV;
              }
            }
          }

          const baseCell = baselineMetricMap?.get(desc.key);
          const baseNum =
            baseCell && typeof baseCell.value === 'number' && Number.isFinite(baseCell.value)
              ? baseCell.value
              : null;

          return (
            <tr
              key={desc.key}
              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <td className="sticky left-0 z-10 bg-white/95 px-3 py-1.5 font-medium text-slate-700 dark:bg-surface-card/95 dark:text-slate-200">
                {desc.label}
              </td>
              <td className="px-2 py-1.5 text-center font-mono text-2xs text-slate-400">
                {desc.unit || '—'}
              </td>
              {selectedSnapshots.map((snap, idx) => {
                const cell = metricMaps[idx].get(desc.key);
                const formatted = formatMetricCellValue(cell) || '—';
                const numVal =
                  cell && typeof cell.value === 'number' && Number.isFinite(cell.value)
                    ? cell.value
                    : null;
                const isBest =
                  bestVal !== null &&
                  numVal !== null &&
                  Math.abs(numVal - bestVal) <= 1e-9;
                const isBase = baselineId === snap.id;

                let deltaNode = null;
                if (
                  !isBase &&
                  baseNum !== null &&
                  numVal !== null &&
                  Math.abs(numVal - baseNum) > 1e-9
                ) {
                  const diff = numVal - baseNum;
                  const sign = diff > 0 ? '+' : '';
                  const digits = desc.precision ?? 2;
                  const diffText = `${sign}${diff.toFixed(digits)}`;
                  let diffCls = 'text-slate-400';
                  if (desc.better === 'higher') {
                    diffCls =
                      diff > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500 dark:text-rose-400';
                  } else if (desc.better === 'lower') {
                    diffCls =
                      diff < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-500 dark:text-rose-400';
                  }
                  deltaNode = (
                    <span className={`ml-1.5 font-mono text-[10px] font-semibold ${diffCls}`}>
                      ({diffText})
                    </span>
                  );
                }

                return (
                  <td
                    key={snap.id}
                    className={`px-3 py-1.5 font-mono text-xs ${
                      isBase ? 'bg-amber-500/5' : ''
                    } ${
                      isBest
                        ? 'font-bold text-emerald-700 dark:text-emerald-300'
                        : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <span
                      className={
                        isBest
                          ? 'rounded bg-emerald-500/15 px-1.5 py-0.5'
                          : undefined
                      }
                    >
                      {formatted}
                    </span>
                    {deltaNode}
                  </td>
                );
              })}
            </tr>
          );
        })}
    </>
  );
}
