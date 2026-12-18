"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { LogOut, Home, Loader2 } from "lucide-react";
import { GlobalHeader } from "@/components/layout/global-header";
import { SideSlotContext } from "@/components/ui";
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

// Map every nav item href → its module id for URL-based highlighting
function urlToModule(modules: NavModule[]): Record<string, string> {
    return hrefToModuleId(modules);
}

function LayoutInner({ children }: { children: React.ReactNode }) {
    const { user, isLoading, isVerified } = useAuthState();
    const { logout } = useAuth();
    const router = useRouter();
    const pathname = usePathname();
    const { activeModuleId } = useNavigation();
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

    const initials = user?.fullName
        ? user.fullName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()
        : "?";

    return (
        <div className="flex h-screen bg-zinc-50 dark:bg-zinc-900 overflow-hidden selection:bg-primary/30 font-sans">

            {/* ── Universal Left Rail ── */}
            <div className="w-[80px] shrink-0 h-full flex flex-col items-center py-4 gap-1 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-y-auto">
                {/* Home — always visible, above all modules */}
                <Link
                    href="/home"
                    title="Home"
                    className={`w-[60px] flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl transition-all duration-150 ${
                        highlightedId === "home"
                            ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100"
                            : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    }`}
                >
                    <Home className="h-6 w-6" />
                    <span className="text-[9px] font-bold tracking-wide leading-tight text-center">Home</span>
                </Link>

                {visibleModules.map(module => {
                    const isActive = module.id === highlightedId;
                    const isComms = module.id === "communication";
                    const isAttendance = module.id === "attendance";
                    const showBadge = (isComms && user?.role === "SUPER_ADMIN" && (pendingApprovals.length > 0 || pendingNoticeCount > 0))
                        || (isAttendance && pendingObjectionsCount > 0);
                    const pingColor = (isAttendance || (isComms && pendingNoticeCount > 0 && pendingApprovals.length === 0)) ? "bg-amber-400" : "bg-rose-400";
                    const badgeColor = (isAttendance || (isComms && pendingNoticeCount > 0 && pendingApprovals.length === 0)) ? "bg-amber-500" : "bg-rose-500";
                    return (
                        <Link
                            key={module.id}
                            href={`/dashboard?module=${module.id}`}
                            title={module.name}
                            className={`w-[60px] flex flex-col items-center gap-1.5 py-3 px-1 rounded-xl transition-all duration-150 relative ${
                                isActive
                                    ? `${module.bg} ${module.color}`
                                    : "text-zinc-400 dark:text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                            }`}
                        >
                            <module.icon className="h-6 w-6" />
                            {showBadge && (
                                <span className="absolute top-2 right-2 flex h-2.5 w-2.5">
                                    <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${pingColor} opacity-75`}></span>
                                    <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${badgeColor}`}></span>
                                </span>
                            )}
                            <span className="text-[9px] font-bold tracking-wide leading-tight text-center">
                                {RAIL_LABELS[module.id] ?? module.name}
                            </span>
                        </Link>
                    );
                })}

                {/* Logout at the bottom */}
                <div className="mt-auto flex flex-col items-center gap-3 pb-1">
                    <div
                        title={user?.fullName ?? ""}
                        className="w-9 h-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary text-[11px] font-black select-none"
                    >
                        {initials}
                    </div>
                    <button
                        onClick={() => logout()}
                        title="Sign out"
                        className="w-9 h-9 flex items-center justify-center rounded-full text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all"
                    >
                        <LogOut className="h-4 w-4" />
                    </button>
                </div>
            </div>

            {/* ── Main Canvas ── */}
            <div className="flex-1 flex flex-col min-w-0 h-full relative overflow-hidden">
                <ImpersonationBanner />
                <GlobalHeader />

                <SideSlotContext.Provider value={{ el: sideEl, fits: sideFits }}>
                    <div ref={rowRef} className="flex min-h-0 flex-1">
                        <main className="min-w-0 flex-1 overflow-y-auto pb-8">
                            <div className="mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
                                {user && pathAllowed ? (
                                    children
                                ) : (
                                    <div className="flex items-center justify-center py-24 text-zinc-400">
                                        <Loader2 className="h-6 w-6 animate-spin" />
                                    </div>
                                )}
                            </div>
                        </main>
                        <div ref={sideRef} className="w-[324px] shrink-0 overflow-y-auto py-3 pr-3 empty:hidden" />
                    </div>
                </SideSlotContext.Provider>
            </div>
        </div>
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
