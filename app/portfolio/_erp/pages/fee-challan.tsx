"use client";

// Mirror of app/(dashboard)/fee-challan/page.tsx and the shared
// VoucherSettingsPanel: pick a student, set the voucher once (which fees, bank
// and dates, rules as switches), then review one card per fee date and issue.
// The student and what the run will bill stay in view on the right.
import { useMemo, useState, type ReactNode } from "react";
import {
    ArrowRight,
    Bell,
    Building2,
    Calendar,
    Check,
    ChevronLeft,
    FileSearch,
    FileText,
    Layers,
    Lock,
    Printer,
    RefreshCw,
    Settings as SettingsIcon,
    UserSearch,
    type LucideIcon,
} from "lucide-react";
import { Button, Switch, Tag, cx, inputBox } from "../../_components/ui";
import {
    BANKS,
    CURRENT_YEAR,
    STUDENTS,
    TODAY,
    VOUCHERS,
    balanceOf,
    campusById,
    classById,
    feeRowsFor,
    feeTypeById,
    fmtDate,
    fmtMoney,
    monthOfDate,
    type FeeRow,
    type Student,
} from "../fixtures";
import { VoucherDoc } from "../voucher-doc";
import { Checkbox, FieldLabel, Modal, PageHeader, Panel, Segmented, Select, StatCard, StudentSearch, useToast } from "../ui";

type Settings = {
    bankId: number | null;
    issueDate: string;
    dueDate: string;
    validityDate: string;
    applyLateFee: boolean;
    lateFee: string;
    waiveSurcharge: boolean;
    sendNotification: boolean;
    holdForRelease: boolean;
    markRevised: boolean;
};

const SURCHARGE = 1000;
let nextVoucher = 20601;

const STEPS = [
    { n: 1, label: "Student" },
    { n: 2, label: "Voucher settings" },
    { n: 3, label: "Review and issue" },
] as const;

/** The three steps as a strip: done steps go green, the current one is ink with an orange number. */
function Stepper({ step, reachable, onGo }: { step: 1 | 2 | 3; reachable: (n: 1 | 2 | 3) => boolean; onGo: (n: 1 | 2 | 3) => void }) {
    return (
        <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
            {STEPS.map((x, i) => {
                const active = x.n === step;
                const done = x.n < step;
                return (
                    <li key={x.n} className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={active || !reachable(x.n)}
                            onClick={() => onGo(x.n)}
                            aria-current={active ? "step" : undefined}
                            className={cx(
                                "flex h-10 items-center gap-2.5 rounded-full pl-1.5 pr-4 text-[13px] font-semibold transition-colors duration-100 disabled:cursor-default",
                                active ? "bg-brand-ink text-white" : done ? "bg-ok-tint text-ink hover:bg-fill" : "bg-fill text-ink-3",
                            )}
                        >
                            <span className={cx("flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold tabular-nums", active ? "bg-highlight-ink text-white" : done ? "bg-ok text-white" : "bg-canvas text-ink-3")}>
                                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : x.n}
                            </span>
                            {x.label}
                        </button>
                        {i < STEPS.length - 1 && <span className="hidden h-px w-8 bg-line-strong sm:block" aria-hidden />}
                    </li>
                );
            })}
        </ol>
    );
}

/** A card with a small icon tile and a title, for one block of settings. */
function Block({ icon: Icon, title, aside, children }: { icon: LucideIcon; title: string; aside?: ReactNode; children: ReactNode }) {
    return (
        <Panel className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
                    <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-brand-tint text-brand">
                        <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    {title}
                </h2>
                {aside}
            </div>
            {children}
        </Panel>
    );
}

/** One rule: what it is, a few words on what it does, and its control on the right. */
function SettingRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line py-3.5 first:pt-0 last:border-0 last:pb-0">
            <div className="min-w-0">
                <p className="text-[14px] font-medium text-ink">{title}</p>
                <p className="text-[12px] text-ink-3">{hint}</p>
            </div>
            <div className="flex items-center gap-3">{children}</div>
        </div>
    );
}

const initialsOf = (name: string) =>
    name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

export function FeeChallanPage() {
    const toast = useToast();
    const [step, setStep] = useState<1 | 2 | 3>(2);
    const [student, setStudent] = useState<Student | null>(STUDENTS[0]);
    const [dateFrom, setDateFrom] = useState("2027-01-01");
    const [dateTo, setDateTo] = useState("2027-03-31");
    const [range, setRange] = useState({ from: "2027-01-01", to: "2027-03-31" });
    const [s, setS] = useState<Settings>({
        bankId: null,
        issueDate: TODAY,
        dueDate: "2027-01-20",
        validityDate: "2027-01-31",
        applyLateFee: true,
        lateFee: "1000",
        waiveSurcharge: false,
        sendNotification: true,
        holdForRelease: false,
        markRevised: false,
    });
    const set = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }));
    const [generated, setGenerated] = useState<Record<string, number>>({});
    const [reprint, setReprint] = useState<Record<string, { apply: boolean; amount: string }>>({});
    const [preview, setPreview] = useState<{ date: string; rows: FeeRow[] } | null>(null);
    const [pdf, setPdf] = useState<{ date: string; id: number; rows: FeeRow[] } | null>(null);

    const groups = useMemo(() => {
        if (!student) return [];
        const rows = feeRowsFor(student, CURRENT_YEAR).filter((r) => r.feeDate >= range.from && r.feeDate <= range.to && r.status !== "PAID" && r.status !== "WAIVED");
        const by = new Map<string, FeeRow[]>();
        rows.forEach((r) => by.set(r.feeDate, [...(by.get(r.feeDate) ?? []), r]));
        return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, fees]) => ({ date, fees }));
    }, [student, range]);

    const arrearsBefore = (date: string) =>
        student
            ? VOUCHERS.filter((v) => v.cc === student.cc && v.fee_date < date && ["UNPAID", "PARTIALLY_PAID", "OVERDUE", "EXPIRED"].includes(v.status)).map((v) => ({
                  voucher: v,
                  outstanding: balanceOf(v) + (s.waiveSurcharge || v.status === "UNPAID" ? 0 : SURCHARGE),
              }))
            : [];

    const genState = (g: { date: string; fees: FeeRow[] }) => {
        const existing = g.fees.find((f) => f.voucherId)?.voucherId ?? null;
        const id = generated[g.date] ?? existing;
        const partial = g.fees.some((f) => f.status === "PARTIALLY_PAID");
        return { id, generated: id != null, partial };
    };

    const generate = (date: string) => {
        if (!student) return;
        const id = nextVoucher++;
        setGenerated((x) => ({ ...x, [date]: id }));
        const extra = reprint[date]?.apply ? ` with a Rs ${fmtMoney(parseFloat(reprint[date].amount || "0"))} reprint fee` : "";
        toast(
            s.holdForRelease
                ? `VCH-${id} generated and held. Parents see it once it is released from Pending Release.`
                : `VCH-${id} generated for ${fmtDate(date)}${extra}.${s.sendNotification ? " Parents notified in the app." : ""}`,
        );
    };

    const linesOf = (rows: FeeRow[]) =>
        rows.map((r) => ({
            label: `${feeTypeById(r.feeId).description} · ${r.month}`,
            amount: r.scholarship ? Math.round(r.amount * (1 - r.scholarship / 100)) : r.amount,
        }));

    const pick = (x: Student) => {
        setStudent(x);
        setGenerated({});
        setStep(2);
    };
    const toBill = groups.reduce((a, g) => a + linesOf(g.fees).reduce((b, l) => b + l.amount, 0), 0);
    const arrears = arrearsBefore(groups[0]?.date ?? range.from).reduce((a, x) => a + x.outstanding, 0);
    const bank = BANKS.find((b) => b.id === s.bankId) ?? null;
    const issuedCount = groups.filter((g) => genState(g).generated).length;
    const toReview = () => {
        if (!s.bankId) {
            toast("Pick a collection bank first.", "bad");
            return;
        }
        setStep(3);
    };

    return (
        <div className="space-y-6">
            <PageHeader
                title="Single Voucher Issuance"
                subtitle="Pick a student, set the voucher once, and issue one voucher per fee date."
                actions={
                    <>
                        <Button onClick={() => toast("Fees reloaded.", "info")}>
                            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                        </Button>
                        <Button disabled title="Bulk Voucher Issuance is not part of this demo">
                            <Layers className="h-4 w-4" aria-hidden /> Bulk issuance
                        </Button>
                    </>
                }
            />

            <Stepper step={step} reachable={(n) => n === 1 || (student != null && (n === 2 || s.bankId != null))} onGo={(n) => (n === 3 ? toReview() : setStep(n))} />

            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
                <div className="min-w-0 space-y-4">
                    {/* Step 1: who */}
                    {step === 1 && (
                        <Block icon={UserSearch} title="Who is this voucher for?">
                            <StudentSearch id="fc-find" filled autoFocus onPick={pick} />
                            <p className="mb-2 mt-5 text-[12px] font-medium text-ink-3">Recent students</p>
                            <div className="grid gap-2 sm:grid-cols-2">
                                {STUDENTS.slice(0, 6).map((x) => (
                                    <button
                                        key={x.cc}
                                        type="button"
                                        onClick={() => pick(x)}
                                        className={cx("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors duration-100", student?.cc === x.cc ? "border-brand-ink bg-brand-tint" : "border-line hover:bg-sunken")}
                                    >
                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-tint text-[12px] font-semibold text-brand">{initialsOf(x.name)}</span>
                                        <span className="min-w-0">
                                            <span className="block truncate text-[13px] font-semibold text-ink">{x.name}</span>
                                            <span className="block truncate text-[12px] text-ink-3">
                                                {classById(x.class_id)?.description} · {x.section} · {campusById(x.campus_id)?.code}
                                            </span>
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </Block>
                    )}

                    {/* Step 2: the voucher */}
                    {step === 2 && student && (
                        <>
                            <Block
                                icon={Calendar}
                                title="Which fees"
                                aside={
                                    <span className="text-[12px] text-ink-3">
                                        {groups.length} fee date{groups.length === 1 ? "" : "s"} · one voucher each
                                    </span>
                                }
                            >
                                <div className="flex flex-wrap items-end gap-3">
                                    <div className="min-w-[132px] flex-1 sm:flex-none">
                                        <FieldLabel htmlFor="fc-from">Fee dates from</FieldLabel>
                                        <input id="fc-from" type="date" className={cx(inputBox, "h-8 w-full px-3 tabular-nums sm:w-44")} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                                    </div>
                                    <ArrowRight className="mb-2 hidden h-4 w-4 text-ink-3 sm:block" aria-hidden />
                                    <div className="min-w-[132px] flex-1 sm:flex-none">
                                        <FieldLabel htmlFor="fc-to">To</FieldLabel>
                                        <input id="fc-to" type="date" className={cx(inputBox, "h-8 w-full px-3 tabular-nums sm:w-44")} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                                    </div>
                                    <Button
                                        disabled={dateFrom === range.from && dateTo === range.to}
                                        title={dateFrom === range.from && dateTo === range.to ? "These dates are already applied" : undefined}
                                        onClick={() => setRange({ from: dateFrom, to: dateTo })}
                                    >
                                        Apply dates
                                    </Button>
                                </div>
                                <div className="mt-4 flex flex-wrap gap-2">
                                    {groups.length === 0 ? (
                                        <span className="text-[13px] text-ink-3">No unpaid fees fall between these dates.</span>
                                    ) : (
                                        groups.map((g) => (
                                            <span key={g.date} className="inline-flex h-8 items-center gap-2 rounded-full bg-highlight-tint pl-3 pr-3.5 text-[13px] text-ink">
                                                <span className="font-semibold">{monthOfDate(g.date)}</span>
                                                <span className="tabular-nums text-ink-2">Rs {fmtMoney(linesOf(g.fees).reduce((a, l) => a + l.amount, 0))}</span>
                                            </span>
                                        ))
                                    )}
                                </div>
                            </Block>

                            <Block icon={Building2} title="Bank and dates">
                                <FieldLabel htmlFor="fc-bank">Collection bank</FieldLabel>
                                <Select id="fc-bank" value={s.bankId ?? ""} onChange={(v) => set({ bankId: v ? Number(v) : null })}>
                                    <option value="">Pick a bank account…</option>
                                    {BANKS.map((b) => (
                                        <option key={b.id} value={b.id}>
                                            {b.bank_name} · {b.account_title} ({b.account_number})
                                        </option>
                                    ))}
                                </Select>
                                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {(
                                        [
                                            ["issueDate", "Issued", "bg-brand"],
                                            ["dueDate", "Due", "bg-highlight"],
                                            ["validityDate", "Valid till", "bg-bad"],
                                        ] as const
                                    ).map(([k, label, dot], i) => (
                                        <div key={k} className="min-w-0">
                                            <div className="mb-2 flex items-center gap-2">
                                                <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", dot)} aria-hidden />
                                                {i < 2 && <span className="hidden h-px flex-1 bg-line-strong sm:block" aria-hidden />}
                                            </div>
                                            <FieldLabel htmlFor={`fc-${k}`}>{label}</FieldLabel>
                                            <input id={`fc-${k}`} type="date" className={cx(inputBox, "h-8 w-full px-2 tabular-nums")} value={s[k]} onChange={(e) => set({ [k]: e.target.value })} />
                                        </div>
                                    ))}
                                </div>
                            </Block>

                            <Block icon={SettingsIcon} title="Rules">
                                <SettingRow title="Late fee after the due date" hint="Printed on the voucher, added if paid late">
                                    {s.applyLateFee && (
                                        <label className="flex items-center gap-2 text-[12px] text-ink-2">
                                            Rs
                                            <input aria-label="Late fee amount in rupees" type="number" className={cx(inputBox, "h-8 w-24 px-3 tabular-nums")} value={s.lateFee} onChange={(e) => set({ lateFee: e.target.value })} />
                                        </label>
                                    )}
                                    <Switch label="Late fee after the due date" checked={s.applyLateFee} onChange={(v) => set({ applyLateFee: v })} />
                                </SettingRow>
                                <SettingRow title="Arrear surcharge" hint={`Rs ${fmtMoney(SURCHARGE)} on each unpaid past month`}>
                                    <div className="w-40">
                                        <Segmented label="Arrear surcharge" value={s.waiveSurcharge ? "waive" : "charge"} onChange={(v) => set({ waiveSurcharge: v === "waive" })} options={[{ value: "charge", label: "Charge" }, { value: "waive", label: "Waive" }]} />
                                    </div>
                                </SettingRow>
                                <SettingRow title="Hold until released" hint="Parents can't see it until an admin releases it">
                                    <Switch label="Hold until released" checked={s.holdForRelease} onChange={(v) => set({ holdForRelease: v })} />
                                </SettingRow>
                                <SettingRow title="Notify parents" hint={s.holdForRelease ? "Held vouchers notify parents on release" : "In the parent app, the moment it is issued"}>
                                    <span title={s.holdForRelease ? "Held vouchers notify parents when they are released" : undefined}>
                                        <Switch label="Notify parents" checked={s.sendNotification && !s.holdForRelease} onChange={(v) => !s.holdForRelease && set({ sendNotification: v })} />
                                    </span>
                                </SettingRow>
                                <SettingRow title="Stamp as REVISED" hint="Shows this voucher replaces an earlier one">
                                    <Switch label="Stamp as REVISED" checked={s.markRevised} onChange={(v) => set({ markRevised: v })} />
                                </SettingRow>
                            </Block>

                            <div className="flex flex-wrap justify-between gap-2">
                                <Button variant="ghost" onClick={() => setStep(1)}>
                                    <ChevronLeft className="h-4 w-4" aria-hidden /> Change student
                                </Button>
                                <Button variant="cta" onClick={toReview} disabled={groups.length === 0} title={groups.length === 0 ? "No fees to bill in these dates" : undefined}>
                                    Review {groups.length} voucher{groups.length === 1 ? "" : "s"} <ArrowRight className="h-4 w-4" aria-hidden />
                                </Button>
                            </div>
                        </>
                    )}

                    {/* Step 3: one card per fee date */}
                    {step === 3 && student && (
                        <>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <Button variant="ghost" onClick={() => setStep(2)}>
                                    <ChevronLeft className="h-4 w-4" aria-hidden /> Back to settings
                                </Button>
                                <Button
                                    variant="cta"
                                    disabled={groups.every((g) => genState(g).generated)}
                                    title={groups.every((g) => genState(g).generated) ? "Every fee date already has a voucher" : undefined}
                                    onClick={() => groups.filter((g) => !genState(g).generated).forEach((g) => generate(g.date))}
                                >
                                    <Printer className="h-4 w-4" aria-hidden /> Issue all {groups.length - issuedCount > 0 ? groups.length - issuedCount : ""}
                                </Button>
                            </div>
                            {groups.length === 0 ? (
                                <Panel className="px-6 py-12 text-center">
                                    <p className="text-[14px] font-semibold text-ink">No fees in these dates</p>
                                    <Button className="mt-3" onClick={() => setStep(2)}>
                                        Change the fee dates
                                    </Button>
                                </Panel>
                            ) : (
                                <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                                    {groups.map((g) => {
                                        const st = genState(g);
                                        const rp = reprint[g.date] ?? { apply: false, amount: "100" };
                                        const lines = linesOf(g.fees);
                                        const total = lines.reduce((a, l) => a + l.amount, 0);
                                        return (
                                            <Panel key={g.date} className={cx("flex flex-col overflow-hidden", st.generated && !st.partial && "border-ok")}>
                                                <div className="flex items-start justify-between gap-3 px-5 pt-5">
                                                    <div>
                                                        <p className="text-[17px] font-semibold text-ink">{monthOfDate(g.date)}</p>
                                                        <p className="text-[12px] tabular-nums text-ink-3">Fee date {fmtDate(g.date)}</p>
                                                    </div>
                                                    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[12px]", st.partial ? "text-brand" : st.generated ? "font-semibold text-ok" : "text-ink-3")}>
                                                        <span className={cx("h-2 w-2 rounded-full", st.partial ? "bg-brand" : st.generated ? "bg-ok" : "bg-line-strong")} aria-hidden />
                                                        {st.partial ? "Partially paid" : st.generated ? `VCH-${st.id}` : "Not issued"}
                                                    </span>
                                                </div>
                                                <p className="px-5 pt-3 text-[26px] font-bold leading-8 tracking-[-0.02em] tabular-nums text-ink">Rs {fmtMoney(total)}</p>
                                                <ul className="mx-5 mt-3 border-t border-line">
                                                    {lines.map((l) => (
                                                        <li key={l.label} className="flex justify-between gap-3 border-b border-line py-1.5 text-[13px] last:border-0">
                                                            <span className="truncate text-ink-2">{l.label.split(" · ")[0]}</span>
                                                            <span className="tabular-nums text-ink">{fmtMoney(l.amount)}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                                {st.generated && !st.partial && (
                                                    <div className="mx-5 mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-2">
                                                        <label className="flex items-center gap-2">
                                                            <Checkbox checked={rp.apply} onChange={(v) => setReprint((x) => ({ ...x, [g.date]: { ...rp, apply: v } }))} label="Add a reprint fee when reissuing" />
                                                            Reprint fee on reissue
                                                        </label>
                                                        {rp.apply && (
                                                            <label className="flex items-center gap-1.5">
                                                                Rs
                                                                <input aria-label="Reprint fee in rupees" type="number" className={cx(inputBox, "h-7 w-20 px-2 tabular-nums")} value={rp.amount} onChange={(e) => setReprint((x) => ({ ...x, [g.date]: { ...rp, amount: e.target.value } }))} />
                                                            </label>
                                                        )}
                                                    </div>
                                                )}
                                                <div className="min-h-4 flex-1" aria-hidden />
                                                <div className="flex flex-wrap gap-2 border-t border-line bg-sunken px-5 py-3">
                                                    <Button size="sm" onClick={() => setPreview({ date: g.date, rows: g.fees })}>
                                                        <FileSearch className="h-3.5 w-3.5" aria-hidden /> Preview
                                                    </Button>
                                                    {st.generated && (
                                                        <Button size="sm" onClick={() => setPdf({ date: g.date, id: st.id!, rows: g.fees })}>
                                                            <FileText className="h-3.5 w-3.5" aria-hidden /> PDF
                                                        </Button>
                                                    )}
                                                    <Button size="sm" variant={st.generated ? "secondary" : "primary"} className="ml-auto" disabled={st.partial} title={st.partial ? "Can't reissue: this voucher has part payments" : undefined} onClick={() => generate(g.date)}>
                                                        <Printer className="h-3.5 w-3.5" aria-hidden /> {st.generated ? "Reissue" : "Issue"}
                                                    </Button>
                                                </div>
                                            </Panel>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* The student, and what this run will bill */}
                <aside className="space-y-3 xl:sticky xl:top-0">
                    {student && (
                        <Panel className="p-5">
                            <div className="flex items-start gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-tint text-[14px] font-semibold text-brand">{initialsOf(student.name)}</span>
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-[17px] font-semibold text-ink">{student.name}</p>
                                    <p className="truncate text-[13px] text-ink-2">
                                        {classById(student.class_id)?.description} · {student.section} · {campusById(student.campus_id)?.name}
                                    </p>
                                </div>
                                {step !== 1 && (
                                    <Button size="sm" variant="ghost" onClick={() => setStep(1)}>
                                        Change
                                    </Button>
                                )}
                            </div>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                <Tag>CC {student.cc}</Tag>
                                <Tag>GR {student.gr}</Tag>
                                <Tag>{student.guardian}</Tag>
                            </div>
                        </Panel>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <StatCard tone="peach" label="Vouchers" value={groups.length} sub={issuedCount ? `${issuedCount} issued` : "One per fee date"} />
                        <StatCard tone="blue" label="To bill" value={`Rs ${fmtMoney(toBill)}`} sub="Current fees" />
                        <StatCard label="Arrears" value={`Rs ${fmtMoney(arrears)}`} valueTone={arrears > 0 ? "bad" : undefined} sub={arrears > 0 ? (s.waiveSurcharge ? "Surcharge waived" : "Incl. surcharge") : "Nothing owed"} />
                        <StatCard label="Due" value={fmtDate(s.dueDate).replace(/ \d{4}$/, "")} sub={s.applyLateFee ? `Then Rs ${fmtMoney(parseFloat(s.lateFee || "0"))} late fee` : "No late fee"} />
                    </div>
                    {step === 3 && (
                        <Panel className="divide-y divide-line">
                            {[
                                { icon: Building2, text: bank ? `${bank.bank_name}, ${bank.account_number}` : "No bank picked" },
                                { icon: s.holdForRelease ? Lock : Bell, text: s.holdForRelease ? "Held until released" : s.sendNotification ? "Parents notified on issue" : "Parents not notified" },
                                ...(s.markRevised ? [{ icon: FileText, text: "Stamped REVISED" }] : []),
                            ].map((r) => (
                                <p key={r.text} className="flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-ink-2">
                                    <r.icon className="h-4 w-4 shrink-0 text-ink-3" aria-hidden /> {r.text}
                                </p>
                            ))}
                        </Panel>
                    )}
                </aside>
            </div>

            {preview && student && (
                <Modal title="Voucher preview" subtitle="Not yet issued · review before generating" icon={FileSearch} onClose={() => setPreview(null)} width={620}>
                    <p className="mb-3 flex flex-wrap gap-x-4 tabular-nums text-[12px] text-ink-3">
                        <span>GR {student.gr}</span>
                        <span>Fee date: {fmtDate(preview.date)}</span>
                        <span>Year: {CURRENT_YEAR}</span>
                    </p>
                    {(() => {
                        const arr = arrearsBefore(preview.date);
                        const cur = linesOf(preview.rows);
                        const total = arr.reduce((a, x) => a + x.outstanding, 0) + cur.reduce((a, l) => a + l.amount, 0);
                        return (
                            <div className="space-y-4">
                                <div>
                                    <p className="mb-1.5 text-[13px] font-semibold text-ink">Arrears</p>
                                    {arr.length === 0 ? (
                                        <p className="text-[13px] text-ink-3">No arrears.</p>
                                    ) : (
                                        <table className="w-full text-[13px]">
                                            <tbody>
                                                {arr.map(({ voucher, outstanding }) => (
                                                    <tr key={voucher.id} className="border-b border-line">
                                                        <td className="py-1.5 text-ink">
                                                            {voucher.months.join(", ")} <span className="tabular-nums text-[12px] text-ink-3">VCH-{voucher.id}</span>
                                                        </td>
                                                        <td className="py-1.5 text-ink-3">
                                                            {voucher.status === "UNPAID" ? "Unpaid, not yet due" : !s.waiveSurcharge ? "Incl. Rs 1,000 surcharge" : "Surcharge waived"}
                                                        </td>
                                                        <td className="py-1.5 text-right tabular-nums text-ink">{fmtMoney(outstanding)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                                <div>
                                    <p className="mb-1.5 text-[13px] font-semibold text-ink">Current fees</p>
                                    <table className="w-full text-[13px]">
                                        <tbody>
                                            {cur.map((l) => (
                                                <tr key={l.label} className="border-b border-line">
                                                    <td className="py-1.5 text-ink">{l.label}</td>
                                                    <td className="py-1.5 text-right tabular-nums text-ink">{fmtMoney(l.amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="flex items-center justify-between rounded-lg bg-sunken px-3 py-2.5">
                                    <span className="text-[13px] font-medium text-ink">Estimated total</span>
                                    <span className="tabular-nums text-[16px] font-semibold tabular-nums text-ink">Rs {fmtMoney(total)}</span>
                                </div>
                            </div>
                        );
                    })()}
                </Modal>
            )}

            {pdf && student && (
                <Modal title={`VCH-${pdf.id}`} subtitle={`${student.name} · fee date ${fmtDate(pdf.date)}`} icon={FileText} onClose={() => setPdf(null)} width={560}>
                    <VoucherDoc
                        id={pdf.id}
                        student={student}
                        feeDate={pdf.date}
                        issueDate={s.issueDate}
                        dueDate={s.dueDate}
                        validity={s.validityDate}
                        bankId={s.bankId ?? 1}
                        lines={[
                            ...linesOf(pdf.rows),
                            ...(reprint[pdf.date]?.apply ? [{ label: "Reprint fee", amount: parseFloat(reprint[pdf.date].amount || "0") }] : []),
                        ]}
                        arrears={arrearsBefore(pdf.date).map((a) => ({ label: a.voucher.months.join(", "), amount: a.outstanding }))}
                        lateFee={s.applyLateFee ? parseFloat(s.lateFee || "0") : 0}
                        revised={s.markRevised}
                        held={s.holdForRelease}
                    />
                    {!s.markRevised && <p className="mt-3 text-[12px] text-ink-3">Turn on Stamp as REVISED in step 2 and reissue to see the stamp.</p>}
                </Modal>
            )}
        </div>
    );
}
