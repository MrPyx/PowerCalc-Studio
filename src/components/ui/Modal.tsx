import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

let openModalCount = 0;
let previousBodyOverflow = '';

interface ModalProps {
  onClose: () => void;
  ariaLabel: string;
  /** Tailwind classes for the dialog panel (width, height, border, layout). */
  panelClassName?: string;
  /** Allow closing when clicking the backdrop (default true). */
  closeOnBackdrop?: boolean;
  /** Allow Modal to close directly on Escape (default true). Set false when the modal manages multi-level Escape (e.g. inline rename). */
  closeOnEscape?: boolean;
  children: ReactNode;
}

/**
 * Unified accessible modal shell:
 * - Portals into document.body with backdrop blur
 * - Handles Escape key, backdrop click, body scroll lock (ref-counted)
 * - Focuses the dialog on open and restores focus to the trigger on close
 */
export function Modal({
  onClose,
  ariaLabel,
  panelClassName = 'flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/80 dark:bg-surface-card',
  closeOnBackdrop = true,
  closeOnEscape = true,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closeOnEscapeRef = useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;

    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    // Move focus inside the dialog if focus isn't already within it
    if (panelRef.current && !panelRef.current.contains(document.activeElement)) {
      panelRef.current.focus({ preventScroll: true });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeOnEscapeRef.current) {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, []);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm dark:bg-black/60 sm:p-4"
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onCloseRef.current();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
