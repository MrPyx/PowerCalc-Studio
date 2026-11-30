import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, X } from 'lucide-react';
import type { ScenarioPreset } from '../presets/devicePresets';
import {
  cloneComponents,
  factoryScenarioPresets,
} from '../presets/scenarioPresetLibrary';
import { getTopology } from '../topologies/registry';
import type { ComponentConfig } from '../types/components';
import { ScenarioPresetEditor } from './ScenarioPresetModal/ScenarioPresetEditor';
import { ScenarioPresetList } from './ScenarioPresetModal/ScenarioPresetList';
import {
  createNewDraft,
  draftFromPreset,
  isDraftDirty,
  makePresetId,
  type ScenarioDraft,
} from './ScenarioPresetModal/scenarioPresetDraft';

interface ScenarioPresetModalProps {
  presets: ScenarioPreset[];
  activeTopologyId: string;
  currentScenarioId: string;
  initialMode?: 'edit' | 'new';
  seedParams: Record<string, number | string>;
  seedComponents: ComponentConfig;
  onChange: (next: ScenarioPreset[]) => void;
  onApply: (scenarioId: string) => void;
  onClose: () => void;
}

export function ScenarioPresetModal({
  presets,
  activeTopologyId,
  currentScenarioId,
  initialMode,
  seedParams,
  seedComponents,
  onChange,
  onApply,
  onClose,
}: ScenarioPresetModalProps) {
  const visiblePresets = useMemo(
    () => presets.filter((p) => p.topologyId === activeTopologyId),
    [presets, activeTopologyId],
  );
  const activePlugin = useMemo(
    () => getTopology(activeTopologyId),
    [activeTopologyId],
  );

  const initial = useMemo(
    () =>
      visiblePresets.find((p) => p.id === currentScenarioId) ??
      visiblePresets[0] ??
      null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const startInNew = initialMode === 'new' || !initial;

  const [selectedId, setSelectedId] = useState<string | null>(
    startInNew ? null : initial?.id ?? null,
  );
  const [mode, setMode] = useState<'edit' | 'new'>(startInNew ? 'new' : 'edit');
  const [draft, setDraft] = useState<ScenarioDraft>(() =>
    !startInNew && initial
      ? draftFromPreset(initial)
      : createNewDraft(visiblePresets, activeTopologyId, seedParams, seedComponents),
  );
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const savedTimer = useRef<number | null>(null);

  const selectedPreset =
    visiblePresets.find((p) => p.id === selectedId) ?? null;
  const draftPlugin = useMemo(
    () => getTopology(draft.topologyId),
    [draft.topologyId],
  );
  const isDirty = isDraftDirty(mode, draft, selectedPreset, draftPlugin);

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
    setDraft(
      createNewDraft(visiblePresets, activeTopologyId, seedParams, seedComponents),
    );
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
        topologyId: draft.topologyId,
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
    const nextVisible = next.filter((p) => p.topologyId === activeTopologyId);
    onChange(next);
    setConfirmDeleteId(null);
    if (selectedId === id) {
      const fallback = nextVisible[0];
      if (fallback) {
        selectPreset(fallback);
      } else {
        setSelectedId(null);
        setMode('new');
        setDraft(
          createNewDraft(
            nextVisible,
            activeTopologyId,
            seedParams,
            seedComponents,
          ),
        );
      }
    }
  };

  const handleFactoryReset = () => {
    const factoryForTopo = factoryScenarioPresets().filter(
      (p) => p.topologyId === activeTopologyId,
    );
    const otherTopos = presets.filter((p) => p.topologyId !== activeTopologyId);
    const next = [...otherTopos, ...factoryForTopo];
    onChange(next);
    setConfirmReset(false);
    if (factoryForTopo[0]) {
      selectPreset(factoryForTopo[0]);
    } else {
      setSelectedId(null);
      setMode('new');
      setDraft(createNewDraft([], activeTopologyId, seedParams, seedComponents));
    }
    flashSaved();
  };

  const updateDraftParam = (key: string, value: number | string) => {
    setDraft((d) => ({
      ...d,
      topologyParams: { ...d.topologyParams, [key]: value },
    }));
  };

  const captureCurrentComponents = () => {
    setDraft((d) => ({ ...d, components: cloneComponents(seedComponents) }));
  };

  const captureCurrentTopologyParams = () => {
    setDraft((d) => ({ ...d, topologyParams: { ...seedParams } }));
  };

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
                {activePlugin ? (
                  <span className="ml-2 rounded-full bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                    {activePlugin.shortName}
                  </span>
                ) : null}
                <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  {visiblePresets.length} 个预设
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
          <ScenarioPresetList
            presets={visiblePresets}
            selectedId={selectedId}
            mode={mode}
            currentScenarioId={currentScenarioId}
            renamingId={renamingId}
            renameText={renameText}
            confirmDeleteId={confirmDeleteId}
            confirmReset={confirmReset}
            onSelect={selectPreset}
            onStartNew={startNew}
            onStartRename={startRename}
            onRenameTextChange={setRenameText}
            onCommitRename={commitRename}
            onCancelRename={() => setRenamingId(null)}
            onRequestDelete={setConfirmDeleteId}
            onConfirmDelete={handleDelete}
            onRequestReset={setConfirmReset}
            onConfirmReset={handleFactoryReset}
          />
          <ScenarioPresetEditor
            mode={mode}
            draft={draft}
            plugin={draftPlugin}
            selectedPreset={selectedPreset}
            isDirty={isDirty}
            savedFlash={savedFlash}
            onChangeLabel={(label) => setDraft((d) => ({ ...d, label }))}
            onChangeDescription={(description) =>
              setDraft((d) => ({ ...d, description }))
            }
            onChangeParam={updateDraftParam}
            onCaptureComponents={captureCurrentComponents}
            onCaptureTopologyParams={captureCurrentTopologyParams}
            onApply={onApply}
            onDiscard={handleDiscard}
            onSave={handleSave}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}
