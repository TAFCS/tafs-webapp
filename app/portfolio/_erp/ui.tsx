"use client";

// Controls the mini ERP pages share. They mirror the real app's controls
// (FilterDropdown, the student search, the Apply / None toggles) in the
// DESIGN.md language: flat, 1px borders, 6/8px radius.
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useId,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Loader2, Search, X, type LucideIcon } from "lucide-react";
import { cx, inputCls } from "../_components/ui";
import { searchStudents, campusById, classById, type Student, type StudentMatch, type VoucherStatus } from "./fixtures";

// ─── Page anatomy ────────────────────────────────────────────────────────────

export function PageHeader({
    icon: Icon,
    title,
    subtitle,
    actions,
    aside,
}: {
    icon?: LucideIcon;
    title: string;
    subtitle?: ReactNode;
    actions?: ReactNode;
    aside?: ReactNode;
}) {
    return (
        <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
                <div className="flex items-center gap-3">
                    {Icon && (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-tint text-brand">
                            <Icon className="h-4 w-4" aria-hidden />
                        </span>
                    )}
                    <h1 className="text-[22px] font-semibold leading-8 tracking-tight text-ink">{title}</h1>
                    {aside}
                </div>
                {subtitle && <p className="mt-1 max-w-[720px] text-[14px] leading-5 text-ink-2">{subtitle}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
    return <div className={cx("rounded-lg border border-line bg-canvas", className)}>{children}</div>;
}

export function FieldLabel({ children, htmlFor, icon: Icon }: { children: ReactNode; htmlFor?: string; icon?: LucideIcon }) {
    return (
        <label htmlFor={htmlFor} className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-ink-2">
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
                "flex items-start gap-3 rounded-lg border px-4 py-3",
                tone === "info" && "border-brand-tint bg-brand-tint",
                tone === "ok" && "border-ok-tint bg-ok-tint",
                tone === "warn" && "border-warn-tint bg-warn-tint",
                tone === "bad" && "border-bad-tint bg-bad-tint",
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
                <button type="button" onClick={onClose} className="rounded p-0.5 text-ink-3 hover:bg-canvas hover:text-ink" aria-label="Dismiss">
                    <X className="h-4 w-4" />
                </button>
            )}
        </div>
    );
}

export function Stat({ label, value, icon: Icon, active, onClick, sub }: { label: string; value: ReactNode; icon?: LucideIcon; active?: boolean; onClick?: () => void; sub?: ReactNode }) {
    const body = (
        <>
            <div className="flex items-center justify-between gap-2">
                <p className="truncate text-[12px] text-ink-3">{label}</p>
                {Icon && <Icon className={cx("h-4 w-4 shrink-0", active ? "text-brand" : "text-ink-3")} aria-hidden />}
            </div>
            <p className="mt-1 font-mono text-[20px] font-semibold leading-7 tabular-nums text-ink">{value}</p>
            {sub && <p className="text-[12px] text-ink-3">{sub}</p>}
        </>
    );
    const cls = cx(
        "min-w-0 rounded-lg border bg-canvas px-3.5 py-3 text-left transition-colors duration-100",
        active ? "border-brand shadow-[inset_0_-2px_0_var(--color-brand)]" : "border-line",
        onClick && !active && "hover:border-line-strong",
    );
    return onClick ? (
        <button type="button" onClick={onClick} className={cls} aria-pressed={active}>
            {body}
        </button>
    ) : (
        <div className={cls}>{body}</div>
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
                className={cx(inputCls, "appearance-none pr-8")}
            >
                {children}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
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
            className="h-4 w-4 cursor-pointer rounded border-line-strong accent-[var(--color-brand)] disabled:cursor-not-allowed"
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
        <div role="radiogroup" aria-label={label} className={cx("flex rounded-md border border-line-strong bg-sunken p-0.5", disabled && "opacity-50")}>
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
                            "h-7 flex-1 rounded-[4px] px-3 text-[13px] font-medium transition-colors duration-100 disabled:cursor-not-allowed",
                            on ? "bg-canvas text-ink shadow-[0_0_0_1px_var(--color-line-strong)]" : "text-ink-3 hover:text-ink",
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
 * The real FilterDropdown: label above, placeholder when empty ("All
 * Campuses"), a checklist popover, and its own clear. Empty means all.
 */
export function FilterDropdown<T extends string | number>({
    label,
    icon,
    value,
    options,
    placeholder,
    onToggle,
    onClear,
}: {
    label: string;
    icon?: LucideIcon;
    value: T[];
    options: Array<{ id: T; label: string }>;
    placeholder: string;
    onToggle: (id: T) => void;
    onClear: () => void;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    const close = useCallback(() => setOpen(false), []);
    useDismiss(open, close, ref);
    const id = useId();
    const shown =
        value.length === 0
            ? placeholder
            : value.length === 1
              ? (options.find((o) => o.id === value[0])?.label ?? placeholder)
              : `${value.length} selected`;

    return (
        <div ref={ref} className="relative min-w-0">
            <FieldLabel htmlFor={id} icon={icon}>
                {label}
            </FieldLabel>
            <button
                id={id}
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                className={cx(
                    inputCls,
                    "flex items-center justify-between gap-2 text-left",
                    value.length > 0 ? "border-brand text-ink" : "text-ink-3",
                )}
            >
                <span className="truncate">{shown}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden />
            </button>
            {open && (
                <div className="absolute left-0 top-full z-40 mt-1 w-full min-w-[220px] rounded-lg border border-line bg-canvas p-1 shadow-float">
                    <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto">
                        {options.map((o) => {
                            const on = value.includes(o.id);
                            return (
                                <li key={String(o.id)}>
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={on}
                                        onClick={() => onToggle(o.id)}
                                        className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-ink hover:bg-sunken"
                                    >
                                        <span className={cx("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-brand bg-brand text-white" : "border-line-strong")}>
                                            {on && <Check className="h-3 w-3" aria-hidden />}
                                        </span>
                                        <span className="truncate">{o.label}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    {value.length > 0 && (
                        <div className="mt-1 border-t border-line pt-1">
                            <button type="button" onClick={onClear} className="h-7 w-full rounded-md px-2 text-left text-[12px] text-ink-2 hover:bg-sunken">
                                Clear {label.toLowerCase()}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// ─── Student search (GET /v1/students/search-simple in the real app) ─────────

export const STUDENT_SEARCH_PLACEHOLDER = "Search name, CC, GR, phone or guardian…";

export function StudentSearch({
    onPick,
    disabled,
    id,
    autoFocus,
}: {
    onPick: (s: Student) => void;
    disabled?: boolean;
    id?: string;
    autoFocus?: boolean;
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
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" aria-hidden />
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
                className={cx(inputCls, "pl-8 pr-8")}
            />
            {typing && q.trim() !== "" && <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-ink-3" aria-label="Searching" />}
            {open && q.trim() !== "" && !typing && (
                <div className="absolute left-0 right-0 top-full z-40 mt-1 rounded-lg border border-line bg-canvas p-1 shadow-float">
                    {results.length === 0 ? (
                        <p className="px-2 py-2 text-[13px] text-ink-3">No student matches “{q.trim()}”. Try a CC, GR or guardian name.</p>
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
                                        className={cx("flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left", i === cursor && "bg-sunken")}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate text-[13px] font-medium text-ink">{r.student.name}</span>
                                            <span className="block truncate text-[12px] text-ink-3">
                                                GR {r.student.gr} · {classById(r.student.class_id)?.description} {r.student.section} · {campusById(r.student.campus_id)?.code}
                                                {r.matchedOn && <span className="text-brand"> · matched {r.matchedOn}</span>}
                                            </span>
                                        </span>
                                        <span className="shrink-0 font-mono text-[12px] text-ink-3">CC {r.student.cc}</span>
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
            <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", c.dot)} aria-hidden />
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
            <div className="absolute inset-0 flex items-start justify-center overflow-y-auto bg-[rgba(15,42,71,0.32)] p-4 pt-10" onMouseDown={onClose}>
                <div
                    role="dialog"
                    aria-modal
                    aria-labelledby={titleId}
                    style={{ maxWidth: width }}
                    className="w-full rounded-lg border border-line bg-canvas shadow-float"
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                        <div className="flex min-w-0 items-start gap-3">
                            {Icon && (
                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-tint text-brand">
                                    <Icon className="h-4 w-4" aria-hidden />
                                </span>
                            )}
                            <div className="min-w-0">
                                <h2 id={titleId} className="text-[16px] font-semibold leading-6 text-ink">
                                    {title}
                                </h2>
                                {subtitle && <p className="text-[13px] text-ink-3">{subtitle}</p>}
                            </div>
                        </div>
                        <button type="button" onClick={onClose} className="rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Close">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <div className="px-5 py-4">{children}</div>
                    {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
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
            <div className="absolute inset-0 flex justify-end bg-[rgba(15,42,71,0.32)]" onMouseDown={onClose}>
                <aside
                    role="dialog"
                    aria-modal
                    aria-labelledby={titleId}
                    style={{ maxWidth: width }}
                    className="flex h-full w-full flex-col border-l border-line bg-canvas shadow-float"
                    onMouseDown={(e) => e.stopPropagation()}
                >
                    <div className="flex items-start justify-between gap-4 px-5 pb-3 pt-4">
                        <div className="min-w-0">
                            <h2 id={titleId} className="truncate text-[16px] font-semibold leading-6 text-ink">
                                {title}
                            </h2>
                            {subtitle && <p className="truncate text-[13px] text-ink-3">{subtitle}</p>}
                        </div>
                        <button type="button" onClick={onClose} className="rounded-md p-1 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Close">
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    {tabs}
                    <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-5 py-4">{children}</div>
                    {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
                </aside>
            </div>
        </Overlay>
    );
}

/** Underline tabs (DESIGN.md §6). */
export function UnderlineTabs<T extends string>({ tabs, value, onChange, className }: { tabs: Array<{ id: T; label: string; count?: number }>; value: T; onChange: (t: T) => void; className?: string }) {
    return (
        <div role="tablist" className={cx("flex gap-5 overflow-x-auto px-5", className)}>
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
                            "-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-[14px] font-medium capitalize transition-colors duration-100",
                            on ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink",
                        )}
                    >
                        {t.label}
                        {t.count != null && <span className="font-mono text-[12px] text-ink-3">{t.count}</span>}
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
                    <div key={t.id} className="flex items-start gap-2.5 rounded-lg border border-line bg-canvas px-3.5 py-2.5 text-[13px] text-ink shadow-float">
                        <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", t.tone === "ok" ? "bg-ok" : t.tone === "bad" ? "bg-bad" : "bg-brand")} aria-hidden />
                        <span>{t.text}</span>
                    </div>
                ))}
            </div>
        </ToastContext.Provider>
    );
}
