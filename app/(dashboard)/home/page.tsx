"use client";

import Link from "next/link";
import { BarChart3, Clock, CreditCard, HandCoins, History, MessageSquare, Printer, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { PageHeader, StatCard, buttonCls, type TileTone } from "@/components/ui";
import { useAuthState } from "@/context/AuthContext";
import { visibleModulesForUser } from "@/lib/nav-config";
import { useAccessCatalog } from "@/hooks/use-access-catalog";
import { usePostdatedChequesAccess } from "@/hooks/use-postdated-cheques-access";
import { useAppSelector } from "@/store/hooks";
import { deviceHealthSummary, useDeviceHealth } from "@/components/attendance/DeviceHealthStrip";
import { NeedsYouPanel, useChequesDue, useFeeBenefitAlerts, useStudentFlags } from "./_components/alerts";
import { ActivityPanel, TicketsPanel } from "./_components/activity";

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

/** The role's common pages as a strip of compact cards, right under the figures. */
function Shortcuts({ actions }: { actions: QuickAction[] }) {
    return (
        <nav aria-label="Shortcuts">
            <h2 className="mb-2.5 text-[13px] font-medium text-ink-3">Shortcuts</h2>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                {actions.map(({ label, href, icon: Icon }) => (
                    <li key={href} className="min-w-0">
                        <Link href={href} className="group flex h-full items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 transition-colors duration-100 hover:border-line-strong hover:bg-sunken">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                                <Icon className="h-4 w-4" aria-hidden />
                            </span>
                            <span className="min-w-0 text-[13px] font-medium leading-[18px] text-ink">{label}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </nav>
    );
}

/** "Good morning" by the clock on this device. */
function greetingFor(hour: number) {
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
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
    // tile and its rows in "Needs you today". The cheques endpoint is gated on
    // the tile; a finance user without it would only get a refusal, so don't ask.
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
    const now = new Date();
    const today = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

    const curatedActions = role === "SUPER_ADMIN" ? SUPER_ADMIN_ACTIONS : role === "FINANCE_CLERK" ? FINANCE_CLERK_ACTIONS : null;
    const quickActions: QuickAction[] = curatedActions ? curatedActions.filter((a) => visibleHrefs.has(a.href)) : fallbackActions.map((a) => ({ label: a.name, href: a.href, icon: a.icon }));
    // The page's one main action: issuing a voucher, for the roles whose day is built around it.
    const cta = curatedActions ? quickActions.find((a) => a.href === "/fee-challan") : undefined;
    const shortcuts = quickActions.filter((a) => a.href !== cta?.href);

    // ── Tiles: the figures "Needs you today" breaks down ──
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

    // What this role is asked about; a role with none gets no "Needs you today".
    const hasAttention = isAdminRole || isFinanceRole || canSeeFeeBenefitAlerts;
    const side = isAdminRole ? (
        <ActivityPanel currentUsername={user.username} currentFullName={user.fullName} />
    ) : isPrincipal ? (
        <TicketsPanel />
    ) : null;

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={today}
                title={`${greetingFor(now.getHours())}, ${firstName}`}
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

            {shortcuts.length > 0 && <Shortcuts actions={shortcuts} />}

            {(hasAttention || side) && (
                <div className={side ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]" : "max-w-3xl"}>
                    {hasAttention && (
                        <NeedsYouPanel
                            devices={isAdminRole ? devices : undefined}
                            cheques={isFinanceRole && hasChequesTile ? cheques : undefined}
                            benefits={canSeeFeeBenefitAlerts ? benefits : undefined}
                            promotions={isAdminRole ? promotions : undefined}
                        />
                    )}
                    {side}
                </div>
            )}
        </div>
    );
}
