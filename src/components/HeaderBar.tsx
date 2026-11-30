import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronDown,
  Cpu,
  Database,
  Download,
  Moon,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import type { ScenarioPreset } from '../presets/devicePresets';
import { PLANNED_TOPOLOGIES } from '../topologies/registry';
import type { ComponentConfig } from '../types/components';
import type { TopologyPlugin } from '../types/topology';
import { ScenarioPresetModal } from './ScenarioPresetModal';

interface HeaderBarProps {
  topologies: TopologyPlugin[];
  activeTopologyId: string;
  onSelectTopology: (id: string) => void;
  scenarios: ScenarioPreset[];
  activeScenarioId: string;
  onApplyScenario: (scenarioId: string) => void;
  onScenarioLibraryChange: (next: ScenarioPreset[]) => void;
  seedScenarioParams: Record<string, number | string>;
  seedComponents: ComponentConfig;
  onReset: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onExportPresetBundle: () => void;
  onImportPresetBundleFile: (file: File) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function HeaderBar({
  topologies,
  activeTopologyId,
  onSelectTopology,
  scenarios,
  activeScenarioId,
  onApplyScenario,
  onScenarioLibraryChange,
  seedScenarioParams,
  seedComponents,
  onReset,
  onExportJson,
  onImportJsonFile,
  onExportPresetBundle,
  onImportPresetBundleFile,
  isDark,
  onToggleTheme,
}: HeaderBarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bundleInputRef = useRef<HTMLInputElement>(null);
  const bundleMenuRef = useRef<HTMLDivElement>(null);
  const [scenarioManagerOpen, setScenarioManagerOpen] = useState(false);
  const [scenarioModalMode, setScenarioModalMode] = useState<'edit' | 'new'>('edit');
  const [bundleMenuOpen, setBundleMenuOpen] = useState(false);

  useEffect(() => {
    if (!bundleMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        bundleMenuRef.current &&
        !bundleMenuRef.current.contains(e.target as Node)
      ) {
        setBundleMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBundleMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [bundleMenuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800/90 dark:bg-[#0b1220]/95">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-600 shadow-sm dark:text-cyan-400">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 sm:text-base">
                PowerCalc Studio
              </h1>
              <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                v1.0 LAB
              </span>
            </div>
            <p className="hidden text-[11px] text-slate-500 dark:text-slate-400 sm:block">
              电力电子功率拓扑参数与电-热耦合损耗交互计算平台
            </p>
          </div>
        </div>

        {/* Selectors & Actions */}
        <div className="flex flex-wrap items-center gap-2">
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
              {PLANNED_TOPOLOGIES.map((stub) => (
                <option
                  key={stub.id}
                  value={stub.id}
                  disabled
                  className="bg-white text-slate-400 dark:bg-slate-900 dark:text-slate-500"
                >
                  {stub.name} ({stub.statusText})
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
              className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:border-amber-400/40 dark:text-amber-300"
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

          <button
            type="button"
            onClick={onReset}
            title="重置当前拓扑与器件参数为默认值"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">重置</span>
          </button>

          <button
            type="button"
            onClick={onExportJson}
            title="导出当前完整设计方案 JSON"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-cyan-500/40 hover:text-cyan-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-cyan-500/40 dark:hover:text-cyan-300"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">导出 JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="导入本地 JSON 设计方案"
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
                onImportJsonFile(file);
              }
              e.target.value = '';
            }}
          />

          {/* Full Preset Library Backup & Restore Menu */}
          <div ref={bundleMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setBundleMenuOpen((open) => !open)}
              aria-expanded={bundleMenuOpen}
              aria-haspopup="menu"
              title="导入或导出全部自定义预设库（典型工况、MOSFET、电感、滑块范围）"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-amber-500/50 hover:text-amber-600 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-amber-400/50 dark:hover:text-amber-300"
            >
              <Database className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
              <span className="hidden sm:inline">预设库备份</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            {bundleMenuOpen ? (
              <div
                role="menu"
                className="absolute right-0 z-40 mt-1.5 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700/90 dark:bg-[#0e1726]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBundleMenuOpen(false);
                    onExportPresetBundle();
                  }}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/80"
                >
                  <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500 dark:text-amber-400" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      导出全部预设库
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      典型工况 · MOSFET · 电感 · 滑块范围
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setBundleMenuOpen(false);
                    bundleInputRef.current?.click();
                  }}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800/80"
                >
                  <Upload className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      导入全部预设库
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      从备份 JSON 恢复全部自定义预设库
                    </div>
                  </div>
                </button>
              </div>
            ) : null}
            <input
              ref={bundleInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportPresetBundleFile(file);
                }
                e.target.value = '';
              }}
            />
          </div>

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
