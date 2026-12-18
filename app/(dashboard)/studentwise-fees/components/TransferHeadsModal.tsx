"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Loader2, Repeat } from "lucide-react";
import { getAcademicYears } from "@/lib/fee-utils";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { Button, Checkbox, FieldLabel, Modal, Select, Tag, cx } from "@/components/ui";

const ACADEMIC_YEARS = getAcademicYears(1, 2);

const MONTHS = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface TransferCandidate {
    dbId: number;
    feeDescription: string;
    target_month: number;
    amount: string;
    status?: string;
}

interface PreviewRow {
    id: number;
    fee_type: string | null;
    target_month: number;
    amount: string | number | null;
    status: string | null;
    from_academic_year: string;
    label_before: string;
    label_after: string;
    label_on_voucher: string | null;
    voucher_ids: number[];
    collision_with_fee_id: number | null;
    flags: {
        on_voucher: boolean;
        on_paid_voucher: boolean;
        frozen_receipt: boolean;
        collision: boolean;
        label_unchanged: boolean;
        voucher_label_differs: boolean;
    };
}

interface PreviewResult {
    rows: PreviewRow[];
    total: number;
    changes: number;
    unchanged: number;
    on_paid_voucher: number;
    frozen_receipts: number;
    collisions: number;
}

const errMessage = (err: unknown, fallback: string): string =>
    (err as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** Risk badges, worst first — each one names a consequence the admin is accepting. */
const BADGES: { key: keyof PreviewRow["flags"]; text: string; tone: "bad" | "warn" | "neutral"; title: string }[] = [
    {
        key: "collision",
        text: "Collision",
        tone: "bad",
        title: "A head of the same fee type already sits on this month of the destination year.",
    },
    {
        key: "frozen_receipt",
        text: "Frozen receipt",
        tone: "warn",
        title: "The paid receipt PDF is already generated and pinned. It will NOT re-render, so that receipt keeps the old month label permanently.",
    },
    {
        key: "on_paid_voucher",
        text: "Paid voucher",
        tone: "warn",
        title: "This head is attached to a PAID voucher. The voucher stays in its own academic year while the head moves out of it.",
    },
    {
        key: "label_unchanged",
        text: "No change",
        tone: "neutral",
        title: "The month label is identical before and after — transferring this head achieves nothing.",
    },
];

/** The kit's Tag has no warning tone; this is the same shape on warn-tint. */
function RiskTag({ tone, title, children }: { tone: "bad" | "warn" | "neutral"; title: string; children: string }) {
    if (tone === "warn") {
        return (
            <span title={title} className="inline-flex h-5 items-center whitespace-nowrap rounded-md bg-warn-tint px-1.5 text-[11px] font-medium text-warn">
                {children}
            </span>
        );
    }
    return (
        <Tag tone={tone} title={title}>
            {children}
        </Tag>
    );
}

export function TransferHeadsModal({
    open,
    onClose,
    onTransferred,
    candidates,
    studentName,
    grNumber,
    currentAcademicYear,
    currentClassTermStartMonth,
}: {
    open: boolean;
    onClose: () => void;
    onTransferred: () => void;
    candidates: TransferCandidate[];
    studentName?: string | null;
    grNumber?: string | null;
    currentAcademicYear: string;
    /** 4 = Apr-Mar, 8 = Aug-Jul. Defaults the destination to the student's own term. */
    currentClassTermStartMonth?: number | null;
}) {
    const [selectedIds, setSelectedIds] = useState<number[]>([]);
    const [targetYear, setTargetYear] = useState(currentAcademicYear);
    const [targetTerm, setTargetTerm] = useState<number>(currentClassTermStartMonth ?? 8);
    const [preview, setPreview] = useState<PreviewResult | null>(null);
    const [isPreviewing, setIsPreviewing] = useState(false);
    const [isTransferring, setIsTransferring] = useState(false);
    const [acknowledged, setAcknowledged] = useState(false);

    // Any change to the inputs invalidates the preview the acknowledgement refers to.
    const invalidate = useCallback(() => {
        setPreview(null);
        setAcknowledged(false);
    }, []);

    useEffect(() => {
        if (!open) {
            setSelectedIds([]);
            setPreview(null);
            setAcknowledged(false);
        }
    }, [open]);

    useEffect(() => {
        setTargetTerm(currentClassTermStartMonth ?? 8);
    }, [currentClassTermStartMonth]);

    const toggle = (id: number) => {
        invalidate();
        setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const handlePreview = async () => {
        if (!selectedIds.length) {
            toast.error("Select at least one fee head.");
            return;
        }
        setIsPreviewing(true);
        setPreview(null);
        setAcknowledged(false);
        try {
            const { data } = await api.get("/v1/student-fees/transfer-preview", {
                params: {
                    student_fee_ids: selectedIds.join(","),
                    target_academic_year: targetYear,
                    target_term_start_month: targetTerm,
                },
            });
            setPreview(data?.data);
        } catch (err: unknown) {
            toast.error(errMessage(err, "Preview failed."));
        } finally {
            setIsPreviewing(false);
        }
    };

    const handleTransfer = async () => {
        if (!preview || !acknowledged) return;
        setIsTransferring(true);
        try {
            const { data } = await api.patch("/v1/student-fees/transfer", {
                student_fee_ids: preview.rows.map(r => r.id),
                target_academic_year: targetYear,
                target_term_start_month: targetTerm,
                acknowledgement: true,
            });
            toast.success(`${data?.data?.transferred ?? 0} fee head(s) transferred to ${targetYear}.`);
            onTransferred();
            onClose();
        } catch (err: unknown) {
            toast.error(errMessage(err, "Transfer failed."));
        } finally {
            setIsTransferring(false);
        }
    };

    const riskCount = useMemo(() => {
        if (!preview) return 0;
        return preview.rows.filter(r =>
            r.flags.collision || r.flags.frozen_receipt || r.flags.on_paid_voucher).length;
    }, [preview]);

    if (!open) return null;

    const transferBlock = !preview ? "Preview the changes first" : !acknowledged ? "Tick the acknowledgement first" : undefined;

    return (
        <Modal
            closeOnBackdrop={false}
            title="Transfer fee heads to another year"
            subtitle={`${studentName ?? "Student"}${grNumber ? ` · GR ${grNumber}` : ""} · from ${currentAcademicYear}`}
            icon={Repeat}
            onClose={onClose}
            width={760}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="danger" onClick={handleTransfer} disabled={!preview || !acknowledged || isTransferring} title={transferBlock}>
                        {isTransferring && <Loader2 className="h-4 w-4 animate-spin" />}
                        Transfer {preview ? `${preview.rows.length} head${preview.rows.length === 1 ? "" : "s"}` : "heads"}
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                {/* Why this exists */}
                <p
                    className="text-[13px] text-ink-2"
                    title="Older heads of a student who changed term systems show the wrong calendar year. The transfer rewrites the head's academic year and its term together; the two can never be set apart, because a year without a term is what causes the wrong label in the first place."
                >
                    For a student who moved between term systems (Aug–Jul and Apr–Mar). Each head&apos;s year and term move together.
                </p>

                {/* Destination */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                        <FieldLabel htmlFor="th-year">
                            Target academic year <span className="text-bad" aria-hidden>*</span>
                        </FieldLabel>
                        <Select id="th-year" value={targetYear} onChange={(v) => { setTargetYear(v); invalidate(); }}>
                            {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                        </Select>
                    </div>
                    <div>
                        <FieldLabel htmlFor="th-term">
                            Target term <span className="text-bad" aria-hidden>*</span>
                        </FieldLabel>
                        <Select id="th-term" value={targetTerm} onChange={(v) => { setTargetTerm(Number(v)); invalidate(); }}>
                            <option value={8}>Aug – Jul</option>
                            <option value={4}>Apr – Mar</option>
                        </Select>
                        <p className="mt-1 text-[12px] text-ink-3">Starts on the student&apos;s class term.</p>
                    </div>
                </div>

                {/* Head selection */}
                <div>
                    <p className="mb-1.5 text-[12px] font-medium text-ink-2">
                        Heads to transfer <span className="tabular-nums text-ink-3">· {selectedIds.length} selected</span>
                    </p>
                    <div className="max-h-52 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                        {candidates.length === 0 && (
                            <p className="p-4 text-[13px] text-ink-3">No saved fee heads in this year.</p>
                        )}
                        {candidates.map(c => (
                            <label key={c.dbId} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-[13px] hover:bg-sunken">
                                <Checkbox label={`Transfer ${c.feeDescription}, ${MONTHS[c.target_month]}`} checked={selectedIds.includes(c.dbId)} onChange={() => toggle(c.dbId)} />
                                <span className="w-10 shrink-0 text-ink-3">{MONTHS[c.target_month]}</span>
                                {/* On a phone the status sits under the head; from sm up it has its own column. */}
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate font-medium text-ink">{c.feeDescription}</span>
                                    {c.status && <span className="block text-[12px] text-ink-3 sm:hidden">{c.status.replace(/_/g, " ").toLowerCase()}</span>}
                                </span>
                                <span className="shrink-0 tabular-nums text-ink-2">Rs {c.amount}</span>
                                {c.status && (
                                    <span className="hidden w-24 text-right text-[12px] text-ink-3 sm:inline">{c.status.replace(/_/g, " ").toLowerCase()}</span>
                                )}
                            </label>
                        ))}
                    </div>
                </div>

                <Button className="w-full" onClick={handlePreview} disabled={isPreviewing || !selectedIds.length} title={!selectedIds.length ? "Tick at least one head" : undefined}>
                    {isPreviewing && <Loader2 className="h-4 w-4 animate-spin" />}
                    Preview changes
                </Button>

                {/* Preview */}
                {preview && (
                    <div className="space-y-3">
                        <p className="text-[13px] text-ink-2">
                            <span className="font-semibold tabular-nums text-ink">{preview.changes}</span> label{preview.changes === 1 ? "" : "s"} change ·{" "}
                            <span className="tabular-nums">{preview.unchanged}</span> unchanged ·{" "}
                            <span className={cx("tabular-nums", riskCount > 0 && "font-semibold text-bad")}>{riskCount}</span> carrying risk
                        </p>
                        <div className="max-h-60 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                            {preview.rows.map(r => (
                                <div key={r.id} className="space-y-1 px-3 py-2.5">
                                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                                        <span className="text-[12px] tabular-nums text-ink-3">#{r.id}</span>
                                        <span className="min-w-0 flex-1 truncate font-medium text-ink">{r.fee_type ?? "Fee"}</span>
                                        <span className="tabular-nums text-ink-3 line-through">{r.label_before}</span>
                                        <ArrowRight className="h-3 w-3 text-ink-3" aria-hidden />
                                        <span className="font-semibold tabular-nums text-ink">{r.label_after}</span>
                                    </div>
                                    {(BADGES.some(b => r.flags[b.key]) || r.flags.voucher_label_differs) && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {BADGES.filter(b => r.flags[b.key]).map(b => (
                                                <RiskTag key={b.text} tone={b.tone} title={b.title}>
                                                    {b.text}
                                                </RiskTag>
                                            ))}
                                            {r.flags.collision && (
                                                <span className="text-[12px] text-bad">with #{r.collision_with_fee_id}</span>
                                            )}
                                            {r.flags.voucher_label_differs && (
                                                <span className="text-[12px] text-ink-3" title="The voucher renders this head through the class it was issued against, so it already differs from the schedule.">
                                                    voucher shows {r.label_on_voucher}
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        {/* Acknowledgement */}
                        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-warn-tint p-3">
                            <span className="mt-0.5">
                                <Checkbox label="I understand what this transfer changes" checked={acknowledged} onChange={setAcknowledged} />
                            </span>
                            <span className="text-[13px] text-ink">
                                These heads move to <strong className="font-semibold">{targetYear}</strong>. They leave the {preview.rows[0]?.from_academic_year} schedule while any
                                voucher they sit on stays in that year, receipt PDFs already made keep the old month label, and collection figures shift between years.
                            </span>
                        </label>
                    </div>
                )}
            </div>
        </Modal>
    );
}
