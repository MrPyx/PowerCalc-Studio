import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { InductorPreset } from '../../presets/inductorPresets';

interface MagneticsLibraryCardProps {
  presets: InductorPreset[];
  activePresetId: string | null;
  canApplyToTopology: boolean;
  topologyLabel: string;
  onSelectPreset: (preset: InductorPreset) => void;
  onNewDesign: () => void;
  onRenamePreset: (id: string, nextLabel: string) => void;
  onDeletePreset: (id: string) => void;
  onFactoryReset: () => void;
  onApplyPresetToTopology: (preset: InductorPreset) => void;
}

function formatInductance(uH: number | undefined): string {
  if (!uH || uH <= 0) return '—';
  if (uH >= 1000) return `${(uH / 1000).toFixed(2)} mH`;
  return `${uH.toFixed(uH >= 100 ? 0 : uH >= 10 ? 1 : 2)} µH`;
}

function formatCoreName(p: InductorPreset): string {
  const cid = p.params.core?.catalogId;
  if (cid) return cid.split('/').slice(1).join('/');
  if (p.params.core) return `自定义(Ae ${p.params.core.ae_mm2})`;
  return '手动铁损';
}

function formatWindingShort(p: InductorPreset): string {
  const w = p.params.winding;
  if (!w) return `手动 DCR ${p.params.dcr25_mOhm.toFixed(2)}mΩ`;
  const par = w.parallel > 1 ? `×${w.parallel}并` : '';
  if (w.type === 'flat') {
    const ori = w.flatOrientation === 'edgewise' ? '立绕' : '平绕';
    return `扁线 ${w.flatWidth_mm}×${w.flatThickness_mm}mm ${ori}${par}`;
  }
  return `利兹 Ø${w.litzStrandDiameter_mm}×${w.litzStrandCount}${par}`;
}

export function MagneticsLibraryCard({
  presets,
  activePresetId,
  canApplyToTopology,
  topologyLabel,
  onSelectPreset,
  onNewDesign,
  onRenamePreset,
  onDeletePreset,
  onFactoryReset,
  onApplyPresetToTopology,
}: MagneticsLibraryCardProps) {
  const [search, setSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return presets;
    return presets.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        (p.params.core?.catalogId ?? '').toLowerCase().includes(q) ||
        (p.params.core?.materialId ?? '').toLowerCase().includes(q),
    );
  }, [presets, search]);

  const commitRename = () => {
    const next = renameText.trim();
    if (renamingId && next) {
      onRenamePreset(renamingId, next);
    }
    setRenamingId(null);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#0e1726]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            已保存电感磁件库
          </h3>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {presets.length} 颗
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索名称 / 磁芯 / 材料…"
            aria-label="搜索已保存电感"
            className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onNewDesign}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            新建电感
          </button>
          {confirmReset ? (
            <div className="flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px]">
              <span className="font-semibold text-amber-700 dark:text-amber-300">
                恢复出厂库？
              </span>
              <button
                type="button"
                onClick={() => {
                  onFactoryReset();
                  setConfirmReset(false);
                }}
                className="rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white hover:bg-amber-500"
              >
                确认
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:border-amber-500/50 hover:text-amber-600 dark:border-slate-700 dark:text-slate-300 dark:hover:text-amber-400"
            >
              <RotateCcw className="h-3 w-3" />
              恢复出厂
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
          {presets.length === 0
            ? '磁件库为空，请在左侧输入参数后点击上方「保存到磁件库」'
            : '没有匹配搜索条件的电感预设'}
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">名称 / 备注</th>
                <th className="px-2 py-2 font-semibold">电感量 L</th>
                <th className="px-2 py-2 font-semibold">磁芯 / 材料</th>
                <th className="px-2 py-2 font-semibold">线圈规格</th>
                <th className="px-2 py-2 font-semibold">匝 / 层</th>
                <th className="px-2 py-2 font-semibold">DCR₂₅</th>
                <th className="px-2 py-2 font-semibold">气隙</th>
                <th className="py-2 pl-2 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {filtered.map((p) => {
                const isActive = activePresetId === p.id;
                const turns = p.params.core?.turns ?? p.params.steinmetz.turns;
                const layers = p.params.winding?.layers ?? 1;
                return (
                  <tr
                    key={p.id}
                    onClick={() => onSelectPreset(p)}
                    className={`cursor-pointer transition ${
                      isActive
                        ? 'bg-indigo-500/10 dark:bg-indigo-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <td className="py-2.5 pr-3">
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
                          aria-label="重命名电感"
                          className="w-full rounded border border-indigo-500 bg-white px-2 py-0.5 text-xs font-semibold text-slate-900 outline-none dark:bg-slate-900 dark:text-slate-100"
                        />
                      ) : (
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                            <span>{p.label}</span>
                            {isActive ? (
                              <span className="rounded bg-indigo-500/20 px-1.5 py-px text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                                编辑中
                              </span>
                            ) : null}
                          </div>
                          {p.subtitle ? (
                            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              {p.subtitle}
                            </div>
                          ) : null}
                        </div>
                      )}
                    </td>
                    <td className="px-2 py-2.5 font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                      {formatInductance(p.params.inductance_uH)}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {formatCoreName(p)}
                      {p.params.core?.materialId ? (
                        <span className="ml-1 text-slate-400">
                          · {p.params.core.materialId}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2.5 text-[11px] text-slate-700 dark:text-slate-300">
                      {formatWindingShort(p)}
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {turns}T / {layers}L
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                      {p.params.dcr25_mOhm.toFixed(2)} mΩ
                    </td>
                    <td className="px-2 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {p.params.airGap_mm !== undefined
                        ? `${p.params.airGap_mm.toFixed(2)} mm`
                        : '—'}
                    </td>
                    <td
                      className="py-2.5 pl-2 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmDeleteId === p.id ? (
                        <div className="inline-flex items-center gap-1 rounded bg-rose-500/10 px-1.5 py-0.5">
                          <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                            删除？
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onDeletePreset(p.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                          >
                            是
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded px-1.5 py-0.5 text-[10px] text-slate-500"
                          >
                            否
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          {canApplyToTopology ? (
                            <button
                              type="button"
                              onClick={() => onApplyPresetToTopology(p)}
                              title={`将该电感应用到「${topologyLabel}」`}
                              className="inline-flex items-center gap-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              应用到拓扑
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-label={`重命名 ${p.label}`}
                            onClick={() => {
                              setRenamingId(p.id);
                              setRenameText(p.label);
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`删除 ${p.label}`}
                            onClick={() => setConfirmDeleteId(p.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
