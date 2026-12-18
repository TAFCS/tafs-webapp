"use client";

import { useState, useEffect, useMemo } from "react";
import {
    ChevronRight, ChevronLeft, Loader2,
    CreditCard, Check, GitMerge, CalendarDays,
} from "lucide-react";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { Button, EmptyState, FieldLabel, Modal, Select, Tag, cx, inputCls, num, th, td } from "@/components/ui";

/** The kit's header cell, right-aligned for money (th carries text-left, so it is swapped, not layered). */
const thNum = `${th.replace("text-left", "text-right")} tabular-nums`;

const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

function getAcademicYearOptions(): string[] {
    const y = new Date().getFullYear();
    const opts: string[] = [];
    for (let i = y - 2; i <= y + 3; i++) opts.push(`${i}-${i + 1}`);
    return opts;
}

function parseAcademicYear(ay: string): [number, number] {
    const parts = ay.split("-");
    let y1 = parseInt(parts[0]?.trim() || "0");
    let y2 = parseInt(parts[1]?.trim() || "0");
    if (y1 < 100) y1 += 2000;
    if (y2 < 100) y2 += 2000;
    if (isNaN(y2) || y2 === 0) y2 = y1 + 1;
    return [y1, y2];
}

interface SelectedMonth { year: number; month: number; }

const fmt = (n: number) => n.toLocaleString();

/** The per-part figure, shown beside step 3's list. */
function PerPart({ label, count, per, rem }: { label: string; count: number; per: number; rem: number }) {
    return (
        <div className="shrink-0 rounded-xl bg-sunken px-4 py-3 text-right">
            <p className="text-[12px] text-ink-3">{label}</p>
            <p className="text-[20px] font-bold tabular-nums tracking-[-0.01em] text-ink">Rs {count > 0 ? fmt(per) : "—"}</p>
            {rem > 0 && <p className="text-[12px] tabular-nums text-ink-3">+{rem} on the last</p>}
        </div>
    );
}

type Mode = "merge" | "standalone";

interface InstallmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    studentId: number;
    studentName: string;
    existingFees: any[];
    academicYear: string;
}

export default function InstallmentModal({
    isOpen, onClose, onSuccess, studentId, studentName, existingFees, academicYear,
}: InstallmentModalProps) {
    const [step, setStep] = useState(1);
    const [isLoading, setIsLoading] = useState(false);

    // Step 1
    const [feeTypes, setFeeTypes] = useState<any[]>([]);
    const [selectedFeeTypeId, setSelectedFeeTypeId] = useState<number | "">(4);
    const [totalAmount, setTotalAmount] = useState<number>(0);
    const [selectedYear, setSelectedYear] = useState(academicYear);

    // Step 2
    const [mode, setMode] = useState<Mode | null>(null);

    // Step 3 — merge
    const [selectedHeadIds, setSelectedHeadIds] = useState<Set<number>>(new Set());

    // Step 3 — standalone
    const [selectedMonths, setSelectedMonths] = useState<SelectedMonth[]>([]);

    useEffect(() => {
        if (isOpen) {
            setStep(1);
            setMode(null);
            setSelectedHeadIds(new Set());
            setSelectedMonths([]);
            setTotalAmount(0);
            setSelectedYear(academicYear);
            fetchFeeTypes();
        }
    }, [isOpen]);

    const fetchFeeTypes = async () => {
        try {
            const { data } = await api.get("/v1/fee-types");
            setFeeTypes(data?.data || []);
        } catch {
            // silent
        }
    };

    const mergeableHeads = useMemo(
        // Only NOT_ISSUED heads that aren't already part of another plan can be merged
        // into — the backend snapshots voucher_heads.net_amount at issuance, so merging
        // into an issued/paid head would silently desync the voucher from the balance.
        () => existingFees.filter(ef => ef.dbId && ef.status === 'NOT_ISSUED' && !ef.installment_id),
        [existingFees],
    );

    const calendarYears = useMemo(() => {
        const [y1, y2] = parseAcademicYear(selectedYear);
        return [y1, y2];
    }, [selectedYear]);

    const isMonthSelected = (year: number, month: number) =>
        selectedMonths.some(s => s.year === year && s.month === month);

    const toggleMonth = (year: number, month: number) => {
        setSelectedMonths(prev => {
            const exists = prev.some(s => s.year === year && s.month === month);
            if (exists) return prev.filter(s => !(s.year === year && s.month === month));
            return [...prev, { year, month }].sort((a, b) =>
                a.year !== b.year ? a.year - b.year : a.month - b.month,
            );
        });
    };

    const mergeCount = selectedHeadIds.size;
    const standaloneCount = selectedMonths.length;

    const perMerge = mergeCount > 0 ? Math.floor(totalAmount / mergeCount) : 0;
    const mergeRem = mergeCount > 0 ? totalAmount - perMerge * mergeCount : 0;

    const perStandalone = standaloneCount > 0 ? Math.floor(totalAmount / standaloneCount) : 0;
    const standaloneRem = standaloneCount > 0 ? totalAmount - perStandalone * standaloneCount : 0;

    const selectedMergeHeads = mergeableHeads.filter(h => selectedHeadIds.has(h.dbId));

    const handleConfirm = async () => {
        setIsLoading(true);
        try {
            let schedule: any[] = [];
            let merge_targets: any[] = [];

            if (mode === "merge") {
                schedule = selectedMergeHeads.map((h, i) => ({
                    target_month: h.target_month,
                    fee_date: h.fee_date || `${calendarYears[0]}-${String(h.target_month).padStart(2, "0")}-01`,
                    amount: i === selectedMergeHeads.length - 1 ? perMerge + mergeRem : perMerge,
                }));
                merge_targets = selectedMergeHeads.map((h, i) => ({
                    index: i,
                    existing_head_id: h.dbId,
                }));
            } else {
                schedule = selectedMonths.map((m, i) => ({
                    target_month: m.month,
                    fee_date: `${m.year}-${String(m.month).padStart(2, "0")}-01`,
                    amount: i === selectedMonths.length - 1 ? perStandalone + standaloneRem : perStandalone,
                }));
            }

            await api.post("/v1/installments", {
                student_id: studentId,
                fee_type_id: Number(selectedFeeTypeId),
                academic_year: selectedYear,
                total_amount: totalAmount,
                installment_count: schedule.length,
                schedule,
                merge_targets: merge_targets.length > 0 ? merge_targets : undefined,
            });

            toast.success("Installment plan processed successfully!");
            onSuccess();
            onClose();
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to process installments");
        } finally {
            setIsLoading(false);
        }
    };

    if (!isOpen) return null;

    const canProceed =
        (step === 1 && !!selectedFeeTypeId && totalAmount > 0) ||
        (step === 2 && mode !== null) ||
        (step === 3 && (mode === "merge" ? mergeCount > 0 : standaloneCount > 0)) ||
        step === 4;

    const stepLabels = ["Details", "Mode", "Configure", "Review"];
    const blockedWhy =
        step === 1 ? "Pick a fee head and enter the total" : step === 2 ? "Pick how to split it" : step === 3 ? (mode === "merge" ? "Tick at least one head" : "Pick at least one month") : undefined;

    return (
        <Modal
            closeOnBackdrop={false}
            title="Installment plan"
            subtitle={`${studentName} · CC ${studentId}`}
            icon={CreditCard}
            onClose={onClose}
            width={880}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    {step > 1 && (
                        <Button onClick={() => setStep(s => s - 1)}>
                            <ChevronLeft className="h-4 w-4" /> Previous
                        </Button>
                    )}
                    <Button
                        variant="primary"
                        disabled={!canProceed || isLoading}
                        title={!canProceed ? blockedWhy : undefined}
                        onClick={() => step === 4 ? handleConfirm() : setStep(s => s + 1)}
                    >
                        {isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                        ) : step === 4 ? (
                            "Process installments"
                        ) : (
                            <>Continue <ChevronRight className="h-4 w-4" /></>
                        )}
                    </Button>
                </>
            }
        >
            {/* Steps */}
            <ol className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
                {stepLabels.map((label, i) => {
                    const s = i + 1;
                    return (
                        <li key={s} className="flex items-center gap-2" aria-current={step === s ? "step" : undefined}>
                            <span
                                className={cx(
                                    "flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums",
                                    step === s ? "bg-highlight-ink text-white" : step > s ? "bg-brand-ink text-white" : "bg-fill text-ink-3",
                                )}
                            >
                                {step > s ? <Check className="h-3.5 w-3.5" aria-hidden /> : s}
                            </span>
                            <span className={cx("text-[13px]", step === s ? "font-semibold text-ink" : "text-ink-3")}>{label}</span>
                            {s < 4 && <span className="h-px w-6 bg-line" aria-hidden />}
                        </li>
                    );
                })}
            </ol>

            {/* ── Step 1: Fee type + total + academic year ── */}
            {step === 1 && (
                <div className="max-w-md space-y-4">
                    <div>
                        <FieldLabel htmlFor="inst-fee">Fee head</FieldLabel>
                        <Select id="inst-fee" value={selectedFeeTypeId} onChange={v => setSelectedFeeTypeId(Number(v))}>
                            <option value="" disabled>Select a fee head…</option>
                            {feeTypes.map(ft => (
                                <option key={ft.id} value={ft.id}>{ft.description}</option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <FieldLabel htmlFor="inst-total">Total amount (Rs)</FieldLabel>
                        <input
                            id="inst-total"
                            type="number"
                            value={totalAmount || ""}
                            onChange={e => setTotalAmount(Number(e.target.value))}
                            className={cx(inputCls, "tabular-nums")}
                            placeholder="0"
                        />
                    </div>
                    <div>
                        <FieldLabel htmlFor="inst-year">Academic year</FieldLabel>
                        <Select id="inst-year" value={selectedYear} onChange={setSelectedYear}>
                            {getAcademicYearOptions().map(y => (
                                <option key={y} value={y}>{y}</option>
                            ))}
                        </Select>
                    </div>
                </div>
            )}

            {/* ── Step 2: Mode selection ── */}
            {step === 2 && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="How to split it">
                    {([
                        {
                            key: "merge" as Mode,
                            icon: GitMerge,
                            title: "Merge into existing heads",
                            desc: "Split the total across heads already on the schedule.",
                        },
                        {
                            key: "standalone" as Mode,
                            icon: CalendarDays,
                            title: "Standalone heads",
                            desc: "Create a new head in each month you pick, equal parts.",
                        },
                    ] as const).map(opt => {
                        const Icon = opt.icon;
                        const active = mode === opt.key;
                        return (
                            <button
                                key={opt.key}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                onClick={() => setMode(opt.key)}
                                className={cx(
                                    "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors duration-100",
                                    active ? "border-transparent bg-brand-tint ring-2 ring-inset ring-brand-ink" : "border-line hover:border-line-strong",
                                )}
                            >
                                <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", active ? "bg-brand-ink text-white" : "bg-fill text-ink-2")}>
                                    <Icon className="h-[18px] w-[18px]" aria-hidden />
                                </span>
                                <span>
                                    <span className="block text-[15px] font-semibold text-ink">{opt.title}</span>
                                    <span className="mt-0.5 block text-[13px] text-ink-2">{opt.desc}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            )}

            {/* ── Step 3: Merge — head selection ── */}
            {step === 3 && mode === "merge" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <h3 className="text-[15px] font-semibold text-ink">Heads to merge into</h3>
                            <p className="text-[13px] text-ink-2">The total is split equally across the heads you tick.</p>
                        </div>
                        <PerPart label="Per head" count={mergeCount} per={perMerge} rem={mergeRem} />
                    </div>

                    {mergeableHeads.length === 0 ? (
                        <EmptyState title="No pending heads to merge into">Go back and pick standalone heads.</EmptyState>
                    ) : (
                        <div className="overflow-x-auto rounded-xl border border-line">
                            <table className="w-full min-w-[520px] border-collapse">
                                <thead>
                                    <tr>
                                        <th className={cx(th, "w-10")}>
                                            <input
                                                type="checkbox"
                                                aria-label="Select every head"
                                                checked={mergeCount === mergeableHeads.length && mergeableHeads.length > 0}
                                                onChange={e => {
                                                    if (e.target.checked) setSelectedHeadIds(new Set(mergeableHeads.map(h => h.dbId)));
                                                    else setSelectedHeadIds(new Set());
                                                }}
                                                className="h-4 w-4 cursor-pointer accent-[var(--color-brand)]"
                                            />
                                        </th>
                                        <th className={th}>Fee head</th>
                                        <th className={th}>Period</th>
                                        <th className={thNum}>Current (Rs)</th>
                                        <th className={thNum}>Share (Rs)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {mergeableHeads.map(h => {
                                        const checked = selectedHeadIds.has(h.dbId);
                                        return (
                                            <tr
                                                key={h.dbId}
                                                onClick={() => setSelectedHeadIds(prev => {
                                                    const next = new Set(prev);
                                                    if (next.has(h.dbId)) next.delete(h.dbId);
                                                    else next.add(h.dbId);
                                                    return next;
                                                })}
                                                className={cx("cursor-pointer", checked ? "bg-brand-tint" : "hover:bg-sunken")}
                                            >
                                                <td className={td}>
                                                    <input type="checkbox" checked={checked} readOnly tabIndex={-1} aria-hidden className="pointer-events-none h-4 w-4 accent-[var(--color-brand)]" />
                                                </td>
                                                <td className={td}>
                                                    <p className="font-medium">{h.feeDescription}</p>
                                                    {h.description_prefix && <p className="text-[12px] text-ink-3">{h.description_prefix}</p>}
                                                </td>
                                                <td className={td}><span className="text-ink-2">{h.month || h.fee_date || "—"}</span></td>
                                                <td className={cx(td, num)}>
                                                    <span className="text-ink-2">{parseInt(h.amount).toLocaleString()}</span>
                                                </td>
                                                <td className={cx(td, num)}>
                                                    {checked ? <span className="font-semibold">{fmt(perMerge)}</span> : <span className="text-ink-3">—</span>}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}

            {/* ── Step 3: Standalone — month calendar ── */}
            {step === 3 && mode === "standalone" && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                            <h3 className="text-[15px] font-semibold text-ink">Months</h3>
                            <p className="text-[13px] text-ink-2">Click a month to add or remove it. The total is split equally.</p>
                        </div>
                        <PerPart label="Per month" count={standaloneCount} per={perStandalone} rem={standaloneRem} />
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {calendarYears.map(year => (
                            <div key={year} className="rounded-xl border border-line p-3">
                                <p className="mb-2 text-[13px] font-semibold tabular-nums text-ink">{year}</p>
                                <div className="grid grid-cols-4 gap-1.5">
                                    {MONTH_NAMES.map((name, i) => {
                                        const month = i + 1;
                                        const selected = isMonthSelected(year, month);
                                        return (
                                            <button
                                                key={month}
                                                type="button"
                                                aria-pressed={selected}
                                                onClick={() => toggleMonth(year, month)}
                                                className={cx(
                                                    "h-8 rounded-full text-[13px] font-semibold transition-colors duration-100",
                                                    selected ? "bg-brand-ink text-white hover:bg-brand-ink-2" : "bg-fill text-ink hover:bg-fill-2",
                                                )}
                                            >
                                                {name.slice(0, 3)}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>

                    {selectedMonths.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="mr-1 text-[13px] text-ink-2">
                                {selectedMonths.length} month{selectedMonths.length !== 1 ? "s" : ""}:
                            </span>
                            {selectedMonths.map(m => (
                                <Tag key={`${m.year}-${m.month}`} tone="brand">
                                    {MONTH_NAMES[m.month - 1].slice(0, 3)} {m.year}
                                </Tag>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── Step 4: Review ── */}
            {step === 4 && (
                <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {[
                            { label: "Total", value: `Rs ${fmt(totalAmount)}` },
                            { label: "Fee head", value: feeTypes.find(f => f.id === selectedFeeTypeId)?.description || "N/A" },
                            { label: "Mode", value: mode === "merge" ? "Merge into existing" : "Standalone heads" },
                        ].map(c => (
                            <div key={c.label} className="rounded-xl bg-sunken px-4 py-3">
                                <p className="text-[12px] text-ink-3">{c.label}</p>
                                <p className="truncate text-[15px] font-semibold tabular-nums text-ink">{c.value}</p>
                            </div>
                        ))}
                    </div>

                    <div>
                        <p className="mb-2 text-[13px] text-ink-2">
                            {mode === "merge"
                                ? `${mergeCount} head${mergeCount !== 1 ? "s" : ""} selected`
                                : `${standaloneCount} month${standaloneCount !== 1 ? "s" : ""} selected`}
                        </p>
                        <ul className="divide-y divide-line rounded-xl border border-line">
                            {mode === "merge"
                                ? selectedMergeHeads.map((h, i) => {
                                    const amt = i === selectedMergeHeads.length - 1 ? perMerge + mergeRem : perMerge;
                                    return (
                                        <li key={h.dbId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                                            <span className="min-w-0">
                                                <span className="block truncate text-[13px] font-medium text-ink">{h.feeDescription}</span>
                                                <span className="block text-[12px] text-ink-3">{h.month || h.fee_date}</span>
                                            </span>
                                            <span className="text-[13px] font-semibold tabular-nums text-ink">Rs {fmt(amt)}</span>
                                        </li>
                                    );
                                })
                                : selectedMonths.map((m, i) => {
                                    const amt = i === selectedMonths.length - 1 ? perStandalone + standaloneRem : perStandalone;
                                    return (
                                        <li key={`${m.year}-${m.month}`} className="flex items-center justify-between gap-3 px-4 py-2.5">
                                            <span className="min-w-0">
                                                <span className="block text-[13px] font-medium text-ink">{MONTH_NAMES[m.month - 1]} {m.year}</span>
                                                <span className="block text-[12px] tabular-nums text-ink-3">{m.year}-{String(m.month).padStart(2, "0")}-01</span>
                                            </span>
                                            <span className="text-[13px] font-semibold tabular-nums text-ink">Rs {fmt(amt)}</span>
                                        </li>
                                    );
                                })
                            }
                        </ul>
                    </div>
                </div>
            )}
        </Modal>
    );
}
