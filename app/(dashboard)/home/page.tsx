"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, Clock, CreditCard, HandCoins, History, MessageSquare, Printer, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { PageHeader, Panel, StatCard, buttonCls, type TileTone } from "@/components/ui";
import { useAuthState } from "@/context/AuthContext";
import { visibleModulesForUser } from "@/lib/nav-config";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { usePostdatedChequesAccess } from "@/hooks/use-postdated-cheques-access";
import { useAppSelector } from "@/store/hooks";
import { DeviceHealthStrip, deviceHealthSummary, useDeviceHealth } from "@/components/attendance/DeviceHealthStrip";
import { ChequesDuePanel, FeeBenefitsPanel, PromotionsPanel, useChequesDue, useFeeBenefitAlerts, useStudentFlags } from "./_components/alerts";
import { AttendanceActivityPanel, RecentActivityPanel, TicketsPanel } from "./_components/activity";

type QuickAction = { label: string; href: string; icon: LucideIcon };

const SUPER_ADMIN_ACTIONS: QuickAction[] = [
    { label: "Register new student", href: "/identity/register", icon: UserPlus },
    { label: "Issue voucher", href: "/fee-challan", icon: Printer },
    { label: "Add employee", href: "/hr/employees", icon: Users },
    { label: "Financial reports", href: "/financial-reports", icon: BarChart3 },
    { label: "Support tickets", href: "/support-tickets", icon: MessageSquare },
    { label: "Manage users", href: "/system/users", icon: UserCog },
];

const FINANCE_CLERK_ACTIONS: QuickAction[] = [
    { label: "Issue single voucher", href: "/fee-challan", icon: Printer },
    { label: "Receive deposit", href: "/vouchers/deposit", icon: HandCoins },
    { label: "View vouchers", href: "/vouchers", icon: CreditCard },
    { label: "Payment history", href: "/payment-history", icon: History },
    { label: "Post-dated cheques", href: "/postdated-cheques", icon: Clock },
];

const ROLE_LABELS: Record<string, string> = {
    SUPER_ADMIN: "Super administrator",
    FINANCE_CLERK: "Finance clerk",
    PRINCIPAL: "Principal",
    CAMPUS_ADMIN: "Campus administrator",
    GENERAL_RESPONDENT: "General respondent",
};

const HONORIFICS = new Set(["Mr.", "Mrs.", "Ms.", "Miss", "Dr.", "Prof.", "Sir"]);

/** Tile tones by position: the first figure peach, the second blue, the rest neutral. */
const TONES: TileTone[] = ["peach", "blue"];

function QuickActions({ actions }: { actions: QuickAction[] }) {
    return (
        <Panel className="overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 text-[15px] font-semibold text-ink">Quick actions</h2>
            <ul className="-mb-px grid sm:grid-cols-2">
                {actions.map(({ label, href, icon: Icon }) => (
                    <li key={href} className="border-b border-line sm:odd:not-last:border-r">
                        <Link href={href} className="group flex items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-sunken">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                                <Icon className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-ink">{label}</span>
                            <ArrowRight className="h-4 w-4 shrink-0 text-ink-3 transition-colors duration-100 group-hover:text-brand" aria-hidden />
                        </Link>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

export default function HomePage() {
    const { user, isLoading } = useAuthState();
    const { modules } = useAccessCatalog();
    const { hasTile: hasChequesTile } = usePostdatedChequesAccess();

    const role = user?.role ?? "";
    const isAdminRole = role === "SUPER_ADMIN" || role === "CAMPUS_ADMIN";
    const isFinanceRole = role === "SUPER_ADMIN" || role === "FINANCE_CLERK";
    const isPrincipal = role === "PRINCIPAL";
    const canSeeFeeBenefitAlerts = isAdminRole || isFinanceRole || isPrincipal;
    const ready = !isLoading && !!user;

    // Each source is asked once, for the roles that see it, and feeds both its
    // tile and its panel. The cheques endpoint is gated on the tile; a finance
    // user without it would only get a refusal, so don't ask.
    const cheques = useChequesDue(ready && isFinanceRole && hasChequesTile);
    const benefits = useFeeBenefitAlerts(ready && canSeeFeeBenefitAlerts);
    const promotions = useStudentFlags(ready && isAdminRole);
    const devices = useDeviceHealth(ready && isAdminRole);
    const tickets = useAppSelector((s) => s.supportTickets.queueItems);
    const ticketsLoading = useAppSelector((s) => s.supportTickets.isLoadingQueue);

    const visibleModules = visibleModulesForUser(user, modules);
    const visibleHrefs = new Set(visibleModules.flatMap((m) => m.items.map((i) => i.href)));
    const fallbackActions = visibleModules.flatMap((m) => m.items.slice(0, 1));

    if (!ready || !user) return null;

    const nameParts = user.fullName?.split(" ") ?? [];
    const firstName = nameParts.find((p) => !HONORIFICS.has(p)) ?? user.username;
    const roleLabel = ROLE_LABELS[user.role] ?? user.role;

    const curatedActions = role === "SUPER_ADMIN" ? SUPER_ADMIN_ACTIONS : role === "FINANCE_CLERK" ? FINANCE_CLERK_ACTIONS : null;
    const quickActions: QuickAction[] = curatedActions ? curatedActions.filter((a) => visibleHrefs.has(a.href)) : fallbackActions.map((a) => ({ label: a.name, href: a.href, icon: a.icon }));
    // The page's one main action: issuing a voucher, for the roles whose day is built around it.
    const cta = curatedActions ? quickActions.find((a) => a.href === "/fee-challan") : undefined;

    // ── Tiles: the figures the panels below already show ──
    const tiles: Array<{ key: string; label: string; value: string | number; sub?: string; progress?: number; loading?: boolean }> = [];
    if (isAdminRole && devices.devices === null && !devices.failed) {
        // First load: hold the tile's place so the row doesn't reshuffle.
        tiles.push({ key: "devices", label: "Devices as expected", value: "", loading: true });
    } else if (isAdminRole && devices.devices && devices.devices.length > 0) {
        const { total, fine, issues } = deviceHealthSummary(devices.devices);
        tiles.push({
            key: "devices",
            label: "Devices as expected",
            value: `${fine} of ${total}`,
            progress: total ? fine / total : 0,
            sub: devices.failed ? "Couldn't refresh" : issues > 0 ? `${issues} need a look` : "All reporting",
        });
    }
    if (isFinanceRole && hasChequesTile && !cheques.failed) {
        tiles.push({ key: "cheques", label: "Cheques due", value: cheques.count, sub: "Post-dated, due for cashing", loading: cheques.loading });
    }
    if (canSeeFeeBenefitAlerts && !benefits.failed) {
        const overdue = benefits.alerts.filter((a) => a.days_remaining < 0).length;
        tiles.push({ key: "benefits", label: "Fee benefits to renew", value: benefits.alerts.length, sub: overdue > 0 ? `${overdue} overdue` : "Ending within 14 days", loading: benefits.loading });
    }
    if (isAdminRole && !promotions.failed) {
        tiles.push({ key: "promotions", label: "Pending promotions", value: promotions.flags.length, sub: "Students flagged", loading: promotions.loading });
    }
    if (isPrincipal) {
        tiles.push({ key: "tickets", label: "Open tickets", value: tickets.length, sub: "In your queue", loading: ticketsLoading });
    }

    const alerts = (
        <>
            {isFinanceRole && <ChequesDuePanel count={cheques.count} />}
            {canSeeFeeBenefitAlerts && <FeeBenefitsPanel alerts={benefits.alerts} />}
            {isAdminRole && <PromotionsPanel flags={promotions.flags} processing={promotions.processing} onDone={promotions.markDone} />}
        </>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title={`Welcome back, ${firstName}`}
                subtitle={roleLabel}
                actions={
                    cta && (
                        <Link href={cta.href} className={buttonCls("cta")}>
                            <cta.icon className="h-4 w-4" aria-hidden />
                            {cta.label}
                        </Link>
                    )
                }
                tiles={
                    tiles.length > 0 ? (
                        <>
                            {tiles.map(({ key, ...t }, i) => (
                                <StatCard key={key} tone={TONES[i] ?? "neutral"} {...t} />
                            ))}
                        </>
                    ) : undefined
                }
            />

            {isPrincipal ? (
                <div className="flex max-w-2xl flex-col gap-4">
                    {alerts}
                    <TicketsPanel />
                </div>
            ) : (
                <div className={isAdminRole ? "grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]" : "max-w-4xl"}>
                    <div className="flex min-w-0 flex-col gap-4">
                        {isAdminRole && <DeviceHealthStrip feed={devices} />}
                        {quickActions.length > 0 && <QuickActions actions={quickActions} />}
                        {alerts}
                    </div>

                    {isAdminRole && (
                        <div className="flex min-w-0 flex-col gap-4">
                            <RecentActivityPanel currentUsername={user.username} currentFullName={user.fullName} />
                            <AttendanceActivityPanel />
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
