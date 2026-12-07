"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { useAuthState } from "@/context/AuthContext";
import { NAV_MODULES, type NavItem, collapseFolders, visibleModulesForUser } from "@/lib/nav-config";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { useNavigation } from "@/context/NavigationContext";
import api from "@/lib/api";
import { attendanceObjectionsService } from "@/lib/attendance-objections.service";
import { useSelector } from "react-redux";
import type { RootState } from "@/store/store";
import { DeviceHealthStrip } from "@/components/attendance/DeviceHealthStrip";
import { useAttendanceObjectionsAccess } from "@/hooks/use-attendance-objections-access";
import { useSupportTicketsAccess } from "@/hooks/use-support-tickets-access";
import { useNoticeBoardAccess } from "@/hooks/use-notice-board-access";
import { noticeBoardService } from "@/lib/notice-board.service";

// Stat cards per module — wire to APIs as they become available
const MODULE_STATS: Record<string, { label: string; value: string; sub?: string; subColor?: string }[]> = {
    student: [
        { label: "Total Enrolled", value: "—" },
        { label: "New Registrations", value: "—" },
        { label: "Active Families", value: "—" },
        { label: "Open Transfers", value: "—" },
    ],
    finance: [
        { label: "Fees Collected", value: "—" },
        { label: "Outstanding", value: "—" },
        { label: "Vouchers Issued", value: "—" },
        { label: "Collection Rate", value: "—" },
    ],
    communication: [
        { label: "Open Tickets", value: "—" },
        { label: "Announcements", value: "—" },
        { label: "Unread", value: "—" },
        { label: "Resolved Today", value: "—" },
    ],
    hr: [
        { label: "Total Staff", value: "—" },
        { label: "On Leave", value: "—" },
        { label: "Departments", value: "—" },
        { label: "Payroll Runs", value: "—" },
    ],
    attendance: [
        { label: "Present (Staff)", value: "—" },
        { label: "Present (Students)", value: "—" },
        { label: "Absent", value: "—" },
        { label: "Late Arrivals", value: "—" },
    ],
    "school-setup": [
        { label: "Campuses", value: "—" },
        { label: "Classes", value: "—" },
        { label: "Sections", value: "—" },
        { label: "Fee Types", value: "—" },
    ],
    system: [
        { label: "Total Users", value: "—" },
        { label: "Roles Defined", value: "—" },
        { label: "Last Backup", value: "—" },
        { label: "Active Sessions", value: "—" },
    ],
};

function ModuleParamSync() {
    const searchParams = useSearchParams();
    const { setActiveModule } = useNavigation();
    const moduleParam = searchParams.get("module");

    useEffect(() => {
        if (!moduleParam) return;
        const mod = NAV_MODULES.find(m => m.id === moduleParam);
        if (mod) setActiveModule(mod.id, mod.name);
    }, [moduleParam, setActiveModule]);

    return null;
}

export default function DashboardPage() {
    const { user } = useAuthState();
    const { modules } = useAccessCatalog();
    const { activeModuleId, setActiveModule } = useNavigation();
    const objectionsAccess = useAttendanceObjectionsAccess();
    const ticketsAccess = useSupportTicketsAccess();
    const noticeAccess = useNoticeBoardAccess();
    const [statsData, setStatsData] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const { pendingApprovals } = useSelector((s: RootState) => s.supportTickets);
    const [pendingObjectionsCount, setPendingObjectionsCount] = useState(0);
    const [pendingNoticeCount, setPendingNoticeCount] = useState(0);

    useEffect(() => {
        if (objectionsAccess.can("view")) {
            attendanceObjectionsService.countPending().then(setPendingObjectionsCount).catch(() => {});
        } else {
            setPendingObjectionsCount(0);
        }
    }, [objectionsAccess]);

    useEffect(() => {
        if (noticeAccess.isSuperAdmin) {
            noticeBoardService.countPending().then(setPendingNoticeCount).catch(() => {});
        } else {
            setPendingNoticeCount(0);
        }
    }, [noticeAccess.isSuperAdmin]);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const { data } = await api.get("/v1/analytics/module-stats");
                if (data.status === 200) {
                    setStatsData(data.data);
                }
            } catch (error) {
                console.error("Failed to fetch module stats:", error);
            } finally {
                setIsLoading(false);
            }
        };
        fetchStats();
    }, []);

    const visibleModules = visibleModulesForUser(user, modules);
    const activeModule = visibleModules.find(m => m.id === activeModuleId) ?? visibleModules[0];
    // A folder group (EC Fees inside Finance) shows as one tile that opens its own page.
    const visibleItems = activeModule ? collapseFolders(activeModule.id, activeModule.items) : [];

    // Sections in the order their group first appears. A module that sets no
    // groups collapses to a single "Pages" section — i.e. the flat grid.
    // Built from the already permission-filtered list, so a section whose every
    // item is hidden never renders a lonely heading.
    const itemSections = visibleItems.reduce<{ label: string; items: NavItem[] }[]>((acc, item) => {
        const label = item.group ?? "Pages";
        const section = acc.find(s => s.label === label);
        if (section) section.items.push(item);
        else acc.push({ label, items: [item] });
        return acc;
    }, []);


    const stats = (MODULE_STATS[activeModule?.id ?? ""] ?? []).map(stat => {
        if (!statsData || !statsData[activeModule?.id]) return stat;
        const apiValue = statsData[activeModule.id][stat.label];
        if (apiValue === undefined || apiValue === null) return stat;

        let formattedValue = String(apiValue);
        if (stat.label === "Fees Collected" || stat.label === "Outstanding") {
            formattedValue = `Rs. ${Math.round(Number(apiValue)).toLocaleString()}`;
        } else if (stat.label === "Collection Rate") {
            formattedValue = `${Number(apiValue).toFixed(1)}%`;
        } else {
            formattedValue = Number(apiValue).toLocaleString();
        }

        return { ...stat, value: formattedValue };
    });

    // Keep header in sync with whichever module is shown
    useEffect(() => {
        if (activeModule && !activeModuleId) {
            setActiveModule(activeModule.id, activeModule.name);
        }
    }, [activeModule?.id]);

    return (
        <>
        <Suspense fallback={null}><ModuleParamSync /></Suspense>
        <AnimatePresence mode="wait">
            {activeModule && (
                <motion.div
                    key={activeModule.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15, ease: "easeOut" }}
                    className="space-y-7"
                >
                    {/* Module Header */}
                    <div className="flex items-center gap-4">
                        <div className={`p-3 rounded-2xl ${activeModule.bg} ${activeModule.color} shadow-sm`}>
                            <activeModule.icon className="h-6 w-6" />
                        </div>
                        <div>
                            <h1 className="text-xl font-black text-zinc-900 dark:text-zinc-50 tracking-tight font-outfit">
                                {activeModule.name}
                            </h1>
                            <p className="text-[13px] text-zinc-400 font-medium mt-0.5 leading-snug">
                                {activeModule.description}
                            </p>
                        </div>
                    </div>

                    {/* Stat Cards */}
                    {stats.length > 0 && (
                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                            {stats.map((stat, i) => (
                                <div
                                    key={i}
                                    className="bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800/80 rounded-2xl p-4 flex flex-col justify-between min-h-[96px]"
                                >
                                    <p className="text-[10px] font-black text-zinc-400 uppercase tracking-[0.15em] leading-tight">
                                        {stat.label}
                                    </p>
                                    {isLoading ? (
                                        <div className="h-8 w-24 bg-zinc-100 dark:bg-zinc-800/60 animate-pulse rounded-lg mt-2" />
                                    ) : (
                                        <p className="text-3xl font-black text-zinc-900 dark:text-zinc-50 mt-2 font-outfit tracking-tight">
                                            {stat.value}
                                        </p>
                                    )}
                                    {stat.sub && !isLoading && (
                                        <p className={`text-xs font-bold mt-1 ${stat.subColor ?? "text-zinc-400"}`}>
                                            {stat.sub}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {activeModule.id === "attendance" && <DeviceHealthStrip />}

                    {/* Page Grid, one block per section */}
                    <div className="space-y-7">
                        {itemSections.map(section => (
                            <div key={section.label}>
                                <p className="text-[10px] font-black text-zinc-400 dark:text-zinc-600 uppercase tracking-[0.25em] mb-4">
                                    {section.label}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                    {section.items.map(item => (
                                        <Link
                                            key={item.href}
                                            href={item.href}
                                            className="group bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800/80 hover:border-indigo-300 dark:hover:border-indigo-700 rounded-2xl p-5 flex flex-col gap-3 transition-all duration-150 hover:shadow-md relative"
                                        >
                                            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${activeModule.bg} ${activeModule.color} transition-transform duration-150 group-hover:scale-110`}>
                                                <item.icon className="h-5 w-5" />
                                            </div>
                                            {item.href === "/support-tickets" && ticketsAccess.can("manage_replies") && pendingApprovals.length > 0 && (
                                                <span className="absolute top-5 right-5 inline-flex items-center justify-center px-2 py-1 text-[10px] font-black leading-none text-white bg-rose-600 rounded-full animate-pulse">
                                                    {pendingApprovals.length}
                                                </span>
                                            )}
                                            {item.href === "/notice-board" && noticeAccess.isSuperAdmin && pendingNoticeCount > 0 && (
                                                <span className="absolute top-5 right-5 inline-flex items-center justify-center px-2 py-1 text-[10px] font-black leading-none text-white bg-amber-500 rounded-full animate-pulse">
                                                    {pendingNoticeCount}
                                                </span>
                                            )}
                                            {item.href === "/hr/objections" && objectionsAccess.can("view") && pendingObjectionsCount > 0 && (
                                                <span className="absolute top-5 right-5 inline-flex items-center justify-center px-2 py-1 text-[10px] font-black leading-none text-white bg-amber-500 rounded-full animate-pulse">
                                                    {pendingObjectionsCount}
                                                </span>
                                            )}
                                            <div className="flex-1">
                                                <p className="font-black text-zinc-900 dark:text-zinc-50 text-sm tracking-tight">
                                                    {item.name}
                                                </p>
                                                <p className="text-[12px] text-zinc-400 font-medium mt-0.5 leading-snug">
                                                    {item.description}
                                                </p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                </motion.div>
            )}
        </AnimatePresence>
        </>
    );
}

