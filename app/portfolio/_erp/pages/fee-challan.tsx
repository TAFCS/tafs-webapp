"use client";

// Mirror of app/(dashboard)/fee-challan/page.tsx (Single Voucher Issuance) and
// the shared VoucherSettingsPanel: pick a student, set the voucher once, then
// review one row per fee date and generate. Everything runs on fixtures.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
    AlertCircle,
    ArrowRight,
    Bell,
    BellRing,
    Check,
    ChevronLeft,
    Download,
    FileSearch,
    FileText,
    Layers,
    Lock,
    Pencil,
    Printer,
    RefreshCw,
} from "lucide-react";
import {
    AmountInput,
    Avatar,
    Button,
    Checkbox,
    EmptyState,
    Field,
    FieldLabel,
    Panel,
    Segmented,
    Select,
    Status,
    StatusPill,
    cx,
    inputBox,
    inputCls,
} from "@/components/ui/primitives";
import {
    BANKS,
    CURRENT_YEAR,
    STUDENTS,
    TODAY,
    VOUCHERS,
    campusById,
    feeRowsFor,
    feeTypeById,
    fmtMoney,
    type FeeRow,
    type Student,
} from "../fixtures";
import { VoucherDoc } from "../voucher-doc";
import { Modal, PageHeader, StudentSearch, useToast } from "../ui";

type Settings = {
    bankId: number | null;
    issueDate: string;
    dueDate: string;
    validityDate: string;
    applyLateFee: boolean;
    lateFee: number;
    waiveSurcharge: boolean;
    sendNotification: boolean;
    holdForRelease: boolean;
    markRevised: boolean;
};
type Group = { date: string; fees: FeeRow[] };
type Line = { label: string; amount: number; waived?: boolean };

const SURCHARGE = 1000;
const NOT_IN_DEMO = "Not part of this demo";
let nextVoucher = 20601;

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-01" as "1 Dec 2026", read as written so no time zone can move it. */
const fmtDay = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return y && m && d ? `${d} ${MON[m - 1]} ${y}` : "Not set";
};
const monthTag = (iso: string) => `${MON[Number(iso.slice(5, 7)) - 1].toUpperCase()} ${iso.slice(2, 4)}`;
const pkr = (n: number) => `PKR ${fmtMoney(n)}`;

/** PAY IMMEDIATELY dates: issue date + 4 days, moved to Monday if that is a Sunday. */
function payImmediateDate(issue: string) {
    const [y, m, d] = issue.split("-").map(Number);
    if (!y || !m || !d) return "";
    const at = new Date(Date.UTC(y, m - 1, d + 4));
    if (at.getUTCDay() === 0) at.setUTCDate(at.getUTCDate() + 1);
    return at.toISOString().slice(0, 10);
}

/** Has this student left their last two vouchers unpaid? */
function owesLastTwo(cc: number, before: string) {
    const last = VOUCHERS.filter((v) => v.cc === cc && v.fee_date < before && v.status !== "VOID")
        .sort((a, b) => b.fee_date.localeCompare(a.fee_date))
        .slice(0, 2);
    return last.length === 2 && last.every((v) => ["UNPAID", "OVERDUE", "EXPIRED"].includes(v.status));
}

const linesOf = (rows: FeeRow[]): Line[] =>
    rows.map((r) => ({
        label: feeTypeById(r.feeId).description,
        amount: r.scholarship ? Math.round(r.amount * (1 - r.scholarship / 100)) : r.amount,
        waived: r.status === "WAIVED",
    }));
const sum = (lines: Line[]) => lines.reduce((a, l) => a + (l.waived ? 0 : l.amount), 0);

/** Everything still owed on earlier vouchers, one line per head, then its surcharge. */
function arrearsFor(cc: number, date: string, waive: boolean): Line[] {
    return VOUCHERS.filter((v) => v.cc === cc && v.fee_date < date && ["UNPAID", "PARTIALLY_PAID", "OVERDUE", "EXPIRED"].includes(v.status))
        .sort((a, b) => a.fee_date.localeCompare(b.fee_date))
        .flatMap((v) => [
            ...v.heads
                .filter((h) => h.net > h.deposited)
                .map((h) => ({ label: `${h.deposited > 0 ? "BALANCE — " : ""}${h.fee} (${monthTag(h.feeDate)})`, amount: h.net - h.deposited })),
            ...(waive || v.status === "UNPAID" ? [] : [{ label: `Late payment surcharge (${monthTag(v.fee_date)})`, amount: SURCHARGE }]),
        ]);
}

/** A step's number, name and one line, with its own buttons on the right. */
function StepHead({ n, title, note, done, children }: { n: number; title: string; note: string; done?: boolean; children?: ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
                <span
                    aria-hidden
                    className={cx(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold tabular-nums",
                        done ? "bg-ok-tint text-ok" : "bg-brand-ink text-white",
                    )}
                >
                    {done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : n}
                </span>
                <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-x-3 text-[15px] font-semibold leading-6 text-ink">
                        <span>
                            <span className="sr-only">Step {n}: </span>
                            {title}
                        </span>
                        {done && <span className="text-[12px] font-medium text-ok">Completed</span>}
                    </h2>
                    <p className="text-[12px] text-ink-3">{note}</p>
                </div>
            </div>
            {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
    );
}

/** One setting of a finished step, to read back. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-[12px] text-ink-3">{label}</dt>
            <dd className="break-words text-[13px] tabular-nums text-ink">{children}</dd>
        </div>
    );
}

/** One voucher setting: its title over a two-way choice, with a note under it. */
function Setting({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <div className="min-w-0 space-y-2">
            <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
            {children}
            {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
        </div>
    );
}

function Choice({ label, on, onPick, words, disabled }: { label: string; on: boolean; onPick: (on: boolean) => void; words: [string, string]; disabled?: boolean }) {
    return (
        <Segmented
            label={label}
            value={on ? "on" : "off"}
            disabled={disabled}
            onChange={(v) => onPick(v === "on")}
            options={[
                { value: "off", label: words[0] },
                { value: "on", label: words[1] },
            ]}
        />
    );
}

function PreviewLine({ label, amount, tone }: { label: ReactNode; amount: ReactNode; tone?: "ok" }) {
    return (
        <div className="flex items-baseline justify-between gap-4 py-1.5 text-[13px]">
            <span className={cx("min-w-0", tone === "ok" ? "text-ok" : "text-ink-2")}>{label}</span>
            <span className={cx("shrink-0 font-medium tabular-nums", tone === "ok" ? "text-ok" : "text-ink")}>{amount}</span>
        </div>
    );
}

/** What already covers a fee date: nothing, a voucher, a part payment, a write-off. */
function GenBadge({ fees }: { fees: FeeRow[] }) {
    if (fees.every((f) => f.status === "WAIVED")) return <Status tone="ok">Waived</Status>;
    if (!fees.some((f) => f.voucherId)) return null;
    return (
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            {fees.some((f) => f.status === "PAID") ? (
                <Status tone="ok">Already paid</Status>
            ) : fees.some((f) => f.status === "PARTIALLY_PAID") ? (
                <Status tone="warn">Partially paid</Status>
            ) : (
                <Status tone="info">Already generated</Status>
            )}
            {fees.some((f) => f.heldUnreleased) && (
                <Status tone="warn" title="Held: not yet released to parents (invisible and silent until an admin releases it)">
                    Unreleased
                </Status>
            )}
        </span>
    );
}

/** The message a family is about to get, checked against a real student before it goes. */
function NoticeCheck({ student, groups, total, dueDate, onBack, onSend }: { student: Student; groups: Group[]; total: number; dueDate: string; onBack: () => void; onSend: () => void }) {
    const [title, setTitle] = useState("New fee voucher");
    const [body, setBody] = useState(`${student.name}'s fee voucher of ${pkr(total)} is ready. Please pay by ${fmtDay(dueDate)}.`);
    return (
        <Modal
            title="Check the message to families"
            subtitle={groups.length === 1 ? `Fee date ${fmtDay(groups[0].date)}` : `${groups.length} vouchers, one message each`}
            icon={BellRing}
            onClose={onBack}
            footer={
                <>
                    <Button onClick={onBack}>Back</Button>
                    <Button variant="primary" onClick={onSend} disabled={!title.trim() || !body.trim()} title={!title.trim() || !body.trim() ? "Write a title and a message first" : undefined}>
                        Issue and send
                    </Button>
                </>
            }
        >
            <div className="space-y-4">
                <Field label="Title" htmlFor="fc-notice-title">
                    <input id="fc-notice-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
                </Field>
                <Field label="Message" htmlFor="fc-notice-body">
                    <textarea id="fc-notice-body" rows={3} value={body} onChange={(e) => setBody(e.target.value)} className={cx(inputBox, "w-full px-3 py-2")} />
                </Field>
            </div>
        </Modal>
    );
}

export function FeeChallanPage() {
    const toast = useToast();
    const [step, setStep] = useState<1 | 2 | 3>(2);
    const [student, setStudent] = useState<Student | null>(STUDENTS[0]);
    const [dateFrom, setDateFrom] = useState("2027-01-01");
    const [dateTo, setDateTo] = useState("2027-03-31");
    const [range, setRange] = useState({ from: "2027-01-01", to: "2027-03-31" });
    const [picked, setPicked] = useState<Settings>({
        bankId: BANKS[0].id,
        issueDate: TODAY,
        dueDate: "2027-01-20",
        validityDate: "2027-01-31",
        applyLateFee: true,
        lateFee: SURCHARGE,
        waiveSurcharge: false,
        sendNotification: true,
        holdForRelease: false,
        markRevised: false,
    });
    const set = (p: Partial<Settings>) => setPicked((x) => ({ ...x, ...p }));
    const [ownDates, setOwnDates] = useState(false);
    const [generated, setGenerated] = useState<Record<string, number>>({});
    const [reprint, setReprint] = useState<Record<string, { apply: boolean; amount: number }>>({});
    const [busy, setBusy] = useState<string[]>([]);
    const [asking, setAsking] = useState<Group[] | null>(null);
    const [preview, setPreview] = useState<Group | null>(null);
    const [pdf, setPdf] = useState<{ group: Group; id: number } | null>(null);

    const groups = useMemo<Group[]>(() => {
        if (!student) return [];
        const by = new Map<string, FeeRow[]>();
        feeRowsFor(student, CURRENT_YEAR)
            .filter((r) => (!range.from || r.feeDate >= range.from) && (!range.to || r.feeDate <= range.to))
            .forEach((r) => by.set(r.feeDate, [...(by.get(r.feeDate) ?? []), r]));
        return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, fees]) => ({ date, fees }));
    }, [student, range]);

    // Two unpaid vouchers in a row make the next one PAY IMMEDIATELY, which sets
    // both dates until the issuer asks to use their own.
    const payNow = student != null && groups.length > 0 && owesLastTwo(student.cc, groups[0].date);
    const payNowDate = payImmediateDate(picked.issueDate);
    const lockDates = payNow && !ownDates;
    const s: Settings = lockDates ? { ...picked, dueDate: payNowDate, validityDate: payNowDate } : picked;
    const bank = BANKS.find((b) => b.id === s.bankId) ?? null;

    // A short wait stands in for the server drawing the PDF.
    useEffect(() => {
        if (busy.length === 0 || !student) return;
        const t = setTimeout(() => {
            const made = Object.fromEntries(busy.map((date) => [date, nextVoucher++]));
            setGenerated((x) => ({ ...x, ...made }));
            setBusy([]);
            if (busy.length === 1) {
                const group = groups.find((g) => g.date === busy[0]);
                if (group) setPdf({ group, id: made[group.date] });
                toast(`Generated for ${fmtDay(busy[0])}`);
            } else toast(`${busy.length} vouchers generated.`);
        }, 700);
        return () => clearTimeout(t);
    }, [busy, groups, student, toast]);

    const goTo = (n: 1 | 2 | 3) => {
        setStep(n);
        if (n < 3) setGenerated({});
    };
    const pick = (x: Student) => {
        setStudent(x);
        setOwnDates(false);
        setReprint({});
        goTo(2);
    };
    /** Families hear about it unless it is held or quiet, so the message is checked first. */
    const generate = (list: Group[]) => {
        if (list.length === 0) return;
        if (s.sendNotification && !s.holdForRelease) setAsking(list);
        else setBusy(list.map((g) => g.date));
    };
    const totalOf = (g: Group) => (student ? sum(arrearsFor(student.cc, g.date, s.waiveSurcharge)) : 0) + sum(linesOf(g.fees));

    const pending = groups.filter((g) => !generated[g.date]);
    const payNowNote = payNow && (
        <div className="space-y-2 rounded-xl bg-bad-tint px-3 py-2.5 text-[12px] leading-snug text-ink">
            <p>
                <span className="font-semibold text-bad">PAY IMMEDIATELY.</span> This student hasn&apos;t paid their last two vouchers.{" "}
                {ownDates
                    ? `Using your own due and valid-till dates (default would be ${fmtDay(payNowDate)}).`
                    : `By default this voucher is due and expires on ${fmtDay(payNowDate)}: issue date + 4 days, moved to Monday if that's a Sunday.`}
            </p>
            <label className="flex w-fit cursor-pointer select-none items-center gap-2">
                <Checkbox checked={ownDates} disabled={step !== 2} onChange={setOwnDates} />
                Use my own due and valid-till dates
            </label>
        </div>
    );

    return (
        <div className="space-y-6 pb-8">
            <PageHeader
                title="Fee Challan Generator"
                subtitle="Issue and manage student fee vouchers with custom validity."
                actions={
                    <>
                        <Button onClick={() => toast("Refreshed.")}>
                            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                        </Button>
                        <Button disabled title={NOT_IN_DEMO}>
                            <Layers className="h-4 w-4" aria-hidden /> Bulk voucher generation
                        </Button>
                    </>
                }
            />

            <div className="max-w-[1200px] space-y-4">
                {/* Step 1: who. Once picked, the student frames the rest of the page. */}
                {step === 1 || !student ? (
                    <Panel>
                        <StepHead n={1} title="Select student" note="Search student profile to begin" />
                        <div className="grid gap-5 border-t border-line p-4 sm:p-5 md:grid-cols-2">
                            <div>
                                <FieldLabel htmlFor="fc-find">Find student</FieldLabel>
                                <StudentSearch id="fc-find" filled onPick={pick} />
                            </div>
                            {student && (
                                <div className="flex min-w-0 items-center gap-3 md:border-l md:border-line md:pl-5">
                                    <Avatar name={student.name} size={44} />
                                    <div className="min-w-0">
                                        <p className="truncate text-[15px] font-semibold text-ink">{student.name}</p>
                                        <p className="text-[13px] tabular-nums text-ink-2">
                                            {campusById(student.campus_id)?.name} · C.C. # {student.cc} · G.R. # {student.gr}
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </Panel>
                ) : (
                    <Panel className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                        <div className="flex min-w-0 items-center gap-4">
                            <Avatar name={student.name} size={64} />
                            <div className="min-w-0">
                                <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                                    <Check className="h-3.5 w-3.5 text-ok" strokeWidth={2.5} aria-hidden /> Select student · Completed
                                </p>
                                <h2 className="break-words text-[17px] font-semibold leading-6 text-ink">{student.name}</h2>
                            </div>
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3">
                            <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-3">
                                {[
                                    ["Campus", campusById(student.campus_id)?.name],
                                    ["C.C. #", student.cc],
                                    ["G.R. #", student.gr],
                                ].map(([label, value]) => (
                                    <div key={label} className="min-w-0">
                                        <dt className="text-[12px] text-ink-3">{label}</dt>
                                        <dd className="break-words text-[13px] font-semibold tabular-nums text-ink">{value || "—"}</dd>
                                    </div>
                                ))}
                            </dl>
                            <Button onClick={() => goTo(1)}>Change student</Button>
                        </div>
                    </Panel>
                )}

                {/* Step 2: the voucher's settings */}
                {student && (
                    <Panel>
                        <StepHead n={2} title="Define parameters" note="Configure voucher constraints and banking" done={step > 2}>
                            {step !== 2 && (
                                <Button size="sm" onClick={() => goTo(2)}>
                                    <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit parameters
                                </Button>
                            )}
                        </StepHead>

                        {step === 2 ? (
                            <>
                                <div className="space-y-5 border-t border-line p-4 sm:p-5">
                                    <fieldset>
                                        <legend className="mb-2 text-[13px] font-semibold text-ink">Fee date range</legend>
                                        <div className="flex flex-wrap items-end gap-3">
                                            <div className="w-full sm:w-44">
                                                <Field label="Start date" htmlFor="fc-from">
                                                    <input id="fc-from" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                                                </Field>
                                            </div>
                                            <div className="w-full sm:w-44">
                                                <Field label="End date" htmlFor="fc-to">
                                                    <input id="fc-to" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                                                </Field>
                                            </div>
                                            <Button
                                                onClick={() => {
                                                    if (dateFrom && dateTo && dateFrom > dateTo) toast("Start date cannot be after end date.", "bad");
                                                    else setRange({ from: dateFrom, to: dateTo });
                                                }}
                                            >
                                                Apply
                                            </Button>
                                        </div>
                                    </fieldset>

                                    <div className="grid grid-cols-1 gap-x-6 gap-y-5 border-t border-line pt-5 sm:grid-cols-2 xl:grid-cols-4">
                                        <div className="min-w-0 space-y-2 sm:col-span-2">
                                            <h3 className="text-[13px] font-semibold text-ink">Collection bank</h3>
                                            <Field label="Bank account" htmlFor="fc-bank">
                                                <Select id="fc-bank" value={s.bankId ?? ""} onChange={(v) => set({ bankId: v ? Number(v) : null })}>
                                                    <option value="">Select bank account…</option>
                                                    {BANKS.map((b) => (
                                                        <option key={b.id} value={b.id}>
                                                            {b.bank_name} — {b.account_title} ({b.account_number})
                                                        </option>
                                                    ))}
                                                </Select>
                                            </Field>
                                        </div>
                                        <div className="min-w-0 space-y-2 sm:col-span-2">
                                            <h3 className="text-[13px] font-semibold text-ink">Voucher timeline</h3>
                                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                {(
                                                    [
                                                        ["issueDate", "Issue"],
                                                        ["dueDate", "Due"],
                                                        ["validityDate", "Valid till"],
                                                    ] as const
                                                ).map(([k, label]) => {
                                                    const locked = lockDates && k !== "issueDate";
                                                    return (
                                                        <Field key={k} label={label} htmlFor={`fc-${k}`}>
                                                            <input
                                                                id={`fc-${k}`}
                                                                type="date"
                                                                value={s[k]}
                                                                disabled={locked}
                                                                title={locked ? "Set by the PAY IMMEDIATELY rule. Tick “Use my own” below to change it." : undefined}
                                                                onChange={(e) => set({ [k]: e.target.value })}
                                                                className={cx(inputCls, "tabular-nums")}
                                                            />
                                                        </Field>
                                                    );
                                                })}
                                            </div>
                                            {payNowNote}
                                        </div>

                                        <Setting title="Due-date late fee">
                                            <Choice label="Due-date late fee" on={!s.applyLateFee} onPick={(none) => set({ applyLateFee: !none })} words={["Apply", "None"]} />
                                            {s.applyLateFee && (
                                                <Field label="Amount (PKR)" htmlFor="fc-late-fee">
                                                    <AmountInput id="fc-late-fee" value={s.lateFee} onChange={(e) => set({ lateFee: Number(e.target.value) })} className={cx(inputCls, "tabular-nums")} />
                                                </Field>
                                            )}
                                        </Setting>
                                        <Setting
                                            title="Arrear late-payment surcharge"
                                            hint={s.waiveSurcharge ? "Every Rs. 1,000 late-payment surcharge on the arrears is forgiven on this voucher." : "Arrear months keep their Rs. 1,000 late-payment surcharge."}
                                        >
                                            <Choice label="Arrear late-payment surcharge" on={s.waiveSurcharge} onPick={(v) => set({ waiveSurcharge: v })} words={["Charge", "Waive"]} />
                                        </Setting>
                                        <Setting title="Parent notification">
                                            <Choice label="Parent notification" on={!s.sendNotification} disabled={s.holdForRelease} onPick={(quiet) => set({ sendNotification: !quiet })} words={["Notify now", "Don't notify"]} />
                                        </Setting>
                                        <Setting title="Hold for release" hint={s.holdForRelease ? "Created in the system but invisible to parents until an admin releases it." : "Visible to parents immediately after generation."}>
                                            <Choice label="Hold for release" on={s.holdForRelease} onPick={(v) => set({ holdForRelease: v })} words={["Release now", "Hold"]} />
                                        </Setting>

                                        <label className="col-span-full flex cursor-pointer items-start gap-2.5 border-t border-line pt-4">
                                            <Checkbox checked={s.markRevised} onChange={(v) => set({ markRevised: v })} />
                                            <span className="text-[12px] leading-snug text-ink-2">
                                                <span className="font-semibold text-ink">Mark as REVISED.</span> Prints a diagonal REVISED stamp on this voucher and every reprint, to show it replaces an earlier one.
                                            </span>
                                        </label>
                                    </div>
                                </div>
                                <div className="flex flex-wrap justify-end gap-2 rounded-b-xl border-t border-line bg-sunken px-4 py-3 sm:px-5">
                                    <Button variant="ghost" onClick={() => goTo(1)}>
                                        <ChevronLeft className="h-4 w-4" aria-hidden /> Change student
                                    </Button>
                                    <Button variant="cta" onClick={() => (bank ? goTo(3) : toast("Select bank", "bad"))}>
                                        Preview & generate <ArrowRight className="h-4 w-4" aria-hidden />
                                    </Button>
                                </div>
                            </>
                        ) : (
                            <div className="space-y-4 border-t border-line p-4 sm:p-5">
                                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-3 lg:grid-cols-6">
                                    <div className="col-span-2 min-w-0 md:col-span-3">
                                        <Fact label="Collection bank">{bank ? `${bank.bank_name}, ${bank.account_title} (${bank.account_number})` : "Not set"}</Fact>
                                    </div>
                                    <Fact label="Issue">{fmtDay(s.issueDate)}</Fact>
                                    <Fact label="Due">{fmtDay(s.dueDate)}</Fact>
                                    <Fact label="Valid till">{fmtDay(s.validityDate)}</Fact>
                                    <Fact label="Fee date range">
                                        {range.from || range.to ? `${range.from ? fmtDay(range.from) : "Any"} to ${range.to ? fmtDay(range.to) : "any"}` : "Not set"}
                                    </Fact>
                                    <Fact label="Due-date late fee">{s.applyLateFee ? pkr(s.lateFee) : "None"}</Fact>
                                    <Fact label="Arrear surcharge">{s.waiveSurcharge ? "Waive" : "Charge"}</Fact>
                                    <Fact label="Parent notification">{s.sendNotification ? "Notify now" : "Don't notify"}</Fact>
                                    <Fact label="Hold for release">{s.holdForRelease ? "Hold" : "Release now"}</Fact>
                                    <Fact label="Marked as REVISED">{s.markRevised ? "Yes" : "No"}</Fact>
                                </dl>
                                {payNowNote}
                            </div>
                        )}
                    </Panel>
                )}

                {/* Step 3: one row per voucher */}
                {step === 3 && student && (
                    <Panel>
                        <StepHead n={3} title="Review & generate" note="Final verification and voucher generation">
                            {s.holdForRelease ? (
                                <StatusPill tone="highlight" icon={Lock}>
                                    Held, pending release
                                </StatusPill>
                            ) : (
                                <Button
                                    variant={s.sendNotification ? "ink" : "secondary"}
                                    aria-pressed={s.sendNotification}
                                    onClick={() => set({ sendNotification: !s.sendNotification })}
                                    title={
                                        s.sendNotification
                                            ? "Parents will be notified in the app the moment each voucher is generated"
                                            : "No notification at generation. Due, overdue and expiry reminders are still sent on schedule."
                                    }
                                >
                                    <Bell className="h-4 w-4" aria-hidden /> {s.sendNotification ? "Notify parents: On" : "Notify parents: Off"}
                                </Button>
                            )}
                            <Button onClick={() => goTo(2)}>
                                <ChevronLeft className="h-4 w-4" aria-hidden /> Back to parameters
                            </Button>
                        </StepHead>

                        {groups.length === 0 ? (
                            <div className="border-t border-line">
                                <EmptyState icon={AlertCircle} title="No fees identified in range" />
                            </div>
                        ) : (
                            <>
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sunken px-4 py-3 sm:px-5">
                                    <p className="text-[13px] text-ink-2">
                                        <span className="font-semibold text-ink">
                                            {groups.length} voucher group{groups.length === 1 ? "" : "s"} found.
                                        </span>{" "}
                                        Each fee date becomes a separate voucher.
                                    </p>
                                    <Button
                                        variant="cta"
                                        onClick={() => generate(pending)}
                                        disabled={busy.length > 0 || pending.length === 0}
                                        title={busy.length > 0 ? "Generating the vouchers…" : pending.length === 0 ? "Every voucher here is generated" : undefined}
                                    >
                                        <Printer className="h-4 w-4" aria-hidden /> Generate all
                                    </Button>
                                </div>
                                <ul className="divide-y divide-line border-t border-line">
                                    {groups.map((g) => {
                                        const id = generated[g.date];
                                        const generating = busy.includes(g.date);
                                        const blocked = id != null && g.fees.some((f) => f.status === "PARTIALLY_PAID");
                                        const rp = reprint[g.date] ?? { apply: false, amount: 100 };
                                        return (
                                            <li key={g.date} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5 sm:px-5">
                                                <div className="min-w-0 grow basis-60">
                                                    <h3 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] font-semibold tabular-nums text-ink">
                                                        Fee date: {fmtDay(g.date)}
                                                        <span className="font-normal">
                                                            <GenBadge fees={g.fees} />
                                                        </span>
                                                    </h3>
                                                    <p className="text-[12px] text-ink-3">
                                                        {g.fees.length} fee{g.fees.length === 1 ? "" : "s"}
                                                    </p>
                                                </div>
                                                <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2">
                                                    <label className="flex cursor-pointer select-none items-center gap-2 text-[13px] text-ink-2">
                                                        <Checkbox checked={rp.apply} onChange={(apply) => setReprint((x) => ({ ...x, [g.date]: { ...rp, apply } }))} />
                                                        Add reprint fee
                                                    </label>
                                                    {rp.apply && (
                                                        <div className="flex items-center gap-2">
                                                            <label htmlFor={`fc-reprint-${g.date}`} className="text-[12px] font-medium text-ink-2">
                                                                Amount (PKR)
                                                            </label>
                                                            <AmountInput
                                                                id={`fc-reprint-${g.date}`}
                                                                value={rp.amount}
                                                                placeholder="100"
                                                                onChange={(e) => setReprint((x) => ({ ...x, [g.date]: { apply: true, amount: Number(e.target.value) } }))}
                                                                className={cx(inputBox, "h-9 w-24 px-3 text-right tabular-nums")}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                                                    <Button onClick={() => setPreview(g)}>
                                                        <FileSearch className="h-4 w-4" aria-hidden /> Preview
                                                    </Button>
                                                    <Button
                                                        variant={id != null ? "secondary" : "primary"}
                                                        onClick={() => generate([g])}
                                                        disabled={busy.length > 0 || blocked}
                                                        title={blocked ? "Cannot regenerate: this voucher has partial payments" : generating ? "Generating the voucher…" : undefined}
                                                    >
                                                        <Printer className="h-4 w-4" aria-hidden /> {generating ? "Generating…" : id != null ? "Regenerate" : "Generate"}
                                                    </Button>
                                                    {id != null && (
                                                        <>
                                                            <Button onClick={() => setPdf({ group: g, id })}>
                                                                <FileText className="h-4 w-4" aria-hidden /> View PDF
                                                            </Button>
                                                            <Button disabled title={NOT_IN_DEMO}>
                                                                <Download className="h-4 w-4" aria-hidden /> Download
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </>
                        )}
                    </Panel>
                )}
            </div>

            {asking && student && (
                <NoticeCheck
                    student={student}
                    groups={asking}
                    total={totalOf(asking[0])}
                    dueDate={s.dueDate}
                    onBack={() => setAsking(null)}
                    onSend={() => {
                        setBusy(asking.map((g) => g.date));
                        setAsking(null);
                    }}
                />
            )}

            {/* What the voucher will hold, before anything is issued */}
            {preview && student && <ContentPreview student={student} group={preview} settings={s} onClose={() => setPreview(null)} />}

            {/* The generated voucher */}
            {pdf && student && (
                <Modal
                    icon={FileText}
                    title="Voucher preview"
                    width={620}
                    onClose={() => setPdf(null)}
                    footer={
                        <Button variant="primary" disabled title={NOT_IN_DEMO}>
                            <Download className="h-4 w-4" aria-hidden /> Download
                        </Button>
                    }
                >
                    <VoucherDoc
                        id={pdf.id}
                        student={student}
                        feeDate={pdf.group.date}
                        issueDate={s.issueDate}
                        dueDate={s.dueDate}
                        validity={s.validityDate}
                        bankId={s.bankId ?? BANKS[0].id}
                        lines={[
                            ...linesOf(pdf.group.fees).filter((l) => !l.waived),
                            ...(reprint[pdf.group.date]?.apply ? [{ label: "Reprint fee", amount: reprint[pdf.group.date].amount }] : []),
                        ]}
                        arrears={arrearsFor(student.cc, pdf.group.date, s.waiveSurcharge)}
                        lateFee={s.applyLateFee ? s.lateFee : 0}
                        revised={s.markRevised}
                        held={s.holdForRelease}
                    />
                </Modal>
            )}
        </div>
    );
}

function ContentPreview({ student, group, settings: s, onClose }: { student: Student; group: Group; settings: Settings; onClose: () => void }) {
    const arrears = arrearsFor(student.cc, group.date, s.waiveSurcharge);
    const current = linesOf(group.fees);
    const bank = BANKS.find((b) => b.id === s.bankId);
    return (
        <Modal icon={FileSearch} title="Voucher preview" subtitle="Not yet issued. Review before generating." onClose={onClose}>
            <div className="border-b border-line pb-3">
                <p className="text-[14px] font-semibold text-ink">{student.name}</p>
                <p className="text-[13px] tabular-nums text-ink-2">
                    G.R. # {student.gr} · Fee date {fmtDay(group.date)} · Year {CURRENT_YEAR}
                </p>
            </div>
            {arrears.length > 0 && (
                <section className="border-b border-line py-3">
                    <h3 className="mb-1 text-[12px] font-medium text-warn">Arrears</h3>
                    {arrears.map((l) => (
                        <PreviewLine key={l.label} label={l.label} amount={pkr(l.amount)} />
                    ))}
                </section>
            )}
            <section className="border-b border-line py-3">
                <h3 className="mb-1 text-[12px] font-medium text-ink-3">Current fees</h3>
                {current.map((l) =>
                    l.waived ? (
                        <PreviewLine key={l.label} tone="ok" label={`${l.label} · Waived`} amount={<span className="line-through">{pkr(l.amount)}</span>} />
                    ) : (
                        <PreviewLine key={l.label} label={l.label} amount={pkr(l.amount)} />
                    ),
                )}
            </section>
            <div className="flex items-baseline justify-between gap-4 py-3">
                <span className="text-[13px] font-semibold text-ink">Estimated total</span>
                <span className="text-[18px] font-bold tabular-nums text-ink">{pkr(sum(arrears) + sum(current))}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-2 rounded-lg bg-sunken px-3 py-2.5 text-[13px] tabular-nums text-ink-2">
                <div>
                    <p className="font-medium text-ink">{bank?.bank_name}</p>
                    <p>{bank?.account_number}</p>
                </div>
                <div className="sm:text-right">
                    <p>Issued: {fmtDay(s.issueDate)}</p>
                    <p>Due: {fmtDay(s.dueDate)}</p>
                </div>
            </div>
        </Modal>
    );
}
