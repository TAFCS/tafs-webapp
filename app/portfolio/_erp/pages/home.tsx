"use client";

// Mirrors of app/(dashboard)/home/page.tsx (greeting, figures, shortcuts,
// "Needs you today" and activity) and app/(dashboard)/dashboard/page.tsx (a
// module's tiles).
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BadgePercent, Banknote, BarChart3, CheckCircle2, Clock, CreditCard, Fingerprint, MessageSquare, Printer, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { Avatar, Status, Tag, cx } from "../../_components/ui";
import { AUDIT_LOGS, DEMO_USER, STUDENTS, TODAY, VOUCHERS, balanceOf, classById, fmtMoney, studentByCc } from "../fixtures";
import { LIVE_PATHS, erpLink, moduleById, type NavModule } from "../nav";
import { PageHeader, Panel, Segmented, StatCard } from "../ui";

const QUICK: Array<{ label: string; href: string; icon: LucideIcon }> = [
    { label: "Register new student", href: "/identity/register", icon: UserPlus },
    { label: "Issue voucher", href: "/fee-challan", icon: Printer },
    { label: "Add employee", href: "/hr/employees", icon: Users },
    { label: "Financial reports", href: "/financial-reports", icon: BarChart3 },
    { label: "Support tickets", href: "/support-tickets", icon: MessageSquare },
    { label: "Manage users", href: "/system/users", icon: UserCog },
    { label: "Post-dated cheques", href: "/postdated-cheques", icon: Clock },
];

const DEVICES = [
    { name: "North gate", campus: "NC", state: "Online", ago: "2m ago" },
    { name: "North staff room", campus: "NC", state: "Online", ago: "6m ago" },
    { name: "South gate", campus: "SC", state: "Online", ago: "1m ago" },
    { name: "South staff room", campus: "SC", state: "Quiet", ago: "3h 5m ago" },
];

/** Fee benefits ending soon: students holding a special category, with when it ends. */
const BENEFIT_ENDS: Record<number, string> = { 21734: "2026-12-30", 21802: "2026-12-23", 21871: "2026-12-16" };

const daysUntil = (iso: string) => Math.round((new Date(`${iso}T00:00:00`).getTime() - new Date(`${TODAY}T00:00:00`).getTime()) / 86_400_000);

function greetingFor(hour: number) {
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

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

/** One of the role's common pages, as a compact link in the shortcuts row. */
function Shortcut({ label, href, icon: Icon }: { label: string; href: string; icon: LucideIcon }) {
    const live = LIVE_PATHS.has(href);
    const body = (
        <>
            <span className={cx("flex h-6 w-6 items-center justify-center rounded-full", live ? "bg-brand-tint text-brand" : "bg-sunken text-ink-3")}>
                <Icon className="h-3.5 w-3.5" aria-hidden />
            </span>
            {label}
        </>
    );
    const cls = "inline-flex h-9 items-center gap-2 rounded-full border border-line bg-canvas pl-1.5 pr-3.5 text-[13px] font-medium transition-colors duration-100";
    return live ? (
        <Link href={erpLink(href)} className={cx(cls, "text-ink hover:border-line-strong hover:bg-sunken")}>
            {body}
        </Link>
    ) : (
        <span className={cx(cls, "cursor-not-allowed text-ink-2")} title="Part of the real ERP, not of this demo">
            {body}
        </span>
    );
}

const FIRST = 3;
const rowCls = "flex min-h-11 items-center gap-3 py-2";
const subCls = "block truncate text-[12px] tabular-nums text-ink-3";

/** A count beside a heading: a quiet grey capsule, so orange stays for the page's one main action. */
function Count({ n }: { n: number }) {
    return <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-fill px-1.5 text-[12px] font-semibold tabular-nums text-ink-2">{n}</span>;
}

/** One kind of thing to do: an icon tile, its name, count and note, one link, and its first rows, lined up under the name. */
function Group({ icon: Icon, title, count, note, link, rows }: { icon: LucideIcon; title: string; count: number; note?: string; link?: { href: string; label: string }; rows?: ReactNode[] }) {
    const [all, setAll] = useState(false);
    const shown = rows ? (all ? rows : rows.slice(0, FIRST)) : [];
    return (
        <section className="px-4 py-3.5">
            <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                    <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
                        <span className="min-w-0 sm:truncate">{title}</span>
                        <Count n={count} />
                    </h3>
                    {note && <p className="text-[12px] text-ink-3 sm:truncate">{note}</p>}
                </div>
                {link &&
                    (LIVE_PATHS.has(link.href) ? (
                        <Link href={erpLink(link.href)} className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-brand hover:underline">
                            {link.label}
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                    ) : (
                        <span className="shrink-0 text-[12px] text-ink-3" title="Part of the real ERP, not of this demo">
                            Not in this demo
                        </span>
                    ))}
            </div>
            {shown.length > 0 && <ul className="ml-11 mt-2 divide-y divide-line border-t border-line">{shown}</ul>}
            {rows && rows.length > FIRST && (
                <button type="button" onClick={() => setAll((v) => !v)} className="ml-11 mt-2 text-[12px] font-semibold text-brand hover:underline">
                    {all ? "Show fewer" : `Show all ${rows.length}`}
                </button>
            )}
        </section>
    );
}

/** "32m ago", against the demo's fixed clock. */
function agoFrom(iso: string) {
    const mins = Math.max(0, Math.round((new Date(`${TODAY}T11:00:00`).getTime() - new Date(iso).getTime()) / 60_000));
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    if (mins < 24 * 60) return `${Math.floor(mins / 60)}h ago`;
    return `${Math.floor(mins / (24 * 60))}d ago`;
}

export function HomePage() {
    const [tab, setTab] = useState<"changes" | "attendance">("changes");
    const first = DEMO_USER.fullName.split(" ")[0];
    const today = new Date(`${TODAY}T09:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
    const live = VOUCHERS.filter((v) => v.status !== "VOID" && v.status !== "WAIVED");
    const billed = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.net, 0), 0);
    const collected = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.deposited, 0), 0);
    const outstanding = live.reduce((a, v) => a + balanceOf(v), 0);
    const overdue = VOUCHERS.filter((v) => v.status === "OVERDUE");
    const held = VOUCHERS.filter((v) => v.held);
    const quiet = DEVICES.filter((d) => d.state !== "Online");
    const benefits = STUDENTS.filter((s) => BENEFIT_ENDS[s.cc]).map((s) => ({ student: s, until: BENEFIT_ENDS[s.cc], days: daysUntil(BENEFIT_ENDS[s.cc]) }));
    const cheques = 3;
    const waiting = quiet.length + cheques + overdue.length + held.length + benefits.length;
    const recent = AUDIT_LOGS.filter((l) => l.section !== "attendance").slice(0, 8);
    const attendance = AUDIT_LOGS.filter((l) => l.section === "attendance");
    const nameOf = (cc: number) => studentByCc(cc)?.name ?? `CC ${cc}`;
    const shown = tab === "changes" ? recent : attendance;

    return (
        <div className="space-y-6">
            <PageHeader
                eyebrow={today}
                title={`${greetingFor(new Date().getHours())}, ${first}`}
                subtitle={DEMO_USER.roleLabel}
                actions={
                    <Link href={erpLink("/fee-challan")} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-highlight-ink px-4 text-[13px] font-semibold text-white transition-colors duration-100 hover:bg-[#9c4519]">
                        <Printer className="h-4 w-4" aria-hidden /> Issue a voucher
                    </Link>
                }
                side={
                    <>
                        <StatCard size="lg" tone="peach" label="Fees collected" value={`Rs ${fmtMoney(collected)}`} progress={billed ? collected / billed : 0} sub={`${billed ? Math.round((collected / billed) * 100) : 0}% of Rs ${fmtMoney(billed)} billed`} />
                        <StatCard size="lg" tone="blue" label="Outstanding" value={`Rs ${fmtMoney(outstanding)}`} sub={`${live.filter((v) => balanceOf(v) > 0).length} vouchers still open`} />
                        <StatCard size="lg" label="Devices as expected" value={`${DEVICES.length - quiet.length} of ${DEVICES.length}`} progress={(DEVICES.length - quiet.length) / DEVICES.length} sub={quiet.length ? `${quiet.length} need a look` : "All reporting"} />
                        <StatCard size="lg" label="Waiting on you" value={waiting} sub="Across fees, cheques and devices" />
                    </>
                }
            />

            <nav aria-label="Shortcuts" className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[13px] font-medium text-ink-3">Shortcuts</span>
                {QUICK.filter((a) => a.href !== "/fee-challan").map((a) => (
                    <Shortcut key={a.href} {...a} />
                ))}
            </nav>

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
                <Panel className="overflow-hidden">
                    <div className="flex min-h-12 items-center gap-2 border-b border-line px-4 py-2.5">
                        <h2 className="text-[15px] font-semibold text-ink">Needs you today</h2>
                        <Count n={waiting} />
                    </div>
                    {waiting === 0 ? (
                        <div className="flex items-center gap-3 px-4 py-6">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ok-tint text-ok">
                                <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden />
                            </span>
                            <p className="text-[14px] font-semibold text-ink">All clear</p>
                        </div>
                    ) : (
                        <div className="divide-y divide-line">
                            <Group
                                icon={CreditCard}
                                title="Overdue vouchers"
                                count={overdue.length}
                                note={`Rs ${fmtMoney(overdue.reduce((a, v) => a + balanceOf(v), 0))} past the due date`}
                                link={{ href: "/vouchers", label: "Vouchers" }}
                                rows={overdue.map((v) => (
                                    <li key={v.id}>
                                        <Link href={erpLink("/vouchers")} className={cx(rowCls, "group")}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium text-ink group-hover:text-brand">{nameOf(v.cc)}</span>
                                                <span className={subCls}>
                                                    VCH-{v.id} · {v.months.join(", ")}
                                                </span>
                                            </span>
                                            <span className="shrink-0 whitespace-nowrap text-[13px] tabular-nums text-ink">Rs {fmtMoney(balanceOf(v))}</span>
                                            <span className="hidden w-20 shrink-0 text-right sm:block">
                                                <Status tone="bad">Overdue</Status>
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            />
                            <Group
                                icon={Clock}
                                title="Held for release"
                                count={held.length}
                                note="Issued, but parents can't see them yet"
                                link={{ href: "/vouchers", label: "Review" }}
                                rows={held.map((v) => (
                                    <li key={v.id} className={rowCls}>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-medium text-ink">{nameOf(v.cc)}</span>
                                            <span className={subCls}>VCH-{v.id}</span>
                                        </span>
                                        <Status tone="muted">Held</Status>
                                    </li>
                                ))}
                            />
                            <Group
                                icon={BadgePercent}
                                title="Fee benefits to renew"
                                count={benefits.length}
                                note={benefits.some((b) => b.days < 0) ? `${benefits.filter((b) => b.days < 0).length} already ended` : "Ending within 14 days"}
                                rows={benefits.map(({ student, until, days }) => (
                                    <li key={student.cc}>
                                        <Link href={erpLink("/studentwise-fees")} className={cx(rowCls, "group")}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium text-ink group-hover:text-brand">{student.name}</span>
                                                <span className={subCls}>
                                                    CC {student.cc} · {classById(student.class_id)?.description} · until {until}
                                                </span>
                                            </span>
                                            <span className="hidden shrink-0 sm:block">
                                                <Tag>{student.categories[0]}</Tag>
                                            </span>
                                            <span className="shrink-0 text-right sm:w-24">
                                                <Status tone={days < 0 ? "bad" : days <= 7 ? "warn" : "muted"}>{days < 0 ? `${-days}d overdue` : `${days}d left`}</Status>
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            />
                            <Group icon={Banknote} title="Post-dated cheques due" count={cheques} note="Clear this week" link={{ href: "/postdated-cheques", label: "Review" }} />
                            {quiet.length > 0 && (
                                <Group
                                    icon={Fingerprint}
                                    title="Devices to check"
                                    count={quiet.length}
                                    note="Not reporting when they should be"
                                    rows={quiet.map((d) => (
                                        <li key={d.name} className={rowCls}>
                                            <span className="min-w-0 flex-1 truncate text-[13px]">
                                                <span className="font-medium text-ink">{d.name}</span>
                                                <span className="text-ink-3"> · {d.campus}</span>
                                            </span>
                                            <Status tone={d.state === "Offline" ? "bad" : "warn"}>{d.state}</Status>
                                            <span className="shrink-0 whitespace-nowrap text-right text-[12px] tabular-nums text-ink-3 sm:w-24">{d.ago}</span>
                                        </li>
                                    ))}
                                />
                            )}
                        </div>
                    )}
                </Panel>

                <Panel className="overflow-hidden">
                    <div className="flex min-h-12 items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                        <h2 className="text-[15px] font-semibold text-ink">Activity</h2>
                        <Segmented
                            label="Which activity"
                            value={tab}
                            onChange={setTab}
                            options={[
                                { value: "changes", label: "Changes" },
                                { value: "attendance", label: "Attendance" },
                            ]}
                        />
                    </div>
                    <ul className="max-h-[440px] divide-y divide-line overflow-y-auto">
                        {shown.map((l) => {
                            const subject = tab === "attendance" ? [l.employee_name, l.employee_code].filter(Boolean).join(" ") : [`#${l.entity_id}`, l.student_id ? `CC ${l.student_id}` : ""].filter(Boolean).join(" · ");
                            return (
                                <li key={l.id} className="flex items-start gap-3 px-4 py-3">
                                    <Avatar name={l.changed_by} size={28} />
                                    <div className="min-w-0 flex-1">
                                        {tab === "changes" ? (
                                            <p className="text-[13px] leading-5 text-ink-2">
                                                <span className="font-medium text-ink">{l.changed_by}</span> {l.action.toLowerCase().replace(/_/g, " ")} <span className="font-medium text-ink">{l.entity_type.toLowerCase().replace(/_/g, " ")}</span>
                                            </p>
                                        ) : (
                                            <p className="text-[13px] leading-5 text-ink-2">
                                                <span className="font-medium text-ink">{l.changed_by}</span> changed {l.field?.replace(/_/g, " ")} {l.old_value} <ArrowRight className="inline h-3 w-3 text-ink-3" aria-hidden /> {l.new_value}
                                            </p>
                                        )}
                                        {subject && <p className="mt-0.5 truncate text-[12px] tabular-nums text-ink-3">{subject}</p>}
                                        {tab === "changes" && l.note && <p className="mt-0.5 truncate text-[12px] text-ink-3">{l.note}</p>}
                                    </div>
                                    <span className="shrink-0 whitespace-nowrap pt-0.5 text-[12px] tabular-nums text-ink-3">{agoFrom(l.changed_at)}</span>
                                </li>
                            );
                        })}
                    </ul>
                    <Link href={erpLink("/system/logs")} className="flex items-center justify-center gap-1 border-t border-line px-4 py-2.5 text-[13px] font-semibold text-brand transition-colors duration-100 hover:bg-sunken">
                        Open activity logs
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                </Panel>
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
                                <StatCard size="lg" key={s.label} tone={tones[i % tones.length]} label={s.label} value={s.value} sub={s.sub} />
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
