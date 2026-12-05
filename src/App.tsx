import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Loader2 } from 'lucide-react';
import { AlertBanner } from './components/Dashboard/AlertBanner';
import { CollapsibleSection } from './components/Dashboard/CollapsibleSection';
import {
  ResultSectionNav,
  SectionNavProvider,
} from './components/Dashboard/SectionNavContext';
import { ToastStack, type ToastItem } from './components/ToastStack';
import { DetailedLossBreakdown } from './components/Dashboard/DetailedLossBreakdown';
import { EfficiencySweepChart } from './components/Dashboard/EfficiencySweepChart';
import { EfficiencyOptimizer } from './components/Dashboard/EfficiencyOptimizer';
import { KpiCards } from './components/Dashboard/KpiCards';
import { LossBreakdownChart } from './components/Dashboard/LossBreakdownChart';
import { StressSummaryTable } from './components/Dashboard/StressSummaryTable';
import { ThermalComparisonChart } from './components/Dashboard/ThermalComparisonChart';
import { WaveformChart } from './components/Dashboard/WaveformChart';
import { HeaderBar, type AppViewMode } from './components/HeaderBar';
import {
  ComparisonDrawer,
  type PoolOption,
} from './components/ComparisonWorkspace/ComparisonDrawer';
import type { MagneticsLaunchSeed } from './components/MagneticsWorkbench/MagneticsWorkbench';
import { DeviceConfigPanel } from './components/Sidebar/DeviceConfigPanel';
import { DynamicControlPanel } from './components/Sidebar/DynamicControlPanel';
import { runSimulation } from './engine/simulator';
import {
  createDefaultComponents,
  type ScenarioPreset,
} from './presets/devicePresets';
import {
  loadInductorPresetLibrary,
  saveInductorPresetLibrary,
  type InductorPreset,
} from './presets/inductorPresetLibrary';
import { cloneInductorParams } from './presets/inductorPresets';
import {
  loadInductorFolders,
  loadMosfetFolders,
} from './presets/presetFolders';
import { loadMosfetPresetLibrary } from './presets/presetLibrary';
import {
  cloneComponents,
  cloneScenarioPreset,
  loadScenarioPresetLibrary,
  markSeededTopologies,
  saveScenarioPresetLibrary,
} from './presets/scenarioPresetLibrary';
import { getTopology, listTopologies } from './topologies/registry';
import type {
  MagneticsComparisonSnapshot,
  TopologyComparisonSnapshot,
} from './types/comparisonWorkspace';
import type { ComponentConfig, InductorParams } from './types/components';
import type { InputFieldSchema } from './types/topology';
import {
  loadMagneticsComparisonSnapshots,
  loadTopologyComparisonSnapshots,
  saveMagneticsComparisonSnapshots,
  saveTopologyComparisonSnapshots,
} from './utils/comparisonStorage';
import { extractTopologySnapshot } from './utils/topologySnapshotExtractor';
import {
  buildConfigSnapshot,
  downloadConfigSnapshot,
  loadWorkspaceState,
  mergeImportedSnapshotState,
  parseConfigJson,
  persistImportedLibraries,
  saveWorkspaceState,
  type ConfigSnapshotScope,
} from './utils/configIO';
import { applyPresetBundle } from './utils/presetBundleIO';
import {
  loadAllSliderRanges,
  loadSliderRanges,
  saveSliderRanges,
  type SliderRange,
} from './utils/sliderRanges';
import {
  applyInductorPresetToTopologyParams,
  extractTopologyInductorContext,
  notifyInductorLibraryUpdated,
} from './utils/topologyMagneticsBridge';
import { lazyNamed } from './utils/lazyNamed';

const MagneticsWorkbench = lazyNamed(
  () => import('./components/MagneticsWorkbench/MagneticsWorkbench'),
  'MagneticsWorkbench',
);

/** Debounce for persisting workspace state while sliders are being dragged. */
const WORKSPACE_SAVE_DEBOUNCE_MS = 400;

function ViewLoadingFallback({ label }: { label: string }) {
  return (
    <div
      role="status"
      className="flex min-h-[240px] flex-1 items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400"
    >
      <Loader2 className="h-4 w-4 animate-spin text-cyan-500" />
      <span>{label}</span>
    </div>
  );
}

const MAX_VISIBLE_TOASTS = 3;

const DEFAULT_SCENARIO_ID_BY_TOPOLOGY: Record<string, string> = {
  'interleaved-bidir-half-bridge': 'buck-48-24-1kw-2ph',
  'cycloconverter-dab': 'cyclo-inv-3kw-400-220',
  'flyback-converter': 'flyback-hv-800v-2s1p',
  heric: 'heric-3kw-400-220',
  srdab: 'srdab-2kw-400-48-fwd',
  'npc-three-level': 'npc-tnpc-10kw-800-380',
};

function defaultScenarioIdFor(
  topologyId: string,
  presets: ScenarioPreset[],
): string {
  const candidate = DEFAULT_SCENARIO_ID_BY_TOPOLOGY[topologyId];
  return candidate && presets.some((p) => p.id === candidate) ? candidate : '';
}

export function App() {
  const topologies = useMemo(() => listTopologies(), []);
  const defaultTopology = topologies[0];

  const [scenarioPresets, setScenarioPresets] = useState<ScenarioPreset[]>(() =>
    loadScenarioPresetLibrary(),
  );
  const initialWorkspace = useMemo(
    () => loadWorkspaceState(topologies, scenarioPresets, defaultScenarioIdFor),
    // Only compute initial workspace once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [topologyId, setTopologyId] = useState<string>(
    initialWorkspace.topologyId,
  );
  const [paramsByTopology, setParamsByTopology] = useState<
    Record<string, Record<string, number | string>>
  >(initialWorkspace.paramsByTopology);
  const [components, setComponents] = useState<ComponentConfig>(
    initialWorkspace.components,
  );
  const [sliderRanges, setSliderRanges] = useState<Record<string, SliderRange>>(
    () => loadSliderRanges(initialWorkspace.topologyId),
  );
  const [activeScenarioByTopology, setActiveScenarioByTopology] = useState<
    Record<string, string>
  >(initialWorkspace.activeScenarioByTopology);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return true;
  });
  const [activeView, setActiveView] = useState<AppViewMode>('topology');
  const [inductorPresets, setInductorPresets] = useState<InductorPreset[]>(() =>
    loadInductorPresetLibrary(),
  );
  const [topologyComparisons, setTopologyComparisons] = useState<
    TopologyComparisonSnapshot[]
  >(() => loadTopologyComparisonSnapshots());
  const [magneticsComparisons, setMagneticsComparisons] = useState<
    MagneticsComparisonSnapshot[]
  >(() => loadMagneticsComparisonSnapshots());
  const [comparisonPoolId, setComparisonPoolId] = useState<string>(
    initialWorkspace.topologyId,
  );
  const [magneticsSeed, setMagneticsSeed] = useState<MagneticsLaunchSeed | null>(
    null,
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeqRef = useRef(0);

  const setToast = useCallback(
    (msg: { kind: 'success' | 'error'; text: string }) => {
      const id = ++toastSeqRef.current;
      setToasts((prev) => [...prev.slice(-(MAX_VISIBLE_TOASTS - 1)), { id, ...msg }]);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const activePlugin = useMemo(
    () => getTopology(topologyId) ?? defaultTopology,
    [topologyId, defaultTopology],
  );

  const activeScenarioId = activeScenarioByTopology[activePlugin.id] ?? '';

  const setActiveScenarioFor = (topoId: string, scenarioId: string) => {
    setActiveScenarioByTopology((prev) =>
      prev[topoId] === scenarioId ? prev : { ...prev, [topoId]: scenarioId },
    );
  };

  const topologyParams = useMemo(
    () => paramsByTopology[activePlugin.id] ?? { ...activePlugin.defaultParams },
    [paramsByTopology, activePlugin],
  );

  const setTopologyParams = (
    updater:
      | Record<string, number | string>
      | ((prev: Record<string, number | string>) => Record<string, number | string>),
  ) => {
    setParamsByTopology((prevMap) => {
      const current = prevMap[activePlugin.id] ?? { ...activePlugin.defaultParams };
      const next = typeof updater === 'function' ? updater(current) : updater;
      return { ...prevMap, [activePlugin.id]: next };
    });
  };

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    try {
      localStorage.setItem('powercalc-theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [isDark]);

  useEffect(() => {
    setSliderRanges(loadSliderRanges(topologyId));
    setComparisonPoolId(topologyId);
  }, [topologyId]);

  useEffect(() => {
    saveScenarioPresetLibrary(scenarioPresets);
  }, [scenarioPresets]);

  useEffect(() => {
    saveTopologyComparisonSnapshots(topologyComparisons);
  }, [topologyComparisons]);

  useEffect(() => {
    saveMagneticsComparisonSnapshots(magneticsComparisons);
  }, [magneticsComparisons]);

  // Persist workspace with a debounce: dragging a slider fires many updates per
  // second, and each save serializes the full multi-topology state into
  // localStorage. The latest pending state is flushed on page hide / unmount.
  const pendingWorkspaceRef = useRef<Parameters<typeof saveWorkspaceState>[0] | null>(
    null,
  );
  const workspaceSaveTimerRef = useRef<number | null>(null);

  const flushWorkspaceSave = () => {
    if (workspaceSaveTimerRef.current !== null) {
      window.clearTimeout(workspaceSaveTimerRef.current);
      workspaceSaveTimerRef.current = null;
    }
    const pending = pendingWorkspaceRef.current;
    if (pending) {
      pendingWorkspaceRef.current = null;
      saveWorkspaceState(pending);
    }
  };

  useEffect(() => {
    pendingWorkspaceRef.current = {
      topologyId,
      paramsByTopology,
      components,
      activeScenarioByTopology,
    };
    if (workspaceSaveTimerRef.current !== null) {
      window.clearTimeout(workspaceSaveTimerRef.current);
    }
    workspaceSaveTimerRef.current = window.setTimeout(
      flushWorkspaceSave,
      WORKSPACE_SAVE_DEBOUNCE_MS,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topologyId, paramsByTopology, components, activeScenarioByTopology]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushWorkspaceSave();
    };
    window.addEventListener('pagehide', flushWorkspaceSave);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushWorkspaceSave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushWorkspaceSave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-dismiss for each toast is managed inside ToastStack (with hover-to-pause).

  const usesCustomView = Boolean(activePlugin.ResultView);
  const usesSharedDevicePanel = activePlugin.usesSharedDevicePanel !== false;

  const simulation = useMemo(
    () =>
      usesCustomView
        ? null
        : runSimulation(activePlugin, topologyParams, components),
    [usesCustomView, activePlugin, topologyParams, components],
  );

  const topologyInductorContext = useMemo(
    () =>
      activeView === 'magnetics'
        ? extractTopologyInductorContext(
            activePlugin.id,
            topologyParams,
            components,
            simulation,
          )
        : null,
    [activeView, activePlugin.id, topologyParams, components, simulation],
  );

  const handleInductorPresetsChange = (next: InductorPreset[]) => {
    setInductorPresets(next);
    saveInductorPresetLibrary(next);
    notifyInductorLibraryUpdated();
    const curPid = components.inductor.presetId ?? 'custom';
    if (curPid !== 'custom' && !next.some((p) => p.id === curPid)) {
      setComponents((prev) => ({
        ...prev,
        inductor: { ...prev.inductor, presetId: 'custom' },
      }));
    }
  };

  const handleOpenMagneticsDesigner = (seed?: {
    presetId?: string;
    inductor?: InductorParams;
  }) => {
    const fallbackCtx = extractTopologyInductorContext(
      activePlugin.id,
      topologyParams,
      components,
      simulation,
    );
    setMagneticsSeed({
      nonce: Date.now() + Math.random(),
      presetId: seed?.presetId,
      inductor: seed?.inductor ?? fallbackCtx.currentInductor,
    });
    setActiveView('magnetics');
  };

  const handleApplyInductorPresetToActiveTopology = (
    preset: InductorPreset,
    options?: { returnToTopology?: boolean },
  ) => {
    if (activePlugin.id === 'interleaved-bidir-half-bridge') {
      const nextComponents: ComponentConfig = {
        ...components,
        inductor: cloneInductorParams(preset.params),
      };
      setComponents(nextComponents);
      setTopologyParams((prev) => {
        const next: Record<string, number | string> = { ...prev };
        if (preset.params.inductance_uH && preset.params.inductance_uH > 0) {
          next.inductance_uH = preset.params.inductance_uH;
        }
        const derived = activePlugin.resolveDerivedParams?.(next, {
          components: nextComponents,
          ranges: sliderRanges,
          changedKey: 'inductance_uH',
        });
        if (derived) {
          for (const [k, v] of Object.entries(derived)) {
            if (v !== undefined) next[k] = v;
          }
        }
        return next;
      });
    } else {
      const patch = applyInductorPresetToTopologyParams(activePlugin.id, preset);
      if (patch) {
        setTopologyParams((prev) => ({ ...prev, ...patch }));
      }
    }
    setActiveScenarioFor(activePlugin.id, '');
    if (options?.returnToTopology) {
      setActiveView('topology');
    }
    setToast({
      kind: 'success',
      text: `已应用电感「${preset.label}」到 ${activePlugin.shortName}`,
    });
  };

  const handleSelectTopology = (id: string) => {
    const next = getTopology(id);
    if (!next) return;
    setTopologyId(next.id);
    setParamsByTopology((prev) =>
      prev[next.id] ? prev : { ...prev, [next.id]: { ...next.defaultParams } },
    );
  };

  const handleChangeParam = (key: string, value: number | string) => {
    setTopologyParams((prev) => {
      const next: Record<string, number | string> = {
        ...prev,
        [key]: value,
      };
      const extra = activePlugin.onManualParamChange?.(prev, key, value);
      if (extra) {
        for (const [k, v] of Object.entries(extra)) {
          if (v !== undefined) next[k] = v;
        }
      }
      const derived = activePlugin.resolveDerivedParams?.(next, {
        components,
        ranges: sliderRanges,
        changedKey: key,
      });
      if (derived) {
        for (const [k, v] of Object.entries(derived)) {
          if (v !== undefined) next[k] = v;
        }
      }
      return next;
    });
    setActiveScenarioFor(activePlugin.id, '');
  };

  const handleRangeChange = (
    field: InputFieldSchema,
    min: number,
    max: number,
  ) => {
    const defaultMin = field.min ?? 0;
    const defaultMax = field.max ?? 1000;
    const nextRanges = { ...sliderRanges };
    if (min === defaultMin && max === defaultMax) {
      delete nextRanges[field.key];
    } else {
      nextRanges[field.key] = { min, max };
    }
    setSliderRanges(nextRanges);
    saveSliderRanges(topologyId, nextRanges);

    setTopologyParams((prev) => {
      const next: Record<string, number | string> = { ...prev };
      let changed = false;
      const current = Number(prev[field.key]);
      if (Number.isFinite(current)) {
        const clamped = Math.min(max, Math.max(min, current));
        if (clamped !== current) {
          next[field.key] = clamped;
          changed = true;
        }
      }
      const derived = activePlugin.resolveDerivedParams?.(next, {
        components,
        ranges: nextRanges,
        changedKey: field.key,
      });
      if (derived) {
        for (const [k, v] of Object.entries(derived)) {
          if (v !== undefined && next[k] !== v) {
            next[k] = v;
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
    setActiveScenarioFor(activePlugin.id, '');
  };

  const handleChangeComponents = (next: ComponentConfig) => {
    setComponents(next);
    if (activePlugin.resolveDerivedParams) {
      setTopologyParams((prev) => {
        const derived = activePlugin.resolveDerivedParams?.(prev, {
          components: next,
          ranges: sliderRanges,
        });
        if (!derived) return prev;
        let changed = false;
        const updated = { ...prev };
        for (const [k, v] of Object.entries(derived)) {
          if (v !== undefined && updated[k] !== v) {
            updated[k] = v;
            changed = true;
          }
        }
        return changed ? updated : prev;
      });
    }
    setActiveScenarioFor(activePlugin.id, '');
  };

  const handleApplyParams = (values: Record<string, number | string>) => {
    setTopologyParams((prev) => {
      const next: Record<string, number | string> = { ...prev, ...values };
      for (const [k, v] of Object.entries(values)) {
        const extra = activePlugin.onManualParamChange?.(prev, k, v);
        if (extra) {
          for (const [ek, ev] of Object.entries(extra)) {
            if (ev !== undefined) next[ek] = ev;
          }
        }
      }
      const derived = activePlugin.resolveDerivedParams?.(next, {
        components,
        ranges: sliderRanges,
      });
      if (derived) {
        for (const [k, v] of Object.entries(derived)) {
          if (v !== undefined) next[k] = v;
        }
      }
      return next;
    });
    setActiveScenarioFor(activePlugin.id, '');
    setToast({ kind: 'success', text: '已应用寻优参数组合到当前设计' });
  };

  const handleApplyScenario = (scenarioId: string) => {
    const found = scenarioPresets.find((s) => s.id === scenarioId);
    if (!found) return;
    const cloned = cloneScenarioPreset(found);
    const targetPlugin = getTopology(cloned.topologyId);
    setTopologyId(cloned.topologyId);
    setParamsByTopology((prev) => ({
      ...prev,
      [cloned.topologyId]: { ...cloned.topologyParams },
    }));
    if (targetPlugin?.usesSharedDevicePanel !== false) {
      setComponents(cloned.components);
    }
    setActiveScenarioFor(cloned.topologyId, cloned.id);
    setToast({ kind: 'success', text: `已加载典型工况：${cloned.label}` });
  };

  const handleScenarioLibraryChange = (next: ScenarioPreset[]) => {
    setScenarioPresets(next);
    const validIds = new Set(next.map((p) => p.id));
    setActiveScenarioByTopology((prev) => {
      let changed = false;
      const updated: Record<string, string> = {};
      for (const [topoId, scId] of Object.entries(prev)) {
        if (scId && !validIds.has(scId)) {
          updated[topoId] = '';
          changed = true;
        } else {
          updated[topoId] = scId;
        }
      }
      return changed ? updated : prev;
    });
  };

  const handleReset = () => {
    setTopologyParams({ ...activePlugin.defaultParams });
    if (activePlugin.usesSharedDevicePanel !== false) {
      setComponents(createDefaultComponents());
    }
    setActiveScenarioFor(
      activePlugin.id,
      defaultScenarioIdFor(activePlugin.id, scenarioPresets),
    );
    setToast({ kind: 'success', text: '已重置为默认工程参数' });
  };

  const handleExportConfig = (
    scope: ConfigSnapshotScope,
    selectedTopologyIds: string[],
  ) => {
    const snapshot = buildConfigSnapshot({
      scope,
      selectedTopologyIds,
      activeTopologyId: activePlugin.id,
      paramsByTopology,
      activeScenarioByTopology,
      components,
      scenarios: scenarioPresets,
      topologyComparisons,
      magneticsComparisons,
      topologies,
    });
    downloadConfigSnapshot(snapshot);
    const scopeLabel =
      snapshot.scope === 'all'
        ? '全部配置'
        : `${snapshot.topologyIds.length} 个拓扑插件配置`;
    const indPart =
      snapshot.libraries.inductors !== undefined
        ? ` · 电感 ${snapshot.libraries.inductors.length}`
        : '';
    setToast({
      kind: 'success',
      text: `已导出${scopeLabel}（工况 ${snapshot.libraries.scenarios.length} · MOSFET ${snapshot.libraries.mosfets.length}${indPart}）`,
    });
  };

  const handleImportConfigFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const result = parseConfigJson(content, topologies);
      if (!result.ok) {
        setToast({ kind: 'error', text: result.error });
        return;
      }

      if (result.format === 'snapshot') {
        const merged = mergeImportedSnapshotState({
          snapshot: result.data,
          current: {
            topologyId: activePlugin.id,
            paramsByTopology,
            activeScenarioByTopology,
            components,
            scenarios: scenarioPresets,
            mosfets: loadMosfetPresetLibrary(),
            inductors: loadInductorPresetLibrary(),
            mosfetFolders: loadMosfetFolders(),
            inductorFolders: loadInductorFolders(),
            sliderRanges: loadAllSliderRanges(),
            topologyComparisons,
            magneticsComparisons,
          },
          allTopologyIds: topologies.map((t) => t.id),
        });

        persistImportedLibraries({
          scenarios: merged.scenarios,
          mosfets: merged.mosfets,
          inductors: merged.inductors,
          mosfetFolders: merged.mosfetFolders,
          inductorFolders: merged.inductorFolders,
          sliderRanges: merged.sliderRanges,
          topologyComparisons: merged.topologyComparisons,
          magneticsComparisons: merged.magneticsComparisons,
          seededTopologyIds: merged.seededTopologyIds,
        });

        setScenarioPresets(merged.scenarios);
        setInductorPresets(merged.inductors);
        if (merged.topologyComparisons !== undefined) {
          setTopologyComparisons(merged.topologyComparisons);
        }
        if (merged.magneticsComparisons !== undefined) {
          setMagneticsComparisons(merged.magneticsComparisons);
        }
        setTopologyId(merged.topologyId);
        setParamsByTopology(merged.paramsByTopology);
        setComponents(merged.components);
        setActiveScenarioByTopology(merged.activeScenarioByTopology);
        setSliderRanges(merged.sliderRanges[merged.topologyId] ?? {});

        const scopeLabel =
          result.data.scope === 'all'
            ? '全部配置'
            : `${result.data.topologyIds.length} 个拓扑插件配置`;
        setToast({
          kind: 'success',
          text: `已成功导入${scopeLabel}（工况 ${result.data.libraries.scenarios.length} · MOSFET ${result.data.libraries.mosfets.length}）`,
        });
        return;
      }

      if (result.format === 'legacy-preset-bundle') {
        markSeededTopologies(topologies.map((t) => t.id));
        applyPresetBundle(result.data);
        setInductorPresets(loadInductorPresetLibrary());
        handleScenarioLibraryChange(result.data.scenarios);
        setSliderRanges(loadSliderRanges(activePlugin.id));
        setToast({
          kind: 'success',
          text: `已兼容导入旧版预设库（工况 ${result.data.scenarios.length} · MOSFET ${result.data.mosfets.length} · 电感 ${result.data.inductors.length}）`,
        });
        return;
      }

      // legacy-design (v1)
      const targetPlugin = getTopology(result.data.topologyId);
      setTopologyId(result.data.topologyId);
      setParamsByTopology((prev) => ({
        ...prev,
        [result.data.topologyId]: result.data.topologyParams,
      }));
      if (targetPlugin?.usesSharedDevicePanel !== false) {
        setComponents(result.data.components);
      }
      setActiveScenarioFor(result.data.topologyId, '');
      setToast({
        kind: 'success',
        text: `已兼容导入旧版设计方案：${file.name}`,
      });
    };
    reader.onerror = () => {
      setToast({ kind: 'error', text: '读取本地文件失败，请重试。' });
    };
    reader.readAsText(file, 'utf-8');
  };

  const handlePatchParams = useCallback(
    (patch: Record<string, number | string | undefined>) => {
      setParamsByTopology((prevMap) => {
        const current = prevMap[activePlugin.id] ?? { ...activePlugin.defaultParams };
        const next = { ...current };
        for (const [k, v] of Object.entries(patch)) {
          if (v !== undefined) next[k] = v;
        }
        return { ...prevMap, [activePlugin.id]: next };
      });
      setActiveScenarioByTopology((prev) =>
        prev[activePlugin.id] === '' ? prev : { ...prev, [activePlugin.id]: '' },
      );
    },
    [activePlugin],
  );

  const activePoolComparisons = useMemo(
    () => topologyComparisons.filter((s) => s.topologyId === comparisonPoolId),
    [topologyComparisons, comparisonPoolId],
  );

  const activeTopologyComparisonCount = useMemo(
    () => topologyComparisons.filter((s) => s.topologyId === activePlugin.id).length,
    [topologyComparisons, activePlugin.id],
  );

  const topologyPoolOptions = useMemo<PoolOption[]>(
    () =>
      topologies.map((t) => ({
        id: t.id,
        label: t.name,
        count: topologyComparisons.filter((s) => s.topologyId === t.id).length,
      })),
    [topologies, topologyComparisons],
  );

  const handleSaveTopologyComparison = () => {
    try {
      const snap = extractTopologySnapshot({
        plugin: activePlugin,
        params: topologyParams,
        components: usesSharedDevicePanel ? components : undefined,
        simulation: usesSharedDevicePanel ? simulation : undefined,
        ranges: sliderRanges,
        existingCountInPool: activeTopologyComparisonCount,
      });
      setTopologyComparisons((prev) => [...prev, snap]);
      setComparisonPoolId(activePlugin.id);
      setToast({
        kind: 'success',
        text: `已保存工况到对比工作区：${snap.name}`,
      });
    } catch (err) {
      setToast({
        kind: 'error',
        text: `保存工况失败：${err instanceof Error ? err.message : '未知错误'}`,
      });
    }
  };

  const handleLoadTopologyComparison = (snap: TopologyComparisonSnapshot) => {
    const target = getTopology(snap.topologyId);
    if (!target) {
      setToast({ kind: 'error', text: `未找到拓扑插件：${snap.topologyId}` });
      return;
    }
    setTopologyId(target.id);
    setParamsByTopology((prev) => ({
      ...prev,
      [target.id]: { ...target.defaultParams, ...snap.params },
    }));
    if (target.usesSharedDevicePanel !== false && snap.components) {
      setComponents(cloneComponents(snap.components));
    }
    setActiveScenarioFor(target.id, '');
    setToast({ kind: 'success', text: `已载入工况参数：${snap.name}` });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-surface-canvas dark:text-slate-100">
      <HeaderBar
        activeView={activeView}
        onChangeView={setActiveView}
        inductorPresetCount={inductorPresets.length}
        topologies={topologies}
        activeTopologyId={activePlugin.id}
        onSelectTopology={handleSelectTopology}
        scenarios={scenarioPresets}
        activeScenarioId={activeScenarioId}
        onApplyScenario={handleApplyScenario}
        onScenarioLibraryChange={handleScenarioLibraryChange}
        seedScenarioParams={topologyParams}
        seedComponents={components}
        activeTopologyComparisonCount={activeTopologyComparisonCount}
        onSaveComparisonSnapshot={handleSaveTopologyComparison}
        onReset={handleReset}
        onExportConfig={handleExportConfig}
        onImportConfigFile={handleImportConfigFile}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {activeView === 'magnetics' && topologyInductorContext ? (
        <Suspense fallback={<ViewLoadingFallback label="正在加载磁件设计工作台…" />}>
        <MagneticsWorkbench
          presets={inductorPresets}
          isDark={isDark}
          onChangePresets={handleInductorPresetsChange}
          topologyContext={topologyInductorContext}
          launchSeed={magneticsSeed}
          onApplyPresetToTopology={(preset) =>
            handleApplyInductorPresetToActiveTopology(preset, {
              returnToTopology: true,
            })
          }
          onBackToTopology={() => setActiveView('topology')}
          onNotify={(kind, text) => setToast({ kind, text })}
          comparisonSnapshots={magneticsComparisons}
          onChangeComparisonSnapshots={setMagneticsComparisons}
        />
        </Suspense>
      ) : (
      <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-4 p-4 lg:flex-row">
        {/* Left Schema-Driven & Device Sidebar */}
        <aside className="lab-scroll w-full shrink-0 space-y-3 lg:sticky lg:top-[calc(var(--header-height,64px)+12px)] lg:max-h-[calc(100vh-var(--header-height,64px)-28px)] lg:w-[375px] lg:overflow-y-auto lg:pr-1 xl:w-[395px]">
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 px-3.5 py-2.5 dark:border-cyan-500/20 dark:bg-cyan-950/20">
            <div className="text-xs font-bold text-cyan-800 dark:text-cyan-300">
              {activePlugin.name}
            </div>
            <p className="mt-0.5 text-2xs leading-relaxed text-slate-600 dark:text-slate-400">
              {activePlugin.description}
            </p>
          </div>

          <DynamicControlPanel
            plugin={activePlugin}
            params={topologyParams}
            onChangeParam={handleChangeParam}
            onChangeParams={handlePatchParams}
            ranges={sliderRanges}
            onRangeChange={handleRangeChange}
          />

          {activePlugin.SidebarDevicePanel ? (
            <activePlugin.SidebarDevicePanel
              params={topologyParams}
              onChangeParams={handlePatchParams}
              onOpenMagneticsDesigner={handleOpenMagneticsDesigner}
            />
          ) : null}

          {usesSharedDevicePanel && simulation ? (
            <DeviceConfigPanel
              components={components}
              inductorLoss={simulation.inductor}
              onChange={handleChangeComponents}
              onApplyInductorPreset={(preset) =>
                handleApplyInductorPresetToActiveTopology(preset, {
                  returnToTopology: false,
                })
              }
              onOpenMagneticsDesigner={handleOpenMagneticsDesigner}
            />
          ) : null}
        </aside>

        {/* Right Interactive Telemetry & Simulation Dashboard */}
        <SectionNavProvider key={activePlugin.id} scopeKey={activePlugin.id}>
        <main className="min-w-0 flex-1 space-y-4">
          <ResultSectionNav />
          {activePlugin.ResultView ? (
            <Suspense fallback={<ViewLoadingFallback label="正在加载拓扑结果视图…" />}>
            <activePlugin.ResultView
              params={topologyParams}
              isDark={isDark}
              ranges={sliderRanges}
              onChangeParams={handlePatchParams}
            />
            </Suspense>
          ) : simulation ? (
            <>
              <AlertBanner result={simulation} />

              {activePlugin.SchematicComponent ? (
                <CollapsibleSection
                  title={
                    <>
                      <Cpu className="h-4 w-4 text-cyan-500" />
                      <span>动态电路原理图 · {activePlugin.name}</span>
                    </>
                  }
                  subtitle={`${simulation.stress.operatingModeLabel} · ${simulation.stress.phaseCount} 相交错 (相移 ${
                    simulation.stress.phaseCount === 1
                      ? '0'
                      : Number.isInteger(360 / simulation.stress.phaseCount)
                        ? 360 / simulation.stress.phaseCount
                        : (360 / simulation.stress.phaseCount).toFixed(1)
                  }°) · 实时反映能量流向、桥臂角色、电感纹波抵消与热电应力`}
                  actions={
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-2xs font-bold text-cyan-700 dark:text-cyan-300">
                        {simulation.stress.operatingModeLabel.includes('Buck') ? 'BUCK' : 'BOOST'} ·{' '}
                        {simulation.stress.phaseCount}PH
                      </span>
                      {simulation.stress.valid ? (
                        <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-2xs font-bold text-emerald-700 dark:text-emerald-300">
                          {simulation.stress.conductionMode}
                        </span>
                      ) : null}
                    </div>
                  }
                >
                  <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2 dark:border-slate-800/80 dark:bg-surface-canvas/70">
                    <activePlugin.SchematicComponent
                      isDark={isDark}
                      params={topologyParams}
                      simulation={simulation}
                      components={components}
                    />
                  </div>
                </CollapsibleSection>
              ) : null}

              <KpiCards result={simulation} />

              <WaveformChart stress={simulation.stress} isDark={isDark} />

              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                <LossBreakdownChart result={simulation} isDark={isDark} />
                <ThermalComparisonChart result={simulation} isDark={isDark} />
              </div>

              <EfficiencySweepChart
                plugin={activePlugin}
                params={topologyParams}
                components={components}
                ranges={sliderRanges}
                isDark={isDark}
              />

              <StressSummaryTable result={simulation} />

              <DetailedLossBreakdown result={simulation} components={components} />

              <EfficiencyOptimizer
                plugin={activePlugin}
                params={topologyParams}
                components={components}
                ranges={sliderRanges}
                isDark={isDark}
                onApply={handleApplyParams}
              />
            </>
          ) : null}
        </main>
        </SectionNavProvider>
      </div>
      )}

      {activeView === 'topology' ? (
        <ComparisonDrawer
          kind="topology"
          title="拓扑工况对比工作区"
          accentTone="cyan"
          snapshots={activePoolComparisons}
          totalCount={topologyComparisons.length}
          poolOptions={topologyPoolOptions}
          activePoolId={comparisonPoolId}
          onChangePool={setComparisonPoolId}
          exportPrefix={`topology-${comparisonPoolId}`}
          isDark={isDark}
          onSaveCurrent={handleSaveTopologyComparison}
          saveCurrentLabel="保存当前工况"
          onRename={(id, nextName) =>
            setTopologyComparisons((prev) =>
              prev.map((item) =>
                item.id === id ? { ...item, name: nextName } : item,
              ),
            )
          }
          onUpdateNote={(id, nextNote) =>
            setTopologyComparisons((prev) =>
              prev.map((item) =>
                item.id === id ? { ...item, note: nextNote } : item,
              ),
            )
          }
          onDelete={(id) =>
            setTopologyComparisons((prev) =>
              prev.filter((item) => item.id !== id),
            )
          }
          onClearPool={() => {
            setTopologyComparisons((prev) =>
              prev.filter((item) => item.topologyId !== comparisonPoolId),
            );
            setToast({ kind: 'success', text: '已清空当前拓扑对比池' });
          }}
          onLoadSnapshot={handleLoadTopologyComparison}
          onNotify={(kind, text) => setToast({ kind, text })}
        />
      ) : null}
    </div>
  );
}

export default App;
