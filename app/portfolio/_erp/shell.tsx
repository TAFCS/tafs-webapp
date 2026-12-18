"use client";

// The ERP frame, mirrored from app/(dashboard)/layout.tsx and
// components/layout/global-header.tsx: an 80px module rail (Home, then one
// item per module, the user and sign-out at the bottom) and a header with the
// active module on the left, TAFSync in the middle and the user and bell on
// the right. It runs full screen under /portfolio/erp, or inside a window on
// a case-study page.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, Home, Lock, LogOut, Maximize2 } from "lucide-react";
import { cx } from "../_components/ui";
import { DEMO_USER } from "./fixtures";
import { ERP_BASE, MODULES, erpLink, moduleById, moduleForPath } from "./nav";
import { OverlayRootContext, ToastProvider } from "./ui";

const NOTIFICATIONS = [
    { title: "Voucher held for release", body: "VCH-20500 for Hamza Qureshi (fee date 10 Jan 2027) is waiting in Pending Release.", at: "Today, 3:22 pm" },
    { title: "Access changed", body: "Delete a voucher was turned off for bilal.ahmed in People & Access.", at: "Yesterday, 4:40 pm" },
    { title: "Post-dated cheques due", body: "3 cheques clear this week. Review them in Post-dated Cheques.", at: "Yesterday" },
];

const initials = (name: string) =>
    name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

/** Full screen only: reads the URL, so it must sit under a Suspense boundary. */
function useActiveModuleFromUrl() {
    const pathname = usePathname();
    const params = useSearchParams();
    const path = pathname.startsWith(ERP_BASE) ? pathname.slice(ERP_BASE.length) || "/" : pathname;
    if (path === "/home" || path === "/") return "home";
    if (path === "/dashboard") return params.get("module");
    return moduleForPath(path)?.id ?? null;
}

function RailItem({ href, label, icon: Icon, active, horizontal }: { href: string; label: string; icon: typeof Home; active: boolean; horizontal?: boolean }) {
    return (
        <Link
            href={href}
            title={label}
            aria-current={active ? "page" : undefined}
            className={cx(
                "flex shrink-0 flex-col items-center gap-1 rounded-md px-1 py-2.5 transition-colors duration-100",
                horizontal ? "w-[64px]" : "w-[64px]",
                active
                    ? "bg-brand-ink-2 text-white shadow-[inset_2px_0_0_var(--color-highlight)]"
                    : "text-on-brand-2 hover:bg-brand-ink-2 hover:text-white",
            )}
        >
            <Icon className="h-5 w-5" aria-hidden />
            <span className="text-[10px] font-medium leading-tight">{label}</span>
        </Link>
    );
}

function Rail({ active, horizontal }: { active: string | null; horizontal?: boolean }) {
    const items = (
        <>
            <RailItem href={erpLink("/home")} label="Home" icon={Home} active={active === "home"} horizontal={horizontal} />
            {MODULES.map((m) => (
                <RailItem key={m.id} href={erpLink(`/dashboard?module=${m.id}`)} label={m.rail} icon={m.icon} active={active === m.id} horizontal={horizontal} />
            ))}
        </>
    );
    if (horizontal) {
        return (
            <nav aria-label="Modules" className="flex gap-1 overflow-x-auto bg-brand-ink px-2 py-1.5">
                {items}
            </nav>
        );
    }
    return (
        <nav aria-label="Modules" className="flex w-[80px] shrink-0 flex-col items-center gap-1 overflow-y-auto bg-brand-ink py-3">
            {items}
            <div className="mt-auto flex flex-col items-center gap-2 pt-3">
                <span title={DEMO_USER.fullName} className="flex h-9 w-9 items-center justify-center rounded-full border border-brand-line text-[11px] font-semibold text-on-brand">
                    {initials(DEMO_USER.fullName)}
                </span>
                <Link href="/portfolio" title="Sign out of the demo and go back to the portfolio" className="flex h-9 w-9 items-center justify-center rounded-full text-on-brand-2 hover:bg-brand-ink-2 hover:text-white">
                    <LogOut className="h-4 w-4" aria-hidden />
                    <span className="sr-only">Sign out</span>
                </Link>
            </div>
        </nav>
    );
}

function Header({ active }: { active: string | null }) {
    const [open, setOpen] = useState(false);
    const [unread, setUnread] = useState(NOTIFICATIONS.length);
    const ref = useRef<HTMLDivElement>(null);
    const name = active === "home" ? "Home" : (moduleById(active)?.name ?? "");

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    return (
        <header className="flex h-14 shrink-0 items-center border-b border-line bg-canvas px-4">
            <div className="min-w-0 flex-1">
                <span className="truncate text-[14px] font-semibold text-ink">{name}</span>
            </div>
            <Link href={erpLink("/home")} className="flex shrink-0 items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand text-[13px] font-semibold text-white">T</span>
                <span className="leading-none">
                    <span className="block text-[15px] font-semibold text-brand">TAFSync</span>
                    <span className="mt-0.5 hidden text-[10px] text-ink-3 sm:block">All-in-one portal</span>
                </span>
            </Link>
            <div ref={ref} className="relative flex flex-1 items-center justify-end gap-2">
                <span className="hidden max-w-[200px] truncate border-r border-line pr-3 text-[13px] text-ink-2 sm:block">{DEMO_USER.fullName}</span>
                <button
                    type="button"
                    onClick={() => {
                        setOpen((o) => !o);
                        setUnread(0);
                    }}
                    aria-label="View notifications"
                    aria-expanded={open}
                    className={cx("relative flex h-9 w-9 items-center justify-center rounded-full transition-colors duration-100", open ? "bg-sunken text-brand" : "text-ink-2 hover:bg-sunken hover:text-ink")}
                >
                    <Bell className="h-[18px] w-[18px]" aria-hidden />
                    {unread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full border border-canvas bg-highlight" aria-hidden />}
                </button>
                {open && (
                    <div className="absolute right-0 top-full z-40 mt-2 w-[340px] max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-canvas shadow-float">
                        <p className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink">Notifications</p>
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
        </header>
    );
}

/** Rail + header + scrolling page, with an overlay layer for modals and drawers. */
export function ErpShell({ children, mode, moduleId }: { children: ReactNode; mode: "full" | "window"; moduleId?: string }) {
    // A case-study window is told its module, so it never reads the URL and
    // prerenders without a Suspense boundary.
    return mode === "full" ? <FullShell>{children}</FullShell> : <ShellFrame mode="window" active={moduleId ?? null}>{children}</ShellFrame>;
}

function FullShell({ children }: { children: ReactNode }) {
    return (
        <ShellFrame mode="full" active={useActiveModuleFromUrl()}>
            {children}
        </ShellFrame>
    );
}

function ShellFrame({ children, mode, active }: { children: ReactNode; mode: "full" | "window"; active: string | null }) {
    const [overlay, setOverlay] = useState<HTMLElement | null>(null);
    const overlayRef = useCallback((el: HTMLDivElement | null) => setOverlay(el), []);

    return (
        <OverlayRootContext.Provider value={overlay}>
            <div className={cx("relative flex bg-canvas", mode === "full" ? "h-dvh" : "h-[min(820px,85vh)] min-h-[560px]")}>
                <ToastProvider>
                    <div className={cx(mode === "full" ? "hidden md:flex" : "hidden lg:flex")}>
                        <Rail active={active} />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col">
                        <Header active={active} />
                        <main className="min-h-0 flex-1 overflow-y-auto">
                            <div className={cx("mx-auto max-w-[1600px]", mode === "full" ? "p-4 md:p-6 lg:p-8" : "p-4 md:p-6")}>{children}</div>
                        </main>
                        {mode === "full" && (
                            <div className="md:hidden">
                                <Rail active={active} horizontal />
                            </div>
                        )}
                    </div>
                    <div ref={overlayRef} className="pointer-events-none absolute inset-0 z-50 [&>*]:pointer-events-auto" />
                </ToastProvider>
            </div>
        </OverlayRootContext.Provider>
    );
}

/** The ERP inside a browser-window frame, for the case-study pages. */
export function ErpWindow({ path, moduleId, children }: { path: string; moduleId?: string; children: ReactNode }) {
    return (
        <div className="overflow-hidden rounded-[10px] border border-line bg-canvas shadow-window">
            <div className="flex h-10 items-center gap-3 border-b border-line bg-sunken px-3">
                <span className="flex w-24 gap-1.5" aria-hidden>
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                    <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
                </span>
                <div className="mx-auto flex h-6 min-w-0 max-w-[380px] flex-1 items-center justify-center gap-1.5 rounded-md border border-line bg-canvas px-2 font-mono text-[11px] text-ink-3">
                    <Lock className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="truncate">tafs.cloud{path}</span>
                </div>
                <Link href={erpLink(path)} className="flex w-24 items-center justify-end gap-1.5 text-[12px] font-medium text-ink-2 hover:text-brand" title="Open this page in the full-screen mini ERP">
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden />
                    <span className="hidden sm:inline">Full screen</span>
                </Link>
            </div>
            <ErpShell mode="window" moduleId={moduleId}>
                {children}
            </ErpShell>
        </div>
    );
}
