import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InterleavedHalfBridgeParams,
  OperatingMode,
} from '../topologies/interleaved-bidir-half-bridge';
import type { ScenarioPreset } from '../presets/devicePresets';
import {
  cloneComponents,
  factoryScenarioPresets,
} from '../presets/scenarioPresetLibrary';
import type { ComponentConfig } from '../types/components';
import { CompactNumericInput } from './Sidebar/CompactNumericInput';

type NumericParamKey =
  | 'phaseCount'
  | 'vHigh_V'
  | 'vLow_V'
  | 'pOut_W'
  | 'fsw_kHz'
  | 'inductance_uH'
  | 'deadTime_ns';

const PARAM_FIELDS: {
  key: NumericParamKey;
  label: string;
  unit: string;
  step: number;
  min: number;
}[] = [
  { key: 'phaseCount', label: '交错相数 N', unit: '相', step: 1, min: 1 },
  { key: 'vHigh_V', label: '高压侧 V_H', unit: 'V', step: 1, min: 1 },
  { key: 'vLow_V', label: '低压侧 V_L', unit: 'V', step: 1, min: 1 },
  { key: 'pOut_W', label: '输出功率 P_out', unit: 'W', step: 50, min: 10 },
  { key: 'fsw_kHz', label: '开关频率 f_sw', unit: 'kHz', step: 5, min: 10 },
  { key: 'inductance_uH', label: '单相电感 L', unit: 'µH', step: 0.5, min: 0.1 },
  { key: 'deadTime_ns', label: '死区时间 t_dt', unit: 'ns', step: 5, min: 0 },
];

interface ScenarioDraft {
  label: string;
  description: string;
  topologyParams: InterleavedHalfBridgeParams;
  components: ComponentConfig;
}

function draftFromPreset(p: ScenarioPreset): ScenarioDraft {
  return {
    label: p.label,
    description: p.description,
    topologyParams: { ...p.topologyParams },
    components: p.components,
  };
}

function nextCustomName(presets: ScenarioPreset[]): string {
  let n = 1;
  while (presets.some((p) => p.label === `自定义工况 ${n}`)) n += 1;
  return `自定义工况 ${n}`;
}

function newDraft(
  presets: ScenarioPreset[],
  seedParams: InterleavedHalfBridgeParams,
  seedComponents: ComponentConfig,
): ScenarioDraft {
  return {
    label: nextCustomName(presets),
    description: '自定义典型工况预设',
    topologyParams: { ...seedParams },
    components: cloneComponents(seedComponents),
  };
}

function makePresetId(): string {
  return `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface ScenarioPresetModalProps {
  presets: ScenarioPreset[];
  currentScenarioId: string;
  seedParams: InterleavedHalfBridgeParams;
  seedComponents: ComponentConfig;
  onChange: (next: ScenarioPreset[]) => void;
  onApply: (scenarioId: string) => void;
  onClose: () => void;
}

export function ScenarioPresetModal({
  presets,
  currentScenarioId,
  seedParams,
  seedComponents,
  onChange,
  onApply,
  onClose,
}: ScenarioPresetModalProps) {
  const initial = useMemo(
    () => presets.find((p) => p.id === currentScenarioId) ?? presets[0] ?? null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [selectedId, setSelectedId] = useState<string | null>(
    initial?.id ?? null,
  );
  const [mode, setMode] = useState<'edit' | 'new'>(initial ? 'edit' : 'new');
  const [draft, setDraft] = useState<ScenarioDraft>(() =>
    initial
      ? draftFromPreset(initial)
      : newDraft(presets, seedParams, seedComponents),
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
    draft.description !== selectedPreset.description ||
    draft.topologyParams.mode !== selectedPreset.topologyParams.mode ||
    PARAM_FIELDS.some(
      (f) =>
        draft.topologyParams[f.key] !== selectedPreset.topologyParams[f.key],
    ) ||
    JSON.stringify(draft.components) !==
      JSON.stringify(selectedPreset.components);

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

  const selectPreset = (p: ScenarioPreset) => {
    setSelectedId(p.id);
    setMode('edit');
    setDraft(draftFromPreset(p));
    setConfirmDeleteId(null);
  };

  const startNew = () => {
    setSelectedId(null);
    setMode('new');
    setDraft(newDraft(presets, seedParams, seedComponents));
    setConfirmDeleteId(null);
  };

  const handleSave = () => {
    const label = draft.label.trim();
    if (!label) return;
    if (mode === 'new') {
      const id = makePresetId();
      const preset: ScenarioPreset = {
        id,
        label,
        description: draft.description.trim() || '自定义典型工况预设',
        topologyId: 'interleaved-bidir-half-bridge',
        topologyParams: { ...draft.topologyParams },
        components: cloneComponents(draft.components),
      };
      onChange([...presets, preset]);
      setSelectedId(id);
      setMode('edit');
      setDraft(draftFromPreset(preset));
    } else if (selectedPreset) {
      const preset: ScenarioPreset = {
        ...selectedPreset,
        label,
        description: draft.description.trim(),
        topologyParams: { ...draft.topologyParams },
        components: cloneComponents(draft.components),
      };
      onChange(presets.map((p) => (p.id === preset.id ? preset : p)));
      setDraft(draftFromPreset(preset));
    }
    flashSaved();
  };

  const handleDiscard = () => {
    if (selectedPreset) setDraft(draftFromPreset(selectedPreset));
  };

  const startRename = (p: ScenarioPreset) => {
    setRenamingId(p.id);
    setRenameText(p.label);
    setConfirmDeleteId(null);
  };

  const commitRename = () => {
    const name = renameText.trim();
    if (renamingId && name) {
      onChange(
        presets.map((p) => (p.id === renamingId ? { ...p, label: name } : p)),
      );
      if (selectedId === renamingId && mode === 'edit') {
        setDraft((d) => ({ ...d, label: name }));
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
        setDraft(newDraft(next, seedParams, seedComponents));
      }
    }
  };

  const handleFactoryReset = () => {
    const next = factoryScenarioPresets();
    onChange(next);
    setConfirmReset(false);
    selectPreset(next[0]);
    flashSaved();
  };

  const updateDraftParam = (key: NumericParamKey, v: number) => {
    setDraft((d) => ({
      ...d,
      topologyParams: { ...d.topologyParams, [key]: v },
    }));
  };

  const setDraftMode = (m: OperatingMode) => {
    setDraft((d) => ({
      ...d,
      topologyParams: { ...d.topologyParams, mode: m },
    }));
  };

  const captureCurrentComponents = () => {
    setDraft((d) => ({ ...d, components: cloneComponents(seedComponents) }));
  };

  const nameMissing = !draft.label.trim();
  const snapshot = draft.components;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-sm dark:bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="典型工况预设库管理"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-amber-500/10 dark:border-slate-700/80 dark:bg-[#0c1424]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15">
              <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </span>
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                典型工况预设库
                <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {presets.length} 个预设
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                新建、编辑、重命名或删除典型工况 · 自动保存于本地浏览器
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
                  点击下方「新建预设」创建工况
                </div>
              ) : null}
              {presets.map((p) => {
                const isSelected = selectedId === p.id && mode === 'edit';
                const inUse = currentScenarioId === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => selectPreset(p)}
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
                        onChange={(e) => setRenameText(e.target.value)}
                        onClick={(e) => e.stopPropagation()}
                        onBlur={commitRename}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') commitRename();
                          if (e.key === 'Escape') setRenamingId(null);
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
                          <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="rounded bg-slate-100 px-1 py-px uppercase text-amber-700 dark:bg-slate-800 dark:text-amber-400">
                              {p.topologyParams.mode}
                            </span>
                            <span>
                              {p.topologyParams.vHigh_V}→
                              {p.topologyParams.vLow_V}V
                            </span>
                            <span>{p.topologyParams.phaseCount}相</span>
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
                            className="rounded p-1 text-slate-400 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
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
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {mode === 'new' ? '新建预设' : '编辑预设'}
                </span>
                {mode === 'new' ? (
                  <span className="text-[10px] text-slate-400 dark:text-slate-500">
                    以当前工况与器件配置为起点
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
                  placeholder="例如：48V→24V 1kW 两相 Buck"
                  className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:ring-1 dark:bg-slate-900 dark:text-slate-100 ${
                    nameMissing
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/30 dark:border-rose-500/70'
                      : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/30 dark:border-slate-700'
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
                  描述（应用场景 / 设计要点）
                </span>
                <input
                  type="text"
                  value={draft.description}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, description: e.target.value }))
                  }
                  placeholder="例如：D=0.50 交错甜蜜点，理论 100% 纹波抵消基准场景"
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </label>

              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  能量流向 / 工作模式
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => setDraftMode('buck')}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                      draft.topologyParams.mode === 'buck'
                        ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Buck 降压 (V_H → V_L)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftMode('boost')}
                    className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                      draft.topologyParams.mode === 'boost'
                        ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Boost 升压 (V_L → V_H)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {PARAM_FIELDS.map((f) => (
                  <CompactNumericInput
                    key={f.key}
                    label={f.label}
                    unit={f.unit}
                    step={f.step}
                    min={f.min}
                    value={draft.topologyParams[f.key]}
                    onChange={(v) =>
                      updateDraftParam(
                        f.key,
                        f.key === 'phaseCount' ? Math.max(1, Math.round(v)) : v,
                      )
                    }
                  />
                ))}
              </div>

              <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700/80 dark:bg-slate-900/60">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    器件与散热配置快照
                  </span>
                  <button
                    type="button"
                    onClick={captureCurrentComponents}
                    title="用当前侧边栏的器件/电容/散热配置替换该预设保存的快照"
                    className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-amber-500/60 hover:text-amber-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-amber-400/60 dark:hover:text-amber-300"
                  >
                    <Camera className="h-3 w-3" />
                    以当前配置更新快照
                  </button>
                </div>
                <div className="space-y-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  <div className="truncate">
                    上管: {snapshot.hsMosfet.name}
                    {snapshot.hsMosfet.nParallel > 1
                      ? ` ×${snapshot.hsMosfet.nParallel}`
                      : ''}
                  </div>
                  <div className="truncate">
                    下管:{' '}
                    {snapshot.syncSameMosfet
                      ? '与上管同型号（同步联动）'
                      : snapshot.lsMosfet.name}
                  </div>
                  <div className="truncate">
                    电感:{' '}
                    {snapshot.inductor.name ??
                      `DCR ${snapshot.inductor.dcr25_mOhm}mΩ`}
                  </div>
                  <div className="truncate">
                    散热:{' '}
                    {snapshot.thermal.model === 'ambient'
                      ? `自然环境 T_a=${snapshot.thermal.tRef_C}°C`
                      : `散热器 T_sink=${snapshot.thermal.tRef_C}°C`}
                  </div>
                </div>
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
                      isDirty ? '请先保存修改后再应用' : '应用到当前设计工况'
                    }
                    className="rounded-lg border border-amber-500/50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 transition enabled:hover:bg-amber-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-amber-300"
                  >
                    应用到当前工况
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
                      : 'bg-amber-600 enabled:hover:bg-amber-500 disabled:opacity-40'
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