import { Camera, Check, Save } from 'lucide-react';
import type { ScenarioPreset } from '../../presets/devicePresets';
import { parseSecondaryWindings } from '../../topologies/flyback/engine';
import type { InputFieldSchema, TopologyPlugin } from '../../types/topology';
import { CompactNumericInput } from '../Sidebar/CompactNumericInput';
import type { ScenarioDraft } from './scenarioPresetDraft';

interface ScenarioPresetEditorProps {
  mode: 'edit' | 'new';
  draft: ScenarioDraft;
  plugin: TopologyPlugin | undefined;
  selectedPreset: ScenarioPreset | null;
  isDirty: boolean;
  savedFlash: boolean;
  onChangeLabel: (label: string) => void;
  onChangeDescription: (description: string) => void;
  onChangeParam: (key: string, value: number | string) => void;
  onCaptureComponents: () => void;
  onCaptureTopologyParams?: () => void;
  onApply: (scenarioId: string) => void;
  onDiscard: () => void;
  onSave: () => void;
}

function defaultStepForField(field: InputFieldSchema): number {
  if (field.type === 'phase-count') return field.step ?? 1;
  if (field.step !== undefined && field.step >= 0.5) return field.step;
  if (field.max !== undefined && field.min !== undefined) {
    const span = field.max - field.min;
    if (span >= 5000) return 50;
    if (span >= 200) return 1;
    if (span >= 20) return 0.5;
  }
  return field.step ?? 1;
}

export function ScenarioPresetEditor({
  mode,
  draft,
  plugin,
  selectedPreset,
  isDirty,
  savedFlash,
  onChangeLabel,
  onChangeDescription,
  onChangeParam,
  onCaptureComponents,
  onCaptureTopologyParams,
  onApply,
  onDiscard,
  onSave,
}: ScenarioPresetEditorProps) {
  const nameMissing = !draft.label.trim();
  const snapshot = draft.components;

  const choiceFields = (plugin?.inputSchema ?? []).filter(
    (f) => f.type === 'segmented' || f.type === 'select',
  );
  const numericFields = (plugin?.inputSchema ?? []).filter(
    (f) => f.type === 'number' || f.type === 'phase-count',
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="lab-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                mode === 'new'
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {mode === 'new' ? '新建预设' : '编辑预设'}
            </span>
            {plugin ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {plugin.shortName}
              </span>
            ) : null}
          </div>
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
            onChange={(e) => onChangeLabel(e.target.value)}
            placeholder="例如：48V→24V 1kW 两相 Buck"
            className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:ring-1 dark:bg-slate-900 dark:text-slate-100 ${
              nameMissing
                ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/30 dark:border-rose-500/70'
                : 'border-slate-200 focus:border-amber-500 focus:ring-amber-500/30 dark:border-slate-700'
            }`}
          />
          {nameMissing ? (
            <span className="block text-[10px] text-rose-500">名称不能为空</span>
          ) : null}
        </label>

        <label className="block space-y-1">
          <span className="block text-[11px] text-slate-500 dark:text-slate-400">
            描述（应用场景 / 设计要点）
          </span>
          <input
            type="text"
            value={draft.description}
            onChange={(e) => onChangeDescription(e.target.value)}
            placeholder="例如：D=0.50 交错甜蜜点，理论 100% 纹波抵消基准场景"
            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500/30 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          />
        </label>

        {choiceFields.map((field) => {
          const currentValue =
            draft.topologyParams[field.key] ?? plugin?.defaultParams[field.key];
          if (field.type === 'segmented' && field.options) {
            return (
              <div key={field.key} className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {field.label}
                </span>
                <div
                  className="grid gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, field.options.length)}, minmax(0, 1fr))`,
                  }}
                >
                  {field.options.map((opt) => {
                    const active = currentValue === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => onChangeParam(field.key, opt.value)}
                        className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? 'bg-white text-amber-700 shadow-sm dark:bg-amber-500/20 dark:text-amber-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          }

          return (
            <label key={field.key} className="block space-y-1">
              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                {field.label}
              </span>
              <select
                value={String(currentValue ?? '')}
                onChange={(e) => {
                  const matched = field.options?.find(
                    (o) => String(o.value) === e.target.value,
                  );
                  onChangeParam(
                    field.key,
                    matched ? matched.value : e.target.value,
                  );
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                {(field.options ?? []).map((opt) => (
                  <option key={String(opt.value)} value={String(opt.value)}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          );
        })}

        {numericFields.length > 0 ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {numericFields.map((field) => {
              const rawVal =
                draft.topologyParams[field.key] ??
                plugin?.defaultParams[field.key] ??
                0;
              const numVal = typeof rawVal === 'number' ? rawVal : Number(rawVal);
              return (
                <CompactNumericInput
                  key={field.key}
                  label={field.label}
                  unit={field.unit ?? (field.type === 'phase-count' ? '相' : '')}
                  step={defaultStepForField(field)}
                  min={field.type === 'phase-count' ? 1 : field.min}
                  value={Number.isFinite(numVal) ? numVal : 0}
                  onChange={(v) =>
                    onChangeParam(
                      field.key,
                      field.type === 'phase-count'
                        ? Math.max(1, Math.round(v))
                        : v,
                    )
                  }
                />
              );
            })}
          </div>
        ) : null}

        {plugin?.usesSharedDevicePanel !== false ? (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700/80 dark:bg-slate-900/60">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                器件与散热配置快照
              </span>
              <button
                type="button"
                onClick={onCaptureComponents}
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
        ) : (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700/80 dark:bg-slate-900/60">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                专属拓扑器件与绕组快照
              </span>
              {onCaptureTopologyParams ? (
                <button
                  type="button"
                  onClick={onCaptureTopologyParams}
                  title="用当前页面侧边栏的全部电路与器件参数覆盖该预设快照"
                  className="flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-amber-500/60 hover:text-amber-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-amber-400/60 dark:hover:text-amber-300"
                >
                  <Camera className="h-3 w-3" />
                  以当前电路参数更新快照
                </button>
              ) : null}
            </div>
            {draft.topologyId === 'flyback-converter' ? (
              <div className="space-y-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <div>
                  开关阵列: {draft.topologyParams.nSeries ?? 1} 串 ×{' '}
                  {draft.topologyParams.nParallel ?? 1} 并 · 耐压{' '}
                  {draft.topologyParams.vdsRated_V ?? '--'}V · RCD 钳位{' '}
                  {draft.topologyParams.vClamp_V ?? '--'}V
                </div>
                <div className="space-y-0.5 pt-0.5">
                  {parseSecondaryWindings(draft.topologyParams).map((w) => (
                    <div key={w.id} className="flex items-center justify-between gap-2">
                      <span className="truncate font-sans text-slate-700 dark:text-slate-200">
                        {w.isMainFeedback ? '★ ' : '• '}
                        {w.name}
                        {w.isMainFeedback ? ' [主反馈]' : ''}
                      </span>
                      <span className="shrink-0">
                        {w.vOut_V}V / {w.iOut_A}A · n={w.turnsRatio_n} ·{' '}
                        {w.rectMode === 'sr' ? 'SR' : 'Diode'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                已包含当前拓扑全部电气与器件参数（共{' '}
                {Object.keys(draft.topologyParams).length} 项配置）
              </div>
            )}
          </div>
        )}
      </div>

      {/* Form footer */}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-white/95 px-4 py-3 backdrop-blur dark:border-slate-800 dark:bg-[#0c1424]/95">
        <div className="flex items-center gap-2">
          {mode === 'edit' && selectedPreset ? (
            <button
              type="button"
              disabled={isDirty}
              onClick={() => onApply(selectedPreset.id)}
              title={isDirty ? '请先保存修改后再应用' : '应用到当前设计工况'}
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
              onClick={onDiscard}
              className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              放弃修改
            </button>
          ) : null}
          <button
            type="button"
            disabled={nameMissing || (mode === 'edit' && !isDirty)}
            onClick={onSave}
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
  );
}
