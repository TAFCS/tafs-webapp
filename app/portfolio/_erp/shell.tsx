"use client";

// The ERP frame: a light grey frame holding the sidebar (the TAFSync logo, Home
// and one item per module with the open module's live pages under it, then
// the signed-in user and Sign out at the foot) and a white rounded panel the page scrolls in, with a docked
// right sidebar for a page's filters panel. Each page draws its own header,
// with the breadcrumb the shell works out from the path. It runs full screen
// under /portfolio/erp, or inside a window on a case-study page. Where the
// sidebar has no room (phones, and a case-study window below lg), a slim grey
// bar with a menu button takes its place and opens it as a drawer, and the
// white panel runs the full width.
import Image from "next/image";
import Link from "next/link";
import LogoImage from "@/public/logo.png";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Home, Lock, LogOut, Maximize2, Menu, X } from "lucide-react";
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

function SideItem({ href, label, icon: Icon, active, sub }: { href: string; label: string; icon: typeof Home; active: boolean; sub?: boolean }) {
    return (
        <Link
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
                "flex items-center gap-3 rounded-[10px] text-[13px] transition-colors duration-100",
                sub ? "h-8 pl-10 pr-3" : "h-10 px-3 font-medium",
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
            <span className="truncate">{label}</span>
        </Link>
    );
}

/**
 * The sidebar: brand, modules (the open one lists its live pages), then the
 * signed-in user and sign out at the foot. The logo always sits on white: a
 * white brand card, which in the drawer stops short of the close button.
 */
function Sidebar({ active, path, className = "w-[232px]", drawer = false }: { active: string | null; path: string; className?: string; drawer?: boolean }) {
    return (
        <nav aria-label="Modules" className={cx("flex shrink-0 flex-col gap-6 px-3 pb-4 pt-5", className)}>
            <Link
                href={erpLink("/home")}
                className={cx("flex items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 transition-colors duration-100 hover:border-line-strong", drawer && "mr-12")}
            >
                <Image src={LogoImage} alt="" className="h-10 w-10 shrink-0 object-contain" priority unoptimized />
                <span className="min-w-0 leading-none">
                    <span className="block truncate text-[17px] font-bold tracking-[-0.01em] text-ink">TAFSync</span>
                    <span className="mt-1 block truncate text-[11px] text-ink-3">All-in-one portal</span>
                </span>
            </Link>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                <SideItem href={erpLink("/home")} label="Home" icon={Home} active={active === "home"} />
                {MODULES.map((m) => {
                    const open = active === m.id;
                    const live = m.items.filter((i) => LIVE_PATHS.has(i.href));
                    return (
                        <div key={m.id}>
                            <SideItem href={erpLink(`/dashboard?module=${m.id}`)} label={m.rail} icon={m.icon} active={open} />
                            {open && live.length > 0 && (
                                <div className="mb-1 mt-1 space-y-0.5">
                                    {live.map((i) => (
                                        <SideItem key={i.href} href={erpLink(i.href)} label={i.name} icon={i.icon} active={path === i.href} sub />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
            {/* Who is signed in, then sign out, at the foot of the sidebar. */}
            <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas p-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[12px] font-semibold text-white">{initials(DEMO_USER.fullName)}</span>
                    <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[13px] font-semibold text-ink">{DEMO_USER.fullName}</span>
                        <span className="block truncate text-[12px] text-ink-3">{DEMO_USER.roleLabel}</span>
                    </span>
                </div>
                <Link href="/portfolio" title="Sign out of the demo and go back to the portfolio" className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium text-ink-2 transition-colors duration-100 hover:bg-frame-2 hover:text-ink">
                    <LogOut className="h-[18px] w-[18px]" aria-hidden />
                    Sign out
                </Link>
                <p className="px-3 text-[11px] text-ink-2">Mini ERP · made-up data</p>
            </div>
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
            <Link href={erpLink("/home")} className="flex h-9 min-w-0 items-center gap-2 rounded-[10px] border border-line bg-canvas pl-1 pr-3">
                <Image src={LogoImage} alt="" className="h-7 w-7 shrink-0 object-contain" priority unoptimized />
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
                <Sidebar active={active} path={path} className="w-full min-w-0" drawer />
                <button
                    type="button"
                    autoFocus
                    onClick={onClose}
                    aria-label="Close the menu"
                    className="absolute right-3 top-[33px] flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas text-ink-2 transition-colors duration-100 hover:text-ink"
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

    return (
        <OverlayRootContext.Provider value={overlay}>
            <CrumbContext.Provider value={crumbFor(active, path)}>
                <SideSlotContext.Provider value={{ el: side, fits }}>
                    <div className={cx("relative flex bg-frame", layout.frame, mode === "full" ? "h-dvh" : "h-[min(860px,88vh)] min-h-[580px]")}>
                        <ToastProvider>
                            <TopBar className={layout.bar} open={menu} menuId={menuId} onMenu={() => setMenu(true)} buttonRef={menuButton} />
                            <div className={layout.side}>
                                <Sidebar active={active} path={path} />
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
