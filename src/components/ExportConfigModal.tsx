import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Database,
  Download,
  Layers,
  X,
} from 'lucide-react';
import type { ScenarioPreset } from '../presets/devicePresets';
import { loadInductorPresetLibrary } from '../presets/inductorPresetLibrary';
import { loadMosfetPresetLibrary } from '../presets/presetLibrary';
import type { TopologyPlugin } from '../types/topology';
import type { ConfigSnapshotScope } from '../utils/configIO';
import { loadAllSliderRanges } from '../utils/sliderRanges';

interface ExportConfigModalProps {
  topologies: TopologyPlugin[];
  activeTopologyId: string;
  scenarios: ScenarioPreset[];
  onExport: (scope: ConfigSnapshotScope, selectedTopologyIds: string[]) => void;
  onClose: () => void;
}

export function ExportConfigModal({
  topologies,
  activeTopologyId,
  scenarios,
  onExport,
  onClose,
}: ExportConfigModalProps) {
  const [scope, setScope] = useState<ConfigSnapshotScope>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([activeTopologyId]);

  const mosfetCount = useMemo(() => loadMosfetPresetLibrary().length, []);
  const inductorCount = useMemo(() => loadInductorPresetLibrary().length, []);
  const allSliderRanges = useMemo(() => loadAllSliderRanges(), []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const effectiveTopologyIds = useMemo(
    () =>
      scope === 'all' ? topologies.map((t) => t.id) : selectedIds,
    [scope, topologies, selectedIds],
  );

  const summary = useMemo(() => {
    const idSet = new Set(effectiveTopologyIds);
    const scenarioCount = scenarios.filter((s) =>
      idSet.has(s.topologyId),
    ).length;
    const includesSharedDevice =
      scope === 'all' ||
      effectiveTopologyIds.some((id) => {
        const plugin = topologies.find((t) => t.id === id);
        return plugin ? plugin.usesSharedDevicePanel !== false : false;
      });
    let sliderRangeCount = 0;
    for (const id of effectiveTopologyIds) {
      sliderRangeCount += Object.keys(allSliderRanges[id] ?? {}).length;
    }
    return {
      topologyCount: effectiveTopologyIds.length,
      scenarioCount,
      mosfetCount,
      inductorCount: includesSharedDevice ? inductorCount : 0,
      includesSharedDevice,
      sliderRangeCount,
    };
  }, [
    effectiveTopologyIds,
    scenarios,
    scope,
    topologies,
    mosfetCount,
    inductorCount,
    allSliderRanges,
  ]);

  const toggleTopology = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const canExport = scope === 'all' || selectedIds.length > 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-config-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-[#0e1726]"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="export-config-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-100"
              >
                导出配置 JSON
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                在另一台电脑导入此文件，即可 100% 复刻实时参数、磁件、MOS 与预设库
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭导出弹窗"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Scope Cards */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                scope === 'all'
                  ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500/40 dark:border-cyan-400 dark:bg-cyan-500/10'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Database className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
                  导出全部配置
                </span>
                {scope === 'all' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500 text-white">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                完整镜像所有拓扑插件、全部工况/MOS/磁件预设库及当前实时工作区。
              </p>
            </button>

            <button
              type="button"
              onClick={() => setScope('selected')}
              className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                scope === 'selected'
                  ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500/40 dark:border-cyan-400 dark:bg-cyan-500/10'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                  <Layers className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                  选择拓扑插件
                </span>
                {scope === 'selected' ? (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500 text-white">
                    <Check className="h-2.5 w-2.5" />
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                勾选导出指定拓扑插件的配置与预设；导入时保留目标机其它拓扑。
              </p>
            </button>
          </div>

          {/* Topology Plugin Multi-Select */}
          {scope === 'selected' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  勾选要导出的拓扑插件 ({selectedIds.length}/{topologies.length})
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedIds([activeTopologyId])}
                    className="font-medium text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    仅当前拓扑
                  </button>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(topologies.map((t) => t.id))}
                    className="font-medium text-cyan-600 hover:underline dark:text-cyan-400"
                  >
                    全选
                  </button>
                </div>
              </div>

              <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
                {topologies.map((topo) => {
                  const checked = selectedIds.includes(topo.id);
                  const scCount = scenarios.filter(
                    (s) => s.topologyId === topo.id,
                  ).length;
                  const isCurrent = topo.id === activeTopologyId;
                  const hasShared = topo.usesSharedDevicePanel !== false;
                  return (
                    <label
                      key={topo.id}
                      className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5 transition ${
                        checked
                          ? 'border-cyan-500/50 bg-cyan-500/5 dark:border-cyan-400/40 dark:bg-cyan-500/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTopology(topo.id)}
                          className="h-3.5 w-3.5 accent-cyan-500"
                        />
                        <div>
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                            <span>{topo.name}</span>
                            {isCurrent ? (
                              <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                                当前
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                            工况预设 {scCount} 条 ·{' '}
                            {hasShared
                              ? '含共享 MOSFET / 电感磁芯绕组库'
                              : '含专属磁件 / MOSFET 实时参数'}
                          </div>
                        </div>
                      </div>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {topo.topologyType}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Export Content Summary */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              本次导出将包含：
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                拓扑插件 {summary.topologyCount} 个（含实时参数）
              </span>
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                典型工况 {summary.scenarioCount} 条
              </span>
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                MOSFET 预设 {summary.mosfetCount} 个
              </span>
              {summary.includesSharedDevice ? (
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  电感磁件预设 {summary.inductorCount} 个
                </span>
              ) : null}
              <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                自定义滑块范围 {summary.sliderRangeCount} 项
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={!canExport}
            onClick={() => {
              onExport(scope, effectiveTopologyIds);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            导出 JSON 文件
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
