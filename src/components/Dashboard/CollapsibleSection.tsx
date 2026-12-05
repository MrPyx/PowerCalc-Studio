import {
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useSectionNav } from './SectionNavContext';

interface CollapsibleSectionProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  navLabel?: string;
  children: ReactNode;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join(' ');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function buildShortNavLabel(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '区块';
  // Trim trailing descriptor after middot / parenthesis / colon to keep pills compact
  const cut = cleaned.split(/[·(（—:：]/)[0].trim() || cleaned;
  return cut.length > 14 ? `${cut.slice(0, 13)}…` : cut;
}

export function CollapsibleSection({
  title,
  subtitle,
  actions,
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  navLabel,
  children,
}: CollapsibleSectionProps) {
  const sectionNav = useSectionNav();
  const reactId = useId();
  const sectionRef = useRef<HTMLElement>(null);

  const fullTitle = extractText(title).replace(/\s+/g, ' ').trim();
  const label = navLabel ?? buildShortNavLabel(fullTitle);
  const storageKey = navLabel ?? buildShortNavLabel(fullTitle);
  const isControlled = openProp !== undefined;

  const [innerOpen, setInnerOpen] = useState<boolean>(() => {
    if (!isControlled && sectionNav && storageKey) {
      const persisted = sectionNav.readPersistedOpen(storageKey);
      if (persisted !== undefined) return persisted;
    }
    return defaultOpen;
  });

  const open = isControlled ? openProp : innerOpen;

  const registerSection = sectionNav?.registerSection;
  const unregisterSection = sectionNav?.unregisterSection;
  const writePersistedOpen = sectionNav?.writePersistedOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInnerOpen(next);
        if (writePersistedOpen && storageKey) {
          writePersistedOpen(storageKey, next);
        }
      }
      onOpenChange?.(next);
    },
    [isControlled, writePersistedOpen, storageKey, onOpenChange],
  );

  const toggle = () => setOpen(!open);

  useEffect(() => {
    if (!registerSection) return;
    registerSection({
      id: reactId,
      label,
      fullTitle: fullTitle || label,
      element: sectionRef.current,
      open,
      isControlled,
      setOpen,
    });
  }, [registerSection, reactId, label, fullTitle, open, isControlled, setOpen]);

  useEffect(() => {
    if (!unregisterSection) return;
    return () => unregisterSection(reactId);
  }, [unregisterSection, reactId]);

  return (
    <section
      ref={sectionRef}
      data-section-id={reactId}
      style={{ scrollMarginTop: 'calc(var(--header-height, 64px) + 60px)' }}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-surface-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              {title}
            </h3>
            {open && subtitle ? (
              <p className="mt-0.5 flex items-center gap-1 text-2xs text-slate-500 dark:text-slate-400">
                {subtitle}
              </p>
            ) : null}
          </div>
          {open ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
          )}
        </button>
        {open && actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {open ? <div className="mt-2">{children}</div> : null}
    </section>
  );
}
