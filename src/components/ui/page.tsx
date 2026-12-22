"use client";

// A page's opening (DESIGN.md §5): where it sits, a bold title, one sentence,
// the actions on the right, and an optional row of stat tiles under it.
import { usePathname } from "next/navigation";
import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import { NAV_MODULES } from "@/lib/nav-config";
import { cx } from "./primitives";

/** "Finance / Academic Fees" for a page in the nav, from its path. */
export function crumbForPath(pathname: string): string {
    for (const m of NAV_MODULES) {
        const item = m.items.find((i) => i.href === pathname);
        if (item) return item.group ? `${m.name} / ${item.group}` : m.name;
    }
    return "";
}

/**
 * What the app shell lends a page header: its Back button, its notifications
 * bell, and `claim`, which tells the shell a header is showing them so the
 * shell drops its own fallback bar (pages not yet on the kit keep that bar).
 */
export const PageChromeContext = createContext<{ back: ReactNode; bell: ReactNode; claim: () => () => void } | null>(null);

/**
 * Tells the shell this page shows Back and the bell in its own header. PageHeader
 * calls it; a page that renders its header only once data is in (Home, the
 * module tiles) calls it too, so the shell's fallback bar never flashes.
 */
export function useClaimPageChrome() {
    const claim = useContext(PageChromeContext)?.claim;
    // Before paint, so the fallback bar is gone in the first frame.
    useLayoutEffect(() => claim?.(), [claim]);
}

export function PageHeader({
    eyebrow,
    title,
    subtitle,
    actions,
    aside,
    tiles,
}: {
    /** Overrides the breadcrumb worked out from the path. */
    eyebrow?: string;
    title: string;
    /** One sentence on what the page is for. Not a paragraph. */
    subtitle?: ReactNode;
    /** Buttons on the right. At most one is variant "cta". */
    actions?: ReactNode;
    /** Beside the title, e.g. a mode tag. */
    aside?: ReactNode;
    /** StatCard tiles, in a row under the header. */
    tiles?: ReactNode;
}) {
    const pathname = usePathname();
    const trail = eyebrow ?? crumbForPath(pathname ?? "");
    const chrome = useContext(PageChromeContext);
    useClaimPageChrome();
    return (
        <div className="space-y-6">
            <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
                <div className="min-w-0">
                    {(chrome?.back || trail) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            {chrome?.back}
                            {trail && <p className="text-[13px] text-ink-3">{trail}</p>}
                        </div>
                    )}
                    <div className={cx("flex flex-wrap items-center gap-3", chrome?.back ? "mt-3" : trail && "mt-1.5")}>
                        <h1 className="text-[24px] font-bold leading-8 tracking-[-0.025em] text-ink sm:text-[30px] sm:leading-9">{title}</h1>
                        {aside}
                    </div>
                    {subtitle && <p className="mt-1 max-w-[680px] text-[14px] leading-5 text-ink-2">{subtitle}</p>}
                </div>
                {(actions || chrome?.bell) && (
                    <div className="flex flex-wrap items-center gap-2">
                        {actions}
                        {chrome?.bell}
                    </div>
                )}
            </header>
            {tiles && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">{tiles}</div>}
        </div>
    );
}

const TILE_TONES = { peach: "bg-highlight-tint", blue: "bg-brand-tint", green: "bg-ok-tint", neutral: "bg-sunken" } as const;
export type TileTone = keyof typeof TILE_TONES;

/**
 * A flat tinted stat tile: label, a bold figure, an optional bar and note.
 * The page's headline figure is peach, the next blue, the rest neutral; green
 * only for good news. A clickable tile filters the page and gets an ink ring
 * when chosen.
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
    loading,
    title,
    size = "sm",
}: {
    /**
     * "lg" for overview pages (Home, a module's tiles page): a big figure.
     * "sm", the default, for working pages: the figure and its note on one
     * line, so the numbers sit above the work instead of in front of it.
     */
    size?: "lg" | "sm";
    /** A tooltip: what the figure counts, or the detail behind it. */
    title?: string;
    label: string;
    value: ReactNode;
    sub?: ReactNode;
    tone?: TileTone;
    /** Colour the figure when it needs action. */
    valueTone?: "bad";
    /** 0–1: draws an orange bar under the figure. */
    progress?: number;
    active?: boolean;
    onClick?: () => void;
    loading?: boolean;
}) {
    const big = size === "lg";
    const figure = cx("block min-w-0 max-w-full truncate font-bold tabular-nums", big ? "text-[26px] leading-8 tracking-[-0.02em]" : "text-[18px] leading-6 tracking-[-0.01em]", valueTone === "bad" ? "text-bad" : "text-ink");
    const body = (
        <>
            <span className={cx("block font-medium text-ink-2", big ? "text-[13px]" : "text-[12px]")}>{label}</span>
            {loading ? (
                <span className={cx("block animate-pulse rounded-md bg-canvas", big ? "mt-2 h-8 w-24" : "mt-1 h-6 w-20")} aria-label="Loading" />
            ) : big ? (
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
    const cls = cx("flex min-w-0 flex-col rounded-xl text-left", big ? "px-5 py-4" : "px-4 py-3", TILE_TONES[tone], active && "ring-2 ring-inset ring-brand-ink");
    return onClick ? (
        <button type="button" title={title} onClick={onClick} aria-pressed={active} className={cx(cls, !active && "hover:ring-1 hover:ring-inset hover:ring-line-strong")}>
            {body}
        </button>
    ) : (
        <div title={title} className={cls}>
            {body}
        </div>
    );
}
