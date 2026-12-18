"use client";

// Mirror of app/(dashboard)/fee-challan/page.tsx and the shared
// VoucherSettingsPanel: pick a student, set the voucher parameters, then
// review one voucher per fee date and generate.
import { useMemo, useState, type ReactNode } from "react";
import {
    AlertCircle,
    ArrowRight,
    Bell,
    Building2,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    CreditCard,
    Download,
    FileSearch,
    FileText,
    Info,
    Layers,
    Lock,
    Printer,
    RefreshCw,
    Settings as SettingsIcon,
    UserSearch,
} from "lucide-react";
import { Button, cx, inputCls } from "../../_components/ui";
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
import { Checkbox, FieldLabel, Modal, PageHeader, Panel, Segmented, Select, StudentSearch, useToast } from "../ui";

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

function StepCard({
    n,
    title,
    hint,
    icon: Icon,
    done,
    active,
    onOpen,
    action,
    children,
}: {
    n: number;
    title: string;
    hint: string;
    icon: typeof UserSearch;
    done: boolean;
    active: boolean;
    onOpen?: () => void;
    action?: ReactNode;
    children?: ReactNode;
}) {
    return (
        <Panel className={cx("overflow-hidden", active && "border-brand-ink")}>
            <div className={cx("flex flex-wrap items-center justify-between gap-3 px-5 py-4", active ? "bg-brand-ink" : !!children && "border-b border-line")}>
                <button type="button" onClick={onOpen} disabled={!onOpen} className="flex items-center gap-3 text-left disabled:cursor-default">
                    <span className={cx("flex h-9 w-9 items-center justify-center rounded-xl", active ? "bg-highlight text-white" : done ? "bg-ok-tint text-ok" : "bg-fill text-ink-3")}>
                        {done && !active ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />}
                    </span>
                    <span>
                        <span className={cx("flex items-center gap-2 text-[16px] font-bold tracking-[-0.01em]", active ? "text-white" : "text-ink")}>
                            {n}. {title}
                            {done && !active && <span className="text-[12px] font-normal text-ok">Completed</span>}
                        </span>
                        <span className={cx("block text-[12px]", active ? "text-on-brand-2" : "text-ink-3")}>{hint}</span>
                    </span>
                </button>
                {action}
            </div>
            {children && <div className="p-4">{children}</div>}
        </Panel>
    );
}

function Section({ icon: Icon, title, children }: { icon: typeof Calendar; title: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <Icon className="h-3.5 w-3.5 text-ink-3" aria-hidden /> {title}
            </p>
            {children}
        </div>
    );
}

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

    return (
        <div className="space-y-4">
            <PageHeader
                icon={CreditCard}
                title="Fee Challan Generator"
                subtitle="Issue and manage student fee vouchers with custom validity."
                actions={
                    <>
                        <Button onClick={() => toast("Fees reloaded.", "info")} title="Refresh/Reload">
                            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                        </Button>
                        <Button disabled title="Bulk Voucher Issuance is not part of this demo">
                            <Layers className="h-4 w-4" aria-hidden /> Bulk voucher generation
                        </Button>
                    </>
                }
            />

            {/* Step 1 */}
            <StepCard
                n={1}
                title="Select student"
                hint="Search student profile to begin"
                icon={UserSearch}
                done={step > 1}
                active={step === 1}
                onOpen={step > 1 ? () => setStep(1) : undefined}
                action={step > 1 && <Button size="sm" onClick={() => setStep(1)}>Change student</Button>}
            >
                <div className="grid gap-4 md:grid-cols-2">
                    {step === 1 && (
                        <div>
                            <FieldLabel htmlFor="fc-find">Find student</FieldLabel>
                            <StudentSearch
                                id="fc-find"
                                onPick={(x) => {
                                    setStudent(x);
                                    setGenerated({});
                                    setStep(2);
                                }}
                            />
                        </div>
                    )}
                    {student && (
                        <div className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
                            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-tint text-[12px] font-semibold text-brand">
                                {student.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
                            </span>
                            <div className="min-w-0">
                                <p className="truncate text-[14px] font-semibold text-ink">{student.name}</p>
                                <p className="flex flex-wrap gap-x-3 text-[12px] text-ink-3">
                                    <span className="inline-flex items-center gap-1">
                                        <Building2 className="h-3 w-3" aria-hidden /> {campusById(student.campus_id)?.name}
                                    </span>
                                    <span className="tabular-nums">CC: {student.cc}</span>
                                    <span className="tabular-nums">GR: {student.gr}</span>
                                    <span>
                                        {classById(student.class_id)?.description} {student.section}
                                    </span>
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            </StepCard>

            {/* Step 2 */}
            {student && step >= 2 && (
                <StepCard
                    n={2}
                    title="Define parameters"
                    hint="Configure voucher constraints and banking"
                    icon={SettingsIcon}
                    done={step > 2}
                    active={step === 2}
                    onOpen={step !== 2 ? () => setStep(2) : undefined}
                    action={step > 2 && <Button size="sm" onClick={() => setStep(2)}>Edit params</Button>}
                >
                    {step === 2 ? (
                        <div className="space-y-5">
                            <Section icon={Calendar} title="Fee date range">
                                <div className="flex flex-wrap items-end gap-3">
                                    <div>
                                        <FieldLabel htmlFor="fc-from">Start date</FieldLabel>
                                        <input id="fc-from" type="date" className={cx(inputCls, "w-44 tabular-nums")} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                                    </div>
                                    <div>
                                        <FieldLabel htmlFor="fc-to">End date</FieldLabel>
                                        <input id="fc-to" type="date" className={cx(inputCls, "w-44 tabular-nums")} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                                    </div>
                                    <Button
                                        onClick={() => {
                                            setRange({ from: dateFrom, to: dateTo });
                                            toast(`Fees from ${fmtDate(dateFrom)} to ${fmtDate(dateTo)} will be billed.`, "info");
                                        }}
                                    >
                                        Apply
                                    </Button>
                                </div>
                                <p className="mt-1.5 text-[12px] text-ink-3">Picks which fees to bill. Each fee date in the range becomes its own voucher.</p>
                            </Section>

                            <div className="grid gap-5 border-t border-line pt-5 lg:grid-cols-2">
                                <Section icon={Building2} title="Collection bank">
                                    <Select value={s.bankId ?? ""} onChange={(v) => set({ bankId: v ? Number(v) : null })} aria-label="Collection bank">
                                        <option value="">Select bank account…</option>
                                        {BANKS.map((b) => (
                                            <option key={b.id} value={b.id}>
                                                {b.bank_name} — {b.account_title} ({b.account_number})
                                            </option>
                                        ))}
                                    </Select>
                                </Section>
                                <Section icon={Calendar} title="Voucher timeline">
                                    <div className="grid grid-cols-3 gap-2">
                                        {(
                                            [
                                                ["issueDate", "Issue"],
                                                ["dueDate", "Due"],
                                                ["validityDate", "Valid till"],
                                            ] as const
                                        ).map(([k, label]) => (
                                            <div key={k}>
                                                <FieldLabel htmlFor={`fc-${k}`}>{label}</FieldLabel>
                                                <input id={`fc-${k}`} type="date" className={cx(inputCls, "px-1.5 tabular-nums text-[12px]", k === "validityDate" && "text-bad")} value={s[k]} onChange={(e) => set({ [k]: e.target.value })} />
                                            </div>
                                        ))}
                                    </div>
                                </Section>
                                <Section icon={AlertCircle} title="Due-date late fee">
                                    <Segmented label="Due-date late fee" value={s.applyLateFee ? "apply" : "none"} onChange={(v) => set({ applyLateFee: v === "apply" })} options={[{ value: "apply", label: "Apply" }, { value: "none", label: "None" }]} />
                                    {s.applyLateFee && (
                                        <div className="mt-2 w-40">
                                            <FieldLabel htmlFor="fc-late">Amount (PKR)</FieldLabel>
                                            <input id="fc-late" type="number" className={cx(inputCls, "tabular-nums")} value={s.lateFee} onChange={(e) => set({ lateFee: e.target.value })} />
                                        </div>
                                    )}
                                </Section>
                                <Section icon={Info} title="Arrear late-payment surcharge">
                                    <Segmented label="Arrear late-payment surcharge" value={s.waiveSurcharge ? "waive" : "charge"} onChange={(v) => set({ waiveSurcharge: v === "waive" })} options={[{ value: "charge", label: "Charge" }, { value: "waive", label: "Waive" }]} />
                                    <p className="mt-1.5 text-[12px] text-ink-3">
                                        {s.waiveSurcharge ? "Every Rs. 1,000 late-payment surcharge on the arrears is forgiven on this voucher." : "Arrear months keep their Rs. 1,000 late-payment surcharge."}
                                    </p>
                                </Section>
                                <Section icon={Bell} title="Parent notification">
                                    <Segmented label="Parent notification" disabled={s.holdForRelease} value={s.sendNotification ? "now" : "off"} onChange={(v) => set({ sendNotification: v === "now" })} options={[{ value: "now", label: "Notify now" }, { value: "off", label: "Don't notify" }]} />
                                    {s.holdForRelease && <p className="mt-1.5 text-[12px] text-ink-3">Held vouchers notify parents when they are released.</p>}
                                </Section>
                                <Section icon={Lock} title="Hold for release">
                                    <Segmented label="Hold for release" value={s.holdForRelease ? "hold" : "release"} onChange={(v) => set({ holdForRelease: v === "hold" })} options={[{ value: "release", label: "Release now" }, { value: "hold", label: "Hold" }]} />
                                    <p className="mt-1.5 text-[12px] text-ink-3">
                                        {s.holdForRelease ? "Created in the system but invisible to parents until an admin releases it." : "Visible to parents immediately after generation."}
                                    </p>
                                </Section>
                            </div>
                            <label className="flex items-start gap-2.5 rounded-xl border border-line px-3 py-2.5 text-[13px] text-ink-2">
                                <span className="pt-0.5">
                                    <Checkbox checked={s.markRevised} onChange={(v) => set({ markRevised: v })} label="Mark as revised" />
                                </span>
                                <span>
                                    <span className="font-semibold text-ink">Mark as REVISED.</span> Prints a diagonal REVISED stamp on this voucher and every reprint, to show it replaces an earlier one.
                                </span>
                            </label>
                            <div className="flex justify-end">
                                <Button
                                    variant="cta"
                                    onClick={() => {
                                        if (!s.bankId) {
                                            toast("Select a collection bank first.", "bad");
                                            return;
                                        }
                                        setStep(3);
                                    }}
                                >
                                    Preview & generate <ArrowRight className="h-4 w-4" aria-hidden />
                                </Button>
                            </div>
                        </div>
                    ) : null}
                </StepCard>
            )}

            {/* Step 3 */}
            {student && step === 3 && (
                <StepCard
                    n={3}
                    title="Review & generate"
                    hint="Final verification and voucher generation"
                    icon={FileSearch}
                    done={false}
                    active
                    action={
                        <div className="flex flex-wrap gap-2">
                            {s.holdForRelease ? (
                                <span className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line px-2.5 text-[12px] text-warn">
                                    <Lock className="h-3.5 w-3.5" aria-hidden /> Held, pending release
                                </span>
                            ) : (
                                <Button
                                    size="sm"
                                    onClick={() => set({ sendNotification: !s.sendNotification })}
                                    title={s.sendNotification ? "Parents are notified in the app the moment each voucher is generated" : "No notification at generation. Due, overdue and expiry reminders still go out on schedule."}
                                >
                                    <Bell className="h-3.5 w-3.5" aria-hidden /> Notify parents: {s.sendNotification ? "on" : "off"}
                                </Button>
                            )}
                            <Button size="sm" onClick={() => setStep(2)}>
                                <ChevronLeft className="h-3.5 w-3.5" aria-hidden /> Back to parameters
                            </Button>
                        </div>
                    }
                >
                    {groups.length === 0 ? (
                        <p className="py-8 text-center text-[13px] text-ink-3">No fees identified in range. Widen the fee date range in step 2.</p>
                    ) : (
                        <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <p className="text-[15px] font-semibold text-ink">{groups.length} voucher groups found</p>
                                    <p className="text-[12px] text-ink-3">Each fee date becomes a separate voucher</p>
                                </div>
                                <Button
                                    variant="cta"
                                    disabled={groups.every((g) => genState(g).generated)}
                                    title={groups.every((g) => genState(g).generated) ? "Every group already has a voucher" : undefined}
                                    onClick={() => groups.filter((g) => !genState(g).generated).forEach((g) => generate(g.date))}
                                >
                                    <Printer className="h-4 w-4" aria-hidden /> Generate all
                                </Button>
                            </div>
                            {groups.map((g) => {
                                const st = genState(g);
                                const rp = reprint[g.date] ?? { apply: false, amount: "100" };
                                const total = linesOf(g.fees).reduce((a, l) => a + l.amount, 0);
                                return (
                                    <div key={g.date} className="rounded-xl border border-line">
                                        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
                                            <div className="flex items-center gap-3">
                                                <Calendar className="h-4 w-4 text-ink-3" aria-hidden />
                                                <div>
                                                    <p className="flex flex-wrap items-center gap-2 text-[14px] font-semibold text-ink">
                                                        Fee date: {fmtDate(g.date)}
                                                        <span className="inline-flex items-center gap-1.5 text-[12px] font-normal text-ink-2">
                                                            <span className={cx("h-1.5 w-1.5 rounded-full", st.partial ? "bg-brand" : st.generated ? "bg-ok" : "bg-line-strong")} aria-hidden />
                                                            {st.partial ? "Partially paid" : st.generated ? `Generated · VCH-${st.id}` : "Not generated"}
                                                        </span>
                                                    </p>
                                                    <p className="text-[12px] text-ink-3">
                                                        {g.fees.length} fees · Rs {fmtMoney(total)} · {monthOfDate(g.date)}
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                <Button size="sm" onClick={() => setPreview({ date: g.date, rows: g.fees })}>
                                                    <FileSearch className="h-3.5 w-3.5" aria-hidden /> Preview
                                                </Button>
                                                <Button size="sm" variant={st.generated ? "secondary" : "primary"} disabled={st.partial} title={st.partial ? "Cannot regenerate: this voucher has partial payments" : undefined} onClick={() => generate(g.date)}>
                                                    <Printer className="h-3.5 w-3.5" aria-hidden /> {st.generated ? "Regenerate" : "Generate"}
                                                </Button>
                                                {st.generated && (
                                                    <>
                                                        <Button size="sm" onClick={() => setPdf({ date: g.date, id: st.id!, rows: g.fees })}>
                                                            <FileText className="h-3.5 w-3.5" aria-hidden /> View PDF
                                                        </Button>
                                                        <Button size="sm" disabled title="Downloads come from the server's PDF store, which this demo does not have">
                                                            <Download className="h-3.5 w-3.5" aria-hidden /> Download
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                        {st.generated && !st.partial && (
                                            <div className="flex flex-wrap items-center gap-3 border-t border-line bg-sunken px-3 py-2 text-[13px] text-ink-2">
                                                <label className="flex items-center gap-2">
                                                    <Checkbox checked={rp.apply} onChange={(v) => setReprint((x) => ({ ...x, [g.date]: { ...rp, apply: v } }))} label="Add reprint fee" />
                                                    Add reprint fee when regenerating
                                                </label>
                                                {rp.apply && (
                                                    <span className="flex items-center gap-2">
                                                        <label htmlFor={`rp-${g.date}`} className="text-[12px]">
                                                            Amount (PKR)
                                                        </label>
                                                        <input id={`rp-${g.date}`} type="number" className={cx(inputCls, "h-7 w-24 tabular-nums")} value={rp.amount} onChange={(e) => setReprint((x) => ({ ...x, [g.date]: { ...rp, amount: e.target.value } }))} />
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </StepCard>
            )}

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
                    {!s.markRevised && <p className="mt-3 text-[12px] text-ink-3">Tick Mark as REVISED in step 2 and regenerate to see the stamp.</p>}
                </Modal>
            )}
        </div>
    );
}
