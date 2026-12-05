import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Cpu,
  Download,
  Layers,
  Magnet,
  Moon,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import type { ScenarioPreset } from '../presets/devicePresets';
import type { ComponentConfig } from '../types/components';
import type { TopologyPlugin } from '../types/topology';
import type { ConfigSnapshotScope } from '../utils/configIO';
import { ExportConfigModal } from './ExportConfigModal';
import { ScenarioPresetModal } from './ScenarioPresetModal';

export type AppViewMode = 'topology' | 'magnetics';

interface HeaderBarProps {
  activeView: AppViewMode;
  onChangeView: (view: AppViewMode) => void;
  inductorPresetCount: number;
  topologies: TopologyPlugin[];
  activeTopologyId: string;
  onSelectTopology: (id: string) => void;
  scenarios: ScenarioPreset[];
  activeScenarioId: string;
  onApplyScenario: (scenarioId: string) => void;
  onScenarioLibraryChange: (next: ScenarioPreset[]) => void;
  seedScenarioParams: Record<string, number | string>;
  seedComponents: ComponentConfig;
  activeTopologyComparisonCount?: number;
  onSaveComparisonSnapshot?: () => void;
  onReset: () => void;
  onExportConfig: (
    scope: ConfigSnapshotScope,
    selectedTopologyIds: string[],
  ) => void;
  onImportConfigFile: (file: File) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function HeaderBar({
  activeView,
  onChangeView,
  inductorPresetCount,
  topologies,
  activeTopologyId,
  onSelectTopology,
  scenarios,
  activeScenarioId,
  onApplyScenario,
  onScenarioLibraryChange,
  seedScenarioParams,
  seedComponents,
  activeTopologyComparisonCount = 0,
  onSaveComparisonSnapshot,
  onReset,
  onExportConfig,
  onImportConfigFile,
  isDark,
  onToggleTheme,
}: HeaderBarProps) {
  const headerRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scenarioManagerOpen, setScenarioManagerOpen] = useState(false);
  const [scenarioModalMode, setScenarioModalMode] = useState<'edit' | 'new'>('edit');
  const [exportModalOpen, setExportModalOpen] = useState(false);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof document === 'undefined') return;
    const syncHeight = () => {
      document.documentElement.style.setProperty(
        '--header-height',
        `${Math.ceil(el.getBoundingClientRect().height)}px`,
      );
    };
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <header
      ref={headerRef}
      className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800/90 dark:bg-surface-header/95"
    >
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Brand + Top-level Mode Switcher */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 shadow-sm dark:text-cyan-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-base">
                  PowerCalc Studio
                </h1>
                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-2xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                  v1.0 LAB
                </span>
              </div>
              <p className="hidden text-2xs text-slate-500 dark:text-slate-400 sm:block">
                电力电子功率拓扑参数与电-热耦合损耗交互计算平台
              </p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="主工作区切换"
            className="flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 dark:border-slate-700/80 dark:bg-slate-900"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'topology'}
              onClick={() => onChangeView('topology')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                activeView === 'topology'
                  ? 'bg-white text-cyan-700 shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>拓扑仿真</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'magnetics'}
              onClick={() => onChangeView('magnetics')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                activeView === 'magnetics'
                  ? 'bg-white text-indigo-700 shadow-sm dark:bg-indigo-500/25 dark:text-indigo-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Magnet className="h-3.5 w-3.5" />
              <span>磁件设计</span>
              <span className="rounded-full bg-indigo-500/15 px-1.5 py-px font-mono text-2xs font-bold text-indigo-700 dark:text-indigo-300">
                {inductorPresetCount}
              </span>
            </button>
          </div>
        </div>

        {/* Selectors & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {activeView === 'topology' ? (
            <>
              {/* Topology Plugin Dropdown Selector */}
              <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700/80 dark:bg-slate-900/90">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  拓扑插件:
                </span>
                <select
                  aria-label="选择拓扑插件"
                  value={activeTopologyId}
                  onChange={(e) => onSelectTopology(e.target.value)}
                  className="bg-transparent font-semibold text-slate-800 outline-none dark:text-slate-100"
                >
                  {topologies.map((t) => (
                    <option
                      key={t.id}
                      value={t.id}
                      className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                    >
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>

              {/* Unified Scenario Quick Preset (shared across all topologies) */}
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700/80 dark:bg-slate-900/90">
                <Sparkles className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                <span className="hidden font-medium text-slate-500 dark:text-slate-400 md:inline">
                  典型工况:
                </span>
                <select
                  aria-label="典型工况预设"
                  value={activeScenarioId}
                  onChange={(e) => {
                    if (e.target.value) onApplyScenario(e.target.value);
                  }}
                  className="bg-transparent font-medium text-slate-800 outline-none dark:text-slate-100"
                >
                  <option
                    value=""
                    className="bg-white text-slate-500 dark:bg-slate-900 dark:text-slate-400"
                  >
                    自定义工况
                  </option>
                  {scenarios
                    .filter((sc) => sc.topologyId === activeTopologyId)
                    .map((sc) => (
                      <option
                        key={sc.id}
                        value={sc.id}
                        className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                      >
                        {sc.label}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setScenarioModalMode('new');
                    setScenarioManagerOpen(true);
                  }}
                  aria-label="保存当前工况到典型预设"
                  title="将当前全部电路参数保存为新的典型工况预设"
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-2xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-300"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  <span className="hidden xl:inline">存为预设</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScenarioModalMode('edit');
                    setScenarioManagerOpen(true);
                  }}
                  aria-label="管理典型工况预设"
                  title="管理典型工况预设库"
                  className="rounded-md border border-slate-200 p-1 text-slate-500 transition hover:border-amber-500/60 hover:text-amber-600 dark:border-slate-700 dark:text-slate-400 dark:hover:border-amber-400/60 dark:hover:text-amber-300"
                >
                  <Settings2 className="h-3 w-3" />
                </button>
              </div>

              <div className="mx-0.5 hidden h-5 w-px bg-slate-200 dark:bg-slate-800 sm:block" />

              {onSaveComparisonSnapshot ? (
                <button
                  type="button"
                  onClick={onSaveComparisonSnapshot}
                  title="将当前工况参数及损耗、效率、纹波等仿真结果保存到下方对比工作区"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-700 transition hover:bg-cyan-500/20 dark:border-cyan-400/40 dark:bg-cyan-500/15 dark:text-cyan-300 dark:hover:bg-cyan-500/25"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>保存工况</span>
                  {activeTopologyComparisonCount > 0 ? (
                    <span className="rounded-full bg-cyan-600/20 px-1.5 py-px font-mono text-2xs font-bold text-cyan-800 dark:bg-cyan-400/20 dark:text-cyan-200">
                      {activeTopologyComparisonCount}
                    </span>
                  ) : null}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onReset}
                title="重置当前拓扑与器件参数为默认值"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">重置</span>
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            title="导出全部配置或选择指定拓扑插件的完整配置 JSON（含实时参数、磁件、MOS 与预设库）"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-500/40 dark:hover:text-cyan-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">导出 JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="导入本地配置 JSON（自动识别全量备份、单拓扑配置及旧版文件）"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-500/40 dark:hover:text-cyan-300"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">导入 JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportConfigFile(file);
              }
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            title={isDark ? '切换到浅色仪表盘主题' : '切换到深色实验室主题'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-cyan-300"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {exportModalOpen ? (
        <ExportConfigModal
          topologies={topologies}
          activeTopologyId={activeTopologyId}
          scenarios={scenarios}
          onExport={onExportConfig}
          onClose={() => setExportModalOpen(false)}
        />
      ) : null}

      {scenarioManagerOpen ? (
        <ScenarioPresetModal
          presets={scenarios}
          activeTopologyId={activeTopologyId}
          currentScenarioId={activeScenarioId}
          initialMode={scenarioModalMode}
          seedParams={seedScenarioParams}
          seedComponents={seedComponents}
          onChange={onScenarioLibraryChange}
          onApply={(id) => {
            onApplyScenario(id);
            setScenarioManagerOpen(false);
          }}
          onClose={() => setScenarioManagerOpen(false)}
        />
      ) : null}
    </header>
  );
}
