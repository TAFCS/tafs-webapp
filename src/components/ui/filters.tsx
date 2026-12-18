"use client";

// Filters (DESIGN.md §6, CLAUDE.md Rule 1). A list page shows one search, at
// most three quick filter pills and an "All filters" button. The pills and
// the side panel change the same state, so they always agree. Every filter is
// multi-select and empty means all; what is set shows as removable chips under
// the toolbar. The page owns the state and keeps it in the URL.
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronsUpDown, Search, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { Button, cx, inputBox, inputCls, pillCls, searchCls } from "./primitives";

export type FilterOption<T> = { id: T; label: string; count?: number; group?: string };

export const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

const checkCls = "h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-brand)]";

/** Closes a popover on an outside click or Escape. */
export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) close();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") close();
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open, close, ref]);
}

/**
 * A quick filter pill: grey at rest, ink when set ("Campus", "Campus: North",
 * "Class · 3"). It opens a checklist with counts, grouped when the options
 * carry a group, with a find box once the list is long.
 */
export function FilterPill<T extends string | number>({
    label,
    icon: Icon,
    value,
    options,
    placeholder,
    onToggle,
    onClear,
    searchable,
    loading,
}: {
    label: string;
    icon?: LucideIcon;
    value: T[];
    options: Array<FilterOption<T>>;
    /** What an empty filter means, e.g. "All campuses". */
    placeholder: string;
    onToggle: (id: T) => void;
    onClear: () => void;
    searchable?: boolean;
    loading?: boolean;
}) {
    const [open, setOpen] = useState(false);
    // The menu is 280px and opens under the pill's left edge; on a narrow
    // screen it shifts left just enough to stay 16px inside the window.
    const [shift, setShift] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);
    const first = options.find((o) => o.id === value[0])?.label;
    const shown = value.length === 0 ? label : value.length === 1 && first ? `${label}: ${first}` : `${label} · ${value.length}`;
    const toggle = () => {
        const box = ref.current?.getBoundingClientRect();
        if (box) {
            const over = box.left + 280 - (window.innerWidth - 16);
            setShift(over > 0 ? -Math.min(over, Math.max(0, box.left - 16)) : 0);
        }
        setOpen((o) => !o);
    };
    return (
        <div ref={ref} className="relative min-w-0">
            <button type="button" title={value.length === 0 ? placeholder : undefined} onClick={toggle} aria-expanded={open} className={cx(pillCls(value.length > 0), "max-w-full", open && value.length === 0 && "bg-fill-2")}>
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                <span className="truncate">{shown}</span>
                <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
            {open && (
                <OptionsMenu label={label} value={value} options={options} placeholder={placeholder} onToggle={onToggle} onClear={onClear} searchable={searchable} loading={loading} onDone={close} className="left-0 w-[280px]" style={shift ? { left: shift } : undefined} />
            )}
        </div>
    );
}

/**
 * The checklist a filter dropdown opens: a find box once the list is long,
 * options grouped under headings with "Select all", and Clear / Done.
 */
function OptionsMenu<T extends string | number>({
    label,
    value,
    options,
    placeholder,
    onToggle,
    onClear,
    searchable,
    loading,
    onDone,
    className,
    style,
}: {
    label: string;
    value: T[];
    options: Array<FilterOption<T>>;
    placeholder: string;
    onToggle: (id: T) => void;
    onClear: () => void;
    searchable?: boolean;
    loading?: boolean;
    onDone: () => void;
    className?: string;
    style?: React.CSSProperties;
}) {
    const [q, setQ] = useState("");
    const find = searchable ?? options.length > 8;
    const list = q.trim() ? options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase())) : options;
    const groups = [...new Set(list.map((o) => o.group ?? ""))].map((g) => ({ name: g, items: list.filter((o) => (o.group ?? "") === g) }));
    return (
        <div role="dialog" aria-label={label} style={style} className={cx("absolute top-full z-40 mt-1.5 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-canvas shadow-float", className)}>
            {find && (
                <div className="px-2.5 pt-2.5">
                    <label className="relative block">
                        <span className="sr-only">Find a {label.toLowerCase()}</span>
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
                        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find a ${label.toLowerCase()}`} className={cx(inputBox, "h-8 w-full pl-8 pr-3")} />
                    </label>
                </div>
            )}
            <div className="max-h-72 overflow-y-auto p-1.5">
                {loading && <p className="px-2.5 py-2 text-[13px] text-ink-3">Loading…</p>}
                {!loading && list.length === 0 && <p className="px-2.5 py-2 text-[13px] text-ink-3">{q.trim() ? `Nothing matches “${q.trim()}”.` : "Nothing to pick yet."}</p>}
                {groups.map((g) => {
                    const allOn = g.items.every((o) => value.includes(o.id));
                    return (
                        <div key={g.name || "all"}>
                            {g.name && (
                                <p className="flex items-center justify-between px-2.5 pb-1 pt-2 text-[12px] font-medium text-ink-3">
                                    {g.name}
                                    <button type="button" onClick={() => g.items.filter((o) => value.includes(o.id) === allOn).forEach((o) => onToggle(o.id))} className="font-semibold text-brand hover:underline">
                                        {allOn ? "Clear" : "Select all"}
                                    </button>
                                </p>
                            )}
                            {g.items.map((o) => (
                                <label key={String(o.id)} className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-ink hover:bg-sunken">
                                    <input type="checkbox" checked={value.includes(o.id)} onChange={() => onToggle(o.id)} className={checkCls} />
                                    <span className="truncate">{o.label}</span>
                                    {o.count != null && <span className="ml-auto pl-2 text-[12px] tabular-nums text-ink-3">{o.count}</span>}
                                </label>
                            ))}
                        </div>
                    );
                })}
            </div>
            <div className="flex items-center justify-between border-t border-line bg-sunken px-3 py-2">
                <button type="button" onClick={onClear} disabled={value.length === 0} title={value.length === 0 ? `Nothing picked: showing ${placeholder.toLowerCase()}` : undefined} className="text-[13px] font-semibold text-ink-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50">
                    Clear
                </button>
                <Button size="sm" variant="primary" onClick={onDone}>
                    Done
                </Button>
            </div>
        </div>
    );
}

/**
 * A dropdown field for the filters panel: white, 36px, reading "Any class"
 * when empty and the picks when set. It opens the same checklist as the
 * toolbar's filter pills, so it still takes several values (CLAUDE.md Rule 1).
 * For long lists (classes, departments, years); short ones stay a CheckList.
 */
export function MultiSelect<T extends string | number>({
    label,
    value,
    options,
    placeholder,
    onToggle,
    onClear,
    searchable,
    loading,
}: {
    /** Names the list for screen readers and the find box, e.g. "Class". */
    label: string;
    value: T[];
    options: Array<FilterOption<T>>;
    /** What an empty filter means, e.g. "Any class". */
    placeholder: string;
    onToggle: (id: T) => void;
    onClear: () => void;
    searchable?: boolean;
    loading?: boolean;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);
    const picked = value.map((id) => options.find((o) => o.id === id)?.label ?? String(id));
    const summary = picked.length === 0 ? placeholder : picked.length <= 2 ? picked.join(", ") : `${picked.slice(0, 2).join(", ")} and ${picked.length - 2} more`;
    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                aria-label={`${label}: ${summary}`}
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                className={cx(inputBox, "flex h-9 w-full items-center gap-2 pl-3 pr-2.5 text-left", open && "border-brand ring-[3px] ring-brand/20")}
            >
                <span className={cx("min-w-0 flex-1 truncate", picked.length === 0 ? "text-ink-3" : "text-ink")} title={picked.length > 2 ? picked.join(", ") : undefined}>
                    {summary}
                </span>
                {picked.length > 0 && <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-tint px-1.5 text-[12px] font-semibold tabular-nums text-brand">{picked.length}</span>}
                <ChevronDown className={cx("h-4 w-4 shrink-0 text-ink-3 transition-transform duration-100", open && "rotate-180")} aria-hidden />
            </button>
            {open && <OptionsMenu label={label} value={value} options={options} placeholder={placeholder} onToggle={onToggle} onClear={onClear} searchable={searchable} loading={loading} onDone={close} className="left-0 right-0" />}
        </div>
    );
}

/** The search that leads a filter toolbar: a 36px grey pill. Wire it to a server-side search (CLAUDE.md Rule 2). */
export function SearchPill({
    value,
    onChange,
    placeholder,
    label,
    className,
    busy,
    onKeyDown,
}: {
    value: string;
    onChange: (v: string) => void;
    placeholder: string;
    label: string;
    className?: string;
    /** Shows a spinner while the debounced search runs. */
    busy?: boolean;
    onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
    return (
        <label className={cx("relative block min-w-[220px] flex-1 max-sm:basis-full sm:max-w-[360px]", className)}>
            <span className="sr-only">{label}</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input type="search" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} className={cx(searchCls, "h-9 border-transparent bg-fill text-ink hover:bg-fill-2")} />
            {busy && <span className="absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin rounded-full border-2 border-ink-3 border-t-transparent" aria-label="Searching" />}
        </label>
    );
}

/** Opens and closes the side panel. Its orange badge counts the filter groups that are set. */
export function AllFiltersButton({ open, count, onClick, controls }: { open: boolean; count: number; onClick: () => void; controls?: string }) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-expanded={open}
            aria-controls={controls}
            className={cx(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors duration-100",
                open ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-canvas text-ink ring-1 ring-inset ring-line-strong hover:bg-sunken",
            )}
        >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden />
            All filters
            {count > 0 && <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-highlight-ink px-1 text-[11px] tabular-nums text-white">{count}</span>}
        </button>
    );
}

export type FilterChip = { key: string; label: string; onRemove: () => void };

/** What is set, one removable chip per value, with Clear all and the row count. */
export function FilterChips({ chips, onClearAll, trailing }: { chips: FilterChip[]; onClearAll: () => void; trailing?: ReactNode }) {
    if (chips.length === 0 && !trailing) return null;
    return (
        <div className="flex min-h-7 flex-wrap items-center gap-1.5">
            {chips.map((c) => (
                <span key={c.key} title={c.label} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full bg-brand-tint pl-3 pr-1 text-[12px] font-medium text-brand-ink">
                    <span className="truncate">{c.label}</span>
                    <button type="button" onClick={c.onRemove} aria-label={`Remove ${c.label}`} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-canvas text-ink-2 hover:text-ink">
                        <X className="h-3 w-3" strokeWidth={2.5} aria-hidden />
                    </button>
                </span>
            ))}
            {chips.length > 0 && (
                <button type="button" onClick={onClearAll} className="h-7 px-2 text-[12px] font-semibold text-brand hover:underline">
                    Clear all
                </button>
            )}
            {trailing && <span className="ml-auto text-[13px] tabular-nums text-ink-3">{trailing}</span>}
        </div>
    );
}

const PANEL_EVENT = "tafs-filters-panel";
const readPanel = (key: string) => {
    try {
        return window.localStorage.getItem(key) === "open";
    } catch {
        return false;
    }
};
const subscribePanel = (onChange: () => void) => {
    window.addEventListener("storage", onChange);
    window.addEventListener(PANEL_EVENT, onChange);
    return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(PANEL_EVENT, onChange);
    };
};

/** The side panel's open state, remembered per page in this browser. Closed until the person opens it. */
export function useFiltersPanel(page: string): [boolean, (open: boolean) => void] {
    const key = `tafs-filters:${page}`;
    const [fallback, setFallback] = useState<boolean | null>(null);
    const stored = useSyncExternalStore(
        subscribePanel,
        () => readPanel(key),
        () => false,
    );
    const set = useCallback(
        (v: boolean) => {
            try {
                window.localStorage.setItem(key, v ? "open" : "closed");
                window.dispatchEvent(new Event(PANEL_EVENT));
            } catch {
                setFallback(v);
            }
        },
        [key],
    );
    return [fallback ?? stored, set];
}

/**
 * Where the dashboard layout docks a page's side panel: a full-height column
 * at the right edge of the content area, and whether there is room for it.
 */
export const SideSlotContext = createContext<{ el: HTMLElement | null; fits: boolean }>({ el: null, fits: false });

/**
 * The toolbar and table. When the filters panel is open it docks as the
 * layout's right sidebar, full height and scrolling on its own; where there is
 * no room for it beside the page, it slides over the page instead.
 */
export function FilterLayout({ open, onClose, panel, children }: { open: boolean; onClose: () => void; panel: ReactNode; children: ReactNode }) {
    const side = useContext(SideSlotContext);
    const docked = open && side.el != null && side.fits;
    return (
        <div className="space-y-4">
            {children}
            {docked && side.el && createPortal(panel, side.el)}
            {open && !docked && <PanelSheet onClose={onClose}>{panel}</PanelSheet>}
        </div>
    );
}

function PanelSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    if (typeof document === "undefined") return null;
    return createPortal(
        <div className="fixed inset-0 z-[90] flex justify-end bg-black/25 p-2" onMouseDown={onClose}>
            <div className="h-full w-full max-w-[340px] overflow-y-auto rounded-[14px] bg-brand-tint shadow-window" onMouseDown={(e) => e.stopPropagation()}>
                {children}
            </div>
        </div>,
        document.body,
    );
}

/** The "All filters" panel: a flat brand-tint block with every filter group. Changes apply as they are made. */
export function FiltersPanel({ id, setCount, onClear, onClose, children }: { id?: string; setCount: number; onClear: () => void; onClose: () => void; children: ReactNode }) {
    return (
        <aside id={id} aria-label="All filters" className="flex min-h-full flex-col gap-5 rounded-xl bg-brand-tint p-5">
            <div className="flex items-center justify-between gap-3">
                <h2 className="text-[17px] font-semibold text-ink">All filters</h2>
                <div className="flex items-center gap-3">
                    {setCount > 0 && (
                        <button type="button" onClick={onClear} className="text-[13px] font-semibold text-brand hover:underline">
                            Clear {setCount}
                        </button>
                    )}
                    <button type="button" onClick={onClose} aria-label="Close filters" className="flex h-7 w-7 items-center justify-center rounded-full bg-canvas text-ink-2 hover:text-ink">
                        <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                    </button>
                </div>
            </div>
            {children}
        </aside>
    );
}

/** One group in the panel: a label, and what an empty choice means. */
export function FilterGroup({ label, empty, set, children }: { label: string; empty?: string; set?: boolean; children: ReactNode }) {
    return (
        <div role="group" aria-label={label}>
            <p className="mb-2 flex items-baseline justify-between gap-2 text-[13px] font-semibold text-ink">
                {label}
                {empty && !set && <span className="font-normal text-ink-3">{empty}</span>}
            </p>
            {children}
        </div>
    );
}

/** Checkbox rows with counts on a white card, for statuses and other short lists. */
export function CheckList<T extends string | number>({ options, value, onToggle }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void }) {
    return (
        <div className="max-h-72 overflow-y-auto rounded-[10px] bg-canvas p-1">
            {options.map((o) => (
                <label key={String(o.id)} className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-ink hover:bg-sunken">
                    <input type="checkbox" checked={value.includes(o.id)} onChange={() => onToggle(o.id)} className={checkCls} />
                    <span className="truncate">{o.label}</span>
                    {o.count != null && <span className="ml-auto pl-2 text-[12px] tabular-nums text-ink-3">{o.count}</span>}
                </label>
            ))}
        </div>
    );
}

/**
 * Checkboxes in columns, for longer sets of short labels (classes, sections,
 * years) in the filters panel, where pills would read as a wall of buttons.
 * Options with a `group` sit under a small heading per group.
 */
export function CheckGrid<T extends string | number>({ options, value, onToggle, columns = 2 }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void; columns?: 2 | 3 }) {
    const groups = [...new Set(options.map((o) => o.group ?? ""))];
    return (
        <div className="space-y-2.5">
            {groups.map((g) => (
                <div key={g || "all"}>
                    {g && <p className="mb-1 px-1 text-[12px] font-medium text-ink-3">{g}</p>}
                    <div className={cx("grid gap-x-1 rounded-[10px] bg-canvas p-1", columns === 3 ? "grid-cols-3" : "grid-cols-2")}>
                        {options
                            .filter((o) => (o.group ?? "") === g)
                            .map((o) => (
                                <label key={String(o.id)} title={o.label} className="flex min-h-8 min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-[13px] text-ink hover:bg-sunken">
                                    <input type="checkbox" checked={value.includes(o.id)} onChange={() => onToggle(o.id)} className={checkCls} />
                                    <span className="truncate">{o.label}</span>
                                    {o.count != null && <span className="ml-auto pl-1 text-[12px] tabular-nums text-ink-3">{o.count}</span>}
                                </label>
                            ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

/** Small pills you tap on and off: white at rest, ink when chosen. Not for the filters panel (use CheckList or CheckGrid there). */
export function ChoicePills<T extends string | number>({ options, value, onToggle }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {options.map((o) => {
                const on = value.includes(o.id);
                return (
                    <button
                        key={String(o.id)}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggle(o.id)}
                        className={cx("inline-flex h-[30px] items-center rounded-full px-3 text-[13px] transition-colors duration-100", on ? "bg-brand-ink font-semibold text-white" : "bg-canvas font-medium text-ink hover:bg-sunken")}
                    >
                        {o.label}
                    </button>
                );
            })}
        </div>
    );
}

/** Two to four big toggles with a count under each, for campuses and other short, important lists. */
export function ToggleTiles<T extends string | number>({ options, value, onToggle, unit }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void; unit?: string }) {
    return (
        <div className="grid grid-cols-2 gap-2">
            {options.map((o) => {
                const on = value.includes(o.id);
                return (
                    <button
                        key={String(o.id)}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggle(o.id)}
                        className={cx("min-w-0 rounded-[10px] px-3 py-2.5 text-left transition-colors duration-100", on ? "bg-brand-ink text-white" : "bg-canvas text-ink hover:bg-sunken")}
                    >
                        <span className="block truncate text-[13px] font-semibold">{o.label}</span>
                        {o.count != null && (
                            <span className={cx("block text-[12px] tabular-nums", on ? "text-on-brand" : "text-ink-3")}>
                                {o.count} {unit}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

/** A labelled date field for the panel. */
export function DateField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
    return (
        <label htmlFor={id} className="block min-w-0 flex-1 text-[12px] font-medium text-ink-2">
            {label}
            <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, "mt-1.5 tabular-nums")} />
        </label>
    );
}
