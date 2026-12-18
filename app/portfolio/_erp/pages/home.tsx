"use client";

// Mirrors of app/(dashboard)/home/page.tsx (greeting, figures, shortcuts,
// "Needs you today" and activity) and app/(dashboard)/dashboard/page.tsx (a
// module's tiles).
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, BadgePercent, Banknote, BarChart3, CheckCircle2, Clock, CreditCard, Fingerprint, MessageSquare, Printer, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { Status, Tag, cx } from "../../_components/ui";
import { AUDIT_LOGS, DEMO_USER, STUDENTS, TODAY, VOUCHERS, balanceOf, classById, fmtMoney, studentByCc } from "../fixtures";
import { LIVE_PATHS, erpLink, moduleById, type NavModule } from "../nav";
import { PageHeader, Panel, StatCard, pillCls } from "../ui";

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
    { name: "North gate", campus: "NC", state: "Online", detail: "Last punch 2 min ago" },
    { name: "North staff room", campus: "NC", state: "Online", detail: "Last punch 6 min ago" },
    { name: "South gate", campus: "SC", state: "Online", detail: "Last punch 1 min ago" },
    { name: "South staff room", campus: "SC", state: "Quiet", detail: "Quiet · no punch for 3h" },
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

/** One of the role's common pages, as a compact card in the shortcuts strip. */
function Shortcut({ label, href, icon: Icon }: { label: string; href: string; icon: LucideIcon }) {
    const live = LIVE_PATHS.has(href);
    const body = (
        <>
            <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]", live ? "bg-brand-tint text-brand" : "bg-sunken text-ink-3")}>
                <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span className={cx("min-w-0 text-[13px] font-medium leading-[18px]", live ? "text-ink" : "text-ink-2")}>{label}</span>
        </>
    );
    const cls = "flex h-full items-center gap-2.5 rounded-xl border border-line bg-canvas px-3 py-2.5 transition-colors duration-100";
    return live ? (
        <Link href={erpLink(href)} className={cx(cls, "hover:border-line-strong hover:bg-sunken")}>
            {body}
        </Link>
    ) : (
        <div className={cx(cls, "cursor-not-allowed")} title="Part of the real ERP, not of this demo">
            {body}
        </div>
    );
}

const FIRST = 3;
const linkCls = "shrink-0 text-[13px] font-semibold text-brand hover:underline";
const rowCls = "flex items-center gap-3 rounded-lg py-1.5 pl-2 pr-4";

/** One kind of thing to do: an icon tile, its name and count, a link, and up to three rows. */
function Group({ icon: Icon, title, count, note, link, rows }: { icon: LucideIcon; title: string; count: number; note?: string; link?: { href: string; label: string }; rows?: ReactNode[] }) {
    const [all, setAll] = useState(false);
    const shown = rows ? (all ? rows : rows.slice(0, FIRST)) : [];
    return (
        <section className="border-b border-line py-3 last:border-0">
            <div className="flex items-center gap-3 px-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                    <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[14px] font-semibold text-ink">
                        {title} <span className="ml-0.5 tabular-nums text-highlight-ink">{count}</span>
                    </h3>
                    {note && <p className="truncate text-[12px] text-ink-3">{note}</p>}
                </div>
                {link &&
                    (LIVE_PATHS.has(link.href) ? (
                        <Link href={erpLink(link.href)} className={linkCls}>
                            {link.label}
                        </Link>
                    ) : (
                        <span className="shrink-0 text-[12px] text-ink-3" title="Part of the real ERP, not of this demo">
                            Not in this demo
                        </span>
                    ))}
            </div>
            {shown.length > 0 && <ul className="mt-1.5 pl-11">{shown}</ul>}
            {rows && rows.length > FIRST && (
                <button type="button" onClick={() => setAll((v) => !v)} className="ml-[60px] mt-1 text-[12px] font-semibold text-brand hover:underline">
                    {all ? "Show fewer" : `Show all ${rows.length}`}
                </button>
            )}
        </section>
    );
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
                        <StatCard tone="peach" label="Fees collected" value={`Rs ${fmtMoney(collected)}`} progress={billed ? collected / billed : 0} sub={`${billed ? Math.round((collected / billed) * 100) : 0}% of Rs ${fmtMoney(billed)} billed`} />
                        <StatCard tone="blue" label="Outstanding" value={`Rs ${fmtMoney(outstanding)}`} sub={`${live.filter((v) => balanceOf(v) > 0).length} vouchers still open`} />
                        <StatCard label="Devices as expected" value={`${DEVICES.length - quiet.length} of ${DEVICES.length}`} progress={(DEVICES.length - quiet.length) / DEVICES.length} sub={quiet.length ? `${quiet.length} need a look` : "All reporting"} />
                        <StatCard label="Waiting on you" value={waiting} sub="Across fees, cheques and devices" />
                    </>
                }
            />

            <nav aria-label="Shortcuts">
                <h2 className="mb-2.5 text-[13px] font-medium text-ink-3">Shortcuts</h2>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                    {QUICK.filter((a) => a.href !== "/fee-challan").map((a) => (
                        <li key={a.href} className="min-w-0">
                            <Shortcut {...a} />
                        </li>
                    ))}
                </ul>
            </nav>

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
                <Panel className="overflow-hidden">
                    <div className="border-b border-line px-4 py-3">
                        <h2 className="text-[15px] font-semibold text-ink">
                            Needs you today <span className="ml-1 tabular-nums text-highlight-ink">{waiting}</span>
                        </h2>
                    </div>
                    {waiting === 0 ? (
                        <div className="flex items-center gap-3 px-4 py-6">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ok-tint text-ok">
                                <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden />
                            </span>
                            <p className="text-[14px] font-semibold text-ink">All clear</p>
                        </div>
                    ) : (
                        <>
                            <Group
                                icon={CreditCard}
                                title="Overdue vouchers"
                                count={overdue.length}
                                note={`Rs ${fmtMoney(overdue.reduce((a, v) => a + balanceOf(v), 0))} past the due date`}
                                link={{ href: "/vouchers", label: "Open vouchers" }}
                                rows={overdue.map((v) => (
                                    <li key={v.id}>
                                        <Link href={erpLink("/vouchers")} className={cx(rowCls, "transition-colors duration-100 hover:bg-sunken")}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium text-ink">{nameOf(v.cc)}</span>
                                                <span className="block truncate text-[12px] tabular-nums text-ink-3">
                                                    VCH-{v.id} · {v.months.join(", ")}
                                                </span>
                                            </span>
                                            <span className="tabular-nums text-[13px] text-ink">Rs {fmtMoney(balanceOf(v))}</span>
                                            <span className="w-20 shrink-0 text-right">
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
                                            <span className="block truncate text-[12px] tabular-nums text-ink-3">VCH-{v.id}</span>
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
                                        <Link href={erpLink("/studentwise-fees")} className={cx(rowCls, "transition-colors duration-100 hover:bg-sunken")}>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium text-ink">{student.name}</span>
                                                <span className="block truncate text-[12px] tabular-nums text-ink-3">
                                                    CC {student.cc} · {classById(student.class_id)?.description} · until {until}
                                                </span>
                                            </span>
                                            <Tag>{student.categories[0]}</Tag>
                                            <span className="w-24 shrink-0 text-right">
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
                                    rows={quiet.map((d) => (
                                        <li key={d.name} className={rowCls}>
                                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                                                {d.name} <span className="font-normal text-ink-3">· {d.campus}</span>
                                            </span>
                                            <Status tone="warn">{d.detail}</Status>
                                        </li>
                                    ))}
                                />
                            )}
                        </>
                    )}
                </Panel>

                <Panel className="overflow-hidden">
                    <div className="flex items-center justify-between border-b border-line px-4 py-3">
                        <h2 className="text-[15px] font-semibold text-ink">Activity</h2>
                        <Link href={erpLink("/system/logs")} className={linkCls}>
                            Show all
                        </Link>
                    </div>
                    <div role="tablist" className="flex gap-1.5 border-b border-line px-4 py-2.5">
                        {(
                            [
                                ["changes", "Changes", recent.length],
                                ["attendance", "Attendance", attendance.length],
                            ] as const
                        ).map(([id, label, n]) => (
                            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cx(pillCls(tab === id), "h-8")}>
                                {label}
                                <span className={cx("text-[12px] tabular-nums", tab === id ? "text-highlight" : "text-ink-3")}>{n}</span>
                            </button>
                        ))}
                    </div>
                    <ul>
                        {tab === "changes"
                            ? recent.map((l) => (
                                  <li key={l.id} className="border-b border-line px-4 py-2.5 last:border-0">
                                      <p className="text-[13px] text-ink-2">
                                          <span className="font-medium text-ink">{l.changed_by}</span> {l.action.toLowerCase().replace(/_/g, " ")} <Tag>{l.entity_type.toLowerCase().replace(/_/g, " ")}</Tag>{" "}
                                          <span className="tabular-nums text-[12px] text-ink-3">#{l.entity_id}</span>
                                      </p>
                                      {l.note && <p className="mt-0.5 truncate text-[12px] text-ink-3">{l.note}</p>}
                                  </li>
                              ))
                            : attendance.map((l) => (
                                  <li key={l.id} className="border-b border-line px-4 py-2.5 last:border-0">
                                      <p className="text-[13px] text-ink-2">
                                          <span className="font-medium text-ink">{l.employee_name}</span> {l.field?.replace(/_/g, " ")} {l.old_value} <ArrowRight className="inline h-3 w-3 text-ink-3" aria-hidden /> {l.new_value}
                                      </p>
                                      <p className="mt-0.5 text-[12px] text-ink-3">by {l.changed_by}</p>
                                  </li>
                              ))}
                    </ul>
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
