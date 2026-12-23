"use client";

// Things that open where they stand (DESIGN.md §6): a "…" menu that holds the
// actions a row or header has no room for, and a card that folds to one line.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Ellipsis, Loader2, type LucideIcon } from "lucide-react";
import { buttonCls, cx, Panel } from "./primitives";

export type MenuAction = {
    key: string;
    label: string;
    icon?: LucideIcon;
    onSelect: () => void;
    disabled?: boolean;
    /** One short line under the label: what it does, or why it is disabled. */
    hint?: string;
    tone?: "bad";
};

/**
 * A "…" button and its list of actions. The list is drawn over the page, so a
 * scrolling table never cuts it off. Renders nothing with no actions.
 */
export function ActionMenu({ label, items, busy, text }: { label: string; items: MenuAction[]; /** Shows a spinner while one of its actions runs. */ busy?: boolean; /** Words on the button, for a page header; without them it is a round icon. */ text?: string }) {
    const [open, setOpen] = useState(false);
    const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
    const button = useRef<HTMLButtonElement>(null);
    const menu = useRef<HTMLDivElement>(null);
    const id = useId();
    const close = useCallback((refocus = false) => {
        setOpen(false);
        setPlace(null);
        if (refocus) button.current?.focus();
    }, []);

    // Under the button: right edges lined up for a row's icon, left for a worded one in a header; above it when there is no room below.
    useLayoutEffect(() => {
        if (!open || !button.current || !menu.current) return;
        const b = button.current.getBoundingClientRect();
        const m = menu.current.getBoundingClientRect();
        const below = b.bottom + 6;
        const top = below + m.height > window.innerHeight - 8 ? Math.max(8, b.top - 6 - m.height) : below;
        setPlace({ top, left: Math.min(Math.max(8, text ? b.left : b.right - m.width), window.innerWidth - 8 - m.width) });
        menu.current.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true });
    }, [open, text]);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (!menu.current?.contains(t) && !button.current?.contains(t)) close();
        };
        const onScroll = (e: Event) => {
            if (!menu.current?.contains(e.target as Node)) close();
        };
        const onResize = () => close();
        document.addEventListener("mousedown", onDown);
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("resize", onResize);
        return () => {
            document.removeEventListener("mousedown", onDown);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", onResize);
        };
    }, [open, close]);

    const onKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Escape") {
            e.stopPropagation();
            close(true);
        } else if (e.key === "Tab") {
            close(true);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const all = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
            const at = all.indexOf(document.activeElement as HTMLButtonElement);
            all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
        }
    };

    if (items.length === 0) return null;
    const Icon = busy ? Loader2 : Ellipsis;
    return (
        <>
            <button
                ref={button}
                type="button"
                aria-label={label}
                title={label}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? id : undefined}
                onClick={(e) => {
                    e.stopPropagation();
                    if (open) close();
                    else setOpen(true);
                }}
                className={
                    text
                        ? buttonCls("secondary")
                        : cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-100 hover:bg-fill hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand", open && "bg-fill text-ink")
                }
            >
                <Icon className={cx("h-4 w-4", busy && "animate-spin")} aria-hidden />
                {text}
            </button>
            {open &&
                createPortal(
                    <div
                        ref={menu}
                        id={id}
                        role="menu"
                        aria-label={label}
                        onKeyDown={onKeyDown}
                        // React bubbles portal clicks to the row the button sits in.
                        onClick={(e) => e.stopPropagation()}
                        // Unplaced for one frame. Not visibility: hidden, which would refuse the focus.
                        style={place ?? { top: 0, left: 0, opacity: 0 }}
                        className="fixed z-[90] w-64 rounded-xl border border-line bg-canvas p-1.5 shadow-float"
                    >
                        {items.map(({ icon: ItemIcon, ...item }) => (
                            <button
                                key={item.key}
                                type="button"
                                role="menuitem"
                                disabled={item.disabled}
                                onClick={() => {
                                    close(true);
                                    item.onSelect();
                                }}
                                className={cx(
                                    "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-100 hover:bg-sunken focus-visible:bg-sunken focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
                                    item.tone === "bad" ? "text-bad" : "text-ink",
                                )}
                            >
                                {ItemIcon && <ItemIcon className={cx("mt-0.5 h-4 w-4 shrink-0", item.tone !== "bad" && "text-ink-3")} aria-hidden />}
                                <span className="min-w-0">
                                    <span className="block text-[13px] font-medium leading-5">{item.label}</span>
                                    {item.hint && <span className="block text-[12px] leading-4 text-ink-3">{item.hint}</span>}
                                </span>
                            </button>
                        ))}
                    </div>,
                    document.body,
                )}
        </>
    );
}

/**
 * A card that folds to one line: its title, a few words on what is inside, and
 * a chevron. For a list or controls people need now and then, not every visit.
 */
export function FoldPanel({
    icon: Icon,
    tone = "neutral",
    title,
    summary,
    aside,
    open,
    onToggle,
    children,
    className,
}: {
    icon?: LucideIcon;
    /** "warn" colours the icon: something in here waits for a decision. */
    tone?: "neutral" | "warn";
    title: string;
    summary?: ReactNode;
    /** Controls on the right that work whether or not it is open. */
    aside?: ReactNode;
    open: boolean;
    onToggle: () => void;
    children: ReactNode;
    className?: string;
}) {
    const id = useId();
    return (
        <Panel className={cx("overflow-hidden", className)}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pr-3">
                <button
                    type="button"
                    onClick={onToggle}
                    aria-expanded={open}
                    aria-controls={open ? id : undefined}
                    className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
                >
                    {Icon && <Icon className={cx("h-4 w-4 shrink-0", tone === "warn" ? "text-warn" : "text-ink-3")} aria-hidden />}
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5">
                        <span className="text-[14px] font-semibold text-ink">{title}</span>
                        {summary && <span className="text-[13px] text-ink-2">{summary}</span>}
                    </span>
                    <ChevronDown className={cx("h-4 w-4 shrink-0 text-ink-3", open && "rotate-180")} aria-hidden />
                </button>
                {aside}
            </div>
            {open && (
                <div id={id} className="border-t border-line">
                    {children}
                </div>
            )}
        </Panel>
    );
}
