import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronUp, Sigma } from 'lucide-react';
import type { CalcDetail } from '../Dashboard/lossCalcDetails';

export const CALC_HOVER_DELAY_MS = 200;

export function useHoverCalcArm(expanded: boolean) {
  const [hovering, setHovering] = useState(false);
  const [armed, setArmed] = useState(false);
  const timer = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (expanded) {
      clearTimer();
      setArmed(false);
    }
  }, [expanded, clearTimer]);

  const handleEnter = useCallback(() => {
    setHovering(true);
    if (!expanded && timer.current === null) {
      timer.current = window.setTimeout(() => {
        timer.current = null;
        setArmed(true);
      }, CALC_HOVER_DELAY_MS);
    }
  }, [expanded]);

  const handleLeave = useCallback(() => {
    setHovering(false);
    clearTimer();
    setArmed(false);
  }, [clearTimer]);

  const resetArm = useCallback(() => {
    clearTimer();
    setArmed(false);
  }, [clearTimer]);

  return { hovering, armed, handleEnter, handleLeave, resetArm };
}

export function MagneticsCalcPanel({
  detail,
  title,
  onClose,
  className = '',
}: {
  detail: CalcDetail;
  title?: string;
  onClose?: () => void;
  className?: string;
}) {
  return (
    <div
      className={`lab-rise rounded-lg border border-cyan-500/25 bg-slate-50/95 p-3 text-left dark:border-cyan-500/20 dark:bg-[#0a1220] ${className}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold tracking-wider text-cyan-700 dark:text-cyan-300">
          <Sigma className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {title ? `${title} · 计算方法与计算过程` : '计算方法与计算过程'}
          </span>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200"
          >
            <ChevronUp className="h-3 w-3" />
            收起
          </button>
        ) : null}
      </div>
      <div className="break-words rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-800 dark:border-slate-700/70 dark:bg-slate-900 dark:text-cyan-200">
        {detail.formula}
      </div>
      <ol className="mt-2.5 space-y-2">
        {detail.steps.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 font-mono text-[9px] font-bold text-cyan-700 dark:text-cyan-300">
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {s.label}
              </div>
              <div className="break-words font-mono text-[11px] leading-relaxed tabular-nums text-slate-800 dark:text-slate-200">
                {s.expr}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {detail.note ? (
        <p className="mt-2.5 border-t border-slate-200/80 pt-2 text-[10px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
          {detail.note}
        </p>
      ) : null}
    </div>
  );
}

export function CalcRevealButton({
  armed,
  expanded,
  onToggle,
  floating = false,
}: {
  armed: boolean;
  expanded: boolean;
  onToggle: () => void;
  floating?: boolean;
}) {
  if (armed && !expanded) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={`lab-rise inline-flex items-center gap-1 rounded-md border border-cyan-500/50 px-1.5 py-0.5 text-[10px] font-bold leading-none text-cyan-700 transition hover:bg-cyan-500/25 dark:border-cyan-400/50 dark:text-cyan-300 ${
          floating
            ? 'bg-white/95 shadow-sm backdrop-blur-sm dark:bg-[#0e1726]/95'
            : 'bg-cyan-500/10'
        }`}
      >
        <Sigma className="h-3 w-3 shrink-0" />
        展开计算过程
      </button>
    );
  }
  if (expanded) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700/60 dark:hover:text-slate-200 ${
          floating
            ? 'border border-cyan-500/30 bg-white/95 shadow-sm backdrop-blur-sm dark:bg-[#0e1726]/95'
            : ''
        }`}
      >
        <ChevronUp className="h-3 w-3 shrink-0" />
        收起
      </button>
    );
  }
  return null;
}

export function HoverArmProgressBar({
  hovering,
  armed,
  expanded,
  insetClass = 'left-2 right-2',
}: {
  hovering: boolean;
  armed: boolean;
  expanded: boolean;
  insetClass?: string;
}) {
  if (!hovering || armed || expanded) return null;
  return (
    <span
      className={`pointer-events-none absolute bottom-0 ${insetClass} h-[2px] overflow-hidden rounded-full bg-cyan-500/15`}
    >
      <span className="lab-hover-fill block h-full rounded-full bg-cyan-500/80 dark:bg-cyan-400/80" />
    </span>
  );
}

interface CalcRevealBoxProps {
  detail: CalcDetail;
  title?: string;
  expanded?: boolean;
  onToggle?: () => void;
  className?: string;
  panelClassName?: string;
  floatingTrigger?: boolean;
  children: React.ReactNode | ((trigger: React.ReactNode) => React.ReactNode);
}

/**
 * Full-width inspectable calculation block (progress bars, charts, sidebar summary strips).
 * Hovers for 0.2s to arm an「展开计算过程」pill and expands an inline CalcPanel directly below.
 */
export function CalcRevealBox({
  detail,
  title,
  expanded: controlledExpanded,
  onToggle: controlledToggle,
  className = '',
  panelClassName = 'mt-2',
  floatingTrigger = false,
  children,
}: CalcRevealBoxProps) {
  const [localExpanded, setLocalExpanded] = useState(false);
  const isControlled = controlledExpanded !== undefined;
  const expanded = isControlled ? controlledExpanded : localExpanded;

  const { hovering, armed, handleEnter, handleLeave, resetArm } =
    useHoverCalcArm(expanded);

  const toggle = () => {
    resetArm();
    if (controlledToggle) {
      controlledToggle();
    } else {
      setLocalExpanded((prev) => !prev);
    }
  };

  const trigger = (
    <CalcRevealButton
      armed={armed}
      expanded={expanded}
      onToggle={toggle}
      floating={floatingTrigger}
    />
  );

  return (
    <div
      className={`relative rounded-lg transition ${
        expanded
          ? 'ring-1 ring-cyan-500/35 bg-cyan-500/[0.03] dark:bg-cyan-500/[0.06]'
          : ''
      } ${className}`}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {typeof children === 'function' ? (
        children(trigger)
      ) : (
        <>
          {children}
          {armed || expanded ? (
            <div className="absolute right-1.5 top-1.5 z-10">{trigger}</div>
          ) : null}
        </>
      )}
      <HoverArmProgressBar
        hovering={hovering}
        armed={armed}
        expanded={expanded}
      />
      {expanded ? (
        <MagneticsCalcPanel
          detail={detail}
          title={title}
          onClose={toggle}
          className={panelClassName}
        />
      ) : null}
    </div>
  );
}

interface CalcRevealCardProps {
  expanded: boolean;
  onToggle: () => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Inspectable card/tile inside a multi-column grid (KPI cards, metric grids).
 * Shows the 0.2s hover progress bar & floating top-right「展开计算过程」pill without layout jitter.
 * The corresponding full-width CalcPanel is rendered in a sibling CalcPanelTray below the grid.
 */
export function CalcRevealCard({
  expanded,
  onToggle,
  className = '',
  children,
}: CalcRevealCardProps) {
  const { hovering, armed, handleEnter, handleLeave, resetArm } =
    useHoverCalcArm(expanded);

  const toggle = () => {
    resetArm();
    onToggle();
  };

  return (
    <div
      className={`relative transition ${
        expanded
          ? 'ring-1 ring-cyan-500/45 bg-cyan-500/[0.04] dark:bg-cyan-500/[0.08]'
          : 'hover:border-cyan-500/35'
      } ${className}`}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      {children}
      {armed || expanded ? (
        <div className="absolute right-1.5 top-1.5 z-10">
          <CalcRevealButton
            armed={armed}
            expanded={expanded}
            onToggle={toggle}
            floating
          />
        </div>
      ) : null}
      <HoverArmProgressBar
        hovering={hovering}
        armed={armed}
        expanded={expanded}
      />
    </div>
  );
}

export interface CalcTrayItem {
  id: string;
  title: string;
  detail: CalcDetail;
}

export function CalcPanelTray({
  items,
  expandedIds,
  onClose,
  className = '',
}: {
  items: CalcTrayItem[];
  expandedIds: ReadonlySet<string>;
  onClose: (id: string) => void;
  className?: string;
}) {
  const openItems = items.filter((item) => expandedIds.has(item.id));
  if (openItems.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {openItems.map((item) => (
        <MagneticsCalcPanel
          key={item.id}
          title={item.title}
          detail={item.detail}
          onClose={() => onClose(item.id)}
        />
      ))}
    </div>
  );
}

interface CalcRevealTableRowProps {
  colSpan: number;
  title: string;
  detail: CalcDetail;
  expanded: boolean;
  onToggle: () => void;
  rowClassName?: string;
  firstCellClassName?: string;
  firstCellContent: React.ReactNode;
  restCells: React.ReactNode;
}

/**
 * Inspectable table row (used for the Layer-by-Layer MLT breakdown table).
 * Hovering for 0.2s reveals an inline「展开计算过程」button in the first cell;
 * clicking inserts a full-width CalcPanel row directly underneath.
 */
export function CalcRevealTableRow({
  colSpan,
  title,
  detail,
  expanded,
  onToggle,
  rowClassName = '',
  firstCellClassName = '',
  firstCellContent,
  restCells,
}: CalcRevealTableRowProps) {
  const { hovering, armed, handleEnter, handleLeave, resetArm } =
    useHoverCalcArm(expanded);

  const toggle = () => {
    resetArm();
    onToggle();
  };

  return (
    <>
      <tr
        className={`transition ${
          expanded
            ? 'bg-cyan-500/[0.06] dark:bg-cyan-500/10'
            : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
        } ${rowClassName}`}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
      >
        <td className={`relative ${firstCellClassName}`}>
          <div className="flex flex-wrap items-center gap-1.5">
            <span>{firstCellContent}</span>
            <CalcRevealButton
              armed={armed}
              expanded={expanded}
              onToggle={toggle}
            />
          </div>
          <HoverArmProgressBar
            hovering={hovering}
            armed={armed}
            expanded={expanded}
            insetClass="left-0 right-1"
          />
        </td>
        {restCells}
      </tr>
      {expanded ? (
        <tr>
          <td colSpan={colSpan} className="pb-2 pt-1">
            <MagneticsCalcPanel
              title={title}
              detail={detail}
              onClose={toggle}
            />
          </td>
        </tr>
      ) : null}
    </>
  );
}
