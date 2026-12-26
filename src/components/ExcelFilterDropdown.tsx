import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X, type LucideIcon } from 'lucide-react';
import { filterDraft, selectionState, toggleOptions } from '../utils/filterSelection';

interface ExcelFilterProps {
  title: string;
  subject: string;
  icon: LucideIcon;
  options: string[];
  selected: string[];
  counts: Record<string, number>;
  results: (options: string[], query: string) => string[];
  selection: (options: string[], draft: ReadonlySet<string>) => string[] | null;
  onChange: (values: string[]) => void;
  label?: (key: string) => string;
  renderIcon?: (key: string) => React.ReactNode;
  badge?: (key: string) => string | undefined;
  clearButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

export function ExcelFilterDropdown(props: ExcelFilterProps) {
  const { title, icon: Icon } = props;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        ref={triggerRef} type="button" onClick={() => setOpen(true)}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
        title={title}
        className="theme-filter-trigger flex min-h-[44px] sm:min-h-[38px] w-48 max-w-full items-center gap-2 px-3 rounded-xl cursor-pointer text-xs font-semibold text-[var(--ink)]"
      >
        <Icon className="size-4 shrink-0 text-[var(--accent-text)]" />
        <span className="flex-1 truncate text-left">{title}</span>
        <ChevronDown className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && createPortal(
        <FilterDialog {...props} id={id} triggerRef={triggerRef} onDismiss={() => setOpen(false)} />,
        document.body
      )}
    </>
  );
}

type DialogProps = ExcelFilterProps & {
  id: string;
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  onDismiss: () => void;
};

// Each open mounts a fresh draft. Neither search nor toggles mutate the applied values.
function FilterDialog({
  id, triggerRef, clearButtonRef, options, selected, subject, counts, results, selection,
  label, renderIcon, badge, onChange, onDismiss,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [draftSelected, setDraftSelected] = useState(() => filterDraft(options, selected));
  const visible = useMemo(() => results(options, query), [options, query, results]);
  const checkState = selectionState(draftSelected, visible);
  const toggle = (keys: string[]) => setDraftSelected(prev => toggleOptions(prev, keys));
  const next = useMemo(() => selection(options, draftSelected), [options, draftSelected, selection]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current!;
    const panel = panelRef.current!;
    const trigger = triggerRef.current!;
    const viewport = window.visualViewport;
    const desktop = window.matchMedia('(min-width: 640px)');
    const position = () => {
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? window.innerHeight;
      const x = viewport?.offsetLeft ?? 0;
      const y = viewport?.offsetTop ?? 0;
      const compact = height < 250;
      panel.toggleAttribute('data-compact', compact);
      const margin = compact ? 4 : 8;
      const gap = 6;
      // The toolbar may wrap the clear button onto the line below the trigger.
      const rect = trigger.getBoundingClientRect();
      const toolbarBottom = Math.max(rect.bottom, clearButtonRef?.current?.getBoundingClientRect().bottom ?? 0);
      const below = y + height - margin - toolbarBottom - gap;
      panel.style.maxHeight = `${height - 2 * margin}px`;
      if (!desktop.matches) {
        if (clearButtonRef?.current && below >= 260) panel.style.maxHeight = `${Math.min(below, height - 2 * margin)}px`;
        panel.style.left = `${x + margin}px`;
        panel.style.width = `${width - 2 * margin}px`;
        panel.style.top = `${y + height - margin - panel.offsetHeight}px`;
        return;
      }
      panel.style.width = `${Math.min(300, width - 2 * margin)}px`;
      const above = rect.top - gap - y - margin;
      const flip = below < panel.offsetHeight && above > below;
      // For very short windows, allow overlap with the trigger rather than hiding the footer.
      const room = Math.max(220, flip ? above : below);
      panel.style.maxHeight = `${Math.min(room, height - 2 * margin)}px`;
      const top = flip ? rect.top - gap - panel.offsetHeight : toolbarBottom + gap;
      panel.style.top = `${Math.max(y + margin, Math.min(top, y + height - margin - panel.offsetHeight))}px`;
      panel.style.left = `${Math.max(x + margin, Math.min(rect.left, x + width - margin - panel.offsetWidth))}px`;
    };

    // Native modal focus containment; avoid raising the phone keyboard until search is tapped.
    panel.toggleAttribute('autofocus', !desktop.matches);
    searchRef.current?.toggleAttribute('autofocus', desktop.matches);
    dialog.showModal();
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      dialog.close();
      trigger.focus({ preventScroll: true });
    };
  }, [triggerRef, clearButtonRef]);

  const apply = () => {
    if (!next) return;
    onChange(next);
    onDismiss();
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (query.trim()) {
      if (visible.length === 0) return;
      const matched = selection(options, new Set(visible));
      if (matched) {
        onChange(matched);
        onDismiss();
      }
      return;
    }
    apply();
  };

  return (
    <dialog
      id={id} ref={dialogRef} aria-label={`Lọc theo ${subject}`} aria-modal="true"
      className="fixed inset-0 z-[9999] m-0 size-full max-h-none max-w-none overflow-hidden overscroll-none bg-transparent p-0 text-[var(--ink)] backdrop:bg-slate-950/35 sm:backdrop:bg-transparent"
      onCancel={onDismiss}
      onClick={e => {
        if (e.target !== e.currentTarget) return;
        // The modal intercepts taps on the toolbar. Only the visible clear button
        // may also act on dismissal; every other backdrop tap just cancels.
        e.currentTarget.close();
        onDismiss();
        const clear = clearButtonRef?.current;
        if (clear?.contains(document.elementFromPoint(e.clientX, e.clientY))) clear.click();
      }}
    >
      <div
        ref={panelRef} tabIndex={-1}
        className="fixed z-[9999] group/picker outline-none flex flex-col overflow-y-auto overscroll-contain rounded-2xl sm:rounded-xl border border-[var(--line-2)] bg-[var(--card)] shadow-xl text-sm sm:text-xs pb-[var(--sab)] sm:pb-0 data-compact:pb-0"
      >
        <div className="relative shrink-0 mx-3 mt-3 group-data-compact/picker:mt-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 pointer-events-none text-[var(--muted)]" />
          <input
            ref={searchRef} type="text" aria-label={`Tìm ${subject}`} placeholder={`Tìm ${subject}...`}
            value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="h-11 sm:h-9 group-data-compact/picker:h-8 w-full rounded-lg border border-[var(--line-2)] bg-[var(--card-2)] pl-9 pr-11 text-base sm:text-sm focus:outline-2 focus:outline-[var(--accent)]"
          />
          {query && (
            <button
              type="button" aria-label={`Xóa tìm ${subject}`}
              className="absolute inset-y-0 right-0 w-11 grid place-items-center cursor-pointer text-[var(--muted)]"
              onClick={() => { setQuery(''); searchRef.current?.focus(); }}
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <label className="flex h-11 sm:h-10 group-data-compact/picker:h-8 shrink-0 items-center gap-2.5 px-4 border-b border-[var(--line)] cursor-pointer font-semibold">
          <input
            type="checkbox" disabled={!visible.length} checked={checkState === 'checked'}
            ref={el => { if (el) el.indeterminate = checkState === 'mixed'; }}
            onChange={() => toggle(visible)} className="size-4 shrink-0 accent-[var(--accent)] cursor-pointer"
          />
          {query.trim() ? '(Chọn tất cả kết quả tìm kiếm)' : '(Chọn tất cả)'}
        </label>
        <div className="min-h-9 max-h-[260px] overflow-y-auto overscroll-contain">
          {visible.length === 0 && (
            <p role="status" className="py-6 text-center text-[var(--muted)]">Không tìm thấy {subject}</p>
          )}
          {visible.map(name => {
            const text = label?.(name) ?? name;
            const tag = badge?.(name);
            return (
              <label key={name} title={text} className="flex items-center gap-2.5 h-11 sm:h-9 group-data-compact/picker:h-9 px-4 cursor-pointer hover:bg-[var(--card-2)] focus-within:bg-[var(--accent-soft)]">
                <input
                  type="checkbox" checked={draftSelected.has(name)} onChange={() => toggle([name])}
                  className="size-4 shrink-0 accent-[var(--accent)] cursor-pointer"
                />
                {renderIcon?.(name)}
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate">{text}</span>
                  {tag && (
                    <span className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                      {tag}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className="text-[11px] tabular-nums text-[var(--muted)]">{counts[name] ?? 0}</span>
              </label>
            );
          })}
        </div>
        <div className="flex shrink-0 justify-end gap-2 p-2.5 group-data-compact/picker:py-1 group-data-compact/picker:[&>button]:h-9 border-t border-[var(--line)] font-semibold">
          <button type="button" onClick={onDismiss} className="h-11 sm:h-9 px-4 rounded-lg border border-[var(--line-2)] hover:bg-[var(--card-2)] cursor-pointer">
            Hủy
          </button>
          <button type="button" onClick={apply} disabled={next === null} className="h-11 sm:h-9 px-4 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] cursor-pointer hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed">
            Áp dụng
          </button>
        </div>
      </div>
    </dialog>
  );
}