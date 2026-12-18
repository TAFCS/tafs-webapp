"use client";

// Mirrors of app/(dashboard)/home/page.tsx (greeting, quick actions, alerts,
// recent activity) and app/(dashboard)/dashboard/page.tsx (a module's tiles).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BarChart3, Clock, Fingerprint, MessageSquare, Printer, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { cx } from "../../_components/ui";
import { AUDIT_LOGS, DEMO_USER, VOUCHERS, balanceOf, fmtMoney } from "../fixtures";
import { LIVE_PATHS, erpLink, moduleById, type NavModule } from "../nav";
import { PageHeader, Panel, StatCard } from "../ui";

const QUICK: Array<{ label: string; href: string; icon: LucideIcon }> = [
    { label: "Register New Student", href: "/identity/register", icon: UserPlus },
    { label: "Issue Voucher", href: "/fee-challan", icon: Printer },
    { label: "Add Employee", href: "/hr/employees", icon: Users },
    { label: "Financial Reports", href: "/financial-reports", icon: BarChart3 },
    { label: "Support Tickets", href: "/support-tickets", icon: MessageSquare },
    { label: "Manage Users", href: "/system/users", icon: UserCog },
];

const DEVICES = [
    { name: "North gate", state: "Online", detail: "Last punch 2 min ago", dot: "bg-ok" },
    { name: "North staff room", state: "Online", detail: "Last punch 6 min ago", dot: "bg-ok" },
    { name: "South gate", state: "Online", detail: "Last punch 1 min ago", dot: "bg-ok" },
    { name: "South staff room", state: "Quiet", detail: "No punch for 3 hours", dot: "bg-warn" },
];

function Tile({ label, description, href, icon: Icon }: { label: string; description?: string; href: string; icon: LucideIcon }) {
    const live = LIVE_PATHS.has(href);
    const inner = (
        <>
            <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", live ? "bg-brand-tint text-brand" : "bg-sunken text-ink-3")}>
                <Icon className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
                <span className={cx("block text-[14px] font-medium", live ? "text-ink" : "text-ink-2")}>{label}</span>
                {description && <span className="mt-0.5 block text-[12px] leading-[18px] text-ink-3">{description}</span>}
                {!live && <span className="mt-1 block text-[11px] text-ink-3">Not in this demo</span>}
            </span>
            {live && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-3 transition-colors duration-100 group-hover:text-brand" aria-hidden />}
        </>
    );
    const cls = "group flex items-start gap-3 rounded-xl border border-line bg-canvas p-4 transition-colors duration-100";
    return live ? (
        <Link href={erpLink(href)} className={cx(cls, "hover:border-brand")}>
            {inner}
        </Link>
    ) : (
        <div className={cx(cls, "cursor-not-allowed")} title="This page is part of the real ERP but not of this demo">
            {inner}
        </div>
    );
}

export function HomePage() {
    const held = VOUCHERS.filter((v) => v.held).length;
    const overdue = VOUCHERS.filter((v) => v.status === "OVERDUE");
    const recent = AUDIT_LOGS.filter((l) => l.section !== "attendance").slice(0, 6);
    const attendance = AUDIT_LOGS.filter((l) => l.section === "attendance");
    const first = DEMO_USER.fullName.split(" ")[0];
    const live = VOUCHERS.filter((v) => v.status !== "VOID" && v.status !== "WAIVED");
    const billed = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.net, 0), 0);
    const collected = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.deposited, 0), 0);
    const punching = DEVICES.filter((d) => d.state === "Online").length;

    return (
        <div className="space-y-6">
            <PageHeader
                title={`Welcome back, ${first}`}
                subtitle={`${DEMO_USER.roleLabel}. Here is what needs you today.`}
                actions={
                    <Link href={erpLink("/fee-challan")} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-highlight-ink px-4 text-[13px] font-semibold text-white transition-colors duration-100 hover:bg-[#9c4519]">
                        <Printer className="h-4 w-4" aria-hidden /> Issue a voucher
                    </Link>
                }
                side={
                    <>
                        <StatCard tone="peach" label="Fees collected" value={`Rs ${fmtMoney(collected)}`} progress={billed ? collected / billed : 0} sub={`${billed ? Math.round((collected / billed) * 100) : 0}% of Rs ${fmtMoney(billed)} billed`} />
                        <StatCard tone="blue" label="Outstanding" value={`Rs ${fmtMoney(live.reduce((a, v) => a + balanceOf(v), 0))}`} sub={`${live.filter((v) => balanceOf(v) > 0).length} vouchers still open`} />
                        <StatCard label="Devices punching" value={`${punching} of ${DEVICES.length}`} sub={punching < DEVICES.length ? "One has gone quiet" : "All online"} />
                        <StatCard label="Changes logged" value={AUDIT_LOGS.length} sub="This week, across modules" />
                    </>
                }
            />
            <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
                <div className="min-w-0 space-y-6">
                    <Panel className="p-4">
                        <div className="flex items-center justify-between">
                            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                                <Fingerprint className="h-4 w-4 text-ink-3" aria-hidden /> Device health
                            </h2>
                            <span className="text-[12px] text-ink-3">3 of 4 punching</span>
                        </div>
                        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                            {DEVICES.map((d) => (
                                <li key={d.name} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-[13px]">
                                    <span className="flex items-center gap-2 text-ink">
                                        <span className={cx("h-1.5 w-1.5 rounded-full", d.dot)} aria-hidden />
                                        {d.name}
                                    </span>
                                    <span className={cx("text-[12px]", d.state === "Quiet" ? "text-warn" : "text-ink-3")}>{d.detail}</span>
                                </li>
                            ))}
                        </ul>
                    </Panel>

                    <div>
                        <p className="mb-3 text-[17px] font-semibold tracking-[-0.01em] text-ink">Quick actions</p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {QUICK.map((a) => (
                                <Tile key={a.label} label={a.label} href={a.href} icon={a.icon} />
                            ))}
                        </div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-3">
                        <Panel className="p-4">
                            <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                                <Clock className="h-4 w-4 text-warn" aria-hidden /> Post-dated cheques (3)
                            </p>
                            <p className="mt-1 text-[12px] text-ink-2">Due to clear this week. Review and process in Post-dated Cheques.</p>
                        </Panel>
                        <Panel className="p-4">
                            <p className="text-[13px] font-semibold text-ink">Overdue vouchers ({overdue.length})</p>
                            <p className="mt-1 text-[12px] text-ink-2">Rs {fmtMoney(overdue.reduce((a, v) => a + v.net, 0))} past due from November.</p>
                            <Link href={erpLink("/vouchers")} className="mt-2 inline-block text-[12px] font-medium text-brand hover:underline">
                                Open vouchers
                            </Link>
                        </Panel>
                        <Panel className="p-4">
                            <p className="text-[13px] font-semibold text-ink">Held for release ({held})</p>
                            <p className="mt-1 text-[12px] text-ink-2">Generated vouchers parents cannot see yet.</p>
                            <Link href={erpLink("/fee-challan")} className="mt-2 inline-block text-[12px] font-medium text-brand hover:underline">
                                Issue a voucher
                            </Link>
                        </Panel>
                    </div>
                </div>

                <div className="space-y-4">
                    <Panel>
                        <div className="flex items-center justify-between border-b border-line px-4 py-3">
                            <h2 className="text-[14px] font-semibold text-ink">Recent activity</h2>
                            <Link href={erpLink("/system/logs")} className="text-[12px] font-medium text-brand hover:underline">
                                All logs
                            </Link>
                        </div>
                        <ul>
                            {recent.map((l) => (
                                <li key={l.id} className="border-b border-line px-4 py-2.5 last:border-0">
                                    <p className="text-[13px] text-ink">
                                        <span className="font-medium">{l.changed_by}</span> <span className="text-ink-2">{l.action.toLowerCase().replace(/_/g, " ")}</span> {l.entity_type.toLowerCase().replace(/_/g, " ")}{" "}
                                        <span className="tabular-nums text-[12px] text-ink-3">#{l.entity_id}</span>
                                    </p>
                                    {l.note && <p className="truncate text-[12px] text-ink-3">{l.note}</p>}
                                </li>
                            ))}
                        </ul>
                    </Panel>
                    <Panel>
                        <h2 className="border-b border-line px-4 py-3 text-[14px] font-semibold text-ink">Attendance activity</h2>
                        <ul>
                            {attendance.map((l) => (
                                <li key={l.id} className="border-b border-line px-4 py-2.5 text-[13px] last:border-0">
                                    <span className="font-medium text-ink">{l.employee_name}</span>{" "}
                                    <span className="text-ink-2">
                                        {l.field?.replace(/_/g, " ")} {l.old_value} → {l.new_value}
                                    </span>
                                    <p className="text-[12px] text-ink-3">by {l.changed_by}</p>
                                </li>
                            ))}
                        </ul>
                    </Panel>
                </div>
            </div>
        </div>
    );
}

const MODULE_STATS: Record<string, Array<{ label: string; value: string; sub?: string }>> = {
    finance: [
        { label: "Vouchers this session", value: String(VOUCHERS.length) },
        { label: "Collected", value: `Rs ${fmtMoney(VOUCHERS.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.deposited, 0), 0))}` },
        { label: "Overdue", value: String(VOUCHERS.filter((v) => v.status === "OVERDUE").length), sub: "From November" },
        { label: "Held for release", value: String(VOUCHERS.filter((v) => v.held).length) },
    ],
    system: [
        { label: "People", value: "12" },
        { label: "Access packs", value: "3" },
        { label: "Log entries this week", value: String(AUDIT_LOGS.length) },
        { label: "Inactive accounts", value: "1" },
    ],
};

export function ModulePage() {
    const params = useSearchParams();
    const mod = moduleById(params.get("module")) ?? moduleById("finance")!;
    return <ModuleTiles mod={mod} />;
}

function ModuleTiles({ mod }: { mod: NavModule }) {
    const sections = [...new Set(mod.items.map((i) => i.group ?? "Pages"))].map((g) => ({ label: g, items: mod.items.filter((i) => (i.group ?? "Pages") === g) }));
    const stats = MODULE_STATS[mod.id] ?? [];
    const live = mod.items.filter((i) => LIVE_PATHS.has(i.href)).length;
    const tones = ["peach", "blue", "neutral", "neutral"] as const;
    return (
        <div className="space-y-8">
            <PageHeader
                title={mod.name}
                subtitle={`${mod.description} ${live > 0 ? `${live} of ${mod.items.length} pages run in this demo.` : "None of these pages run in this demo."}`}
                side={
                    stats.length > 0 ? (
                        <>
                            {stats.map((s, i) => (
                                <StatCard key={s.label} tone={tones[i % tones.length]} label={s.label} value={s.value} sub={s.sub} />
                            ))}
                        </>
                    ) : undefined
                }
            />
            {sections.map((s) => (
                <div key={s.label}>
                    <p className="mb-3 text-[17px] font-semibold tracking-[-0.01em] text-ink">{s.label}</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {[...s.items]
                            .sort((a, b) => Number(LIVE_PATHS.has(b.href)) - Number(LIVE_PATHS.has(a.href)))
                            .map((i) => (
                                <Tile key={i.href} label={i.name} description={i.description} href={i.href} icon={i.icon} />
                            ))}
                    </div>
                </div>
            ))}
        </div>
    );
}
