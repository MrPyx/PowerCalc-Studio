import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { InductorPreset } from '../../presets/inductorPresets';
import {
  FOLDER_COLOR_IDS,
  FOLDER_COLOR_STYLES,
  getFolderColorStyle,
  type FolderColorId,
  type PresetFolder,
} from '../../presets/presetFolders';

export type FolderFilterId = 'all' | 'unfiled' | string;

interface MagneticsLibraryCardProps {
  presets: InductorPreset[];
  folders: PresetFolder[];
  activePresetId: string | null;
  activeFolderFilter: FolderFilterId;
  canApplyToTopology: boolean;
  topologyLabel: string;
  onChangeFolderFilter: (next: FolderFilterId) => void;
  onSelectPreset: (preset: InductorPreset) => void;
  onNewDesign: () => void;
  onRenamePreset: (id: string, nextLabel: string) => void;
  onDeletePreset: (id: string) => void;
  onMovePresetToFolder: (presetId: string, folderId: string | undefined) => void;
  onCreateFolder: (draft: {
    name: string;
    description?: string;
    color: FolderColorId;
  }) => void;
  onUpdateFolder: (
    id: string,
    patch: { name: string; description?: string; color: FolderColorId },
  ) => void;
  onRenameFolder: (id: string, nextName: string) => void;
  onDeleteFolder: (id: string) => void;
  onFactoryReset: () => void;
  onApplyPresetToTopology: (preset: InductorPreset) => void;
}

function formatInductance(uH: number | undefined): string {
  if (!uH || uH <= 0) return '—';
  if (uH >= 1000) return `${(uH / 1000).toFixed(2)} mH`;
  return `${uH.toFixed(uH >= 100 ? 0 : uH >= 10 ? 1 : 2)} µH`;
}

function formatCoreName(p: InductorPreset): string {
  const cid = p.params.core?.catalogId;
  if (cid) return cid.split('/').slice(1).join('/');
  if (p.params.core) return `自定义(Ae ${p.params.core.ae_mm2})`;
  return '手动铁损';
}

function formatWindingShort(p: InductorPreset): string {
  const w = p.params.winding;
  if (!w) return `手动 DCR ${p.params.dcr25_mOhm.toFixed(2)}mΩ`;
  const par = w.parallel > 1 ? `×${w.parallel}并` : '';
  if (w.type === 'flat') {
    const ori = w.flatOrientation === 'edgewise' ? '立绕' : '平绕';
    return `扁线 ${w.flatWidth_mm}×${w.flatThickness_mm}mm ${ori}${par}`;
  }
  return `利兹 Ø${w.litzStrandDiameter_mm}×${w.litzStrandCount}${par}`;
}

export function MagneticsLibraryCard({
  presets,
  folders,
  activePresetId,
  activeFolderFilter,
  canApplyToTopology,
  topologyLabel,
  onChangeFolderFilter,
  onSelectPreset,
  onNewDesign,
  onRenamePreset,
  onDeletePreset,
  onMovePresetToFolder,
  onCreateFolder,
  onUpdateFolder,
  onRenameFolder,
  onDeleteFolder,
  onFactoryReset,
  onApplyPresetToTopology,
}: MagneticsLibraryCardProps) {
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Folder CRUD state
  const [folderEditor, setFolderEditor] = useState<
    | null
    | { mode: 'create'; name: string; description: string; color: FolderColorId }
    | {
        mode: 'edit';
        id: string;
        name: string;
        description: string;
        color: FolderColorId;
      }
  >(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderText, setRenameFolderText] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<
    string | null
  >(null);

  // Move popover & drag-and-drop state
  const [moveMenuPresetId, setMoveMenuPresetId] = useState<string | null>(null);
  const [draggingPresetId, setDraggingPresetId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const moveMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moveMenuPresetId) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        moveMenuRef.current &&
        !moveMenuRef.current.contains(e.target as Node)
      ) {
        setMoveMenuPresetId(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [moveMenuPresetId]);

  const folderById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const folderCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let unfiled = 0;
    for (const p of presets) {
      if (p.folderId && folderById.has(p.folderId)) {
        counts.set(p.folderId, (counts.get(p.folderId) ?? 0) + 1);
      } else {
        unfiled += 1;
      }
    }
    return { counts, unfiled };
  }, [presets, folderById]);

  const effectiveFilter: FolderFilterId =
    activeFolderFilter === 'all' ||
    activeFolderFilter === 'unfiled' ||
    folderById.has(activeFolderFilter)
      ? activeFolderFilter
      : 'all';

  const activeFolderObj =
    effectiveFilter !== 'all' && effectiveFilter !== 'unfiled'
      ? folderById.get(effectiveFilter) ?? null
      : null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return presets.filter((p) => {
      const validFolderId =
        p.folderId && folderById.has(p.folderId) ? p.folderId : undefined;
      if (effectiveFilter === 'unfiled' && validFolderId !== undefined) {
        return false;
      }
      if (
        effectiveFilter !== 'all' &&
        effectiveFilter !== 'unfiled' &&
        validFolderId !== effectiveFilter
      ) {
        return false;
      }
      if (!q) return true;
      const folderName = validFolderId
        ? (folderById.get(validFolderId)?.name ?? '')
        : '';
      return (
        p.label.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        folderName.toLowerCase().includes(q) ||
        (p.params.core?.catalogId ?? '').toLowerCase().includes(q) ||
        (p.params.core?.materialId ?? '').toLowerCase().includes(q)
      );
    });
  }, [presets, search, effectiveFilter, folderById]);

  const commitRename = () => {
    const next = renameText.trim();
    if (renamingId && next) {
      onRenamePreset(renamingId, next);
    }
    setRenamingId(null);
  };

  const commitFolderRename = () => {
    const next = renameFolderText.trim();
    if (renamingFolderId && next) {
      onRenameFolder(renamingFolderId, next);
    }
    setRenamingFolderId(null);
  };

  const submitFolderEditor = () => {
    if (!folderEditor) return;
    const trimmed = folderEditor.name.trim();
    if (!trimmed) return;
    if (folderEditor.mode === 'create') {
      onCreateFolder({
        name: trimmed,
        description: folderEditor.description.trim() || undefined,
        color: folderEditor.color,
      });
    } else {
      onUpdateFolder(folderEditor.id, {
        name: trimmed,
        description: folderEditor.description.trim() || undefined,
        color: folderEditor.color,
      });
    }
    setFolderEditor(null);
  };

  const handleDropOnTarget = (target: 'unfiled' | string) => {
    if (!draggingPresetId) return;
    onMovePresetToFolder(
      draggingPresetId,
      target === 'unfiled' ? undefined : target,
    );
    setDraggingPresetId(null);
    setDragOverTarget(null);
  };

  const confirmDeleteFolderObj = confirmDeleteFolderId
    ? folderById.get(confirmDeleteFolderId) ?? null
    : null;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            已保存电感磁件库
          </h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {presets.length} 颗
          </span>
          {folders.length > 0 ? (
            <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
              {folders.length} 个文件夹
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索名称 / 磁芯 / 文件夹…"
            aria-label="搜索已保存电感"
            className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteFolderId(null);
              setFolderEditor({
                mode: 'create',
                name: '',
                description: '',
                color: 'indigo',
              });
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:border-indigo-400/40 dark:text-indigo-300"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            新建文件夹
          </button>
          <button
            type="button"
            onClick={onNewDesign}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            新建电感
          </button>
          {confirmReset ? (
            <div className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px]">
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                恢复出厂库？
              </span>
              <button
                type="button"
                onClick={() => {
                  onFactoryReset();
                  setConfirmReset(false);
                }}
                className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-500"
              >
                确认
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-amber-500/50 hover:text-amber-600 dark:border-slate-700 dark:text-slate-300 dark:hover:text-amber-400"
            >
              <RotateCcw className="h-3 w-3" />
              恢复出厂
            </button>
          )}
        </div>
      </div>

      {/* Folder Filter & Management Bar */}
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* All */}
          <button
            type="button"
            onClick={() => onChangeFolderFilter('all')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              effectiveFilter === 'all'
                ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-800 dark:border-cyan-400/60 dark:text-cyan-200'
                : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>全部</span>
            <span className="rounded bg-black/5 px-1 font-mono text-[10px] dark:bg-white/10">
              {presets.length}
            </span>
          </button>

          {/* Unfiled (also drop target to move out of folder) */}
          <button
            type="button"
            onClick={() => onChangeFolderFilter('unfiled')}
            onDragOver={(e) => {
              if (!draggingPresetId) return;
              e.preventDefault();
              setDragOverTarget('unfiled');
            }}
            onDragLeave={() => {
              if (dragOverTarget === 'unfiled') setDragOverTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              handleDropOnTarget('unfiled');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              dragOverTarget === 'unfiled'
                ? 'border-cyan-500 bg-cyan-500/20 text-cyan-800 ring-2 ring-cyan-500/40 dark:text-cyan-200'
                : effectiveFilter === 'unfiled'
                  ? 'border-slate-400 bg-slate-200/70 text-slate-800 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-100'
                  : 'border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Folder className="h-3.5 w-3.5 text-slate-400" />
            <span>未分类</span>
            <span className="rounded bg-black/5 px-1 font-mono text-[10px] dark:bg-white/10">
              {folderCounts.unfiled}
            </span>
          </button>

          {/* User Folders */}
          {folders.map((folder) => {
            const style = getFolderColorStyle(folder.color);
            const count = folderCounts.counts.get(folder.id) ?? 0;
            const isSelected = effectiveFilter === folder.id;
            const isDragOver = dragOverTarget === folder.id;
            const isRenaming = renamingFolderId === folder.id;

            return (
              <div
                key={folder.id}
                onClick={() => {
                  if (!isRenaming) onChangeFolderFilter(folder.id);
                }}
                onDragOver={(e) => {
                  if (!draggingPresetId) return;
                  e.preventDefault();
                  setDragOverTarget(folder.id);
                }}
                onDragLeave={() => {
                  if (dragOverTarget === folder.id) setDragOverTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnTarget(folder.id);
                }}
                title={
                  folder.description
                    ? `${folder.name} — ${folder.description}（可拖入电感）`
                    : `${folder.name}（可拖入电感）`
                }
                className={`group inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                  isDragOver
                    ? 'border-cyan-500 bg-cyan-500/20 ring-2 ring-cyan-500/40'
                    : isSelected
                      ? style.chipActive
                      : 'border-slate-200 bg-slate-50/80 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {isSelected || isDragOver ? (
                  <FolderOpen className={`h-3.5 w-3.5 shrink-0 ${style.icon}`} />
                ) : (
                  <Folder className={`h-3.5 w-3.5 shrink-0 ${style.icon}`} />
                )}

                {isRenaming ? (
                  <input
                    autoFocus
                    value={renameFolderText}
                    onChange={(e) => setRenameFolderText(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={commitFolderRename}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') commitFolderRename();
                      if (e.key === 'Escape') setRenamingFolderId(null);
                    }}
                    aria-label="重命名文件夹"
                    className="w-24 rounded border border-indigo-500 bg-white px-1 py-0 text-xs font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                  />
                ) : (
                  <span>{folder.name}</span>
                )}

                <span className="rounded bg-black/5 px-1 font-mono text-[10px] dark:bg-white/10">
                  {count}
                </span>

                {!isRenaming ? (
                  <span
                    className="ml-0.5 inline-flex items-center gap-0.5 opacity-60 transition group-hover:opacity-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      title="重命名文件夹"
                      aria-label={`重命名文件夹 ${folder.name}`}
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setRenameFolderText(folder.name);
                        setConfirmDeleteFolderId(null);
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-300"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="修改文件夹（名称/备注/颜色）"
                      aria-label={`修改文件夹 ${folder.name}`}
                      onClick={() => {
                        setConfirmDeleteFolderId(null);
                        setFolderEditor({
                          mode: 'edit',
                          id: folder.id,
                          name: folder.name,
                          description: folder.description ?? '',
                          color: folder.color ?? 'indigo',
                        });
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-300"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="删除文件夹"
                      aria-label={`删除文件夹 ${folder.name}`}
                      onClick={() => {
                        setFolderEditor(null);
                        setConfirmDeleteFolderId(
                          confirmDeleteFolderId === folder.id ? null : folder.id,
                        );
                      }}
                      className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ) : null}
              </div>
            );
          })}

          {draggingPresetId ? (
            <span className="ml-1 text-[10px] font-medium text-cyan-600 dark:text-cyan-400">
              拖放至上方文件夹即可移动
            </span>
          ) : null}
        </div>

        {/* Active Folder Description Banner */}
        {activeFolderObj?.description ? (
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600 dark:bg-slate-900/60 dark:text-slate-300">
            <span>
              <strong className="mr-1.5">{activeFolderObj.name}:</strong>
              {activeFolderObj.description}
            </span>
          </div>
        ) : null}

        {/* Inline Create / Edit Folder Form */}
        {folderEditor ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-500/35 bg-indigo-500/5 px-3 py-2 text-xs dark:bg-indigo-950/25">
            <span className="font-bold text-indigo-700 dark:text-indigo-300">
              {folderEditor.mode === 'create' ? '新建文件夹' : '修改文件夹'}
            </span>
            <input
              autoFocus
              type="text"
              value={folderEditor.name}
              onChange={(e) =>
                setFolderEditor((prev) =>
                  prev ? { ...prev, name: e.target.value } : null,
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitFolderEditor();
                if (e.key === 'Escape') setFolderEditor(null);
              }}
              placeholder="文件夹名称（如：48V 平台 / PFC 电感）"
              aria-label="文件夹名称"
              className="w-48 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="text"
              value={folderEditor.description}
              onChange={(e) =>
                setFolderEditor((prev) =>
                  prev ? { ...prev, description: e.target.value } : null,
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitFolderEditor();
                if (e.key === 'Escape') setFolderEditor(null);
              }}
              placeholder="备注说明（可选）"
              aria-label="文件夹备注"
              className="w-48 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            />
            <div className="flex items-center gap-1">
              {FOLDER_COLOR_IDS.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  title={FOLDER_COLOR_STYLES[cid].label}
                  onClick={() =>
                    setFolderEditor((prev) =>
                      prev ? { ...prev, color: cid } : null,
                    )
                  }
                  className={`h-4 w-4 rounded-full transition ${FOLDER_COLOR_STYLES[cid].dot} ${
                    folderEditor.color === cid
                      ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-900'
                      : 'opacity-55 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                disabled={!folderEditor.name.trim()}
                onClick={submitFolderEditor}
                className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white transition enabled:hover:bg-indigo-500 disabled:opacity-40"
              >
                {folderEditor.mode === 'create' ? '创建' : '保存'}
              </button>
              <button
                type="button"
                onClick={() => setFolderEditor(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800"
                aria-label="取消"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {/* Inline Delete Folder Confirmation */}
        {confirmDeleteFolderObj ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs">
            <span className="font-semibold text-rose-700 dark:text-rose-300">
              确认删除文件夹「{confirmDeleteFolderObj.name}」？其中的{' '}
              {folderCounts.counts.get(confirmDeleteFolderObj.id) ?? 0}{' '}
              颗电感将保留并移回「未分类」。
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onDeleteFolder(confirmDeleteFolderObj.id);
                  setConfirmDeleteFolderId(null);
                }}
                className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
              >
                确认删除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteFolderId(null)}
                className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
          {presets.length === 0
            ? '磁件库为空，请在左侧输入参数后点击上方「保存到磁件库」'
            : activeFolderObj
              ? `文件夹「${activeFolderObj.name}」中暂无电感，可点击电感行的移动按钮或拖拽电感至此`
              : '没有匹配条件的电感预设'}
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">名称 / 备注</th>
                <th className="px-2 py-2 font-semibold">电感量 L</th>
                <th className="px-2 py-2 font-semibold">磁芯 / 材料</th>
                <th className="px-2 py-2 font-semibold">线圈规格</th>
                <th className="px-2 py-2 font-semibold">匝 / 层</th>
                <th className="px-2 py-2 font-semibold">DCR₂₅</th>
                <th className="px-2 py-2 font-semibold">气隙</th>
                <th className="py-2 pl-2 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.map((p) => {
                const isActive = activePresetId === p.id;
                const turns = p.params.core?.turns ?? p.params.steinmetz.turns;
                const layers = p.params.winding?.layers ?? 1;
                const itemFolder = p.folderId
                  ? folderById.get(p.folderId) ?? null
                  : null;
                const itemFolderStyle = itemFolder
                  ? getFolderColorStyle(itemFolder.color)
                  : null;

                return (
                  <tr
                    key={p.id}
                    draggable
                    onDragStart={(e) => {
                      setDraggingPresetId(p.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', p.id);
                    }}
                    onDragEnd={() => {
                      setDraggingPresetId(null);
                      setDragOverTarget(null);
                    }}
                    onClick={() => onSelectPreset(p)}
                    className={`cursor-pointer transition ${
                      isActive
                        ? 'bg-indigo-500/10 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
                      {renamingId === p.id ? (
                        <input
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') commitRename();
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          aria-label="重命名电感"
                          className="w-full rounded border border-indigo-500 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                        />
                      ) : (
                        <div className="flex items-start gap-1.5">
                          <GripVertical
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-grab text-slate-300 dark:text-slate-600"
                            aria-hidden="true"
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                              <span>{p.label}</span>
                              {isActive ? (
                                <span className="rounded bg-indigo-500/20 px-1.5 py-px text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                  编辑中
                                </span>
                              ) : null}
                              {effectiveFilter === 'all' &&
                              itemFolder &&
                              itemFolderStyle ? (
                                <span
                                  className={`inline-flex items-center gap-0.5 rounded px-1.5 py-px text-[10px] font-semibold ${itemFolderStyle.badge}`}
                                >
                                  <Folder className="h-2.5 w-2.5" />
                                  {itemFolder.name}
                                </span>
                              ) : null}
                            </div>
                            {p.subtitle ? (
                              <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                                {p.subtitle}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                      {formatInductance(p.params.inductance_uH)}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {formatCoreName(p)}
                      {p.params.core?.materialId ? (
                        <span className="ml-1 text-slate-400">
                          · {p.params.core.materialId}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5 text-[11px] text-slate-700 dark:text-slate-300">
                      {formatWindingShort(p)}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {turns}T / {layers}L
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      {p.params.dcr25_mOhm.toFixed(2)} mΩ
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {p.params.airGap_mm !== undefined
                        ? `${p.params.airGap_mm.toFixed(2)} mm`
                        : '—'}
                    </td>
                    <td
                      className="relative py-2.5 pl-2 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmDeleteId === p.id ? (
                        <div className="inline-flex items-center gap-1 rounded bg-rose-500/10 px-1.5 py-0.5">
                          <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                            删除？
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePreset(p.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          >
                            是
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-0.5 text-[10px] text-slate-500"
                          >
                            否
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {canApplyToTopology ? (
                            <button
                              type="button"
                              onClick={() => onApplyPresetToTopology(p)}
                              title={`将该电感应用到「${topologyLabel}」`}
                              className="inline-flex items-center gap-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              应用到拓扑
                            </button>
                          ) : null}

                          {/* Move to Folder button & menu */}
                          <div className="relative">
                            <button
                              type="button"
                              title="移动到文件夹"
                              aria-label={`移动 ${p.label} 到文件夹`}
                              onClick={() =>
                                setMoveMenuPresetId(
                                  moveMenuPresetId === p.id ? null : p.id,
                                )
                              }
                              className={`rounded p-1 transition ${
                                moveMenuPresetId === p.id
                                  ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                                  : 'text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-400'
                              }`}
                            >
                              <FolderInput className="h-3.5 w-3.5" />
                            </button>

                            {moveMenuPresetId === p.id ? (
                              <div
                                ref={moveMenuRef}
                                className="absolute right-0 top-7 z-30 w-44 rounded-lg border border-slate-200 bg-white p-1 text-left shadow-xl dark:border-slate-700 dark:bg-slate-900"
                              >
                                <div className="px-2 py-1 text-[10px] font-semibold text-slate-400">
                                  移动到文件夹
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onMovePresetToFolder(p.id, undefined);
                                    setMoveMenuPresetId(null);
                                  }}
                                  className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  <span className="flex items-center gap-1.5">
                                    <Folder className="h-3 w-3 text-slate-400" />
                                    未分类（根目录）
                                  </span>
                                  {!itemFolder ? (
                                    <Check className="h-3 w-3 text-cyan-500" />
                                  ) : null}
                                </button>
                                {folders.map((f) => {
                                  const fStyle = getFolderColorStyle(f.color);
                                  const current = itemFolder?.id === f.id;
                                  return (
                                    <button
                                      key={f.id}
                                      type="button"
                                      onClick={() => {
                                        onMovePresetToFolder(p.id, f.id);
                                        setMoveMenuPresetId(null);
                                      }}
                                      className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <span className="flex min-w-0 items-center gap-1.5">
                                        <span
                                          className={`h-2 w-2 shrink-0 rounded-full ${fStyle.dot}`}
                                        />
                                        <span className="truncate">{f.name}</span>
                                      </span>
                                      {current ? (
                                        <Check className="h-3 w-3 shrink-0 text-cyan-500" />
                                      ) : null}
                                    </button>
                                  );
                                })}
                                {folders.length === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMoveMenuPresetId(null);
                                      setFolderEditor({
                                        mode: 'create',
                                        name: '',
                                        description: '',
                                        color: 'indigo',
                                      });
                                    }}
                                    className="mt-0.5 flex w-full items-center gap-1.5 border-t border-slate-100 px-2 py-1.5 text-[11px] font-semibold text-indigo-600 hover:bg-indigo-500/10 dark:border-slate-800 dark:text-indigo-400"
                                  >
                                    <FolderPlus className="h-3 w-3" />
                                    先新建一个文件夹…
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            aria-label={`重命名 ${p.label}`}
                            onClick={() => {
                              setRenamingId(p.id);
                              setRenameText(p.label);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${p.label}`}
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
