import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ChevronsDownUp, ChevronsUpDown, Compass } from 'lucide-react';

const STORAGE_KEY = 'powercalc-section-open-v1';

interface RegisteredSection {
  id: string;
  label: string;
  fullTitle: string;
  element: HTMLElement | null;
  open: boolean;
  isControlled: boolean;
  setOpen: (open: boolean) => void;
}

interface SectionNavContextValue {
  scopeKey: string;
  registerSection: (entry: RegisteredSection) => void;
  unregisterSection: (id: string) => void;
  readPersistedOpen: (sectionKey: string) => boolean | undefined;
  writePersistedOpen: (sectionKey: string, open: boolean) => void;
  sections: RegisteredSection[];
  activeId: string | null;
  jumpToSection: (id: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
}

const SectionNavContext = createContext<SectionNavContextValue | null>(null);

function loadPersistedMap(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersistedMap(map: Record<string, boolean>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function sortByDomOrder(items: RegisteredSection[]): RegisteredSection[] {
  return [...items].sort((a, b) => {
    if (!a.element || !b.element || a.element === b.element) return 0;
    const pos = a.element.compareDocumentPosition(b.element);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
}

interface SectionNavProviderProps {
  scopeKey: string;
  children: ReactNode;
}

export function SectionNavProvider({
  scopeKey,
  children,
}: SectionNavProviderProps) {
  const mapRef = useRef<Map<string, RegisteredSection>>(new Map());
  const persistedRef = useRef<Record<string, boolean> | null>(null);
  const [sections, setSections] = useState<RegisteredSection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const getPersisted = useCallback(() => {
    if (!persistedRef.current) {
      persistedRef.current = loadPersistedMap();
    }
    return persistedRef.current;
  }, []);

  const readPersistedOpen = useCallback(
    (sectionKey: string): boolean | undefined => {
      const val = getPersisted()[`${scopeKey}::${sectionKey}`];
      return typeof val === 'boolean' ? val : undefined;
    },
    [scopeKey, getPersisted],
  );

  const writePersistedOpen = useCallback(
    (sectionKey: string, open: boolean) => {
      const store = getPersisted();
      store[`${scopeKey}::${sectionKey}`] = open;
      savePersistedMap(store);
    },
    [scopeKey, getPersisted],
  );

  const syncList = useCallback(() => {
    setSections(sortByDomOrder(Array.from(mapRef.current.values())));
  }, []);

  const registerSection = useCallback(
    (entry: RegisteredSection) => {
      const prev = mapRef.current.get(entry.id);
      mapRef.current.set(entry.id, entry);
      if (
        !prev ||
        prev.label !== entry.label ||
        prev.fullTitle !== entry.fullTitle ||
        prev.open !== entry.open ||
        prev.element !== entry.element ||
        prev.isControlled !== entry.isControlled
      ) {
        syncList();
      }
    },
    [syncList],
  );

  const unregisterSection = useCallback(
    (id: string) => {
      if (mapRef.current.delete(id)) {
        syncList();
      }
    },
    [syncList],
  );

  const jumpToSection = useCallback((id: string) => {
    const entry = mapRef.current.get(id);
    if (!entry) return;
    if (!entry.open) {
      entry.setOpen(true);
    }
    setActiveId(id);
    window.requestAnimationFrame(() => {
      entry.element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const expandAll = useCallback(() => {
    for (const entry of mapRef.current.values()) {
      // Skip controlled sections (e.g. EfficiencyOptimizer) so bulk expand
      // doesn't unexpectedly kick off heavy background worker sweeps.
      if (!entry.isControlled && !entry.open) {
        entry.setOpen(true);
      }
    }
  }, []);

  const collapseAll = useCallback(() => {
    for (const entry of mapRef.current.values()) {
      if (!entry.isControlled && entry.open) {
        entry.setOpen(false);
      }
    }
  }, []);

  useEffect(() => {
    const elements = sections
      .map((s) => ({ id: s.id, el: s.element }))
      .filter((x): x is { id: string; el: HTMLElement } => Boolean(x.el));
    if (elements.length === 0) {
      setActiveId(null);
      return;
    }

    const visibleMap = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-section-id');
          if (!id) continue;
          if (entry.isIntersecting) {
            visibleMap.set(id, entry.boundingClientRect.top);
          } else {
            visibleMap.delete(id);
          }
        }
        if (visibleMap.size > 0) {
          let bestId: string | null = null;
          let bestTop = Infinity;
          for (const [id, top] of visibleMap.entries()) {
            const score = Math.abs(top - 120);
            if (score < bestTop) {
              bestTop = score;
              bestId = id;
            }
          }
          if (bestId) setActiveId(bestId);
        }
      },
      { rootMargin: '-110px 0px -55% 0px', threshold: [0, 0.1] },
    );

    for (const { el } of elements) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [sections]);

  const value = useMemo<SectionNavContextValue>(
    () => ({
      scopeKey,
      registerSection,
      unregisterSection,
      readPersistedOpen,
      writePersistedOpen,
      sections,
      activeId,
      jumpToSection,
      expandAll,
      collapseAll,
    }),
    [
      scopeKey,
      registerSection,
      unregisterSection,
      readPersistedOpen,
      writePersistedOpen,
      sections,
      activeId,
      jumpToSection,
      expandAll,
      collapseAll,
    ],
  );

  return (
    <SectionNavContext.Provider value={value}>
      {children}
    </SectionNavContext.Provider>
  );
}

export function useSectionNav() {
  return useContext(SectionNavContext);
}

export function ResultSectionNav() {
  const ctx = useSectionNav();
  if (!ctx || ctx.sections.length < 2) return null;

  const uncontrolled = ctx.sections.filter((s) => !s.isControlled);
  const hasCollapsed = uncontrolled.some((s) => !s.open);
  const hasExpanded = uncontrolled.some((s) => s.open);

  return (
    <nav
      aria-label="结果区块快速导航"
      style={{ top: 'calc(var(--header-height, 64px) + 8px)' }}
      className="sticky z-20 flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/90 px-2.5 py-1.5 shadow-sm backdrop-blur dark:border-slate-800/90 dark:bg-surface-card/90"
    >
      <span className="hidden shrink-0 items-center gap-1 text-2xs font-semibold text-slate-500 dark:text-slate-400 sm:inline-flex">
        <Compass className="h-3.5 w-3.5 text-cyan-500" />
        导航
      </span>

      <div className="lab-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
        {ctx.sections.map((section) => {
          const isActive = ctx.activeId === section.id;
          return (
            <button
              key={section.id}
              type="button"
              title={section.fullTitle}
              onClick={() => ctx.jumpToSection(section.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-2xs font-medium transition ${
                isActive
                  ? 'bg-cyan-500/15 font-semibold text-cyan-700 dark:bg-cyan-500/20 dark:text-cyan-300'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  section.open
                    ? isActive
                      ? 'bg-cyan-500'
                      : 'bg-emerald-500/70'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              />
              <span>{section.label}</span>
            </button>
          );
        })}
      </div>

      {uncontrolled.length > 0 ? (
        <div className="flex shrink-0 items-center gap-1 border-l border-slate-200 pl-2 dark:border-slate-800">
          <button
            type="button"
            onClick={ctx.expandAll}
            disabled={!hasCollapsed}
            title="展开全部结果区块"
            aria-label="展开全部结果区块"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-medium text-slate-500 transition enabled:hover:bg-slate-100 enabled:hover:text-slate-800 disabled:opacity-35 dark:text-slate-400 dark:enabled:hover:bg-slate-800 dark:enabled:hover:text-slate-200"
          >
            <ChevronsUpDown className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">全展</span>
          </button>
          <button
            type="button"
            onClick={ctx.collapseAll}
            disabled={!hasExpanded}
            title="折叠全部结果区块"
            aria-label="折叠全部结果区块"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-2xs font-medium text-slate-500 transition enabled:hover:bg-slate-100 enabled:hover:text-slate-800 disabled:opacity-35 dark:text-slate-400 dark:enabled:hover:bg-slate-800 dark:enabled:hover:text-slate-200"
          >
            <ChevronsDownUp className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">全收</span>
          </button>
        </div>
      ) : null}
    </nav>
  );
}
