"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { PageHeader, StatCard, useClaimPageChrome, type TileTone } from "@/components/ui";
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

// The figures each module's page shows, by the label /v1/analytics/module-stats returns them under.
const MODULE_STATS: Record<string, string[]> = {
    student: ["Total Enrolled", "New Registrations", "Active Families", "Open Transfers"],
    finance: ["Fees Collected", "Outstanding", "Vouchers Issued", "Collection Rate"],
    communication: ["Open Tickets", "Announcements", "Unread", "Resolved Today"],
    hr: ["Total Staff", "On Leave", "Departments", "Payroll Runs"],
    attendance: ["Present (Staff)", "Present (Students)", "Absent", "Late Arrivals"],
    "school-setup": ["Campuses", "Classes", "Sections", "Fee Types"],
    system: ["Total Users", "Roles Defined", "Last Backup", "Active Sessions"],
};

type ModuleStats = Record<string, Record<string, string | number | null | undefined>>;

/** Tile tones by position: the headline figure peach, the next blue, the rest neutral. */
const TONES: TileTone[] = ["peach", "blue"];

/** Sentence case for a stat label: "Fees Collected" → "Fees collected". Leaves acronyms alone. */
function sentenceCase(label: string) {
    return label
        .split(" ")
        .map((w, i) => (i === 0 || /^[A-Z0-9]{2,}$/.test(w) ? w : w.replace(/^\(?[A-Z]/, (c) => c.toLowerCase())))
        .join(" ");
}

function formatStat(label: string, raw: string | number | null | undefined): string {
    if (raw === undefined || raw === null) return "—";
    const n = Number(raw);
    // Some figures are words, not numbers ("Last Backup": "Never" or a date).
    if (typeof raw === "string" && Number.isNaN(n)) return raw;
    if (label === "Fees Collected" || label === "Outstanding") return `Rs. ${Math.round(n).toLocaleString()}`;
    if (label === "Collection Rate") return `${n.toFixed(1)}%`;
    return n.toLocaleString();
}

function ModuleParamSync() {
    const searchParams = useSearchParams();
    const { setActiveModule } = useNavigation();
    const moduleParam = searchParams.get("module");

    useEffect(() => {
        if (!moduleParam) return;
        const mod = NAV_MODULES.find((m) => m.id === moduleParam);
        if (mod) setActiveModule(mod.id, mod.name);
    }, [moduleParam, setActiveModule]);

    return null;
}

/** A pending count on a tile: orange, like the unread dot. */
function CountBadge({ count, label }: { count: number; label: string }) {
    return (
        <span title={label} aria-label={label} className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-highlight-ink px-1.5 text-[11px] font-semibold tabular-nums text-white">
            {count}
        </span>
    );
}

export default function DashboardPage() {
    const { user } = useAuthState();
    // The header (and its bell) waits for the module to be known; claim it now.
    useClaimPageChrome();
    const { modules } = useAccessCatalog();
    const { activeModuleId, setActiveModule } = useNavigation();
    const objectionsAccess = useAttendanceObjectionsAccess();
    const ticketsAccess = useSupportTicketsAccess();
    const noticeAccess = useNoticeBoardAccess();
    const [statsData, setStatsData] = useState<ModuleStats | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const { pendingApprovals } = useSelector((s: RootState) => s.supportTickets);
    const [pendingObjectionsCount, setPendingObjectionsCount] = useState(0);
    const [pendingNoticeCount, setPendingNoticeCount] = useState(0);

    const canViewObjections = objectionsAccess.can("view");
    useEffect(() => {
        if (canViewObjections) attendanceObjectionsService.countPending().then(setPendingObjectionsCount).catch(() => {});
    }, [canViewObjections]);

    useEffect(() => {
        if (noticeAccess.isSuperAdmin) noticeBoardService.countPending().then(setPendingNoticeCount).catch(() => {});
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
    const activeModule = visibleModules.find((m) => m.id === activeModuleId) ?? visibleModules[0];
    // A folder group (EC Fees inside Finance) shows as one tile that opens its own page.
    const visibleItems = activeModule ? collapseFolders(activeModule.id, activeModule.items) : [];

    // Sections in the order their group first appears. A module that sets no
    // groups collapses to a single "Pages" section — i.e. the flat grid.
    // Built from the already permission-filtered list, so a section whose every
    // item is hidden never renders a lonely heading.
    const itemSections = visibleItems.reduce<{ label: string; items: NavItem[] }[]>((acc, item) => {
        const label = item.group ?? "Pages";
        const section = acc.find((s) => s.label === label);
        if (section) section.items.push(item);
        else acc.push({ label, items: [item] });
        return acc;
    }, []);
    const showSectionHeadings = !(itemSections.length === 1 && itemSections[0].label === "Pages");

    const moduleStats = activeModule ? statsData?.[activeModule.id] : undefined;
    const stats = (MODULE_STATS[activeModule?.id ?? ""] ?? []).map((label) => ({ label, value: formatStat(label, moduleStats?.[label]) }));
    // Finance's headline (fees collected) carries the collection rate as its bar.
    const collectionRate = Number(moduleStats?.["Collection Rate"]);
    const headlineProgress = activeModule?.id === "finance" && moduleStats?.["Collection Rate"] != null && Number.isFinite(collectionRate) ? collectionRate / 100 : undefined;

    // Keep header in sync with whichever module is shown
    useEffect(() => {
        if (activeModule && !activeModuleId) {
            setActiveModule(activeModule.id, activeModule.name);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeModule?.id]);

    const pendingFor = (href: string): number => {
        if (href === "/support-tickets" && ticketsAccess.can("manage_replies")) return pendingApprovals.length;
        if (href === "/notice-board" && noticeAccess.isSuperAdmin) return pendingNoticeCount;
        if (href === "/hr/objections" && canViewObjections) return pendingObjectionsCount;
        return 0;
    };

    return (
        <>
            <Suspense fallback={null}>
                <ModuleParamSync />
            </Suspense>
            {activeModule && (
                <div className="space-y-8">
                    <PageHeader
                        title={activeModule.name}
                        subtitle={activeModule.description}
                        tiles={
                            stats.length > 0 ? (
                                <>
                                    {stats.map((stat, i) => (
                                        <StatCard size="lg"
                                            key={stat.label}
                                            tone={TONES[i] ?? "neutral"}
                                            label={sentenceCase(stat.label)}
                                            value={stat.value}
                                            loading={isLoading}
                                            progress={i === 0 ? headlineProgress : undefined}
                                        />
                                    ))}
                                </>
                            ) : undefined
                        }
                    />

                    {activeModule.id === "attendance" && <DeviceHealthStrip />}

                    {/* Page tiles, one block per section */}
                    <div className="space-y-8">
                        {itemSections.map((section) => (
                            <section key={section.label} aria-label={section.label}>
                                {showSectionHeadings && <h2 className="mb-3 text-[15px] font-semibold text-ink">{section.label}</h2>}
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                    {section.items.map((item) => {
                                        const pending = pendingFor(item.href);
                                        return (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                className="flex items-start gap-3 rounded-xl border border-line bg-canvas p-4 transition-colors duration-100 hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                                            >
                                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                                                    <item.icon className="h-[18px] w-[18px]" aria-hidden />
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className="block text-[14px] font-medium text-ink">{item.name}</span>
                                                    <span title={item.description} className="mt-0.5 block truncate text-[12px] text-ink-3">
                                                        {item.description}
                                                    </span>
                                                </span>
                                                {pending > 0 && <CountBadge count={pending} label={`${pending} pending`} />}
                                            </Link>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
}
