import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { MosfetPreset } from '../../presets/devicePresets';
import { factoryPresets } from '../../presets/presetLibrary';
import type { MosfetParams } from '../../types/components';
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
  params: MosfetParams;
}

function draftFromPreset(p: MosfetPreset): PresetDraft {
  return { label: p.label, subtitle: p.subtitle, params: { ...p.params } };
}

function nextCustomName(presets: MosfetPreset[]): string {
  let n = 1;
  while (presets.some((p) => p.label === `自定义器件 ${n}`)) n += 1;
  return `自定义器件 ${n}`;
}

function newDraft(presets: MosfetPreset[], seed: MosfetParams): PresetDraft {
  const name = nextCustomName(presets);
  return {
    label: name,
    subtitle: '自定义功率器件预设',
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

  const selectedPreset = presets.find((p) => p.id === selectedId) ?? null;

  const isDirty =
    mode === 'new' ||
    !selectedPreset ||
    draft.label !== selectedPreset.label ||
    draft.subtitle !== selectedPreset.subtitle ||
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
      if (renamingId) {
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
  }, [renamingId, confirmDeleteId, confirmReset, onClose]);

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
  };

  const startNew = () => {
    setSelectedId(null);
    setMode('new');
    setDraft(newDraft(presets, seedParams));
    setConfirmDeleteId(null);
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

  const handleFactoryReset = () => {
    const next = factoryPresets();
    onChange(next);
    setConfirmReset(false);
    selectPreset(next[0]);
    flashSaved();
  };

  const updateDraftParam = (key: NumericParamKey, v: number) => {
    setDraft((d) => ({ ...d, params: { ...d.params, [key]: v } }));
  };

  const nameMissing = !draft.label.trim();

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
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-cyan-500/10 dark:border-slate-700/80 dark:bg-[#0c1424]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15">
              <Zap className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                功率器件预设库
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {presets.length} 个预设
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                新建、编辑、重命名或删除 MOSFET 预设 · 自动保存于本地浏览器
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
          {/* Preset list */}
          <div className="flex shrink-0 flex-col border-b border-slate-100 dark:border-slate-800 md:w-[264px] md:border-b-0 md:border-r">
            <div className="lab-scroll max-h-48 min-h-0 flex-1 space-y-1 overflow-y-auto p-2.5 md:max-h-none">
              {presets.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-[11px] text-slate-400 dark:border-slate-700 dark:text-slate-500">
                  预设库为空
                  <br />
                  点击下方「新建预设」创建器件
                </div>
              ) : null}
              {presets.map((p) => {
                const isSelected = selectedId === p.id && mode === 'edit';
                const inUse = currentPresetId === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => selectPreset(p)}
                    className={`group cursor-pointer rounded-lg border px-2.5 py-2 transition ${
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
                      <div className="flex items-start justify-between gap-1.5">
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
                        <div className="flex shrink-0 gap-0.5 opacity-0 transition group-hover:opacity-100">
                          <button
                            type="button"
                            aria-label={`重命名 ${p.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(p);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-cyan-500/15 hover:text-cyan-600 dark:hover:text-cyan-400"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${p.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(
                                confirmDeleteId === p.id ? null : p.id,
                              );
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
              })}
            </div>
            <div className="space-y-1.5 border-t border-slate-100 p-2.5 dark:border-slate-800">
              <button
                type="button"
                onClick={startNew}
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

          {/* Editor form */}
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