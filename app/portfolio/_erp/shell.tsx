"use client";

// The ERP frame: a light grey frame holding the sidebar (the TAFSync logo, Home
// and one item per module with the open module's live pages under it, then
// the signed-in user and Sign out at the foot) and a white rounded panel the page scrolls in, with a docked
// right sidebar for a page's filters panel. A click on the sidebar's empty grey
// space folds it to an icon rail and back. Each page draws its own header,
// with the breadcrumb the shell works out from the path. It runs full screen
// under /portfolio/erp, or inside a window on a case-study page. Where the
// sidebar has no room (phones, and a case-study window below lg), a slim grey
// bar with a menu button takes its place and opens it as a drawer, and the
// white panel runs the full width.
import Image from "next/image";
import Link from "next/link";
import LogoImage from "@/public/logo.png";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Home, Lock, LogOut, Maximize2, Menu, X } from "lucide-react";
import { cx } from "../_components/ui";
import { DEMO_USER } from "./fixtures";
import { ERP_BASE, LIVE_PATHS, MODULES, erpLink, itemForPath, moduleById, moduleForPath } from "./nav";
import { CrumbContext, OverlayRootContext, SideSlotContext, ToastProvider } from "./ui";

const initials = (name: string) =>
    name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

/** Full screen only: reads the URL, so it must sit under a Suspense boundary. */
function useLocationFromUrl(): { active: string | null; path: string } {
    const pathname = usePathname();
    const params = useSearchParams();
    const path = pathname.startsWith(ERP_BASE) ? pathname.slice(ERP_BASE.length) || "/" : pathname;
    if (path === "/home" || path === "/") return { active: "home", path };
    if (path === "/dashboard") return { active: params.get("module"), path };
    return { active: moduleForPath(path)?.id ?? null, path };
}

/** "Finance / Academic fees": the module, and the tile's group when it has one. */
function crumbFor(active: string | null, path: string) {
    if (active === "home") return "Home";
    if (path === "/dashboard") return "Modules";
    const mod = moduleById(active)?.name;
    const group = itemForPath(path)?.group;
    return [mod, group].filter(Boolean).join(" / ");
}

/** Remembers, per browser, whether the full-screen ERP's sidebar is folded to its icon rail. */
const RAIL_KEY = "tafs_portfolio_sidebar_collapsed";
const RAIL_EVENT = "tafs-portfolio-rail";
const readRail = () => {
    try {
        return window.localStorage.getItem(RAIL_KEY) === "1";
    } catch {
        return false;
    }
};
const subscribeRail = (onChange: () => void) => {
    window.addEventListener("storage", onChange);
    window.addEventListener(RAIL_EVENT, onChange);
    return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(RAIL_EVENT, onChange);
    };
};

/**
 * The fold's motion (DESIGN.md §7): the width slides and labels fade, 200ms.
 * On only once the person has toggled, so a remembered fold never animates
 * on load.
 */
const foldMotion = (on: boolean, props: string) => (on ? `${props} duration-200 ease-out motion-reduce:transition-none` : "");

/**
 * Every icon sits on one column, 36px in, the centre of the 72px rail, so
 * folding moves nothing but the labels: on the rail they fade out and the
 * tooltip takes over; screen readers still read them.
 */
function SideItem({ href, label, icon: Icon, active, sub, rail = false, motion = false }: { href: string; label: string; icon: typeof Home; active: boolean; sub?: boolean; rail?: boolean; motion?: boolean }) {
    return (
        <Link
            href={href}
            aria-current={active ? "page" : undefined}
            title={rail ? label : undefined}
            className={cx(
                "flex items-center gap-3 overflow-hidden rounded-[10px] text-[13px] transition-colors duration-100",
                sub ? "h-8 pl-10 pr-3" : "h-10 pl-[15px] pr-3 font-medium",
                active
                    ? sub
                        ? "font-semibold text-ink"
                        : "bg-canvas font-semibold text-ink shadow-thumb"
                    : sub
                      ? "text-ink-2 hover:text-ink"
                      : "text-ink-2 hover:bg-frame-2 hover:text-ink",
            )}
        >
            {!sub && <Icon className={cx("h-[18px] w-[18px] shrink-0", active && "text-brand")} aria-hidden />}
            {sub && <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", active ? "bg-highlight" : "bg-line-strong")} aria-hidden />}
            <span className={cx("truncate", rail && "opacity-0", foldMotion(motion, "transition-opacity"))}>{label}</span>
        </Link>
    );
}

/**
 * The sidebar: brand, modules (the open one lists its live pages), then the
 * signed-in user and sign out at the foot. The logo sits straight on the
 * frame: no tile or card behind it. With `onToggle` (beside the panel, not in
 * the drawer) a click on its empty grey space folds it to a 72px icon rail
 * and back; links, buttons and `data-sidebar-keep` keep their own job. On the
 * rail the open module's pages fold away; unfold to reach them. `motion`
 * slides the fold (see `foldMotion`).
 */
function Sidebar({ active, path, rail = false, motion = false, onToggle, className }: { active: string | null; path: string; rail?: boolean; motion?: boolean; onToggle?: () => void; className?: string }) {
    return (
        <nav
            aria-label="Modules"
            onClick={
                onToggle
                    ? (e) => {
                          if ((e.target as HTMLElement).closest("a, button, [data-sidebar-keep]")) return;
                          onToggle();
                      }
                    : undefined
            }
            className={cx("relative flex shrink-0", onToggle && "group/side cursor-pointer", className ?? (rail ? "w-[72px]" : "w-[232px]"), foldMotion(motion, "transition-[width]"))}
        >
            {/* The body clips what the fold squeezes; the handle sits outside it. */}
            <div className="flex w-full min-w-0 flex-col gap-6 overflow-hidden px-3 pb-4 pt-5">
                <Link href={erpLink("/home")} title={rail ? "TAFSync home" : undefined} className="flex items-center gap-3 px-1">
                    <Image src={LogoImage} alt="" className="h-10 w-10 shrink-0 object-contain" priority unoptimized />
                    <span className={cx("min-w-0 leading-none", rail && "opacity-0", foldMotion(motion, "transition-opacity"))}>
                        <span className="block truncate text-[17px] font-bold tracking-[-0.01em] text-ink">TAFSync</span>
                        <span className="mt-1 block truncate text-[11px] text-ink-2">All-in-one portal</span>
                    </span>
                </Link>
                <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                    <SideItem href={erpLink("/home")} label="Home" icon={Home} active={active === "home"} rail={rail} motion={motion} />
                    {MODULES.map((m) => {
                        const open = active === m.id;
                        const live = m.items.filter((i) => LIVE_PATHS.has(i.href));
                        return (
                            <div key={m.id}>
                                <SideItem href={erpLink(`/dashboard?module=${m.id}`)} label={m.rail} icon={m.icon} active={open} rail={rail} motion={motion} />
                                {/* The open module's pages fold away on the rail (height to 0, out of tab order). */}
                                {open && live.length > 0 && (
                                    <div inert={rail} className={cx("grid", rail ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]", foldMotion(motion, "transition-[grid-template-rows,opacity]"))}>
                                        <div className="min-h-0 overflow-hidden">
                                            <div className="mb-1 mt-1 space-y-0.5">
                                                {live.map((i) => (
                                                    <SideItem key={i.href} href={erpLink(i.href)} label={i.name} icon={i.icon} active={path === i.href} sub />
                                                ))}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
                {/* Who is signed in, then sign out, at the foot of the sidebar. */}
                <div className="space-y-2">
                    {/* On the rail the card's white and hairline fade and the
                        avatar glides 7px onto the icon column. */}
                    <div
                        data-sidebar-keep
                        title={rail ? `${DEMO_USER.fullName} · ${DEMO_USER.roleLabel}` : undefined}
                        className={cx(
                            "flex cursor-default items-center gap-3 overflow-hidden rounded-xl border p-3",
                            rail ? "border-transparent bg-transparent" : "border-line bg-canvas",
                            foldMotion(motion, "transition-[background-color,border-color]"),
                        )}
                    >
                        <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[12px] font-semibold text-white", rail && "-translate-x-[7px]", foldMotion(motion, "transition-transform"))}>
                            {initials(DEMO_USER.fullName)}
                        </span>
                        <span className={cx("min-w-0 leading-tight", rail && "opacity-0", foldMotion(motion, "transition-opacity"))}>
                            <span className="block truncate text-[13px] font-semibold text-ink">{DEMO_USER.fullName}</span>
                            <span className="block truncate text-[12px] text-ink-3">{DEMO_USER.roleLabel}</span>
                        </span>
                    </div>
                    <Link
                        href="/portfolio"
                        title="Sign out of the demo and go back to the portfolio"
                        className="flex h-10 items-center gap-3 overflow-hidden rounded-[10px] pl-[15px] pr-3 text-[13px] font-medium text-ink-2 transition-colors duration-100 hover:bg-frame-2 hover:text-ink"
                    >
                        <LogOut className="h-[18px] w-[18px] shrink-0" aria-hidden />
                        <span className={cx("truncate", rail && "opacity-0", foldMotion(motion, "transition-opacity"))}>Sign out</span>
                    </Link>
                    <p className={cx("truncate px-3 text-[11px] text-ink-2", rail && "opacity-0", foldMotion(motion, "transition-opacity"))}>Mini ERP · made-up data</p>
                </div>
            </div>
            {onToggle && (
                <button
                    type="button"
                    onClick={onToggle}
                    aria-expanded={!rail}
                    aria-label={rail ? "Expand the sidebar" : "Collapse the sidebar"}
                    title={rail ? "Expand the sidebar" : "Collapse the sidebar"}
                    className="absolute -right-3 top-7 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-canvas text-ink-2 opacity-0 shadow-thumb transition-opacity duration-100 hover:text-ink focus-visible:opacity-100 group-hover/side:opacity-100 pointer-coarse:opacity-100"
                >
                    {rail ? <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden /> : <ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden />}
                </button>
            )}
        </nav>
    );
}

/** Where there is no room for the sidebar: a slim grey bar with the menu button, the brand and who is signed in. */
function TopBar({ className, open, menuId, onMenu, buttonRef }: { className: string; open: boolean; menuId: string; onMenu: () => void; buttonRef: RefObject<HTMLButtonElement | null> }) {
    return (
        <div className={cx("flex h-12 shrink-0 items-center gap-2 px-2", className)}>
            <button
                ref={buttonRef}
                type="button"
                onClick={onMenu}
                aria-label="Open the menu"
                aria-expanded={open}
                aria-controls={menuId}
                className="flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-2 transition-colors duration-100 hover:bg-frame-2 hover:text-ink"
            >
                <Menu className="h-5 w-5" aria-hidden />
            </button>
            <Link href={erpLink("/home")} className="flex min-w-0 items-center gap-2">
                <Image src={LogoImage} alt="" className="h-8 w-8 shrink-0 object-contain" priority unoptimized />
                <span className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">TAFSync</span>
            </Link>
            <span title={`${DEMO_USER.fullName} · ${DEMO_USER.roleLabel}`} className="ml-auto mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[11px] font-semibold text-white">
                {initials(DEMO_USER.fullName)}
            </span>
        </div>
    );
}

/** The sidebar as a drawer over the frame, opened from the top bar. Esc, the backdrop or a link closes it. */
function MenuDrawer({ id, active, path, onClose }: { id: string; active: string | null; path: string; onClose: () => void }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onClose]);
    return (
        <div className="absolute inset-0 z-50 flex bg-black/25" onMouseDown={onClose}>
            <div
                id={id}
                role="dialog"
                aria-modal
                aria-label="Menu"
                className="relative flex h-full w-[264px] max-w-[85%] rounded-r-[14px] bg-frame shadow-window"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                    if ((e.target as HTMLElement).closest("a")) onClose();
                }}
            >
                <Sidebar active={active} path={path} className="w-full min-w-0" />
                <button
                    type="button"
                    autoFocus
                    onClick={onClose}
                    aria-label="Close the menu"
                    className="absolute right-3 top-[22px] flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas text-ink-2 transition-colors duration-100 hover:text-ink"
                >
                    <X className="h-4 w-4" strokeWidth={2.5} aria-hidden />
                </button>
            </div>
        </div>
    );
}

/**
 * Where the sidebar shows, per mode: from md full screen, from lg in a
 * case-study window (narrower than the screen). Below that, the top bar.
 */
const LAYOUT = {
    full: { frame: "flex-col md:flex-row", side: "hidden md:flex", bar: "md:hidden", panel: "md:my-3 md:ml-0 md:mr-3 md:rounded-2xl md:border-b" },
    window: { frame: "flex-col lg:flex-row", side: "hidden lg:flex", bar: "lg:hidden", panel: "lg:my-3 lg:ml-0 lg:mr-3 lg:rounded-2xl lg:border-b" },
} as const;

/** Grey frame: sidebar and a white panel the page scrolls in, plus an overlay layer for modals and drawers. */
export function ErpShell({ children, mode, moduleId, path }: { children: ReactNode; mode: "full" | "window"; moduleId?: string; path?: string }) {
    // A case-study window is told its module and path, so it never reads the
    // URL and prerenders without a Suspense boundary.
    return mode === "full" ? (
        <FullShell>{children}</FullShell>
    ) : (
        <ShellFrame mode="window" active={moduleId ?? null} path={path ?? ""}>
            {children}
        </ShellFrame>
    );
}

function FullShell({ children }: { children: ReactNode }) {
    const { active, path } = useLocationFromUrl();
    return (
        <ShellFrame mode="full" active={active} path={path}>
            {children}
        </ShellFrame>
    );
}

function ShellFrame({ children, mode, active, path }: { children: ReactNode; mode: "full" | "window"; active: string | null; path: string }) {
    const [overlay, setOverlay] = useState<HTMLElement | null>(null);
    const overlayRef = useCallback((el: HTMLDivElement | null) => setOverlay(el), []);
    const [side, setSide] = useState<HTMLElement | null>(null);
    const sideRef = useCallback((el: HTMLDivElement | null) => setSide(el), []);
    // A docked sidebar needs the page beside it to keep about 760px.
    const sheetRef = useRef<HTMLDivElement>(null);
    const [fits, setFits] = useState(false);
    useEffect(() => {
        const el = sheetRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setFits(entry.contentRect.width >= 1080));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Phones: the sidebar folds into a drawer behind the top bar's menu button.
    const [menu, setMenu] = useState(false);
    const menuId = useId();
    const menuButton = useRef<HTMLButtonElement>(null);
    const closeMenu = useCallback(() => {
        setMenu(false);
        menuButton.current?.focus();
    }, []);
    const layout = LAYOUT[mode];

    // Where the sidebar shows, it folds to a 72px icon rail: a click on its
    // empty grey space, or the round handle on its edge (the keyboard way).
    // Full screen remembers the choice per browser; a case-study window always
    // opens unfolded and keeps its own. Where storage is blocked, it still
    // toggles for this visit.
    const storedRail = useSyncExternalStore(subscribeRail, readRail, () => false);
    const [ownRail, setOwnRail] = useState<boolean | null>(null);
    const rail = ownRail ?? (mode === "full" ? storedRail : false);
    const [railMoves, setRailMoves] = useState(false);
    const toggleRail = useCallback(() => {
        setRailMoves(true);
        if (mode === "full") {
            try {
                window.localStorage.setItem(RAIL_KEY, rail ? "0" : "1");
                window.dispatchEvent(new Event(RAIL_EVENT));
                return;
            } catch {
                // fall through: fold for this visit only
            }
        }
        setOwnRail(!rail);
    }, [mode, rail]);

    return (
        <OverlayRootContext.Provider value={overlay}>
            <CrumbContext.Provider value={crumbFor(active, path)}>
                <SideSlotContext.Provider value={{ el: side, fits }}>
                    <div className={cx("relative flex bg-frame", layout.frame, mode === "full" ? "h-dvh" : "h-[min(860px,88vh)] min-h-[580px]")}>
                        <ToastProvider>
                            <TopBar className={layout.bar} open={menu} menuId={menuId} onMenu={() => setMenu(true)} buttonRef={menuButton} />
                            <div className={layout.side}>
                                <Sidebar active={active} path={path} rail={rail} motion={railMoves} onToggle={toggleRail} />
                            </div>
                            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                                <div ref={sheetRef} className={cx("flex min-h-0 flex-1 overflow-hidden rounded-t-2xl border border-b-0 border-line bg-canvas", layout.panel)}>
                                    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                                        <div className={cx("mx-auto max-w-[1600px]", mode === "full" ? "p-4 md:p-7 lg:p-8" : "p-4 md:p-6")}>{children}</div>
                                    </main>
                                    {/* The docked sidebar: a page's filters panel portals in here. */}
                                    <div ref={sideRef} className="w-[324px] shrink-0 overflow-y-auto py-3 pr-3 empty:hidden" />
                                </div>
                            </div>
                            {menu && <MenuDrawer id={menuId} active={active} path={path} onClose={closeMenu} />}
                            <div ref={overlayRef} className="pointer-events-none absolute inset-0 z-50 [&>*]:pointer-events-auto" />
                        </ToastProvider>
                    </div>
                </SideSlotContext.Provider>
            </CrumbContext.Provider>
        </OverlayRootContext.Provider>
    );
}

/** The ERP inside a browser-window frame, for the case-study pages. */
export function ErpWindow({ path, moduleId, children }: { path: string; moduleId?: string; children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-xl border border-line bg-canvas shadow-window">
            <div className="flex h-11 items-center gap-3 border-b border-line bg-sunken px-4">
                <span className="flex w-12 shrink-0 gap-1.5 sm:w-24" aria-hidden>
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </span>
                <div className="mx-auto flex h-7 min-w-0 max-w-[380px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-fill px-2.5 text-[12px] text-ink-2">
                    <Lock className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="truncate">tafs.cloud{path}</span>
                </div>
                <Link href={erpLink(path)} aria-label="Open this page full screen" className="flex w-12 shrink-0 items-center justify-end gap-1.5 text-[12px] font-medium text-ink-2 hover:text-brand sm:w-24" title="Open this page in the full-screen mini ERP">
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                    <span className="hidden sm:inline">Full screen</span>
                </Link>
            </div>
            <ErpShell mode="window" moduleId={moduleId} path={path}>
                {children}
            </ErpShell>
        </div>
    );
}
