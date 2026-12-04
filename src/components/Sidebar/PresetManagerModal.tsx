import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { MosfetPreset } from '../../presets/devicePresets';
import {
  FOLDER_COLOR_IDS,
  FOLDER_COLOR_STYLES,
  getFolderColorStyle,
  groupPresetsByFolder,
  loadMosfetFolders,
  makeFolderId,
  saveMosfetFolders,
  type FolderColorId,
  type PresetFolder,
} from '../../presets/presetFolders';
import { factoryPresets } from '../../presets/presetLibrary';
import type { MosfetParams } from '../../types/components';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import { CompactNumericInput } from './CompactNumericInput';

type NumericParamKey =
  | 'vdsMax_V'
  | 'rdsOn25_mOhm'
  | 'alpha_pctPerC'
  | 'tr_ns'
  | 'tf_ns'
  | 'qg_nC'
  | 'vgs_V'
  | 'vsd_V'
  | 'qrr_nC'
  | 'coss_pF'
  | 'rthJA_CPerW'
  | 'rthJC_CPerW'
  | 'rthCS_CPerW';

const PARAM_FIELDS: {
  key: NumericParamKey;
  label: string;
  unit: string;
  step: number;
  min: number;
}[] = [
  { key: 'vdsMax_V', label: '耐压 V_DS(max)', unit: 'V', step: 10, min: 1 },
  { key: 'rdsOn25_mOhm', label: 'R_ds(on) @25°C', unit: 'mΩ', step: 0.05, min: 0.1 },
  { key: 'alpha_pctPerC', label: '温度系数 α', unit: '%/°C', step: 0.05, min: 0 },
  { key: 'tr_ns', label: '开通上升 t_r', unit: 'ns', step: 1, min: 0 },
  { key: 'tf_ns', label: '关断下降 t_f', unit: 'ns', step: 1, min: 0 },
  { key: 'qg_nC', label: '栅极电荷 Q_g', unit: 'nC', step: 1, min: 0 },
  { key: 'vgs_V', label: '驱动电压 V_gs', unit: 'V', step: 0.5, min: 1 },
  { key: 'vsd_V', label: '体二极管 V_sd', unit: 'V', step: 0.05, min: 0 },
  { key: 'qrr_nC', label: '反向恢复电荷 Q_rr', unit: 'nC', step: 5, min: 0 },
  { key: 'coss_pF', label: '输出电容 C_oss', unit: 'pF', step: 10, min: 0 },
  { key: 'rthJA_CPerW', label: '热阻 R_thJA', unit: '°C/W', step: 0.5, min: 0.1 },
  { key: 'rthJC_CPerW', label: '结壳 R_thJC', unit: '°C/W', step: 0.05, min: 0.05 },
  { key: 'rthCS_CPerW', label: '接触 R_thCS', unit: '°C/W', step: 0.05, min: 0 },
];

interface PresetDraft {
  label: string;
  subtitle: string;
  folderId?: string;
  params: MosfetParams;
}

function draftFromPreset(p: MosfetPreset): PresetDraft {
  return {
    label: p.label,
    subtitle: p.subtitle,
    folderId: p.folderId,
    params: { ...p.params },
  };
}

function nextCustomName(presets: MosfetPreset[]): string {
  let n = 1;
  while (presets.some((p) => p.label === `自定义器件 ${n}`)) n += 1;
  return `自定义器件 ${n}`;
}

function newDraft(
  presets: MosfetPreset[],
  seed: MosfetParams,
  folderId?: string,
): PresetDraft {
  const name = nextCustomName(presets);
  return {
    label: name,
    subtitle: '自定义功率器件预设',
    folderId,
    params: { ...seed, presetId: 'custom', name, nParallel: 1 },
  };
}

function makePresetId(): string {
  return `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface PresetManagerModalProps {
  presets: MosfetPreset[];
  currentPresetId: string;
  seedParams: MosfetParams;
  onChange: (next: MosfetPreset[]) => void;
  onApply: (presetId: string) => void;
  onClose: () => void;
}

export function PresetManagerModal({
  presets,
  currentPresetId,
  seedParams,
  onChange,
  onApply,
  onClose,
}: PresetManagerModalProps) {
  const initial = useMemo(
    () => presets.find((p) => p.id === currentPresetId) ?? presets[0] ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [folders, setFolders] = useState<PresetFolder[]>(() =>
    loadMosfetFolders(),
  );
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(
    () => new Set(),
  );
  const [search, setSearch] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(
    initial?.id ?? null,
  );
  const [mode, setMode] = useState<'edit' | 'new'>(initial ? 'edit' : 'new');
  const [draft, setDraft] = useState<PresetDraft>(() =>
    initial ? draftFromPreset(initial) : newDraft(presets, seedParams),
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimer = useRef<number | null>(null);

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

  // Move popover & drag-and-drop
  const [moveMenuPresetId, setMoveMenuPresetId] = useState<string | null>(null);
  const [draggingPresetId, setDraggingPresetId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const persistFolders = (next: PresetFolder[]) => {
    setFolders(next);
    saveMosfetFolders(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(PRESET_LIBRARIES_UPDATED_EVENT));
    }
  };

  useEffect(() => {
    const syncFolders = () => setFolders(loadMosfetFolders());
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, syncFolders);
    return () =>
      window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, syncFolders);
  }, []);

  const folderIdSet = useMemo(
    () => new Set(folders.map((f) => f.id)),
    [folders],
  );

  const selectedPreset = presets.find((p) => p.id === selectedId) ?? null;

  const normalizedDraftFolderId =
    draft.folderId && folderIdSet.has(draft.folderId)
      ? draft.folderId
      : undefined;
  const normalizedSelectedFolderId =
    selectedPreset?.folderId && folderIdSet.has(selectedPreset.folderId)
      ? selectedPreset.folderId
      : undefined;

  const isDirty =
    mode === 'new' ||
    !selectedPreset ||
    draft.label !== selectedPreset.label ||
    draft.subtitle !== selectedPreset.subtitle ||
    normalizedDraftFolderId !== normalizedSelectedFolderId ||
    PARAM_FIELDS.some(
      (f) => (draft.params[f.key] ?? 0) !== (selectedPreset.params[f.key] ?? 0),
    );

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
      if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (moveMenuPresetId) {
        setMoveMenuPresetId(null);
      } else if (folderEditor) {
        setFolderEditor(null);
      } else if (renamingFolderId) {
        setRenamingFolderId(null);
      } else if (confirmDeleteFolderId) {
        setConfirmDeleteFolderId(null);
      } else if (renamingId) {
        setRenamingId(null);
      } else if (confirmDeleteId) {
        setConfirmDeleteId(null);
      } else if (confirmReset) {
        setConfirmReset(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    moveMenuPresetId,
    folderEditor,
    renamingFolderId,
    confirmDeleteFolderId,
    renamingId,
    confirmDeleteId,
    confirmReset,
    onClose,
  ]);

  const flashSaved = () => {
    setSavedFlash(true);
    if (savedTimer.current !== null) window.clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSavedFlash(false), 1600);
  };

  const selectPreset = (p: MosfetPreset) => {
    setSelectedId(p.id);
    setMode('edit');
    setDraft(draftFromPreset(p));
    setConfirmDeleteId(null);
    setMoveMenuPresetId(null);
  };

  const startNew = (initialFolderId?: string) => {
    setSelectedId(null);
    setMode('new');
    setDraft(newDraft(presets, seedParams, initialFolderId));
    setConfirmDeleteId(null);
    setMoveMenuPresetId(null);
  };

  const handleSave = () => {
    const label = draft.label.trim();
    if (!label) return;
    if (mode === 'new') {
      const id = makePresetId();
      const preset: MosfetPreset = {
        id,
        label,
        subtitle: draft.subtitle.trim() || '自定义功率器件预设',
        ...(normalizedDraftFolderId ? { folderId: normalizedDraftFolderId } : {}),
        params: { ...draft.params, presetId: id, name: label, nParallel: 1 },
      };
      onChange([...presets, preset]);
      setSelectedId(id);
      setMode('edit');
      setDraft(draftFromPreset(preset));
    } else if (selectedPreset) {
      const preset: MosfetPreset = {
        ...selectedPreset,
        label,
        subtitle: draft.subtitle.trim(),
        params: {
          ...draft.params,
          presetId: selectedPreset.id,
          name: label,
        },
      };
      if (normalizedDraftFolderId) preset.folderId = normalizedDraftFolderId;
      else delete preset.folderId;
      onChange(presets.map((p) => (p.id === preset.id ? preset : p)));
      setDraft(draftFromPreset(preset));
    }
    flashSaved();
  };

  const handleDiscard = () => {
    if (selectedPreset) setDraft(draftFromPreset(selectedPreset));
  };

  const startRename = (p: MosfetPreset) => {
    setRenamingId(p.id);
    setRenameText(p.label);
    setConfirmDeleteId(null);
    setMoveMenuPresetId(null);
  };

  const commitRename = () => {
    const name = renameText.trim();
    if (renamingId && name) {
      onChange(
        presets.map((p) =>
          p.id === renamingId
            ? { ...p, label: name, params: { ...p.params, name } }
            : p,
        ),
      );
      if (selectedId === renamingId && mode === 'edit') {
        setDraft((d) => ({
          ...d,
          label: name,
          params: { ...d.params, name },
        }));
      }
      flashSaved();
    }
    setRenamingId(null);
  };

  const handleDelete = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    onChange(next);
    setConfirmDeleteId(null);
    if (selectedId === id) {
      const fallback = next[0];
      if (fallback) {
        selectPreset(fallback);
      } else {
        setSelectedId(null);
        setMode('new');
        setDraft(newDraft(next, seedParams));
      }
    }
  };

  const handleMovePreset = (
    presetId: string,
    targetFolderId: string | undefined,
  ) => {
    const validTarget =
      targetFolderId && folderIdSet.has(targetFolderId)
        ? targetFolderId
        : undefined;
    onChange(
      presets.map((p) => {
        if (p.id !== presetId) return p;
        const copy = { ...p };
        if (validTarget) copy.folderId = validTarget;
        else delete copy.folderId;
        return copy;
      }),
    );
    if (selectedId === presetId && mode === 'edit') {
      setDraft((d) => ({ ...d, folderId: validTarget }));
    }
    if (validTarget) {
      setCollapsedFolders((prev) => {
        if (!prev.has(validTarget)) return prev;
        const next = new Set(prev);
        next.delete(validTarget);
        return next;
      });
    }
    setMoveMenuPresetId(null);
    flashSaved();
  };

  const submitFolderEditor = () => {
    if (!folderEditor) return;
    const trimmed = folderEditor.name.trim();
    if (!trimmed) return;
    if (folderEditor.mode === 'create') {
      const created: PresetFolder = {
        id: makeFolderId('mosf'),
        name: trimmed,
        ...(folderEditor.description.trim()
          ? { description: folderEditor.description.trim() }
          : {}),
        color: folderEditor.color,
      };
      persistFolders([...folders, created]);
    } else {
      persistFolders(
        folders.map((f) =>
          f.id === folderEditor.id
            ? {
                id: f.id,
                name: trimmed,
                ...(folderEditor.description.trim()
                  ? { description: folderEditor.description.trim() }
                  : {}),
                color: folderEditor.color,
              }
            : f,
        ),
      );
    }
    setFolderEditor(null);
    flashSaved();
  };

  const commitFolderRename = () => {
    const nextName = renameFolderText.trim();
    if (renamingFolderId && nextName) {
      persistFolders(
        folders.map((f) =>
          f.id === renamingFolderId ? { ...f, name: nextName } : f,
        ),
      );
      flashSaved();
    }
    setRenamingFolderId(null);
  };

  const handleDeleteFolder = (id: string) => {
    persistFolders(folders.filter((f) => f.id !== id));
    const affected = presets.some((p) => p.folderId === id);
    if (affected) {
      onChange(
        presets.map((p) => {
          if (p.folderId !== id) return p;
          const copy = { ...p };
          delete copy.folderId;
          return copy;
        }),
      );
    }
    if (draft.folderId === id) {
      setDraft((d) => ({ ...d, folderId: undefined }));
    }
    setConfirmDeleteFolderId(null);
    flashSaved();
  };

  const toggleFolderCollapse = (id: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFactoryReset = () => {
    const next = factoryPresets();
    persistFolders([]);
    onChange(next);
    setConfirmReset(false);
    selectPreset(next[0]);
    flashSaved();
  };

  const updateDraftParam = (key: NumericParamKey, v: number) => {
    setDraft((d) => ({ ...d, params: { ...d.params, [key]: v } }));
  };

  const filteredPresets = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return presets;
    const folderNameById = new Map(folders.map((f) => [f.id, f.name]));
    return presets.filter((p) => {
      const fname = p.folderId ? (folderNameById.get(p.folderId) ?? '') : '';
      return (
        p.label.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        fname.toLowerCase().includes(q) ||
        String(p.params.vdsMax_V ?? '').includes(q)
      );
    });
  }, [presets, folders, search]);

  const { grouped, unfiled } = useMemo(
    () => groupPresetsByFolder(filteredPresets, folders),
    [filteredPresets, folders],
  );

  // Full un-filtered counts per folder for delete confirmation
  const fullCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of presets) {
      if (p.folderId && folderIdSet.has(p.folderId)) {
        counts.set(p.folderId, (counts.get(p.folderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [presets, folderIdSet]);

  const nameMissing = !draft.label.trim();

  const renderPresetItem = (p: MosfetPreset) => {
    const isSelected = selectedId === p.id && mode === 'edit';
    const inUse = currentPresetId === p.id;
    const currentFolderId =
      p.folderId && folderIdSet.has(p.folderId) ? p.folderId : undefined;
    const isMoveOpen = moveMenuPresetId === p.id;

    return (
      <div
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
        onClick={() => selectPreset(p)}
        className={`group cursor-pointer rounded-lg border px-2 py-1.5 transition ${
          isSelected
            ? 'border-cyan-500/60 bg-cyan-500/10 dark:border-cyan-400/50 dark:bg-cyan-500/10'
            : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-slate-900/70'
        }`}
      >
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
            aria-label="重命名预设"
            className="w-full rounded-md border border-cyan-500 bg-white px-1.5 py-1 text-xs font-semibold text-slate-900 outline-none ring-1 ring-cyan-500/30 dark:bg-slate-900 dark:text-slate-100"
          />
        ) : (
          <div className="flex items-start justify-between gap-1">
            <div className="flex min-w-0 items-start gap-1">
              <GripVertical
                className="mt-0.5 h-3 w-3 shrink-0 cursor-grab text-slate-300 opacity-0 transition group-hover:opacity-100 dark:text-slate-600"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {p.label}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {p.params.vdsMax_V ? (
                    <span className="rounded bg-slate-100 px-1 py-px text-cyan-700 dark:bg-slate-800 dark:text-cyan-400">
                      {p.params.vdsMax_V}V
                    </span>
                  ) : null}
                  <span>{p.params.rdsOn25_mOhm}mΩ</span>
                  {inUse ? (
                    <span className="rounded bg-emerald-500/15 px-1 py-px font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                      使用中
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            <div
              className={`flex shrink-0 gap-0.5 transition ${
                isMoveOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                title="移动到文件夹"
                aria-label={`移动 ${p.label} 到文件夹`}
                onClick={() => {
                  setConfirmDeleteId(null);
                  setMoveMenuPresetId(isMoveOpen ? null : p.id);
                }}
                className={`rounded p-1 transition ${
                  isMoveOpen
                    ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400'
                    : 'text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-400'
                }`}
              >
                <FolderInput className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label={`重命名 ${p.label}`}
                onClick={() => startRename(p)}
                className="rounded p-1 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-400"
              >
                <Pencil className="h-3 w-3" />
              </button>
              <button
                type="button"
                aria-label={`删除 ${p.label}`}
                onClick={() => {
                  setMoveMenuPresetId(null);
                  setConfirmDeleteId(confirmDeleteId === p.id ? null : p.id);
                }}
                className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* Inline Move-to-Folder Picker */}
        {isMoveOpen ? (
          <div
            className="mt-1.5 space-y-0.5 rounded-md border border-cyan-500/30 bg-white p-1.5 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-1 text-[10px] font-semibold text-slate-400">
              移动到文件夹：
            </div>
            <button
              type="button"
              onClick={() => handleMovePreset(p.id, undefined)}
              className="flex w-full items-center justify-between rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span className="flex items-center gap-1.5">
                <Folder className="h-3 w-3 text-slate-400" />
                未分类（根目录）
              </span>
              {!currentFolderId ? (
                <Check className="h-3 w-3 text-cyan-500" />
              ) : null}
            </button>
            {folders.map((f) => {
              const style = getFolderColorStyle(f.color);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleMovePreset(p.id, f.id)}
                  className="flex w-full items-center justify-between rounded px-1.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`}
                    />
                    <span className="truncate">{f.name}</span>
                  </span>
                  {currentFolderId === f.id ? (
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
                    color: 'cyan',
                  });
                }}
                className="flex w-full items-center gap-1 rounded border-t border-slate-100 px-1.5 py-1 text-[10px] font-semibold text-cyan-600 hover:bg-cyan-500/10 dark:border-slate-800 dark:text-cyan-400"
              >
                <FolderPlus className="h-3 w-3" />
                先新建文件夹…
              </button>
            ) : null}
          </div>
        ) : null}

        {confirmDeleteId === p.id ? (
          <div
            className="mt-1.5 flex items-center justify-between gap-1.5 rounded-md bg-rose-500/10 px-2 py-1"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
              确认删除该预设？
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => handleDelete(p.id)}
                className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500"
              >
                删除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
              >
                取消
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm dark:bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="功率器件预设库管理"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-cyan-500/10 dark:border-slate-700/80 dark:bg-[#0c1424]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15">
              <Zap className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                <span>功率器件预设库</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {presets.length} 个预设
                </span>
                {folders.length > 0 ? (
                  <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                    {folders.length} 个文件夹
                  </span>
                ) : null}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                支持文件夹分类管理（新建、修改、重命名、删除、拖入或移动器件）· 自动保存于本地浏览器
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭预设管理"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* Left: Folder Tree & Preset List */}
          <div className="flex shrink-0 flex-col border-b border-slate-100 dark:border-slate-800 md:w-[310px] md:border-b-0 md:border-r">
            {/* Search & New Folder Bar */}
            <div className="flex items-center gap-1.5 border-b border-slate-100 p-2.5 dark:border-slate-800">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索型号 / 耐压 / 文件夹…"
                aria-label="搜索 MOSFET 预设"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                title="新建文件夹"
                onClick={() => {
                  setConfirmDeleteFolderId(null);
                  setFolderEditor({
                    mode: 'create',
                    name: '',
                    description: '',
                    color: 'cyan',
                  });
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:border-cyan-400/40 dark:text-cyan-300"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                文件夹
              </button>
            </div>

            {/* Inline Create / Edit Folder Form */}
            {folderEditor ? (
              <div className="space-y-2 border-b border-cyan-500/30 bg-cyan-500/5 p-2.5 dark:bg-cyan-950/25">
                <div className="flex items-center justify-between text-[11px] font-bold text-cyan-700 dark:text-cyan-300">
                  <span>
                    {folderEditor.mode === 'create' ? '新建文件夹' : '修改文件夹'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFolderEditor(null)}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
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
                  placeholder="文件夹名称（如：650V SiC / 100V Si）"
                  aria-label="文件夹名称"
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
                  className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
                <div className="flex items-center justify-between gap-2">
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
                        className={`h-3.5 w-3.5 rounded-full transition ${FOLDER_COLOR_STYLES[cid].dot} ${
                          folderEditor.color === cid
                            ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white dark:ring-offset-slate-900'
                            : 'opacity-55 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!folderEditor.name.trim()}
                    onClick={submitFolderEditor}
                    className="rounded-md bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white transition enabled:hover:bg-cyan-500 disabled:opacity-40"
                  >
                    {folderEditor.mode === 'create' ? '创建' : '保存'}
                  </button>
                </div>
              </div>
            ) : null}

            {/* Scrollable Folder Tree & Items */}
            <div className="lab-scroll max-h-60 min-h-0 flex-1 space-y-2 overflow-y-auto p-2.5 md:max-h-none">
              {presets.length === 0 && folders.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-500">
                  预设库为空
                  <br />
                  点击下方「新建预设」创建器件
                </div>
              ) : null}

              {/* Folder Groups */}
              {grouped.map(({ folder, items }) => {
                const style = getFolderColorStyle(folder.color);
                const isCollapsed =
                  collapsedFolders.has(folder.id) && !search.trim();
                const isDragOver = dragOverTarget === folder.id;
                const isRenaming = renamingFolderId === folder.id;
                const isDeleting = confirmDeleteFolderId === folder.id;
                const totalInFolder = fullCounts.get(folder.id) ?? 0;

                return (
                  <div
                    key={folder.id}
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
                      if (draggingPresetId) {
                        handleMovePreset(draggingPresetId, folder.id);
                      }
                      setDraggingPresetId(null);
                      setDragOverTarget(null);
                    }}
                    className={`rounded-lg border transition ${
                      isDragOver
                        ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500/40'
                        : 'border-slate-200/80 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-900/40'
                    }`}
                  >
                    {/* Folder Header */}
                    <div
                      onClick={() => {
                        if (!isRenaming) toggleFolderCollapse(folder.id);
                      }}
                      className="group flex cursor-pointer items-center justify-between gap-1 px-2 py-1.5"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        )}
                        {isCollapsed ? (
                          <Folder
                            className={`h-3.5 w-3.5 shrink-0 ${style.icon}`}
                          />
                        ) : (
                          <FolderOpen
                            className={`h-3.5 w-3.5 shrink-0 ${style.icon}`}
                          />
                        )}
                        {isRenaming ? (
                          <input
                            autoFocus
                            value={renameFolderText}
                            onChange={(e) =>
                              setRenameFolderText(e.target.value)
                            }
                            onClick={(e) => e.stopPropagation()}
                            onBlur={commitFolderRename}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') commitFolderRename();
                              if (e.key === 'Escape') setRenamingFolderId(null);
                            }}
                            aria-label="重命名文件夹"
                            className="w-28 rounded border border-cyan-500 bg-white px-1 py-0 text-xs font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                          />
                        ) : (
                          <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                            {folder.name}
                          </span>
                        )}
                        <span className="rounded bg-black/5 px-1 font-mono text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-400">
                          {items.length}
                        </span>
                      </div>

                      {!isRenaming ? (
                        <div
                          className="flex shrink-0 items-center gap-0.5 opacity-60 transition group-hover:opacity-100"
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
                            className="rounded p-0.5 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-400"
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
                                color: folder.color ?? 'cyan',
                              });
                            }}
                            className="rounded p-0.5 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-400"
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
                                isDeleting ? null : folder.id,
                              );
                            }}
                            className="rounded p-0.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {/* Delete Folder Confirmation */}
                    {isDeleting ? (
                      <div className="mx-2 mb-2 flex items-center justify-between gap-1.5 rounded-md bg-rose-500/10 px-2 py-1 text-[10px]">
                        <span className="font-semibold text-rose-600 dark:text-rose-400">
                          删除？({totalInFolder} 项移回未分类)
                        </span>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteFolder(folder.id)}
                            className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white hover:bg-rose-500"
                          >
                            删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolderId(null)}
                            className="rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* Folder Body */}
                    {!isCollapsed ? (
                      <div className="space-y-1 border-t border-slate-200/60 px-1.5 py-1.5 dark:border-slate-800/80">
                        {folder.description ? (
                          <div className="px-1.5 pb-0.5 text-[10px] text-slate-400 dark:text-slate-500">
                            {folder.description}
                          </div>
                        ) : null}
                        {items.length === 0 ? (
                          <div className="px-2 py-2 text-center text-[10px] text-slate-400 dark:text-slate-500">
                            空文件夹（可拖入或移动器件至此）
                          </div>
                        ) : (
                          items.map(renderPresetItem)
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {/* Unfiled Group */}
              {folders.length > 0 ? (
                <div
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
                    if (draggingPresetId) {
                      handleMovePreset(draggingPresetId, undefined);
                    }
                    setDraggingPresetId(null);
                    setDragOverTarget(null);
                  }}
                  className={`space-y-1 rounded-lg p-1 transition ${
                    dragOverTarget === 'unfiled'
                      ? 'bg-cyan-500/10 ring-1 ring-cyan-500/50'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                    <span>未分类 ({unfiled.length})</span>
                    {draggingPresetId ? (
                      <span className="text-cyan-600 dark:text-cyan-400">
                        拖至此移出文件夹
                      </span>
                    ) : null}
                  </div>
                  {unfiled.map(renderPresetItem)}
                </div>
              ) : (
                <div className="space-y-1">
                  {unfiled.map(renderPresetItem)}
                </div>
              )}

              {search.trim() && filteredPresets.length === 0 ? (
                <div className="py-4 text-center text-[11px] text-slate-400">
                  没有匹配「{search}」的 MOSFET 预设
                </div>
              ) : null}
            </div>

            {/* Bottom Buttons */}
            <div className="space-y-1.5 border-t border-slate-100 p-2.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => startNew(normalizedSelectedFolderId)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-cyan-600 py-1.5 text-xs font-bold text-white transition hover:bg-cyan-500"
              >
                <Plus className="h-3.5 w-3.5" />
                新建预设
              </button>
              {confirmReset ? (
                <div className="flex items-center justify-between gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5">
                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    覆盖当前预设库？
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={handleFactoryReset}
                      className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-500"
                    >
                      确认
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:border-amber-500/50 hover:text-amber-600 dark:border-slate-700 dark:text-slate-400 dark:hover:text-amber-400"
                >
                  <RotateCcw className="h-3 w-3" />
                  恢复出厂预设库
                </button>
              )}
            </div>
          </div>

          {/* Right: Editor Form */}
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="lab-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
              <div className="flex items-center justify-between">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    mode === 'new'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                  }`}
                >
                  {mode === 'new' ? '新建预设' : '编辑预设'}
                </span>
                {mode === 'new' ? (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    以当前器件参数为起点
                  </span>
                ) : null}
              </div>

              <label className="block space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  预设名称 <span className="text-rose-500">*</span>
                </span>
                <input
                  type="text"
                  value={draft.label}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, label: e.target.value }))
                  }
                  placeholder="例如：Infineon IPT015N10N5 (100V / 1.5mΩ Si)"
                  className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:ring-1 dark:bg-slate-900 dark:text-slate-100 ${
                    nameMissing
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/30 dark:border-rose-500/70'
                      : 'border-slate-200 focus:border-cyan-500 focus:ring-cyan-500/30 dark:border-slate-700'
                  }`}
                />
                {nameMissing ? (
                  <span className="block text-[10px] text-rose-500">
                    名称不能为空
                  </span>
                ) : null}
              </label>

              <div
                className={`grid grid-cols-1 gap-2.5 ${
                  folders.length > 0 ? 'sm:grid-cols-2' : ''
                }`}
              >
                <label className="block space-y-1">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    描述（封装 / 应用场景）
                  </span>
                  <input
                    type="text"
                    value={draft.subtitle}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, subtitle: e.target.value }))
                    }
                    placeholder="例如：TOLL 封装 · 低导阻同步整流主力管"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                </label>

                {folders.length > 0 ? (
                  <label className="block space-y-1">
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      所属文件夹
                    </span>
                    <select
                      aria-label="选择器件所属文件夹"
                      value={normalizedDraftFolderId ?? ''}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          folderId: e.target.value ? e.target.value : undefined,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="">未分类（根目录）</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {PARAM_FIELDS.map((f) => (
                  <CompactNumericInput
                    key={f.key}
                    label={f.label}
                    unit={f.unit}
                    step={f.step}
                    min={f.min}
                    value={draft.params[f.key] ?? 0}
                    onChange={(v) => updateDraftParam(f.key, v)}
                  />
                ))}
              </div>
            </div>

            {/* Form footer */}
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-[#0c1424]/95">
              <div className="flex items-center gap-2">
                {mode === 'edit' && selectedPreset ? (
                  <button
                    type="button"
                    disabled={isDirty}
                    onClick={() => onApply(selectedPreset.id)}
                    title={
                      isDirty ? '请先保存修改后再应用' : '应用到当前编辑的器件'
                    }
                    className="rounded-lg border border-cyan-500/50 px-2.5 py-1.5 text-[11px] font-bold text-cyan-700 transition enabled:hover:bg-cyan-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-cyan-300"
                  >
                    应用到当前器件
                  </button>
                ) : null}
                {isDirty && mode === 'edit' ? (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                    未保存修改
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                {isDirty && mode === 'edit' ? (
                  <button
                    type="button"
                    onClick={handleDiscard}
                    className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    放弃修改
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={nameMissing || (mode === 'edit' && !isDirty)}
                  onClick={handleSave}
                  className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold text-white transition disabled:cursor-not-allowed ${
                    savedFlash
                      ? 'bg-emerald-600'
                      : 'bg-cyan-600 enabled:hover:bg-cyan-500 disabled:opacity-40'
                  }`}
                >
                  {savedFlash ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      已保存
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5" />
                      {mode === 'new' ? '创建预设' : '保存修改'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}