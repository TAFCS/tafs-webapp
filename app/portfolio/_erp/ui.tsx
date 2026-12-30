"use client";

// Controls the mini ERP pages share. They mirror the real app's controls
// (FilterDropdown, the student search, the Apply / None toggles) in the
// DESIGN.md language: a plain header, flat tinted stat tiles, pill filters
// with an "All filters" side panel, menus with checklists, sheets with 14px
// corners. No blur, no gradients, no glows.
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
    useSyncExternalStore,
    type CSSProperties,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Bell, ChevronDown, ChevronsUpDown, Loader2, Search, SlidersHorizontal, X, type LucideIcon } from "lucide-react";
import { Button, cx, inputBox, inputCls, searchCls } from "../_components/ui";
import { searchStudents, campusById, classById, type Student, type StudentMatch, type VoucherStatus } from "./fixtures";

// ─── Page anatomy ────────────────────────────────────────────────────────────

/** Where the page sits ("Finance / Academic fees"), set by the shell from the URL. */
export const CrumbContext = createContext("");

const NOTIFICATIONS = [
    { title: "Voucher held for release", body: "VCH-20500 for Hamza Qureshi (fee date 10 Jan 2027) is waiting in Pending Release.", at: "Today, 3:22 pm" },
    { title: "Access changed", body: "Delete a voucher was turned off for bilal.ahmed in People & Access.", at: "Yesterday, 4:40 pm" },
    { title: "Post-dated cheques due", body: "3 cheques clear this week. Review them in Post-dated Cheques.", at: "Yesterday" },
];

/** The bell beside a page's actions, with its notifications menu. */
export function NotificationsBell() {
    const [open, setOpen] = useState(false);
    const [unread, setUnread] = useState(NOTIFICATIONS.length);
    const [fit, setFit] = useState<CSSProperties>();
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);
    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                onClick={() => {
                    if (!open) setFit(fitMenu(ref.current, 340, "right"));
                    setOpen((o) => !o);
                    setUnread(0);
                }}
                aria-label="View notifications"
                aria-expanded={open}
                className={cx("relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-100", open ? "bg-brand-ink text-white" : "bg-fill text-ink-2 hover:bg-fill-2 hover:text-ink")}
            >
                <Bell className="h-4 w-4" aria-hidden />
                {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-highlight" aria-hidden />}
            </button>
            {open && (
                <div style={fit} className="absolute right-0 top-full z-40 mt-2 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-line bg-canvas shadow-float">
                    <p className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">Notifications</p>
                    <ul>
                        {NOTIFICATIONS.map((n) => (
                            <li key={n.title} className="border-b border-line px-4 py-3 last:border-0">
                                <p className="text-[13px] font-medium text-ink">{n.title}</p>
                                <p className="mt-0.5 text-[12px] leading-[18px] text-ink-2">{n.body}</p>
                                <p className="mt-1 text-[11px] text-ink-3">{n.at}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

/**
 * The page's opening: where it sits, a bold title, one sentence, the actions
 * and the bell on the right, and an optional row of stat tiles under it.
 */
export function PageHeader({
    eyebrow,
    title,
    subtitle,
    actions,
    aside,
    side,
}: {
    /** Overrides the shell's breadcrumb. */
    eyebrow?: string;
    title: string;
    subtitle?: ReactNode;
    actions?: ReactNode;
    /** Sits beside the title, e.g. a mode tag. */
    aside?: ReactNode;
    /** StatCard tiles, laid out in a row under the header. */
    side?: ReactNode;
}) {
    const crumb = useContext(CrumbContext);
    const trail = eyebrow ?? crumb;
    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <div className="min-w-0">
                    {trail && <p className="text-[13px] text-ink-3">{trail}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-3">
                        <h1 className="text-[30px] font-bold leading-9 tracking-[-0.025em] text-ink">{title}</h1>
                        {aside}
                    </div>
                    {subtitle && <p className="mt-1 max-w-[680px] text-[14px] leading-5 text-ink-2">{subtitle}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {actions}
                    <NotificationsBell />
                </div>
            </header>
            {side && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">{side}</div>}
        </div>
    );
}

const TILE_TONES = { peach: "bg-highlight-tint", blue: "bg-brand-tint", green: "bg-ok-tint", neutral: "bg-sunken" } as const;

/**
 * A flat tinted stat tile: label, a bold figure, and an optional bar and note.
 * Clickable tiles filter the page; the chosen one gets an ink outline.
 */
export function StatCard({
    label,
    value,
    sub,
    tone = "neutral",
    valueTone,
    progress,
    active,
    onClick,
    size = "sm",
}: {
    /**
     * "lg" for overview pages (Home, a module's tiles page): a big figure.
     * "sm", the default, for working pages: the figure and its note on one
     * line, so the numbers sit above the work instead of in front of it.
     */
    size?: "lg" | "sm";
    label: string;
    value: ReactNode;
    sub?: ReactNode;
    tone?: keyof typeof TILE_TONES;
    /** Colour the figure when it needs action. */
    valueTone?: "bad";
    /** 0–1: draws an orange bar under the figure. */
    progress?: number;
    active?: boolean;
    onClick?: () => void;
}) {
    const big = size === "lg";
    const figure = cx("block min-w-0 max-w-full truncate font-bold tabular-nums", big ? "text-[26px] leading-8 tracking-[-0.02em]" : "text-[18px] leading-6 tracking-[-0.01em]", valueTone === "bad" ? "text-bad" : "text-ink");
    const body = (
        <>
            <span className={cx("block font-medium text-ink-2", big ? "text-[13px]" : "text-[12px]")}>{label}</span>
            {big ? (
                <span className={cx("mt-2", figure)}>{value}</span>
            ) : (
                <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                    <span className={figure}>{value}</span>
                    {sub && <span className="text-[12px] text-ink-2">{sub}</span>}
                </span>
            )}
            {progress != null && (
                <span className={cx("block overflow-hidden rounded-full bg-canvas", big ? "mt-3 h-1.5" : "mt-2 h-1")} aria-hidden>
                    <span className="block h-full rounded-full bg-highlight" style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
                </span>
            )}
            {big && sub && <span className="mt-auto block pt-2 text-[12px] text-ink-2">{sub}</span>}
        </>
    );
    const cls = cx("flex min-w-0 flex-col rounded-xl text-left transition-shadow duration-100", big ? "px-5 py-4" : "px-4 py-3", TILE_TONES[tone], active && "ring-2 ring-inset ring-brand-ink");
    return onClick ? (
        <button type="button" onClick={onClick} aria-pressed={active} className={cx(cls, !active && "hover:ring-1 hover:ring-inset hover:ring-line-strong")}>
            {body}
        </button>
    ) : (
        <div className={cls}>{body}</div>
    );
}

/** A white card with a hairline: tables, lists and small blocks sit in one. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cx("rounded-xl border border-line bg-canvas", className)}>{children}</div>;
}

export function FieldLabel({ children, htmlFor, icon: Icon }: { children: ReactNode; htmlFor?: string; icon?: LucideIcon }) {
    return (
        <label htmlFor={htmlFor} className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
            {Icon && <Icon className="h-3.5 w-3.5 text-ink-3" aria-hidden />}
            {children}
        </label>
    );
}

export function Banner({
    tone = "info",
    icon: Icon,
    title,
    children,
    onClose,
}: {
    tone?: "info" | "ok" | "warn" | "bad";
    icon?: LucideIcon;
    title?: string;
    children?: ReactNode;
    onClose?: () => void;
}) {
    return (
        <div
            className={cx(
                "flex items-start gap-3 rounded-xl px-4 py-3",
                tone === "info" && "bg-brand-tint",
                tone === "ok" && "bg-ok-tint",
                tone === "warn" && "bg-warn-tint",
                tone === "bad" && "bg-bad-tint",
            )}
            role={tone === "bad" ? "alert" : "status"}
        >
            {Icon && (
                <Icon
                    className={cx(
                        "mt-0.5 h-4 w-4 shrink-0",
                        tone === "info" && "text-brand",
                        tone === "ok" && "text-ok",
                        tone === "warn" && "text-warn",
                        tone === "bad" && "text-bad",
                    )}
                    aria-hidden
                />
            )}
            <div className="min-w-0 flex-1 text-[13px] leading-5 text-ink-2">
                {title && <p className="font-semibold text-ink">{title}</p>}
                {children}
            </div>
            {onClose && (
                <button type="button" onClick={onClose} className="rounded-full p-1 text-ink-3 hover:bg-canvas hover:text-ink" aria-label="Dismiss">
                    <X className="h-4 w-4" />
                </button>
            )}
        </div>
    );
}

/** The dark band (DESIGN.md §2b): navy ground, white type. Stats and a page's context bar sit on it. */
export function InkBand({ title, count, aside, children, className }: { title?: string; count?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
    return (
        <section className={cx("rounded-2xl bg-brand-ink p-4 text-white sm:p-5", className)}>
            {(title || aside) && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    {title && (
                        <h2 className="text-[17px] font-bold tracking-[-0.01em]">
                            {title} {count != null && <span className="ml-1 font-semibold tabular-nums text-highlight">{count}</span>}
                        </h2>
                    )}
                    {aside}
                </div>
            )}
            {children}
        </section>
    );
}

/** A read-only fact on the ink band: grey label, white value. */
export function InkChip({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
    return (
        <span title={title} className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-brand-ink-2 px-4 text-[13px]">
            <span className="text-on-brand-2">{label}</span>
            <span className="truncate font-semibold text-white">{children}</span>
        </span>
    );
}

/** A toggle capsule: grey at rest, ink when chosen. */
export const pillCls = (on: boolean) =>
    cx(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors duration-100",
        on ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-fill text-ink hover:bg-fill-2",
    );

/** A date field shaped like a filter capsule, its label inside. */
export function DatePill({ label, value, onChange, id }: { label: string; value: string; onChange: (v: string) => void; id?: string }) {
    const on = value !== "";
    return (
        <label htmlFor={id} className={cx(pillCls(on), "cursor-pointer pr-2 focus-within:ring-[3px] focus-within:ring-brand/20")}>
            {label}
            <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} className={cx("bg-transparent text-[13px] font-medium tabular-nums outline-none", on ? "text-white [color-scheme:dark]" : "text-ink-2")} />
        </label>
    );
}

// ─── Inputs ──────────────────────────────────────────────────────────────────

export function Select({
    value,
    onChange,
    children,
    disabled,
    id,
    className,
    title,
    "aria-label": ariaLabel,
}: {
    value: string | number;
    onChange: (v: string) => void;
    children: ReactNode;
    disabled?: boolean;
    id?: string;
    className?: string;
    title?: string;
    "aria-label"?: string;
}) {
    return (
        <div className={cx("relative", className)}>
            <select
                id={id}
                value={value}
                disabled={disabled}
                title={title}
                aria-label={ariaLabel}
                onChange={(e) => onChange(e.target.value)}
                className={cx(inputBox, "h-8 w-full appearance-none pl-3 pr-8")}
            >
                {children}
            </select>
            <ChevronsUpDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
        </div>
    );
}

export function Checkbox({ checked, onChange, label, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; label?: string; disabled?: boolean; title?: string }) {
    return (
        <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            title={title}
            aria-label={label}
            onChange={(e) => onChange(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded-[4px] border-line-strong accent-[var(--color-brand)] disabled:cursor-not-allowed"
        />
    );
}

/** Two or three mutually exclusive choices, like the real Apply / None toggles. */
export function Segmented<T extends string>({
    value,
    options,
    onChange,
    disabled,
    label,
}: {
    value: T;
    options: Array<{ value: T; label: string }>;
    onChange: (v: T) => void;
    disabled?: boolean;
    label: string;
}) {
    return (
        <div role="radiogroup" aria-label={label} className={cx("flex rounded-lg bg-fill p-0.5", disabled && "opacity-50")}>
            {options.map((o) => {
                const on = o.value === value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={disabled}
                        onClick={() => onChange(o.value)}
                        className={cx(
                            "h-7 flex-1 rounded-md px-3 text-[13px] font-medium transition-colors duration-100 disabled:cursor-not-allowed",
                            on ? "bg-canvas text-ink shadow-thumb" : "text-ink-2 hover:text-ink",
                        )}
                    >
                        {o.label}
                    </button>
                );
            })}
        </div>
    );
}

// ─── Popover plumbing ────────────────────────────────────────────────────────

function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>) {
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
 * Keeps a menu inside the box it scrolls in. On a phone a menu anchored to a
 * pill near the edge would hang off the screen and make the page scroll
 * sideways, so it is narrowed to fit and nudged back in. On a wide screen it
 * comes back unchanged. `align` is the edge of the anchor the menu lines up with.
 */
function fitMenu(anchor: HTMLElement | null, width: number, align: "left" | "right"): CSSProperties | undefined {
    if (!anchor) return undefined;
    let left = 0;
    let right = window.innerWidth;
    for (let p = anchor.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== "visible") {
            const box = p.getBoundingClientRect();
            left = Math.max(left, box.left);
            right = Math.min(right, box.right);
            break;
        }
    }
    const w = Math.min(width, right - left - 16);
    const r = anchor.getBoundingClientRect();
    const start = align === "left" ? r.left : r.right - w;
    const dx = Math.round(Math.max(left + 8, Math.min(start, right - 8 - w)) - start);
    return dx === 0 && w === width ? undefined : { width: w, transform: `translateX(${dx}px)` };
}

// ─── Filters (DESIGN.md §6, CLAUDE.md Rule 1) ────────────────────────────────
//
// A list page shows a search, at most three quick filter pills and an "All
// filters" button. The pills and the side panel change the same state, so
// they always agree. Every filter is multi-select and empty means all; what
// is set shows as removable chips under the toolbar.

export type FilterOption<T> = { id: T; label: string; count?: number; group?: string };

const checkCls = "h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-brand)]";

/**
 * A quick filter pill: grey at rest, ink when set ("Campus", "Campus: North",
 * "Class · 3"). It opens a checklist with counts, grouped when the options
 * carry a group, with a find box once the list is long.
 */
export function FilterDropdown<T extends string | number>({
    label,
    icon: Icon,
    value,
    options,
    placeholder,
    onToggle,
    onClear,
    searchable,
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
}) {
    const [open, setOpen] = useState(false);
    const [fit, setFit] = useState<CSSProperties>();
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);
    const first = options.find((o) => o.id === value[0])?.label;
    const shown = value.length === 0 ? label : value.length === 1 ? `${label}: ${first}` : `${label} · ${value.length}`;

    return (
        <div ref={ref} className="relative min-w-0">
            <button
                type="button"
                title={value.length === 0 ? placeholder : undefined}
                onClick={() => {
                    if (!open) setFit(fitMenu(ref.current, 280, "left"));
                    setOpen((o) => !o);
                }}
                aria-expanded={open}
                className={cx(pillCls(value.length > 0), "max-w-full", open && value.length === 0 && "bg-fill-2")}
            >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                <span className="truncate">{shown}</span>
                <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
            </button>
            {open && <OptionsMenu label={label} value={value} options={options} placeholder={placeholder} onToggle={onToggle} onClear={onClear} searchable={searchable} onDone={close} className="left-0 w-[280px]" style={fit} />}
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
    /** Width and nudge from fitMenu, so the menu stays on screen. */
    style?: CSSProperties;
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
 * toolbar's filter pills, so it still takes several values (CLAUDE.md Rule 1, as on the real page).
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

export const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** The search that leads a filter toolbar: a 36px pill. */
export function SearchPill({ value, onChange, placeholder, label, className }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string }) {
    return (
        <label className={cx("relative block min-w-[220px] flex-1 max-sm:basis-full sm:max-w-[360px]", className)}>
            <span className="sr-only">{label}</span>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cx(searchCls, "h-9 border-transparent bg-fill text-ink hover:bg-fill-2")} />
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

const PANEL_EVENT = "tafs-portfolio-filters";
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
    const key = `tafs-portfolio-filters:${page}`;
    // Where storage is blocked, the panel still toggles for this visit.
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
 * Where the shell docks a page's side panel: a full-height column at the
 * right edge of the white panel, and whether the panel has room for it.
 */
export const SideSlotContext = createContext<{ el: HTMLElement | null; fits: boolean }>({ el: null, fits: false });

/**
 * The toolbar and table. When the filters panel is open it docks as the
 * shell's right sidebar, full height and scrolling on its own; where there is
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
    useEsc(onClose);
    return (
        <Overlay>
            <div className="absolute inset-0 flex justify-end bg-black/25 p-2" onMouseDown={onClose}>
                <div className="h-full w-full max-w-[340px] overflow-y-auto rounded-[14px] bg-brand-tint shadow-window" onMouseDown={(e) => e.stopPropagation()}>
                    {children}
                </div>
            </div>
        </Overlay>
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
        <div className="rounded-[10px] bg-canvas p-1">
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
 * Checkboxes in columns, for longer sets of short labels (classes, sections)
 * in the filters panel, where pills would read as a wall of buttons. Options
 * with a `group` sit under a small heading per group.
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

/** Two or three big toggles with a count under each, for campuses and other short, important lists. */
export function ToggleTiles<T extends string | number>({ options, value, onToggle, unit }: { options: Array<FilterOption<T>>; value: T[]; onToggle: (id: T) => void; unit: string }) {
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
                        {o.count != null && <span className={cx("block text-[12px] tabular-nums", on ? "text-on-brand" : "text-ink-3")}>{o.count} {unit}</span>}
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

// ─── Student search (GET /v1/students/search-simple in the real app) ─────────

export const STUDENT_SEARCH_PLACEHOLDER = "Search name, C.C. #, G.R. #, phone or guardian…";

export function StudentSearch({
    onPick,
    disabled,
    id,
    autoFocus,
    onInk,
    filled,
}: {
    onPick: (s: Student) => void;
    disabled?: boolean;
    id?: string;
    autoFocus?: boolean;
    /** Sitting on the ink band: a white field. */
    onInk?: boolean;
    /** Leading a filter toolbar: a 36px grey pill like the filters beside it. */
    filled?: boolean;
}) {
    const [q, setQ] = useState("");
    const [debounced, setDebounced] = useState("");
    const [open, setOpen] = useState(false);
    const [cursor, setCursor] = useState(0);
    const ref = useRef<HTMLDivElement>(null);
    const listId = useId();
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);

    // Debounced like the real search, so the "still typing" state is visible.
    useEffect(() => {
        const t = setTimeout(() => setDebounced(q), 180);
        return () => clearTimeout(t);
    }, [q]);
    const typing = q.trim() !== debounced.trim();
    const results: StudentMatch[] = searchStudents(debounced);

    const pick = (s: Student) => {
        onPick(s);
        setQ("");
        setDebounced("");
        setOpen(false);
    };

    return (
        <div ref={ref} className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden />
            <input
                id={id}
                type="search"
                autoFocus={autoFocus}
                disabled={disabled}
                value={q}
                placeholder={STUDENT_SEARCH_PLACEHOLDER}
                onChange={(e) => {
                    setQ(e.target.value);
                    setOpen(true);
                    setCursor(0);
                }}
                onFocus={() => setOpen(true)}
                onKeyDown={(e) => {
                    if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setCursor((c) => Math.min(c + 1, results.length - 1));
                    } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setCursor((c) => Math.max(c - 1, 0));
                    } else if (e.key === "Enter" && results[cursor]) {
                        e.preventDefault();
                        pick(results[cursor].student);
                    }
                }}
                role="combobox"
                aria-controls={listId}
                aria-expanded={open && q.trim() !== ""}
                aria-autocomplete="list"
                className={cx(searchCls, "text-ink", onInk ? "border-transparent bg-canvas" : filled ? "h-9 border-transparent bg-fill hover:bg-fill-2" : "border-line bg-canvas hover:border-line-strong")}
            />
            {typing && q.trim() !== "" && <Loader2 className="absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-ink-3" aria-label="Searching" />}
            {open && q.trim() !== "" && !typing && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl bg-canvas p-1.5 shadow-float">
                    {results.length === 0 ? (
                        <p className="px-2 py-2 text-[13px] text-ink-3">No student matches “{q.trim()}”. Try a C.C. #, G.R. # or guardian name.</p>
                    ) : (
                        <ul role="listbox" id={listId}>
                            {results.map((r, i) => (
                                <li key={r.student.cc}>
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={i === cursor}
                                        onMouseEnter={() => setCursor(i)}
                                        onClick={() => pick(r.student)}
                                        className={cx("flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left", i === cursor && "bg-brand")}
                                    >
                                        <span className="min-w-0">
                                            <span className={cx("block truncate text-[13px] font-medium", i === cursor ? "text-white" : "text-ink")}>{r.student.name}</span>
                                            <span className={cx("block truncate text-[12px]", i === cursor ? "text-on-brand" : "text-ink-3")}>
                                                G.R. # {r.student.gr} · {classById(r.student.class_id)?.description} {r.student.section} · {campusById(r.student.campus_id)?.code}
                                                {r.matchedOn && <span className={i === cursor ? "text-white" : "text-brand"}> · matched {r.matchedOn}</span>}
                                            </span>
                                        </span>
                                        <span className={cx("shrink-0 text-[12px] tabular-nums", i === cursor ? "text-on-brand" : "text-ink-3")}>C.C. # {r.student.cc}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Status ──────────────────────────────────────────────────────────────────

const VSTATUS: Record<VoucherStatus, { label: string; dot: string; text?: string }> = {
    PAID: { label: "Paid", dot: "bg-ok" },
    PARTIALLY_PAID: { label: "Partially paid", dot: "bg-brand" },
    UNPAID: { label: "Unpaid", dot: "bg-warn" },
    OVERDUE: { label: "Overdue", dot: "bg-bad", text: "text-bad" },
    EXPIRED: { label: "Expired", dot: "bg-warn", text: "text-warn" },
    WAIVED: { label: "Waived", dot: "bg-line-strong" },
    VOID: { label: "Void", dot: "bg-line-strong", text: "text-ink-3 line-through" },
};

export const voucherStatusLabel = (s: VoucherStatus) => VSTATUS[s].label;

export function VoucherStatusDot({ status }: { status: VoucherStatus }) {
    const c = VSTATUS[status];
    return (
        <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]", c.text ?? "text-ink-2")}>
            <span className={cx("h-2 w-2 shrink-0 rounded-full", c.dot)} aria-hidden />
            {c.label}
        </span>
    );
}

// ─── Overlays ────────────────────────────────────────────────────────────────

function useEsc(onClose: () => void) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
}

/** The shell's overlay root, so a modal covers the ERP frame and not the whole case-study page. */
export const OverlayRootContext = createContext<HTMLElement | null>(null);

function Overlay({ children }: { children: ReactNode }) {
    const root = useContext(OverlayRootContext);
    if (!root) return null;
    return createPortal(children, root);
}

export function Modal({
    title,
    subtitle,
    icon: Icon,
    onClose,
    children,
    footer,
    width = 520,
}: {
    title: string;
    subtitle?: ReactNode;
    icon?: LucideIcon;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    width?: number;
}) {
    useEsc(onClose);
    const titleId = useId();
    return (
        <Overlay>
            <div className="absolute inset-0 flex items-start justify-center overflow-y-auto bg-black/25 p-4 pt-12" onMouseDown={onClose}>
                <div
                    role="dialog"
                    aria-modal
                    aria-labelledby={titleId}
                    style={{ maxWidth: width }}
                    className="w-full overflow-hidden rounded-[14px] bg-canvas shadow-window"
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
                        <div className="flex min-w-0 items-start gap-3">
                            {Icon && (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                                </span>
                            )}
                            <div className="min-w-0">
                                <h2 id={titleId} className="text-[17px] font-semibold leading-6 tracking-[-0.01em] text-ink">
                                    {title}
                                </h2>
                                {subtitle && <p className="mt-0.5 text-[13px] text-ink-2">{subtitle}</p>}
                            </div>
                        </div>
                        <CloseButton onClick={onClose} />
                    </div>
                    <div className="px-6 py-4">{children}</div>
                    {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken px-6 py-3.5">{footer}</div>}
                </div>
            </div>
        </Overlay>
    );
}

export function Drawer({
    title,
    subtitle,
    onClose,
    children,
    footer,
    tabs,
    width = 560,
}: {
    title: string;
    subtitle?: ReactNode;
    onClose: () => void;
    children: ReactNode;
    footer?: ReactNode;
    tabs?: ReactNode;
    width?: number;
}) {
    useEsc(onClose);
    const titleId = useId();
    return (
        <Overlay>
            <div className="absolute inset-0 flex justify-end bg-black/25 p-2" onMouseDown={onClose}>
                <aside
                    role="dialog"
                    aria-modal
                    aria-labelledby={titleId}
                    style={{ maxWidth: width }}
                    className="flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-canvas shadow-window"
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
                        <div className="min-w-0">
                            <h2 id={titleId} className="truncate text-[20px] font-semibold leading-7 tracking-[-0.015em] text-ink">
                                {title}
                            </h2>
                            {subtitle && <p className="mt-0.5 truncate text-[13px] text-ink-2">{subtitle}</p>}
                        </div>
                        <CloseButton onClick={onClose} />
                    </div>
                    {tabs && <div className="pb-4">{tabs}</div>}
                    <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-6 py-5">{children}</div>
                    {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-sunken px-6 py-3.5">{footer}</div>}
                </aside>
            </div>
        </Overlay>
    );
}

/** The round grey close control sheets and inspectors use. */
function CloseButton({ onClick }: { onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-ink-2 transition-colors duration-100 hover:bg-fill-2 hover:text-ink" aria-label="Close">
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
        </button>
    );
}

/** Pill tabs (DESIGN.md §6): grey capsules, the active one ink. */
export function Tabs<T extends string>({ tabs, value, onChange, className }: { tabs: Array<{ id: T; label: string; count?: number }>; value: T; onChange: (t: T) => void; className?: string }) {
    return (
        <div role="tablist" className={cx("mx-6 flex max-w-[calc(100%-3rem)] gap-1.5 overflow-x-auto", className)}>
            {tabs.map((t) => {
                const on = t.id === value;
                return (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => onChange(t.id)}
                        className={cx(
                            pillCls(on),
                            "h-8 capitalize",
                        )}
                    >
                        {t.label}
                        {t.count != null && <span className={cx("text-[12px] tabular-nums", on ? "text-highlight" : "text-ink-3")}>{t.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}

// ─── Toasts ──────────────────────────────────────────────────────────────────

type Toast = { id: number; text: string; tone: "ok" | "bad" | "info" };
const ToastContext = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children, fixed }: { children: ReactNode; fixed?: boolean }) {
    const [toasts, setToasts] = useState<Toast[]>([]);
    const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
        const id = Date.now() + Math.random();
        setToasts((t) => [...t.slice(-2), { id, text, tone }]);
        setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
    }, []);
    return (
        <ToastContext.Provider value={push}>
            {children}
            <div className={cx(fixed ? "fixed" : "absolute", "bottom-4 right-4 z-[60] flex w-[min(380px,calc(100%-2rem))] flex-col gap-2")} aria-live="polite">
                {toasts.map((t) => (
                    <div key={t.id} className="flex items-start gap-2.5 rounded-xl bg-canvas px-4 py-3 text-[13px] text-ink shadow-float">
                        <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", t.tone === "ok" ? "bg-ok" : t.tone === "bad" ? "bg-bad" : "bg-brand")} aria-hidden />
                        <span>{t.text}</span>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}
