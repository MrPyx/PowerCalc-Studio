import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronUp,
  CopyPlus,
  Flame,
  Gauge,
  Info,
  Layers,
  Magnet,
  Ruler,
  Save,
  Sparkles,
  Timer,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_BOBBIN_GEOMETRY,
  DEFAULT_OPERATING_SPEC,
  autoDescribeInductorDesign,
  buildInductorParamsFromDesign,
  calculateInductorDesign,
  extractDesignInputFromInductorParams,
  type InductorDesignInput,
} from '../../engine/magneticsDesigner';
import { factoryInductorPresets } from '../../presets/inductorPresetLibrary';
import {
  DEFAULT_CORE,
  DEFAULT_WINDING,
  type InductorPreset,
} from '../../presets/inductorPresets';
import {
  loadInductorFolders,
  makeFolderId,
  saveInductorFolders,
  type FolderColorId,
  type PresetFolder,
} from '../../presets/presetFolders';
import type { InductorParams } from '../../types/components';
import type { MagneticsComparisonSnapshot } from '../../types/comparisonWorkspace';
import { extractMagneticsSnapshot } from '../../utils/magneticsSnapshotExtractor';
import { PRESET_LIBRARIES_UPDATED_EVENT } from '../../utils/presetBundleIO';
import {
  notifyInductorLibraryUpdated,
  type TopologyInductorContext,
} from '../../utils/topologyMagneticsBridge';
import { ComparisonDrawer } from '../ComparisonWorkspace/ComparisonDrawer';
import { DcBiasCurveCard } from './DcBiasCurveCard';
import {
  CalcPanelTray,
  CalcRevealBox,
  CalcRevealCard,
  CalcRevealTableRow,
  type CalcTrayItem,
} from './MagneticsCalcReveal';
import {
  MagneticsLibraryCard,
  type FolderFilterId,
} from './MagneticsLibraryCard';
import { MagneticsSidebar } from './MagneticsSidebar';
import { WindingWindowSvg } from './WindingWindowSvg';
import { buildMagneticsCalcDetails } from './magneticsCalcDetails';

export interface MagneticsLaunchSeed {
  nonce: number;
  presetId?: string;
  inductor?: InductorParams;
}

interface MagneticsWorkbenchProps {
  presets: InductorPreset[];
  isDark: boolean;
  onChangePresets: (next: InductorPreset[]) => void;
  topologyContext: TopologyInductorContext;
  launchSeed: MagneticsLaunchSeed | null;
  onApplyPresetToTopology: (preset: InductorPreset) => void;
  onBackToTopology: () => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
  comparisonSnapshots: MagneticsComparisonSnapshot[];
  onChangeComparisonSnapshots: (
    updater:
      | MagneticsComparisonSnapshot[]
      | ((prev: MagneticsComparisonSnapshot[]) => MagneticsComparisonSnapshot[]),
  ) => void;
}

function makePresetId(): string {
  return `ind-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultDesignInput(): InductorDesignInput {
  return {
    targetInductance_uH: 10,
    core: { ...DEFAULT_CORE },
    winding: { ...DEFAULT_WINDING },
    bobbin: { ...DEFAULT_BOBBIN_GEOMETRY },
    operating: { ...DEFAULT_OPERATING_SPEC },
    rth_CPerW: 15,
  };
}

function formatResistance(mOhm: number): string {
  if (!Number.isFinite(mOhm)) return '—';
  if (mOhm < 0.01) return `${(mOhm * 1e3).toFixed(1)} µΩ`;
  if (mOhm >= 1000) return `${(mOhm / 1000).toFixed(3)} Ω`;
  return `${mOhm.toFixed(2)} mΩ`;
}

export function MagneticsWorkbench({
  presets,
  isDark,
  onChangePresets,
  topologyContext,
  launchSeed,
  onApplyPresetToTopology,
  onBackToTopology,
  onNotify,
  comparisonSnapshots,
  onChangeComparisonSnapshots,
}: MagneticsWorkbenchProps) {
  const initialPreset = presets[0] ?? null;

  const [folders, setFolders] = useState<PresetFolder[]>(() =>
    loadInductorFolders(),
  );
  const [activeFolderFilter, setActiveFolderFilter] =
    useState<FolderFilterId>('all');
  const [activePresetId, setActivePresetId] = useState<string | null>(
    initialPreset?.id ?? null,
  );
  const [label, setLabel] = useState<string>(
    initialPreset?.label ?? '新电感设计',
  );
  const [subtitle, setSubtitle] = useState<string>(
    initialPreset?.subtitle ?? '',
  );
  const [folderId, setFolderId] = useState<string | undefined>(
    initialPreset?.folderId,
  );
  const [designInput, setDesignInput] = useState<InductorDesignInput>(() =>
    initialPreset
      ? extractDesignInputFromInductorParams(
          initialPreset.params,
          DEFAULT_CORE,
          DEFAULT_WINDING,
        )
      : defaultDesignInput(),
  );
  const [savedFlash, setSavedFlash] = useState(false);

  const persistFolders = (next: PresetFolder[]) => {
    setFolders(next);
    saveInductorFolders(next);
    notifyInductorLibraryUpdated();
  };

  useEffect(() => {
    const syncFolders = () => setFolders(loadInductorFolders());
    window.addEventListener(PRESET_LIBRARIES_UPDATED_EVENT, syncFolders);
    return () =>
      window.removeEventListener(PRESET_LIBRARIES_UPDATED_EVENT, syncFolders);
  }, []);

  // When launched from a topology sidebar's "设计/管理" button, hydrate editor
  useEffect(() => {
    if (!launchSeed) return;
    if (launchSeed.presetId && launchSeed.presetId !== 'custom') {
      const found = presets.find((p) => p.id === launchSeed.presetId);
      if (found) {
        setActivePresetId(found.id);
        setLabel(found.label);
        setSubtitle(found.subtitle);
        setFolderId(found.folderId);
        setDesignInput(
          extractDesignInputFromInductorParams(
            found.params,
            DEFAULT_CORE,
            DEFAULT_WINDING,
          ),
        );
        return;
      }
    }
    if (launchSeed.inductor) {
      const seedInput = extractDesignInputFromInductorParams(
        launchSeed.inductor,
        DEFAULT_CORE,
        DEFAULT_WINDING,
      );
      if (topologyContext.supported) {
        seedInput.targetInductance_uH = topologyContext.targetInductance_uH;
        seedInput.operating = { ...topologyContext.operating };
      }
      setActivePresetId(null);
      setLabel(
        launchSeed.inductor.name && launchSeed.inductor.name !== '自定义电感'
          ? launchSeed.inductor.name
          : `${topologyContext.topologyLabel} · ${topologyContext.componentLabel}`,
      );
      setSubtitle(topologyContext.summaryText);
      setFolderId(undefined);
      setDesignInput(seedInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchSeed?.nonce]);

  const result = useMemo(
    () => calculateInductorDesign(designInput),
    [designInput],
  );

  const calcDetails = useMemo(
    () => buildMagneticsCalcDetails(designInput, result),
    [designInput, result],
  );

  const [expandedCalcIds, setExpandedCalcIds] = useState<Set<string>>(
    () => new Set(),
  );

  const toggleCalcId = (id: string) => {
    setExpandedCalcIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const closeCalcId = (id: string) => {
    setExpandedCalcIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  };

  const collapseAllCalcs = () => setExpandedCalcIds(new Set());

  useEffect(() => {
    setExpandedCalcIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set(prev);
      for (const id of prev) {
        if (id.startsWith('mlt-layer-')) {
          const layerNum = Number(id.slice('mlt-layer-'.length));
          if (!Number.isFinite(layerNum) || layerNum > result.layers) {
            next.delete(id);
            changed = true;
          }
        } else if (id === 'sb-litz-od' && designInput.winding.type !== 'litz') {
          next.delete(id);
          changed = true;
        } else if (id === 'cardB-hotspot' && result.totalLoss_W <= 0) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [result.layers, result.totalLoss_W, designInput.winding.type]);

  const kpiTrayItems: CalcTrayItem[] = useMemo(
    () => [
      { id: 'kpi-fit', title: '窗口能否绕下', detail: calcDetails.windowFitOverall },
      { id: 'kpi-len', title: '线圈总长度', detail: calcDetails.coilLengthSummary },
      { id: 'kpi-dcr', title: '线圈电阻 (25°C / 热态)', detail: calcDetails.coilResistance },
      { id: 'kpi-j', title: '线圈电密 J', detail: calcDetails.currentDensity },
      { id: 'kpi-gap', title: '所需总气隙 l_g', detail: calcDetails.airGapCalculation },
      { id: 'kpi-loss', title: '总损耗 & 估算温升', detail: calcDetails.totalLossAndTempRise },
    ],
    [calcDetails],
  );

  const cardAPitchTrayItems: CalcTrayItem[] = useMemo(
    () => [
      {
        id: 'cardA-pitch',
        title: '单匝占宽与单层厚度',
        detail: calcDetails.turnPitchAndLayerThickness,
      },
    ],
    [calcDetails],
  );

  const geoTrayItems: CalcTrayItem[] = useMemo(
    () => [
      { id: 'geo-aw', title: '裸窗口面积 A_w', detail: calcDetails.coreWindowArea },
      { id: 'geo-ku', title: '裸铜填充系数 K_u', detail: calcDetails.copperFillFactor },
      { id: 'geo-cap', title: '单层最多 / 窗口最多', detail: calcDetails.windowCapacity },
      { id: 'geo-area', title: '单根 / 总导体截面积', detail: calcDetails.conductorArea },
      { id: 'geo-len', title: '绕组净长 / 含引线', detail: calcDetails.coilLengthSummary },
      { id: 'geo-wt', title: '导体重量 / 总重', detail: calcDetails.coilWeight },
    ],
    [calcDetails],
  );

  const gapTrayItems: CalcTrayItem[] = useMemo(
    () => [
      { id: 'gap-ungapped', title: '未开气隙最大电感', detail: calcDetails.ungappedInductance },
      { id: 'gap-lg', title: '理想气隙 → 修正气隙 l_g', detail: calcDetails.airGapCalculation },
      { id: 'gap-al', title: '开隙后 AL / 有效 μ_e', detail: calcDetails.gappedAlAndEffectiveMu },
    ],
    [calcDetails],
  );

  const lossTrayItems: CalcTrayItem[] = useMemo(
    () => [
      { id: 'loss-delta', title: `趋肤深度 δ (${designInput.operating.fsw_kHz} kHz)`, detail: calcDetails.skinDepth },
      { id: 'loss-fr', title: '高频系数 R_ac / R_dc', detail: calcDetails.racOverRdc },
      { id: 'loss-dcr', title: 'DCR₂₅ / 热态 DCR', detail: calcDetails.coilResistance },
      { id: 'loss-pdc', title: '直流铜损 P_cu,dc', detail: calcDetails.copperDcLoss },
      { id: 'loss-pac', title: '交流铜损 P_cu,ac', detail: calcDetails.copperAcLoss },
      { id: 'loss-pcore', title: '磁芯铁损 P_core', detail: calcDetails.coreLoss },
    ],
    [calcDetails, designInput.operating.fsw_kHz],
  );

  const activePreset = useMemo(
    () => presets.find((p) => p.id === activePresetId) ?? null,
    [presets, activePresetId],
  );

  const draftParams = useMemo(
    () =>
      buildInductorParamsFromDesign(designInput, result, {
        presetId: activePreset?.id ?? 'custom',
        name: label.trim() || '自定义电感',
      }),
    [designInput, result, activePreset?.id, label],
  );

  const validFolderId =
    folderId && folders.some((f) => f.id === folderId) ? folderId : undefined;

  const isDirty = useMemo(() => {
    if (!activePreset) return true;
    const activeValidFolder =
      activePreset.folderId && folders.some((f) => f.id === activePreset.folderId)
        ? activePreset.folderId
        : undefined;
    return (
      label.trim() !== activePreset.label ||
      subtitle.trim() !== activePreset.subtitle ||
      validFolderId !== activeValidFolder ||
      JSON.stringify(draftParams) !== JSON.stringify(activePreset.params)
    );
  }, [activePreset, label, subtitle, validFolderId, folders, draftParams]);

  const triggerSavedFlash = () => {
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
  };

  const handleAutoName = () => {
    const auto = autoDescribeInductorDesign(designInput, result);
    setLabel(auto.label);
    setSubtitle(auto.subtitle);
  };

  const handleImportTopologyOperating = () => {
    if (!topologyContext.supported) return;
    setDesignInput((prev) => ({
      ...prev,
      targetInductance_uH: Number(
        topologyContext.targetInductance_uH.toFixed(3),
      ),
      operating: { ...topologyContext.operating },
    }));
    onNotify(
      'success',
      `已导入「${topologyContext.topologyLabel}」工况：${topologyContext.summaryText}`,
    );
  };

  const saveCurrentDesign = (forceNew: boolean): InductorPreset | null => {
    const auto = autoDescribeInductorDesign(designInput, result);
    const finalLabel = label.trim() || auto.label;
    const finalSubtitle = subtitle.trim() || auto.subtitle;

    if (!forceNew && activePreset) {
      const updated: InductorPreset = {
        ...activePreset,
        label: finalLabel,
        subtitle: finalSubtitle,
        ...(validFolderId ? { folderId: validFolderId } : { folderId: undefined }),
        params: buildInductorParamsFromDesign(designInput, result, {
          presetId: activePreset.id,
          name: finalLabel,
        }),
      };
      if (!validFolderId) delete updated.folderId;
      onChangePresets(
        presets.map((p) => (p.id === updated.id ? updated : p)),
      );
      setLabel(finalLabel);
      setSubtitle(finalSubtitle);
      triggerSavedFlash();
      onNotify('success', `已更新磁件预设：${finalLabel}`);
      return updated;
    }

    const id = makePresetId();
    const created: InductorPreset = {
      id,
      label: finalLabel,
      subtitle: finalSubtitle,
      ...(validFolderId ? { folderId: validFolderId } : {}),
      params: buildInductorParamsFromDesign(designInput, result, {
        presetId: id,
        name: finalLabel,
      }),
    };
    onChangePresets([...presets, created]);
    setActivePresetId(id);
    setLabel(finalLabel);
    setSubtitle(finalSubtitle);
    triggerSavedFlash();
    onNotify('success', `已保存到电感磁件库：${finalLabel}`);
    return created;
  };

  const handleSaveAndApply = () => {
    const saved = saveCurrentDesign(false);
    if (saved) {
      onApplyPresetToTopology(saved);
    }
  };

  const handleSelectPreset = (preset: InductorPreset) => {
    setActivePresetId(preset.id);
    setLabel(preset.label);
    setSubtitle(preset.subtitle);
    setFolderId(preset.folderId);
    setDesignInput(
      extractDesignInputFromInductorParams(
        preset.params,
        DEFAULT_CORE,
        DEFAULT_WINDING,
      ),
    );
  };

  const handleNewDesign = () => {
    const base = defaultDesignInput();
    if (topologyContext.supported) {
      base.targetInductance_uH = Number(
        topologyContext.targetInductance_uH.toFixed(3),
      );
      base.operating = { ...topologyContext.operating };
    }
    setActivePresetId(null);
    setLabel('');
    setSubtitle('');
    setFolderId(
      activeFolderFilter !== 'all' && activeFolderFilter !== 'unfiled'
        ? activeFolderFilter
        : undefined,
    );
    setDesignInput(base);
  };

  const handleRenamePreset = (id: string, nextLabel: string) => {
    onChangePresets(
      presets.map((p) =>
        p.id === id
          ? { ...p, label: nextLabel, params: { ...p.params, name: nextLabel } }
          : p,
      ),
    );
    if (activePresetId === id) {
      setLabel(nextLabel);
    }
  };

  const handleDeletePreset = (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    onChangePresets(next);
    if (activePresetId === id) {
      const fallback = next[0] ?? null;
      if (fallback) {
        handleSelectPreset(fallback);
      } else {
        setActivePresetId(null);
      }
    }
    onNotify('success', '已从磁件库删除该电感预设');
  };

  const handleMovePresetToFolder = (
    presetId: string,
    nextFolderId: string | undefined,
  ) => {
    const targetFolder = nextFolderId
      ? folders.find((f) => f.id === nextFolderId)
      : undefined;
    onChangePresets(
      presets.map((p) => {
        if (p.id !== presetId) return p;
        const copy = { ...p };
        if (targetFolder) copy.folderId = targetFolder.id;
        else delete copy.folderId;
        return copy;
      }),
    );
    if (activePresetId === presetId) {
      setFolderId(targetFolder?.id);
    }
    onNotify(
      'success',
      targetFolder
        ? `已移动到文件夹「${targetFolder.name}」`
        : '已移出文件夹（归入未分类）',
    );
  };

  const handleCreateFolder = (draft: {
    name: string;
    description?: string;
    color: FolderColorId;
  }) => {
    const created: PresetFolder = {
      id: makeFolderId('indf'),
      name: draft.name,
      ...(draft.description ? { description: draft.description } : {}),
      color: draft.color,
    };
    persistFolders([...folders, created]);
    setActiveFolderFilter(created.id);
    onNotify('success', `已新建文件夹：${created.name}`);
  };

  const handleUpdateFolder = (
    id: string,
    patch: { name: string; description?: string; color: FolderColorId },
  ) => {
    persistFolders(
      folders.map((f) =>
        f.id === id
          ? {
              id: f.id,
              name: patch.name,
              ...(patch.description ? { description: patch.description } : {}),
              color: patch.color,
            }
          : f,
      ),
    );
    onNotify('success', `已修改文件夹：${patch.name}`);
  };

  const handleRenameFolder = (id: string, nextName: string) => {
    persistFolders(
      folders.map((f) => (f.id === id ? { ...f, name: nextName } : f)),
    );
    onNotify('success', `已重命名文件夹：${nextName}`);
  };

  const handleDeleteFolder = (id: string) => {
    const target = folders.find((f) => f.id === id);
    persistFolders(folders.filter((f) => f.id !== id));
    // Safely move contained inductors back to unfiled
    const affected = presets.some((p) => p.folderId === id);
    if (affected) {
      onChangePresets(
        presets.map((p) => {
          if (p.folderId !== id) return p;
          const copy = { ...p };
          delete copy.folderId;
          return copy;
        }),
      );
    }
    if (folderId === id) setFolderId(undefined);
    if (activeFolderFilter === id) setActiveFolderFilter('all');
    onNotify(
      'success',
      target
        ? `已删除文件夹「${target.name}」，其中电感已移回未分类`
        : '已删除文件夹',
    );
  };

  const handleFactoryReset = () => {
    const next = factoryInductorPresets();
    persistFolders([]);
    setActiveFolderFilter('all');
    onChangePresets(next);
    if (next[0]) handleSelectPreset(next[0]);
    onNotify('success', '已恢复出厂电感磁件库');
  };

  // Visual tones for KPI cards
  const fitTone =
    result.fitStatus === 'ok'
      ? {
          badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
          border: 'border-emerald-500/30',
          text: '可以绕下',
          Icon: CheckCircle2,
          iconCls: 'text-emerald-500',
        }
      : result.fitStatus === 'tight'
        ? {
            badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
            border: 'border-amber-500/40',
            text: '偏紧可绕',
            Icon: AlertTriangle,
            iconCls: 'text-amber-500',
          }
        : {
            badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
            border: 'border-rose-500/40',
            text: '绕不下',
            Icon: XCircle,
            iconCls: 'text-rose-500',
          };

  const jTone =
    result.currentDensityLevel === 'low'
      ? {
          label: '自然冷裕量足',
          cls: 'text-emerald-600 dark:text-emerald-400',
          badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
        }
      : result.currentDensityLevel === 'normal'
        ? {
            label: '常规自然/微风冷',
            cls: 'text-cyan-700 dark:text-cyan-300',
            badge: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
          }
        : result.currentDensityLevel === 'high'
          ? {
              label: '建议风冷散热',
              cls: 'text-amber-600 dark:text-amber-400',
              badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
            }
          : {
              label: '偏高·需强冷/加粗',
              cls: 'text-rose-600 dark:text-rose-400',
              badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
            };

  const handleSaveToComparison = () => {
    const snap = extractMagneticsSnapshot({
      designInput,
      result,
      sourceLabel: label,
      sourceSubtitle: subtitle,
      existingCount: comparisonSnapshots.length,
    });
    onChangeComparisonSnapshots((prev) => [...prev, snap]);
    onNotify('success', `已保存到磁件对比工作区：${snap.name}`);
  };

  const handleLoadComparisonSnapshot = (snap: MagneticsComparisonSnapshot) => {
    setActivePresetId(null);
    setLabel(snap.sourceLabel ?? snap.name);
    setSubtitle(snap.sourceSubtitle ?? snap.note);
    setDesignInput({
      targetInductance_uH: snap.designInput.targetInductance_uH,
      core: { ...snap.designInput.core },
      winding: { ...snap.designInput.winding },
      bobbin: { ...snap.designInput.bobbin },
      operating: { ...snap.designInput.operating },
      rth_CPerW: snap.designInput.rth_CPerW,
    });
    onNotify('success', `已载入磁件方案参数：${snap.name}`);
  };

  return (
    <>
    <div className="mx-auto flex w-full max-w-[1920px] flex-1 flex-col gap-4 p-4 lg:flex-row">
      {/* Left Sidebar: Core / Winding / Bobbin / Operating Inputs */}
      <aside className="lab-scroll w-full shrink-0 space-y-3 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:w-[390px] lg:overflow-y-auto lg:pr-1 xl:w-[410px]">
        <div className="rounded-xl border border-indigo-500/25 bg-indigo-500/5 px-3.5 py-2.5 dark:border-indigo-500/25 dark:bg-indigo-950/25">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-300">
              <Magnet className="h-3.5 w-3.5" />
              <span>独立磁件设计工作台</span>
            </div>
            <button
              type="button"
              onClick={onBackToTopology}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-2xs font-semibold text-slate-600 transition hover:border-cyan-500/50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              <ArrowLeft className="h-3 w-3" />
              返回拓扑
            </button>
          </div>
          <p className="mt-1 text-2xs leading-relaxed text-slate-600 dark:text-slate-400">
            基于佰磁磁芯尺寸库与材料库，实时校核铜扁线/利兹线绕制适配、线圈长度、DCR/Rac、电密、气隙与损耗，保存后可在各拓扑中直接调用。
          </p>
        </div>

        <MagneticsSidebar
          input={designInput}
          result={result}
          calcDetails={calcDetails}
          expandedCalcIds={expandedCalcIds}
          onToggleCalc={toggleCalcId}
          onChange={setDesignInput}
          onNotify={onNotify}
        />
      </aside>

      {/* Right Dashboard: Action Bar, Warnings, KPIs, Detailed Breakdown, Saved Library */}
      <main className="min-w-0 flex-1 space-y-4">
        {/* Top Design Identity & Save/Sync Bar */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-card">
          <div className="space-y-3">
            {/* Row 1: Identity Inputs */}
            <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-12">
              <div
                className={`min-w-0 space-y-1.5 ${
                  folders.length > 0 ? 'md:col-span-5' : 'md:col-span-6'
                }`}
              >
                <div className="flex min-h-[20px] flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label
                      htmlFor="magnetics-design-name"
                      className="whitespace-nowrap text-2xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      磁件名称
                    </label>
                    <span
                      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-2xs font-bold leading-none ${
                        activePreset
                          ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {activePreset ? '编辑已有预设' : '新建磁件'}
                    </span>
                    {isDirty && activePreset ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-2xs font-medium text-amber-600 dark:text-amber-400">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        未保存
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoName}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-2xs font-semibold text-cyan-600 transition hover:bg-cyan-500/10 dark:text-cyan-400"
                  >
                    <Sparkles className="h-3 w-3 shrink-0" />
                    自动命名
                  </button>
                </div>
                <input
                  id="magnetics-design-name"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="留空保存时将按感量/磁芯/线规自动命名"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              <div
                className={`min-w-0 space-y-1.5 ${
                  folders.length > 0 ? 'md:col-span-4' : 'md:col-span-6'
                }`}
              >
                <div className="flex min-h-[20px] items-center">
                  <label
                    htmlFor="magnetics-design-subtitle"
                    className="whitespace-nowrap text-2xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    备注 / 应用场景
                  </label>
                </div>
                <input
                  id="magnetics-design-subtitle"
                  type="text"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="例如：48V→24V 1kW 交错半桥电感"
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                />
              </div>

              {folders.length > 0 ? (
                <div className="min-w-0 space-y-1.5 md:col-span-3">
                  <div className="flex min-h-[20px] items-center">
                    <label
                      htmlFor="magnetics-design-folder"
                      className="whitespace-nowrap text-2xs font-semibold text-slate-600 dark:text-slate-300"
                    >
                      所属文件夹
                    </label>
                  </div>
                  <select
                    id="magnetics-design-folder"
                    aria-label="选择电感所属文件夹"
                    value={validFolderId ?? ''}
                    onChange={(e) =>
                      setFolderId(e.target.value ? e.target.value : undefined)
                    }
                    className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">未分类（根目录）</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
            </div>

            {/* Row 2: Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                {topologyContext.supported ? (
                  <button
                    type="button"
                    onClick={handleImportTopologyOperating}
                    title={`导入当前「${topologyContext.topologyLabel}」电感工况：${topologyContext.summaryText}`}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5 shrink-0" />
                    导入「{topologyContext.topologyLabel}」工况
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => saveCurrentDesign(false)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold text-white transition ${
                    savedFlash
                      ? 'bg-emerald-600'
                      : 'bg-indigo-600 hover:bg-indigo-500'
                  }`}
                >
                  {savedFlash ? (
                    <>
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      已保存
                    </>
                  ) : (
                    <>
                      <Save className="h-3.5 w-3.5 shrink-0" />
                      {activePreset ? '保存修改' : '保存到磁件库'}
                    </>
                  )}
                </button>

                {activePreset ? (
                  <button
                    type="button"
                    onClick={() => saveCurrentDesign(true)}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-500/50 hover:text-indigo-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-indigo-300"
                  >
                    <CopyPlus className="h-3.5 w-3.5 shrink-0" />
                    另存为新磁件
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleSaveToComparison}
                  title="将当前磁件参数及窗口适配、磁密、损耗与温升结果保存到下方磁件对比工作区"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:border-indigo-400/40 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                >
                  <Layers className="h-3.5 w-3.5 shrink-0" />
                  <span>保存磁件到对比区</span>
                  {comparisonSnapshots.length > 0 ? (
                    <span className="rounded-full bg-indigo-600/20 px-1.5 py-px font-mono text-2xs font-bold text-indigo-800 dark:bg-indigo-400/20 dark:text-indigo-200">
                      {comparisonSnapshots.length}
                    </span>
                  ) : null}
                </button>

                {topologyContext.supported ? (
                  <button
                    type="button"
                    onClick={handleSaveAndApply}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500"
                  >
                    <Zap className="h-3.5 w-3.5 shrink-0" />
                    保存并应用到当前拓扑
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </section>

        {/* Warnings / Diagnostics */}
        {result.warnings.length > 0 ? (
          <section className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 dark:border-amber-500/30 dark:bg-amber-950/20">
            {result.warnings.map((w, idx) => (
              <div
                key={idx}
                className={`flex items-start gap-2 text-xs leading-snug ${
                  w.severity === 'error'
                    ? 'font-semibold text-rose-700 dark:text-rose-300'
                    : w.severity === 'warn'
                      ? 'font-medium text-amber-800 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {w.severity === 'error' ? (
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                ) : w.severity === 'warn' ? (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                ) : (
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
                )}
                <span>{w.text}</span>
              </div>
            ))}
          </section>
        ) : null}

        {/* Calculation Inspection Hint Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-2xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-1.5">
            <Timer className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>
              鼠标悬停任意计算项 0.2 秒，点击「展开计算过程」查看物理公式与逐步代入
            </span>
          </div>
          {expandedCalcIds.size > 0 ? (
            <button
              type="button"
              onClick={collapseAllCalcs}
              className="inline-flex items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2 py-0.5 text-2xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:text-cyan-300"
            >
              <ChevronUp className="h-3 w-3" />
              全部收起 ({expandedCalcIds.size})
            </button>
          ) : null}
        </div>

        {/* 6 Core Engineering KPI Cards */}
        <section className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
            {/* 1. Fit Check */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-fit')}
              onToggle={() => toggleCalcId('kpi-fit')}
              className={`rounded-xl border bg-white p-3.5 shadow-sm dark:bg-surface-card ${fitTone.border}`}
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>窗口能否绕下</span>
                <fitTone.Icon className={`h-4 w-4 ${fitTone.iconCls}`} />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`rounded-md px-2 py-0.5 text-sm font-bold ${fitTone.badge}`}
                >
                  {fitTone.text}
                </span>
              </div>
              <div className="mt-2 font-mono text-2xs text-slate-500 dark:text-slate-400">
                宽 {Number.isFinite(result.widthUtilPct) ? result.widthUtilPct.toFixed(0) : '∞'}% · 高{' '}
                {Number.isFinite(result.heightUtilPct) ? result.heightUtilPct.toFixed(0) : '∞'}% · Ku{' '}
                {(result.copperFillFactor_Ku * 100).toFixed(1)}%
              </div>
            </CalcRevealCard>

            {/* 2. Coil Length & Weight */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-len')}
              onToggle={() => toggleCalcId('kpi-len')}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>线圈总长度</span>
                <Ruler className="h-4 w-4 text-cyan-500" />
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                {result.totalLength_m.toFixed(3)}
                <span className="ml-1 text-xs font-medium text-slate-400">m</span>
              </div>
              <div className="mt-1.5 font-mono text-2xs text-slate-500 dark:text-slate-400">
                MLT {result.avgMlt_mm.toFixed(1)}mm · 线重{' '}
                {result.conductorWeight_g.toFixed(1)}g
              </div>
            </CalcRevealCard>

            {/* 3. Coil Resistance */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-dcr')}
              onToggle={() => toggleCalcId('kpi-dcr')}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>线圈电阻 (25°C)</span>
                <Zap className="h-4 w-4 text-amber-500" />
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                {formatResistance(result.dcr25_mOhm)}
              </div>
              <div className="mt-1.5 font-mono text-2xs text-slate-500 dark:text-slate-400">
                热态 {formatResistance(result.dcrHot_mOhm)} · R_ac/R_dc{' '}
                {result.racOverRdc.toFixed(2)}
              </div>
            </CalcRevealCard>

            {/* 4. Current Density */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-j')}
              onToggle={() => toggleCalcId('kpi-j')}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>线圈电密 J</span>
                <Gauge className="h-4 w-4 text-indigo-500" />
              </div>
              <div className={`mt-1 font-mono text-xl font-bold ${jTone.cls}`}>
                {Number.isFinite(result.currentDensity_A_per_mm2)
                  ? result.currentDensity_A_per_mm2.toFixed(2)
                  : '∞'}
                <span className="ml-1 text-xs font-medium text-slate-400">
                  A/mm²
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-1 text-2xs">
                <span className={`rounded px-1.5 py-0.5 font-semibold ${jTone.badge}`}>
                  {jTone.label}
                </span>
                <span className="font-mono text-slate-400">
                  S={result.totalConductorBareArea_mm2.toFixed(2)}mm²
                </span>
              </div>
            </CalcRevealCard>

            {/* 5. Air Gap & Saturation */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-gap')}
              onToggle={() => toggleCalcId('kpi-gap')}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>所需总气隙 l_g</span>
                <Magnet className="h-4 w-4 text-violet-500" />
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                {result.needsMoreTurnsForL
                  ? '超上限'
                  : result.requiredGap_mm.toFixed(2)}
                {!result.needsMoreTurnsForL ? (
                  <span className="ml-1 text-xs font-medium text-slate-400">
                    mm
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 font-mono text-2xs text-slate-500 dark:text-slate-400">
                B_pk {result.bpk_mT.toFixed(0)}/{result.bsat_mT.toFixed(0)}mT (
                {(result.saturationRatio * 100).toFixed(0)}%)
              </div>
            </CalcRevealCard>

            {/* 6. Total Loss & Temp Rise */}
            <CalcRevealCard
              expanded={expandedCalcIds.has('kpi-loss')}
              onToggle={() => toggleCalcId('kpi-loss')}
              className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-surface-card"
            >
              <div className="flex items-center justify-between text-2xs font-medium text-slate-500 dark:text-slate-400">
                <span>总损耗 & 估算温升</span>
                <Flame className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                {result.totalLoss_W.toFixed(2)}
                <span className="ml-1 text-xs font-medium text-slate-400">W</span>
              </div>
              <div className="mt-1.5 font-mono text-2xs text-slate-500 dark:text-slate-400">
                ΔT≈{result.tempRise_C.toFixed(1)}°C · T≈
                {result.estimatedHotSpot_C.toFixed(0)}°C
              </div>
            </CalcRevealCard>
          </div>

          <CalcPanelTray
            items={kpiTrayItems}
            expandedIds={expandedCalcIds}
            onClose={closeCalcId}
          />
        </section>

        {/* Detailed 2-Column Engineering Breakdown */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Card A: Winding Geometry, Window Fit & Layer-by-Layer MLT */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-card">
            <div className="space-y-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-cyan-500" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    绕组窗口校核与逐层长度明细
                  </h3>
                </div>
                <CalcRevealCard
                  expanded={expandedCalcIds.has('cardA-pitch')}
                  onToggle={() => toggleCalcId('cardA-pitch')}
                  className="rounded-md border border-transparent px-2 py-0.5"
                >
                  <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">
                    单匝占宽 {result.turnPitchWidth_mm.toFixed(2)}mm × 层高{' '}
                    {result.layerThickness_mm.toFixed(2)}mm
                  </span>
                </CalcRevealCard>
              </div>
              <CalcPanelTray
                items={cardAPitchTrayItems}
                expandedIds={expandedCalcIds}
                onClose={closeCalcId}
              />
            </div>

            {/* Dual Fit Progress Bars */}
            <div className="space-y-3">
              <CalcRevealBox
                detail={calcDetails.widthUtilization}
                title="幅宽方向占用"
                expanded={expandedCalcIds.has('cardA-width')}
                onToggle={() => toggleCalcId('cardA-width')}
                className="p-1.5 -mx-1.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
              >
                {(trigger) => (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          幅宽方向占用（每满层 {result.turnsPerFullLayer} 匝）
                        </span>
                        {trigger}
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          result.widthFits
                            ? 'text-slate-700 dark:text-slate-200'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {result.usedWidth_mm.toFixed(2)} /{' '}
                        {result.usableWindowWidth_mm.toFixed(2)} mm (
                        {Number.isFinite(result.widthUtilPct)
                          ? result.widthUtilPct.toFixed(1)
                          : '∞'}
                        %)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          !result.widthFits
                            ? 'bg-rose-500'
                            : result.widthUtilPct > 92
                              ? 'bg-amber-500'
                              : 'bg-cyan-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Number.isFinite(result.widthUtilPct) ? result.widthUtilPct : 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </CalcRevealBox>

              <CalcRevealBox
                detail={calcDetails.heightUtilization}
                title="径向高度占用"
                expanded={expandedCalcIds.has('cardA-height')}
                onToggle={() => toggleCalcId('cardA-height')}
                className="p-1.5 -mx-1.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
              >
                {(trigger) => (
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          径向高度占用（共 {result.layers} 层，含层间胶带）
                        </span>
                        {trigger}
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          result.heightFits
                            ? 'text-slate-700 dark:text-slate-200'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {result.usedHeight_mm.toFixed(2)} /{' '}
                        {result.usableWindowHeight_mm.toFixed(2)} mm (
                        {Number.isFinite(result.heightUtilPct)
                          ? result.heightUtilPct.toFixed(1)
                          : '∞'}
                        %)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          !result.heightFits
                            ? 'bg-rose-500'
                            : result.heightUtilPct > 90
                              ? 'bg-amber-500'
                              : 'bg-indigo-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Number.isFinite(result.heightUtilPct) ? result.heightUtilPct : 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </CalcRevealBox>
            </div>

            {/* SVG Winding Window Cross-Section Schematic */}
            <WindingWindowSvg input={designInput} result={result} />

            {/* Key Geometry Metrics Grid */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-900/70 sm:grid-cols-3">
                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-aw')}
                  onToggle={() => toggleCalcId('geo-aw')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    裸窗口面积 A_w
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {result.coreWindowArea_mm2.toFixed(1)} mm²
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-ku')}
                  onToggle={() => toggleCalcId('geo-ku')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    裸铜填充系数 K_u
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {(result.copperFillFactor_Ku * 100).toFixed(1)} %
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-cap')}
                  onToggle={() => toggleCalcId('geo-cap')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    单层最多 / 窗口最多
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {result.maxTurnsPerLayer} 匝 / {result.maxTotalTurnsFit} 匝
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-area')}
                  onToggle={() => toggleCalcId('geo-area')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    单根 / 总导体截面积
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {result.singleConductorBareArea_mm2.toFixed(2)} /{' '}
                    {result.totalConductorBareArea_mm2.toFixed(2)} mm²
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-len')}
                  onToggle={() => toggleCalcId('geo-len')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    绕组净长 / 含引线
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {result.windingLengthNoLeads_m.toFixed(3)} /{' '}
                    {result.totalLength_m.toFixed(3)} m
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('geo-wt')}
                  onToggle={() => toggleCalcId('geo-wt')}
                  className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    导体重量 / 总重
                  </div>
                  <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {result.conductorWeight_g.toFixed(1)} g /{' '}
                    {result.totalWeight_g !== null
                      ? `${result.totalWeight_g.toFixed(1)} g`
                      : '—'}
                  </div>
                </CalcRevealCard>
              </div>

              <CalcPanelTray
                items={geoTrayItems}
                expandedIds={expandedCalcIds}
                onClose={closeCalcId}
              />
            </div>

            {/* Layer-by-Layer MLT Breakdown Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-2xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-1.5 font-semibold">层号</th>
                    <th className="px-2 py-1.5 font-semibold">本层匝数</th>
                    <th className="px-2 py-1.5 font-semibold">中心偏置 (mm)</th>
                    <th className="px-2 py-1.5 font-semibold">本层 MLT (mm)</th>
                    <th className="py-1.5 pl-2 text-right font-semibold">
                      本层线长 (m)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-2xs dark:divide-slate-800/70">
                  {result.layerDetails.map((row, idx) => {
                    const rowId = `mlt-layer-${row.layerIndex}`;
                    return (
                      <CalcRevealTableRow
                        key={row.layerIndex}
                        colSpan={5}
                        title={`第 ${row.layerIndex} 层 MLT 与线长`}
                        detail={calcDetails.layerDetails[idx]}
                        expanded={expandedCalcIds.has(rowId)}
                        onToggle={() => toggleCalcId(rowId)}
                        firstCellClassName="py-1.5 font-sans font-semibold text-slate-700 dark:text-slate-200"
                        firstCellContent={`第 ${row.layerIndex} 层`}
                        restCells={
                          <>
                            <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">
                              {row.turns} Ts
                            </td>
                            <td className="px-2 py-1.5 text-slate-600 dark:text-slate-400">
                              {row.radialOffset_mm.toFixed(2)}
                            </td>
                            <td className="px-2 py-1.5 text-slate-700 dark:text-slate-300">
                              {row.mlt_mm.toFixed(1)}
                            </td>
                            <td className="py-1.5 pl-2 text-right font-semibold text-cyan-700 dark:text-cyan-300">
                              {row.length_m.toFixed(4)}
                            </td>
                          </>
                        }
                      />
                    );
                  })}
                  <CalcRevealTableRow
                    colSpan={5}
                    title="线圈总长度与平均匝长"
                    detail={calcDetails.coilLengthSummary}
                    expanded={expandedCalcIds.has('mlt-total')}
                    onToggle={() => toggleCalcId('mlt-total')}
                    rowClassName="bg-slate-50/80 font-semibold dark:bg-slate-900/60"
                    firstCellClassName="py-1.5 font-sans text-slate-700 dark:text-slate-200"
                    firstCellContent={`合计 (+引线 ${designInput.bobbin.leadLength_mm}mm)`}
                    restCells={
                      <>
                        <td className="px-2 py-1.5 text-slate-800 dark:text-slate-100">
                          {result.turns} Ts
                        </td>
                        <td className="px-2 py-1.5 text-slate-400">—</td>
                        <td className="px-2 py-1.5 text-slate-800 dark:text-slate-100">
                          均 {result.avgMlt_mm.toFixed(1)}
                        </td>
                        <td className="py-1.5 pl-2 text-right text-cyan-700 dark:text-cyan-300">
                          {result.totalLength_m.toFixed(4)} m
                        </td>
                      </>
                    }
                  />
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Column: Card B + Inductor DC Bias Curve */}
          <div className="flex flex-col gap-4">
            {/* Card B: Electromagnetic, Air Gap & Loss Breakdown */}
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-card">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Magnet className="h-4 w-4 text-violet-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  磁路气隙、饱和裕量与损耗温升
                </h3>
              </div>
              <span className="font-mono text-2xs text-slate-500 dark:text-slate-400">
                评估温度 {designInput.operating.operatingTemp_C}°C ·{' '}
                {designInput.operating.fsw_kHz} kHz
              </span>
            </div>

            {/* Flux Saturation Progress Bar */}
            <CalcRevealBox
              detail={calcDetails.fluxSaturation}
              title="磁通密度与饱和裕量"
              expanded={expandedCalcIds.has('cardB-flux')}
              onToggle={() => toggleCalcId('cardB-flux')}
              className="rounded-lg bg-slate-50 p-3 dark:bg-slate-900/70"
            >
              {(trigger) => (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        磁通密度与饱和裕量
                      </span>
                      {trigger}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-2xs">
                      <span className="text-slate-600 dark:text-slate-300">
                        B_ac = <strong>{result.bac_mT.toFixed(1)}</strong> mT
                      </span>
                      <span
                        className={
                          result.saturationRatio >= 1
                            ? 'font-bold text-rose-600 dark:text-rose-400'
                            : result.saturationRatio >= 0.8
                              ? 'font-bold text-amber-600 dark:text-amber-400'
                              : 'font-bold text-emerald-600 dark:text-emerald-400'
                        }
                      >
                        B_pk {result.bpk_mT.toFixed(1)} / B_sat{' '}
                        {result.bsat_mT.toFixed(0)} mT (
                        {(result.saturationRatio * 100).toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        result.saturationRatio >= 1
                          ? 'bg-rose-500'
                          : result.saturationRatio >= 0.8
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{
                        width: `${Math.min(100, result.saturationRatio * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </CalcRevealBox>

            {/* OCP B_max Saturation Margin Chart */}
            {(() => {
              const bsat = Math.max(1, result.bsat_mT);
              const bpk = Math.max(0, result.bpk_mT);
              const bOcp = Math.max(0, result.bMaxOcp_mT);
              const maxAxis = Math.max(bsat * 1.22, bOcp * 1.12, bpk * 1.12, 100);
              const plotX = 76;
              const plotW = 356;
              const xAt = (val: number) =>
                plotX + Math.min(1, Math.max(0, val / maxAxis)) * plotW;

              const x80 = xAt(bsat * 0.8);
              const xSat = xAt(bsat);
              const xBpk = xAt(bpk);
              const xOcp = xAt(bOcp);
              const ocpSaturated = result.ocpSaturationRatio >= 1;
              const ocpWarn = !ocpSaturated && result.ocpSaturationRatio >= 0.85;
              const ocpBarColor = ocpSaturated
                ? '#f43f5e'
                : ocpWarn
                  ? '#f59e0b'
                  : '#10b981';
              const marginPct = (1 - result.ocpSaturationRatio) * 100;

              return (
                <CalcRevealBox
                  detail={calcDetails.ocpSaturationMargin}
                  title="过流保护饱和裕量"
                  expanded={expandedCalcIds.has('cardB-ocp')}
                  onToggle={() => toggleCalcId('cardB-ocp')}
                  className="rounded-lg border border-violet-500/20 bg-slate-50 p-3 dark:border-violet-500/20 dark:bg-slate-900/70"
                >
                  {(trigger) => (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            过流保护饱和裕量展示图（I_ocp ={' '}
                            {result.effectiveIOcp_A.toFixed(1)} A）
                          </span>
                          {trigger}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-2xs">
                          <span
                            className={
                              ocpSaturated
                                ? 'font-bold text-rose-600 dark:text-rose-400'
                                : ocpWarn
                                  ? 'font-bold text-amber-600 dark:text-amber-400'
                                  : 'font-bold text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            B_max = {bOcp.toFixed(1)} / {bsat.toFixed(0)} mT (
                            {(result.ocpSaturationRatio * 100).toFixed(1)}%)
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-2xs font-bold ${
                              ocpSaturated
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : ocpWarn
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {ocpSaturated
                              ? `超饱和 +${Math.abs(result.ocpMargin_mT).toFixed(1)}mT`
                              : `裕量 +${result.ocpMargin_mT.toFixed(1)}mT (${marginPct.toFixed(1)}%)`}
                          </span>
                        </div>
                      </div>

                      <svg
                        viewBox="0 0 460 112"
                        className="w-full overflow-visible"
                        role="img"
                        aria-label="过流保护电流 B_max 饱和裕量展示图"
                      >
                        {/* Shaded operating zones: Safe (<80%), Warning (80-100%), Saturation (>100%) */}
                        <rect
                          x={plotX}
                          y={18}
                          width={Math.max(0, x80 - plotX)}
                          height={64}
                          rx={4}
                          fill="rgba(16, 185, 129, 0.08)"
                        />
                        <rect
                          x={x80}
                          y={18}
                          width={Math.max(0, xSat - x80)}
                          height={64}
                          fill="rgba(245, 158, 11, 0.10)"
                        />
                        <rect
                          x={xSat}
                          y={18}
                          width={Math.max(0, plotX + plotW - xSat)}
                          height={64}
                          rx={4}
                          fill="rgba(244, 63, 94, 0.10)"
                        />

                        {/* 80% B_sat reference line */}
                        <line
                          x1={x80}
                          y1={14}
                          x2={x80}
                          y2={86}
                          stroke="#f59e0b"
                          strokeWidth={1.2}
                          strokeDasharray="3 3"
                        />
                        <text
                          x={x80}
                          y={11}
                          textAnchor="middle"
                          fontSize={9}
                          fill="#d97706"
                          fontFamily="monospace"
                        >
                          80% ({(bsat * 0.8).toFixed(0)})
                        </text>

                        {/* 100% B_sat reference line */}
                        <line
                          x1={xSat}
                          y1={14}
                          x2={xSat}
                          y2={86}
                          stroke="#f43f5e"
                          strokeWidth={1.5}
                          strokeDasharray="4 2"
                        />
                        <text
                          x={xSat}
                          y={11}
                          textAnchor="middle"
                          fontSize={9.5}
                          fontWeight="700"
                          fill="#e11d48"
                          fontFamily="monospace"
                        >
                          B_sat {bsat.toFixed(0)}mT
                        </text>

                        {/* Row 1: Normal Peak B_pk */}
                        <text
                          x={plotX - 6}
                          y={37}
                          textAnchor="end"
                          fontSize={10}
                          className="fill-slate-600 dark:fill-slate-300"
                        >
                          正常 B_pk
                        </text>
                        <rect
                          x={plotX}
                          y={27}
                          width={Math.max(2, xBpk - plotX)}
                          height={14}
                          rx={3}
                          fill="#06b6d4"
                          opacity={0.85}
                        />
                        <text
                          x={Math.min(plotX + plotW - 2, xBpk + 5)}
                          y={37}
                          fontSize={9.5}
                          fontWeight="600"
                          fontFamily="monospace"
                          className="fill-slate-700 dark:fill-slate-200"
                        >
                          {bpk.toFixed(1)}mT
                        </text>

                        {/* Row 2: OCP B_max */}
                        <text
                          x={plotX - 6}
                          y={67}
                          textAnchor="end"
                          fontSize={10}
                          fontWeight="700"
                          className="fill-slate-700 dark:fill-slate-200"
                        >
                          过流 B_max
                        </text>
                        <rect
                          x={plotX}
                          y={55}
                          width={Math.max(2, Math.min(xOcp, xSat) - plotX)}
                          height={18}
                          rx={3}
                          fill={ocpBarColor}
                        />

                        {/* Remaining Margin Band OR Overflow Band */}
                        {!ocpSaturated ? (
                          <>
                            <rect
                              x={xOcp}
                              y={57}
                              width={Math.max(0, xSat - xOcp)}
                              height={14}
                              rx={2}
                              fill="rgba(16, 185, 129, 0.22)"
                              stroke="#10b981"
                              strokeWidth={1}
                              strokeDasharray="2 2"
                            />
                            {xSat - xOcp > 46 ? (
                              <text
                                x={(xOcp + xSat) / 2}
                                y={67}
                                textAnchor="middle"
                                fontSize={9}
                                fontWeight="700"
                                fill="#059669"
                                fontFamily="monospace"
                              >
                                +{result.ocpMargin_mT.toFixed(0)}mT
                              </text>
                            ) : null}
                          </>
                        ) : (
                          <rect
                            x={xSat}
                            y={55}
                            width={Math.max(3, xOcp - xSat)}
                            height={18}
                            rx={3}
                            fill="#e11d48"
                            stroke="#be123c"
                            strokeWidth={1}
                          />
                        )}

                        {xOcp - plotX > 52 ? (
                          <text
                            x={Math.min(xOcp, xSat) - 5}
                            y={67}
                            textAnchor="end"
                            fontSize={9.5}
                            fontWeight="700"
                            fontFamily="monospace"
                            fill="#ffffff"
                          >
                            {bOcp.toFixed(1)}mT
                          </text>
                        ) : (
                          <text
                            x={Math.min(plotX + plotW - 2, xOcp + 5)}
                            y={67}
                            fontSize={9.5}
                            fontWeight="700"
                            fontFamily="monospace"
                            fill={ocpBarColor}
                          >
                            {bOcp.toFixed(1)}mT
                          </text>
                        )}

                        {/* Bottom Axis */}
                        <line
                          x1={plotX}
                          y1={86}
                          x2={plotX + plotW}
                          y2={86}
                          stroke="currentColor"
                          className="text-slate-300 dark:text-slate-700"
                          strokeWidth={1}
                        />
                        <text
                          x={plotX}
                          y={99}
                          textAnchor="start"
                          fontSize={9}
                          fontFamily="monospace"
                          className="fill-slate-400"
                        >
                          0 mT
                        </text>
                        <text
                          x={xSat}
                          y={99}
                          textAnchor="middle"
                          fontSize={9}
                          fontFamily="monospace"
                          className="fill-rose-500"
                        >
                          {bsat.toFixed(0)} mT
                        </text>
                        <text
                          x={plotX + plotW}
                          y={99}
                          textAnchor="end"
                          fontSize={9}
                          fontFamily="monospace"
                          className="fill-slate-400"
                        >
                          {maxAxis.toFixed(0)} mT
                        </text>
                      </svg>

                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-2xs text-slate-500 dark:text-slate-400">
                        <span>
                          正常裕量：{(bsat - bpk).toFixed(1)} mT
                        </span>
                        <span>
                          过流裕量：
                          <strong
                            className={
                              ocpSaturated
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }
                          >
                            {result.ocpMargin_mT >= 0 ? '+' : ''}
                            {result.ocpMargin_mT.toFixed(1)} mT
                          </strong>
                        </span>
                        <span>
                          过流倍数 I_ocp/I_pk ={' '}
                          {result.effectiveIPeak_A > 0
                            ? (result.effectiveIOcp_A / result.effectiveIPeak_A).toFixed(2)
                            : '—'}
                          ×
                        </span>
                      </div>
                    </div>
                  )}
                </CalcRevealBox>
              );
            })()}

            {/* Air Gap & Magnetic Reluctance Table */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                <CalcRevealCard
                  expanded={expandedCalcIds.has('gap-ungapped')}
                  onToggle={() => toggleCalcId('gap-ungapped')}
                  className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    未开气隙最大电感
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                    {result.ungappedL_uH >= 1000
                      ? `${(result.ungappedL_uH / 1000).toFixed(2)} mH`
                      : `${result.ungappedL_uH.toFixed(1)} µH`}
                  </div>
                  <div className="font-mono text-2xs text-slate-400">
                    AL₀ = {result.ungappedAl_nH.toFixed(0)} nH/N²
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('gap-lg')}
                  onToggle={() => toggleCalcId('gap-lg')}
                  className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    理想气隙 → 修正气隙 l_g
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-violet-700 dark:text-violet-300">
                    {result.idealGap_mm.toFixed(2)} →{' '}
                    {result.requiredGap_mm.toFixed(2)} mm
                  </div>
                  <div className="font-mono text-2xs text-slate-400">
                    边缘系数 F_f = {result.fringingFactor.toFixed(3)}
                  </div>
                </CalcRevealCard>

                <CalcRevealCard
                  expanded={expandedCalcIds.has('gap-al')}
                  onToggle={() => toggleCalcId('gap-al')}
                  className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800"
                >
                  <div className="text-2xs text-slate-500 dark:text-slate-400">
                    开隙后 AL / 有效 μ_e
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-slate-800 dark:text-slate-100">
                    {result.gappedAl_nH.toFixed(1)} nH/N²
                  </div>
                  <div className="font-mono text-2xs text-slate-400">
                    μ_e ≈ {result.effectiveMu.toFixed(1)}
                  </div>
                </CalcRevealCard>
              </div>

              <CalcPanelTray
                items={gapTrayItems}
                expandedIds={expandedCalcIds}
                onClose={closeCalcId}
              />
            </div>

            {/* Resistance, Loss & Thermal Breakdown */}
            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                交流效应、损耗分布与温升估算
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-50 p-2 text-xs dark:bg-slate-900/70 sm:grid-cols-3">
                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-delta')}
                    onToggle={() => toggleCalcId('loss-delta')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      趋肤深度 δ ({designInput.operating.fsw_kHz}kHz)
                    </div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {result.skinDepth_mm.toFixed(3)} mm
                    </div>
                  </CalcRevealCard>

                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-fr')}
                    onToggle={() => toggleCalcId('loss-fr')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      高频系数 R_ac / R_dc
                    </div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {result.racOverRdc.toFixed(3)}
                    </div>
                  </CalcRevealCard>

                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-dcr')}
                    onToggle={() => toggleCalcId('loss-dcr')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      DCR₂₅ / 热态 DCR
                    </div>
                    <div className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {formatResistance(result.dcr25_mOhm)} /{' '}
                      {formatResistance(result.dcrHot_mOhm)}
                    </div>
                  </CalcRevealCard>

                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-pdc')}
                    onToggle={() => toggleCalcId('loss-pdc')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      直流铜损 P_cu,dc
                    </div>
                    <div className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      {result.copperDc_W.toFixed(2)} W
                    </div>
                  </CalcRevealCard>

                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-pac')}
                    onToggle={() => toggleCalcId('loss-pac')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      交流铜损 P_cu,ac
                    </div>
                    <div className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                      {result.copperAc_W.toFixed(2)} W
                    </div>
                  </CalcRevealCard>

                  <CalcRevealCard
                    expanded={expandedCalcIds.has('loss-pcore')}
                    onToggle={() => toggleCalcId('loss-pcore')}
                    className="rounded-md border border-transparent px-2 py-1.5 hover:bg-white/80 dark:hover:bg-slate-800/60"
                  >
                    <div className="text-2xs text-slate-500 dark:text-slate-400">
                      磁芯铁损 P_core
                    </div>
                    <div className="font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                      {result.coreLoss_W.toFixed(2)} W
                    </div>
                  </CalcRevealCard>
                </div>

                <CalcPanelTray
                  items={lossTrayItems}
                  expandedIds={expandedCalcIds}
                  onClose={closeCalcId}
                />
              </div>

              {/* Loss Share Bar */}
              {result.totalLoss_W > 0 ? (
                <CalcRevealBox
                  detail={calcDetails.totalLossAndTempRise}
                  title="损耗占比与热点温升估算"
                  expanded={expandedCalcIds.has('cardB-hotspot')}
                  onToggle={() => toggleCalcId('cardB-hotspot')}
                  className="-mx-1.5 p-1.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                >
                  {(trigger) => (
                    <div className="space-y-1">
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="bg-amber-500"
                          style={{
                            width: `${(result.copperDc_W / result.totalLoss_W) * 100}%`,
                          }}
                          title={`DC铜损 ${result.copperDc_W.toFixed(2)}W`}
                        />
                        <div
                          className="bg-orange-400"
                          style={{
                            width: `${(result.copperAc_W / result.totalLoss_W) * 100}%`,
                          }}
                          title={`AC铜损 ${result.copperAc_W.toFixed(2)}W`}
                        />
                        <div
                          className="bg-cyan-500"
                          style={{
                            width: `${(result.coreLoss_W / result.totalLoss_W) * 100}%`,
                          }}
                          title={`磁芯铁损 ${result.coreLoss_W.toFixed(2)}W`}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-2xs text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-3">
                          <span className="flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-amber-500" />
                            DC铜损{' '}
                            {((result.copperDc_W / result.totalLoss_W) * 100).toFixed(0)}
                            %
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-orange-400" />
                            AC铜损{' '}
                            {((result.copperAc_W / result.totalLoss_W) * 100).toFixed(0)}
                            %
                          </span>
                          <span className="flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-cyan-500" />
                            铁损{' '}
                            {((result.coreLoss_W / result.totalLoss_W) * 100).toFixed(0)}
                            %
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            估算热点：{designInput.operating.tAmb_C}°C +{' '}
                            {result.tempRise_C.toFixed(1)}°C ={' '}
                            <strong className="text-slate-800 dark:text-slate-100">
                              {result.estimatedHotSpot_C.toFixed(1)}°C
                            </strong>
                          </span>
                          {trigger}
                        </div>
                      </div>
                    </div>
                  )}
                </CalcRevealBox>
              ) : null}
            </div>
            </div>

            {/* Bottom of Right Side: Inductor DC Bias Curve */}
            <DcBiasCurveCard
              input={designInput}
              result={result}
              isDark={isDark}
            />
          </div>
        </section>

        {/* Saved Magnetics Library Management */}
        <MagneticsLibraryCard
          presets={presets}
          folders={folders}
          activePresetId={activePresetId}
          activeFolderFilter={activeFolderFilter}
          canApplyToTopology={topologyContext.supported}
          topologyLabel={topologyContext.topologyLabel}
          onChangeFolderFilter={setActiveFolderFilter}
          onSelectPreset={handleSelectPreset}
          onNewDesign={handleNewDesign}
          onRenamePreset={handleRenamePreset}
          onDeletePreset={handleDeletePreset}
          onMovePresetToFolder={handleMovePresetToFolder}
          onCreateFolder={handleCreateFolder}
          onUpdateFolder={handleUpdateFolder}
          onRenameFolder={handleRenameFolder}
          onDeleteFolder={handleDeleteFolder}
          onFactoryReset={handleFactoryReset}
          onApplyPresetToTopology={onApplyPresetToTopology}
        />
      </main>
    </div>

    <ComparisonDrawer
      kind="magnetics"
      title="磁件对比工作区"
      accentTone="indigo"
      snapshots={comparisonSnapshots}
      totalCount={comparisonSnapshots.length}
      exportPrefix="magnetics-comparison"
      isDark={isDark}
      onSaveCurrent={handleSaveToComparison}
      saveCurrentLabel="保存当前磁件"
      onRename={(id, nextName) =>
        onChangeComparisonSnapshots((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, name: nextName } : item,
          ),
        )
      }
      onUpdateNote={(id, nextNote) =>
        onChangeComparisonSnapshots((prev) =>
          prev.map((item) =>
            item.id === id ? { ...item, note: nextNote } : item,
          ),
        )
      }
      onDelete={(id) =>
        onChangeComparisonSnapshots((prev) =>
          prev.filter((item) => item.id !== id),
        )
      }
      onClearPool={() => {
        onChangeComparisonSnapshots([]);
        onNotify('success', '已清空磁件对比工作区');
      }}
      onLoadSnapshot={handleLoadComparisonSnapshot}
      onNotify={onNotify}
    />
    </>
  );
}
