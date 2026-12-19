"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import LogoImage from "@/public/logo.png";
import { LogOut, Home, Loader2, Menu, X, type LucideIcon } from "lucide-react";
import { NotificationBell, useNotificationFeed } from "@/components/layout/notification-bell";
import { PageChromeContext, SideSlotContext } from "@/components/ui";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { useAuth, useAuthState } from "@/context/AuthContext";
import { NavigationProvider } from "@/context/NavigationContext";
import { useNavigation } from "@/context/NavigationContext";
import { SocketProvider, useSocket } from "@/context/SocketContext";
import { canOpenPath, hrefToModuleId, visibleModulesForUser, type NavModule } from "@/lib/nav-config";
import toast from "react-hot-toast";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { useSelector, useDispatch } from "react-redux";
import type { RootState } from "@/store/store";
import {
    fetchPendingApprovals,
    addPendingApproval,
    updateMessageReviewStatus
} from "@/store/slices/supportTicketsSlice";
import { attendanceObjectionsService } from "@/lib/attendance-objections.service";
import { noticeBoardService } from "@/lib/notice-board.service";

const RAIL_LABELS: Record<string, string> = {
    student: "Students",
    finance: "Finance",
    communication: "Comms",
    hr: "Staff",
    attendance: "Attendance",
    "school-setup": "Setup",
    system: "System",
};

const ROLE_NAMES: Record<string, string> = {
    SUPER_ADMIN: "Super administrator",
    FINANCE_CLERK: "Finance clerk",
    PRINCIPAL: "Principal",
    CAMPUS_ADMIN: "Campus administrator",
    GENERAL_RESPONDENT: "General respondent",
};

/** One sidebar row, as in the portfolio's sidebar: white card when it is the open one. */
function SideItem({ href, label, icon: Icon, active, badge }: { href: string; label: string; icon: LucideIcon; active: boolean; badge?: "bad" | "warn" | null }) {
    return (
        <Link
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium transition-colors duration-100 ${
                active ? "bg-canvas font-semibold text-ink shadow-thumb" : "text-ink-2 hover:bg-frame-2 hover:text-ink"
            }`}
        >
            <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-brand" : ""}`} aria-hidden />
            <span className="truncate">{label}</span>
            {badge && <span className={`ml-auto h-2 w-2 shrink-0 rounded-full ${badge === "bad" ? "bg-bad" : "bg-highlight"}`} aria-label="Needs attention" />}
        </Link>
    );
}

// Map every nav item href → its module id for URL-based highlighting
function urlToModule(modules: NavModule[]): Record<string, string> {
    return hrefToModuleId(modules);
}

function LayoutInner({ children }: { children: React.ReactNode }) {
    const { user, isLoading, isVerified } = useAuthState();
    const { logout } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const { activeModuleId, activeModuleName } = useNavigation();
    const dispatch = useDispatch();
    const { socket } = useSocket();
    const { modules } = useAccessCatalog();
    const { pendingApprovals } = useSelector((state: RootState) => state.supportTickets);
    const [pendingObjectionsCount, setPendingObjectionsCount] = useState(0);
    const [pendingNoticeCount, setPendingNoticeCount] = useState(0);
    // The docked sidebar a page's "All filters" panel portals into
    // (components/ui FilterLayout). Empty, it takes no room; it only docks
    // when the content area can keep about 760px beside it.
    const [sideEl, setSideEl] = useState<HTMLElement | null>(null);
    const sideRef = useCallback((el: HTMLDivElement | null) => setSideEl(el), []);
    const rowRef = useRef<HTMLDivElement>(null);
    const [sideFits, setSideFits] = useState(false);
    useEffect(() => {
        const el = rowRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setSideFits(entry.contentRect.width >= 1080));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Phones: the sidebar as a drawer, opened from the top bar's menu button.
    const [menuOpen, setMenuOpen] = useState(false);
    const menuButton = useRef<HTMLButtonElement>(null);
    const closeMenu = useCallback(() => {
        setMenuOpen(false);
        menuButton.current?.focus();
    }, []);
    useEffect(() => {
        if (!menuOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") closeMenu();
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [menuOpen, closeMenu]);

    // The bell: its counts live here so they keep running on every page. A
    // kit PageHeader shows it beside the page's actions and claims it; until
    // one does, the panel's slim bar shows it.
    const feed = useNotificationFeed();
    const bell = useMemo(() => <NotificationBell feed={feed} />, [feed]);
    const [claims, setClaims] = useState(0);
    const claim = useCallback(() => {
        setClaims((c) => c + 1);
        return () => setClaims((c) => c - 1);
    }, []);
    const chrome = useMemo(() => ({ bell, claim }), [bell, claim]);

    useEffect(() => {
        const canReview = user?.role === "SUPER_ADMIN" || user?.permissions?.includes("hr.objections.review");
        if (canReview) {
            attendanceObjectionsService.countPending().then(setPendingObjectionsCount).catch(() => {});
        }
        // user only — refetching on every pathname change hammered the API
        // (dozens of pending-count calls per session) during the prod stall.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user]);

    useEffect(() => {
        if (user?.role === "SUPER_ADMIN") {
            noticeBoardService.countPending().then(setPendingNoticeCount).catch(() => {});
        } else {
            setPendingNoticeCount(0);
        }
    }, [user, pathname]);

    useEffect(() => {
        if (user?.role === "SUPER_ADMIN") {
            dispatch(fetchPendingApprovals() as any);
        }
    }, [dispatch, user]);

    useEffect(() => {
        if (!socket || user?.role !== "SUPER_ADMIN") return;

        const onPending = (payload: { message?: any; ticket?: any }) => {
            if (payload.message) {
                dispatch(
                    addPendingApproval({
                        ...payload.message,
                        ticket: payload.ticket,
                    }) as any
                );
            }
        };

        const onReviewed = (payload: { message?: any }) => {
            if (payload.message?.id) {
                dispatch(
                    updateMessageReviewStatus({
                        messageId: payload.message.id,
                        status: payload.message.status ?? "APPROVED",
                    }) as any
                );
            }
        };

        socket.on("replyPendingApproval", onPending);
        socket.on("replyReviewed", onReviewed);

        return () => {
            socket.off("replyPendingApproval", onPending);
            socket.off("replyReviewed", onReviewed);
        };
    }, [socket, user, dispatch]);

    useEffect(() => {
        if (!isLoading && !user) {
            router.push("/auth/login");
            return;
        }
        if (user?.role === "STAFF_EDITOR" && !pathname.startsWith("/staff-editing/students")) {
            router.replace("/staff-editing/students");
        }
    }, [user, isLoading, pathname, router]);

    // A crossed-out tile's page must not open from a typed or bookmarked URL.
    // Only redirect once the server has confirmed the session: a cached user
    // can lack a tile granted since, and bouncing them would be wrong. Until
    // then the page is simply not rendered (see `pathAllowed` below).
    const pathAllowed = canOpenPath(user, pathname, modules);
    useEffect(() => {
        if (!user || !isVerified || pathAllowed || user.role === "STAFF_EDITOR") return;
        toast.error("Access denied: you don't have access to that page.");
        router.replace("/home");
    }, [user, isVerified, pathAllowed, router]);

    // Render modules for the cached or verified user immediately so the UI paints
    // instantly without blocking on background token refresh.
    const visibleModules = visibleModulesForUser(user, modules);
    const URL_TO_MODULE = urlToModule(modules);

    // Determine which module to highlight:
    // - on /dashboard: use context state
    // - on any other page: derive from URL
    const highlightedId =
        pathname === "/home"
            ? "home"
            : pathname === "/dashboard"
                ? activeModuleId
                : (URL_TO_MODULE[pathname] ?? null);

    // A module that needs attention gets a dot: red for approvals waiting on
    // a super admin, orange for notices and attendance objections.
    const badgeFor = (id: string): "bad" | "warn" | null => {
        if (id === "communication" && user?.role === "SUPER_ADMIN") {
            if (pendingApprovals.length > 0) return "bad";
            if (pendingNoticeCount > 0) return "warn";
        }
        if (id === "attendance" && pendingObjectionsCount > 0) return "warn";
        return null;
    };

    const initials = user?.fullName
        ? user.fullName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()
        : "?";

    // The logo always sits on white: a white brand card at the top of the
    // sidebar. In the drawer it stops short of the close button.
    const sidebarBody = (drawer: boolean) => (
        <div className="flex w-full flex-col gap-6 px-3 pb-4 pt-5">
            <Link
                href="/home"
                className={`flex items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 transition-colors duration-100 hover:border-line-strong ${drawer ? "mr-12" : ""}`}
            >
                <Image src={LogoImage} alt="" className="h-10 w-10 shrink-0 object-contain" priority unoptimized />
                <span className="min-w-0 leading-none">
                    <span className="block truncate text-[17px] font-bold tracking-[-0.01em] text-ink">TAFSync</span>
                    <span className="mt-1 block truncate text-[11px] text-ink-3">All-in-one portal</span>
                </span>
            </Link>
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
                <SideItem href="/home" label="Home" icon={Home} active={highlightedId === "home"} />
                {visibleModules.map((module) => (
                    <SideItem
                        key={module.id}
                        href={`/dashboard?module=${module.id}`}
                        label={RAIL_LABELS[module.id] ?? module.name}
                        icon={module.icon}
                        active={module.id === highlightedId}
                        badge={badgeFor(module.id)}
                    />
                ))}
            </div>
            {/* Who is signed in, then sign out, at the foot of the sidebar. */}
            <div className="space-y-2">
                <div className="flex items-center gap-3 rounded-xl border border-line bg-canvas p-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[12px] font-semibold text-white">{initials}</span>
                    <span className="min-w-0 leading-tight">
                        <span className="block truncate text-[13px] font-semibold text-ink">{user?.fullName ?? user?.username ?? ""}</span>
                        <span className="block truncate text-[12px] text-ink-3">{ROLE_NAMES[user?.role ?? ""] ?? user?.role ?? ""}</span>
                    </span>
                </div>
                <button
                    type="button"
                    onClick={() => logout()}
                    className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium text-ink-2 transition-colors duration-100 hover:bg-frame-2 hover:text-ink"
                >
                    <LogOut className="h-[18px] w-[18px]" aria-hidden />
                    Sign out
                </button>
            </div>
        </div>
    );

    return (
        <PageChromeContext.Provider value={chrome}>
            {/* The portfolio's frame (DESIGN.md §5): a light grey ground, the
                sidebar on it, and the page in a white panel. The sidebar lists
                Home and the modules only; a module opens its tiles page, never a
                list of its pages here. Below md a slim grey bar carries a menu
                button that opens the same sidebar as a drawer. */}
            <div className="flex h-dvh flex-col bg-frame font-sans selection:bg-primary/30 md:flex-row">
                <div className="flex h-12 shrink-0 items-center gap-2 px-2 md:hidden">
                    <button
                        ref={menuButton}
                        type="button"
                        onClick={() => setMenuOpen(true)}
                        aria-label="Open the menu"
                        aria-expanded={menuOpen}
                        className="flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-2 transition-colors duration-100 hover:bg-frame-2 hover:text-ink"
                    >
                        <Menu className="h-5 w-5" aria-hidden />
                    </button>
                    <Link href="/home" className="flex h-9 min-w-0 items-center gap-2 rounded-[10px] border border-line bg-canvas pl-1 pr-3">
                        <Image src={LogoImage} alt="" className="h-7 w-7 shrink-0 object-contain" priority unoptimized />
                        <span className="truncate text-[15px] font-bold tracking-[-0.01em] text-ink">TAFSync</span>
                    </Link>
                    <span
                        title={`${user?.fullName ?? ""} · ${ROLE_NAMES[user?.role ?? ""] ?? user?.role ?? ""}`}
                        className="ml-auto mr-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[11px] font-semibold text-white"
                    >
                        {initials}
                    </span>
                </div>

                <nav aria-label="Modules" className="hidden w-[232px] shrink-0 md:flex">
                    {sidebarBody(false)}
                </nav>

                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line bg-canvas md:my-3 md:mr-3 md:rounded-2xl md:border-b">
                    <ImpersonationBanner />
                    {/* Pages on the kit put the bell in their own header (PageHeader
                        claims it). Older pages get this slim bar for it instead. */}
                    {user && pathAllowed && claims === 0 && (
                        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4 md:px-6">
                            <span className="min-w-0 truncate text-[14px] font-semibold text-ink">{activeModuleName}</span>
                            <div className="ml-auto">{bell}</div>
                        </div>
                    )}
                    <SideSlotContext.Provider value={{ el: sideEl, fits: sideFits }}>
                        <div ref={rowRef} className="flex min-h-0 flex-1">
                            <main className="min-w-0 flex-1 overflow-y-auto pb-8">
                                <div className="mx-auto max-w-[1600px] p-4 md:p-7 lg:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                                    {user && pathAllowed ? (
                                        children
                                    ) : (
                                        <div className="flex items-center justify-center py-24 text-ink-3">
                                            <Loader2 className="h-6 w-6 animate-spin" />
                                        </div>
                                    )}
                                </div>
                            </main>
                            {/* The docked sidebar: a page's filters panel portals in here. */}
                            <div ref={sideRef} className="w-[324px] shrink-0 overflow-y-auto py-3 pr-3 empty:hidden" />
                        </div>
                    </SideSlotContext.Provider>
                </div>

                {menuOpen && (
                    <div className="fixed inset-0 z-[95] flex bg-black/25 md:hidden" onMouseDown={closeMenu}>
                        <nav
                            aria-label="Modules"
                            role="dialog"
                            aria-modal
                            className="relative flex h-full w-[264px] max-w-[85vw] rounded-r-[14px] bg-frame shadow-window"
                            onMouseDown={(e) => e.stopPropagation()}
                            // Picking a link closes the drawer (the page may stay the same path with a new ?module=).
                            onClick={(e) => {
                                if ((e.target as HTMLElement).closest("a")) closeMenu();
                            }}
                        >
                            {sidebarBody(true)}
                            <button
                                type="button"
                                autoFocus
                                onClick={closeMenu}
                                aria-label="Close the menu"
                                className="absolute right-3 top-[33px] flex h-9 w-9 items-center justify-center rounded-full border border-line bg-canvas text-ink-2 transition-colors duration-100 hover:text-ink"
                            >
                                <X className="h-4 w-4" strokeWidth={2.5} aria-hidden />
                            </button>
                        </nav>
                    </div>
                )}
            </div>
        </PageChromeContext.Provider>
    );
}

export default function ERPLayout({ children }: { children: React.ReactNode }) {
    // Socket only on authenticated dashboard routes — login/public pages skip
    // the /me + websocket boot cost.
    return (
        <SocketProvider>
            <NavigationProvider>
                <LayoutInner>{children}</LayoutInner>
            </NavigationProvider>
        </SocketProvider>
    );
}
