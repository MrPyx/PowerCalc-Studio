import { Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { ScenarioPreset } from '../../presets/devicePresets';
import { formatPresetSummary } from './scenarioPresetDraft';

interface ScenarioPresetListProps {
  presets: ScenarioPreset[];
  selectedId: string | null;
  mode: 'edit' | 'new';
  currentScenarioId: string;
  renamingId: string | null;
  renameText: string;
  confirmDeleteId: string | null;
  confirmReset: boolean;
  onSelect: (preset: ScenarioPreset) => void;
  onStartNew: () => void;
  onStartRename: (preset: ScenarioPreset) => void;
  onRenameTextChange: (text: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onRequestDelete: (id: string | null) => void;
  onConfirmDelete: (id: string) => void;
  onRequestReset: (open: boolean) => void;
  onConfirmReset: () => void;
}

export function ScenarioPresetList({
  presets,
  selectedId,
  mode,
  currentScenarioId,
  renamingId,
  renameText,
  confirmDeleteId,
  confirmReset,
  onSelect,
  onStartNew,
  onStartRename,
  onRenameTextChange,
  onCommitRename,
  onCancelRename,
  onRequestDelete,
  onConfirmDelete,
  onRequestReset,
  onConfirmReset,
}: ScenarioPresetListProps) {
  return (
    <div className="flex shrink-0 flex-col border-b border-slate-100 dark:border-slate-800 md:w-[264px] md:border-b-0 md:border-r">
      <div className="lab-scroll max-h-48 min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5 md:max-h-none">
        {presets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-500">
            预设库为空
            <br />
            点击下方「新建预设」创建工况
          </div>
        ) : null}
        {presets.map((p) => {
          const isSelected = selectedId === p.id && mode === 'edit';
          const inUse = currentScenarioId === p.id;
          const summary = formatPresetSummary(p);
          return (
            <div
              key={p.id}
              onClick={() => onSelect(p)}
              className={`group cursor-pointer rounded-lg border px-2.5 py-2 transition ${
                isSelected
                  ? 'border-amber-500/60 bg-amber-500/10 dark:border-amber-400/50 dark:bg-amber-500/10'
                  : 'border-transparent hover:border-slate-200 hover:bg-slate-50 dark:hover:border-slate-700 dark:hover:bg-slate-900/70'
              }`}
            >
              {renamingId === p.id ? (
                <input
                  autoFocus
                  value={renameText}
                  onChange={(e) => onRenameTextChange(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  onBlur={onCommitRename}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') onCommitRename();
                    if (e.key === 'Escape') onCancelRename();
                  }}
                  aria-label="重命名预设"
                  className="w-full rounded-md border border-amber-500 bg-white px-1.5 py-1 text-xs font-semibold text-slate-900 outline-none ring-1 ring-amber-500/30 dark:bg-slate-900 dark:text-slate-100"
                />
              ) : (
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {p.label}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {summary.badge ? (
                        <span className="rounded bg-slate-100 px-1 py-px uppercase text-amber-700 dark:bg-slate-800 dark:text-amber-400">
                          {summary.badge}
                        </span>
                      ) : null}
                      {summary.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                      {inUse ? (
                        <span className="rounded bg-emerald-500/15 px-1 py-px font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                          使用中
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label={`重命名 ${p.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onStartRename(p);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`删除 ${p.label}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDelete(confirmDeleteId === p.id ? null : p.id);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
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
                      onClick={() => onConfirmDelete(p.id)}
                      className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500"
                    >
                      删除
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestDelete(null)}
                      className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
                    >
                      取消
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="space-y-1.5 border-t border-slate-100 p-2.5 dark:border-slate-800">
        <button
          type="button"
          onClick={onStartNew}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 py-1.5 text-xs font-bold text-white transition hover:bg-amber-500"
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
                onClick={onConfirmReset}
                className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-500"
              >
                确认
              </button>
              <button
                type="button"
                onClick={() => onRequestReset(false)}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-700"
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onRequestReset(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:border-amber-500/50 hover:text-amber-600 dark:border-slate-700 dark:text-slate-400 dark:hover:text-amber-400"
          >
            <RotateCcw className="h-3 w-3" />
            恢复出厂预设库
          </button>
        )}
      </div>
    </div>
  );
}
