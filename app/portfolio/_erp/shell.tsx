"use client";

// The ERP frame: a navy frame holding the sidebar (TAFSync, the signed-in
// user, Home and one item per module with the open module's live pages under
// it, Sign out) and a white rounded panel the page scrolls in, with a docked
// right sidebar for a page's filters panel. Each page draws its own header,
// with the breadcrumb the shell works out from the path. It runs full screen
// under /portfolio/erp, or inside a window on a case-study page.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Home, Lock, LogOut, Maximize2 } from "lucide-react";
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
                        ? "font-semibold text-white"
                        : "bg-canvas font-semibold text-brand-ink"
                    : sub
                      ? "text-on-brand-2 hover:text-white"
                      : "text-on-brand hover:bg-brand-ink-2 hover:text-white",
            )}
        >
            {!sub && <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden />}
            {sub && <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", active ? "bg-highlight" : "bg-brand-line")} aria-hidden />}
            <span className="truncate">{label}</span>
        </Link>
    );
}

/** The sidebar: brand, the signed-in user, modules (the open one lists its live pages), sign out. */
function Sidebar({ active, path }: { active: string | null; path: string }) {
    return (
        <nav aria-label="Modules" className="flex w-[232px] shrink-0 flex-col gap-6 px-3 pb-4 pt-5">
            <Link href={erpLink("/home")} className="flex items-center gap-3 px-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-canvas text-[16px] font-bold text-brand-ink">T</span>
                <span className="leading-none">
                    <span className="block text-[17px] font-bold tracking-[-0.01em] text-white">TAFSync</span>
                    <span className="mt-1 block text-[11px] text-on-brand-2">All-in-one portal</span>
                </span>
            </Link>
            <div className="flex items-center gap-3 rounded-xl bg-brand-ink-2 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[12px] font-semibold text-white">{initials(DEMO_USER.fullName)}</span>
                <span className="min-w-0 leading-tight">
                    <span className="block truncate text-[13px] font-semibold text-white">{DEMO_USER.fullName}</span>
                    <span className="block truncate text-[12px] text-on-brand-2">{DEMO_USER.roleLabel}</span>
                </span>
            </div>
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
            <div>
                <Link href="/portfolio" title="Sign out of the demo and go back to the portfolio" className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium text-on-brand transition-colors duration-100 hover:bg-brand-ink-2 hover:text-white">
                    <LogOut className="h-[18px] w-[18px]" aria-hidden />
                    Sign out
                </Link>
                <p className="mt-2 px-3 text-[11px] text-on-brand-2">Mini ERP · made-up data</p>
            </div>
        </nav>
    );
}

/** Phones: the modules as a strip under the panel. */
function BottomRail({ active }: { active: string | null }) {
    const items = [{ id: "home", href: erpLink("/home"), label: "Home", icon: Home }, ...MODULES.map((m) => ({ id: m.id, href: erpLink(`/dashboard?module=${m.id}`), label: m.rail, icon: m.icon }))];
    return (
        <nav aria-label="Modules" className="flex gap-1 overflow-x-auto px-2 pb-2">
            {items.map((m) => (
                <Link key={m.id} href={m.href} aria-current={active === m.id ? "page" : undefined} className={cx("flex w-[64px] shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-2", active === m.id ? "bg-canvas text-brand-ink" : "text-on-brand")}>
                    <m.icon className="h-5 w-5" aria-hidden />
                    <span className="text-[10px] font-medium leading-tight">{m.label}</span>
                </Link>
            ))}
        </nav>
    );
}

/** Navy frame: sidebar and a white panel the page scrolls in, plus an overlay layer for modals and drawers. */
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

    return (
        <OverlayRootContext.Provider value={overlay}>
            <CrumbContext.Provider value={crumbFor(active, path)}>
                <SideSlotContext.Provider value={{ el: side, fits }}>
                    <div className={cx("relative flex bg-brand-ink", mode === "full" ? "h-dvh" : "h-[min(860px,88vh)] min-h-[580px]")}>
                        <ToastProvider>
                            <div className={cx(mode === "full" ? "hidden md:flex" : "hidden lg:flex")}>
                                <Sidebar active={active} path={path} />
                            </div>
                            <div className="flex min-w-0 flex-1 flex-col">
                                <div ref={sheetRef} className="m-2 flex min-h-0 flex-1 overflow-hidden rounded-2xl bg-canvas md:my-3 md:ml-0 md:mr-3">
                                    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
                                        <div className={cx("mx-auto max-w-[1600px]", mode === "full" ? "p-4 md:p-7 lg:p-8" : "p-4 md:p-6")}>{children}</div>
                                    </main>
                                    {/* The docked sidebar: a page's filters panel portals in here. */}
                                    <div ref={sideRef} className="w-[324px] shrink-0 overflow-y-auto py-3 pr-3 empty:hidden" />
                                </div>
                                {mode === "full" && (
                                    <div className="md:hidden">
                                        <BottomRail active={active} />
                                    </div>
                                )}
                            </div>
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
                <span className="flex w-24 gap-1.5" aria-hidden>
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </span>
                <div className="mx-auto flex h-7 min-w-0 max-w-[380px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-fill px-2.5 text-[12px] text-ink-2">
                    <Lock className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="truncate">tafs.cloud{path}</span>
                </div>
                <Link href={erpLink(path)} className="flex w-24 items-center justify-end gap-1.5 text-[12px] font-medium text-ink-2 hover:text-brand" title="Open this page in the full-screen mini ERP">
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
