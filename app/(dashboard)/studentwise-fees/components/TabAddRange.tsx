"use client";
import { useState, useEffect } from "react";
import { useAppSelector } from "@/store/hooks";
import { Loader2, CheckCircle2, ChevronRight } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { PreviewTable, Req, freqLabel, ptd, pth } from "./bulk-shared";
import { Button, FieldLabel, Select, Status, cx, inputCls } from "@/components/ui";
import { getAcademicYears, getCurrentAcademicYear, MONTHS, MONTH_TO_NUM } from "@/lib/fee-utils";
import api from "@/lib/api";
import toast from "react-hot-toast";

const ACADEMIC_YEARS = getAcademicYears(1, 2);
const MONTH_NAMES = MONTHS;
const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];


function getCalYear(academicYear: string, month: number) {
    const start = parseInt(academicYear.split("-")[0]);
    return month >= 8 ? start : start + 1;
}

function isValidDay(year: number, month: number, day: number) {
    const d = new Date(year, month - 1, day);
    return d.getMonth() === month - 1;
}

export function TabAddRange() {
    const feeTypes = useAppSelector((s: any) => s.feeTypes.items);

    const [scope, setScope] = useState<ScopeValue>({ campusId: "", classId: "", sectionId: "" });
    const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
    const [feeTypeId, setFeeTypeId] = useState("");
    const [startMonth, setStartMonth] = useState("");
    const [endMonth, setEndMonth] = useState("");
    const [day, setDay] = useState("");
    const [amount, setAmount] = useState("");

    const [conflictData, setConflictData] = useState<any>(null);
    const [isCheckingConflicts, setIsCheckingConflicts] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const [result, setResult] = useState<any>(null);
    const [showBreakdown, setShowBreakdown] = useState(false);

    const startNum = Number(startMonth);
    const endNum = Number(endMonth);
    const dayNum = Number(day);

    // Academic index (Aug=0...July=11)
    const getAcademicIndex = (m: number) => (m >= 8 ? m - 8 : m + 4);

    let rangeError = null;
    if (startNum && endNum) {
        if (getAcademicIndex(endNum) < getAcademicIndex(startNum)) {
            rangeError = "End month must be after Start month (in Aug-July sequence)";
        }
    }

    // Local month validity preview
    const localMonths = (() => {
        if (!startNum || !endNum || !dayNum || !academicYear || rangeError) return [];
        const rows = [];
        const ACADEMIC_ORDER = [8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7];
        const startIndex = ACADEMIC_ORDER.indexOf(startNum);
        const endIndex = ACADEMIC_ORDER.indexOf(endNum);

        for (let i = startIndex; i <= endIndex; i++) {
            const m = ACADEMIC_ORDER[i];
            const calYear = getCalYear(academicYear, m);
            const valid = isValidDay(calYear, m, dayNum);
            const dateStr = valid ? `${calYear}-${String(m).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}` : null;
            rows.push({ month: m, label: MONTH_LABELS[m - 1], calYear, valid, dateStr, reason: valid ? null : `Day ${dayNum} doesn't exist in ${MONTH_LABELS[m - 1]}` });
        }
        return rows;
    })();

    const validCount = localMonths.filter(m => m.valid).length;
    const canCheckConflicts = !!scope.campusId && !!feeTypeId && validCount > 0;
    const canConfirm = canCheckConflicts && !!amount && !rangeError;

    const handleCheckConflicts = async () => {
        setIsCheckingConflicts(true);
        setConflictData(null);
        try {
            const params: any = {
                campus_id: scope.campusId,
                academic_year: academicYear,
                fee_type_id: feeTypeId,
                start_month: startNum,
                end_month: endNum,
                day: dayNum,
            };
            if (scope.classId) params.class_id = scope.classId;
            if (scope.sectionId) params.section_id = scope.sectionId;
            const { data } = await api.get("/v1/student-fees/bulk-add-range-conflicts", { params });
            setConflictData(data?.data);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Conflict check failed.");
        } finally {
            setIsCheckingConflicts(false);
        }
    };

    const handleConfirm = async () => {
        setIsConfirming(true);
        setResult(null);
        try {
            const { data } = await api.post("/v1/student-fees/bulk-add-range", {
                academic_year: academicYear,
                fee_type_id: Number(feeTypeId),
                start_month: startNum,
                end_month: endNum,
                day: dayNum,
                amount: Number(amount),
                student_ids: conflictData?.months
                    ?.filter((m: any) => m.valid && m.will_add > 0)
                    ?.flatMap(() => []) || [],
                // We need actual student IDs — fetch scope students first
            });
            const r = data?.data;
            setResult(r);
            toast.success(`${r?.total_added ?? 0} heads added across ${validCount} months.`);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Operation failed.");
        } finally {
            setIsConfirming(false);
        }
    };

    // For the actual confirm we need student IDs from scope
    const handleConfirmWithStudents = async () => {
        setIsConfirming(true);
        setResult(null);
        try {
            // Get student IDs in scope via preview with a dummy fee_date (just to list students)
            // Better: use first valid date
            const firstValid = localMonths.find(m => m.valid);
            if (!firstValid?.dateStr) { toast.error("No valid months found."); return; }

            const params: any = { campus_id: scope.campusId, academic_year: academicYear, fee_type_id: Number(feeTypeId), fee_date: firstValid.dateStr };
            if (scope.classId) params.class_id = scope.classId;
            if (scope.sectionId) params.section_id = scope.sectionId;

            // Get all students in scope (use bulk-preview to get IDs)
            const previewRes = await api.get("/v1/student-fees/bulk-preview", { params });
            const allStudentIds = previewRes.data?.data?.students?.map((s: any) => s.student_id) ?? [];

            const { data } = await api.post("/v1/student-fees/bulk-add-range", {
                academic_year: academicYear,
                fee_type_id: Number(feeTypeId),
                start_month: startNum,
                end_month: endNum,
                day: dayNum,
                amount: Number(amount),
                student_ids: allStudentIds,
            });
            const r = data?.data;
            setResult(r);
            toast.success(`${r?.total_added ?? 0} heads added across ${validCount} months.`);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Operation failed.");
        } finally {
            setIsConfirming(false);
        }
    };

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setConflictData(null); }} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <FieldLabel htmlFor="bar-year">Academic year <Req /></FieldLabel>
                    <Select id="bar-year" value={academicYear} onChange={setAcademicYear}>
                        {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bar-fee">Fee head <Req /></FieldLabel>
                    <Select id="bar-fee" value={feeTypeId} onChange={setFeeTypeId}>
                        <option value="">Select fee head…</option>
                        {feeTypes.map((ft: any) => <option key={ft.id} value={ft.id}>{ft.description}{freqLabel(ft.freq) ? ` · ${freqLabel(ft.freq)}` : ""}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bar-start">Start month <Req /></FieldLabel>
                    <Select id="bar-start" value={startMonth} onChange={(v) => { setStartMonth(v); setConflictData(null); }}>
                        <option value="">Select…</option>
                        {MONTH_NAMES.map((m) => (
                            <option key={m} value={MONTH_TO_NUM[m]}>{m}</option>
                        ))}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bar-end">End month <Req /></FieldLabel>
                    <Select id="bar-end" value={endMonth} onChange={(v) => { setEndMonth(v); setConflictData(null); }}>
                        <option value="">Select…</option>
                        {MONTH_NAMES.map((m) => (
                            <option key={m} value={MONTH_TO_NUM[m]}>{m}</option>
                        ))}
                    </Select>
                    {rangeError && <p className="mt-1 text-[12px] text-bad" role="alert">{rangeError}</p>}
                </div>

                <div>
                    <FieldLabel htmlFor="bar-day">Day of the month <Req /></FieldLabel>
                    <input id="bar-day" type="number" min={1} max={31} value={day} onChange={e => { setDay(e.target.value); setConflictData(null); }} placeholder="1–31" className={cx(inputCls, "tabular-nums")} />
                </div>

                <div>
                    <FieldLabel htmlFor="bar-amount">Amount (Rs) <Req /></FieldLabel>
                    <input id="bar-amount" type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" className={cx(inputCls, "tabular-nums")} />
                </div>
            </div>

            {/* Local month validity preview */}
            {localMonths.length > 0 && (
                <div className="space-y-2">
                    <p className="text-[13px] font-semibold text-ink">Months</p>
                    <PreviewTable scroll={false}>
                        <thead>
                            <tr>
                                <th className={pth}>Month</th>
                                <th className={pth}>Fee date</th>
                                <th className={pth}>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {localMonths.map(m => {
                                const conflict = conflictData?.months?.find((c: any) => c.month === m.month && c.valid);
                                return (
                                    <tr key={m.month} className={!m.valid ? "text-ink-3" : undefined}>
                                        <td className={cx(ptd, "font-medium")}>{m.label} {m.calYear}</td>
                                        <td className={cx(ptd, "tabular-nums text-ink-2")}>{m.dateStr ?? "—"}</td>
                                        <td className={ptd}>
                                            {!m.valid
                                                ? <Status tone="muted">Skipped: {m.reason}</Status>
                                                : conflict
                                                    ? <span className="text-ink-2">Adds <b className="font-semibold tabular-nums text-ink">{conflict.will_add}</b>, skips <b className="font-semibold tabular-nums text-ink">{conflict.existing}</b> that exist</span>
                                                    : <Status tone="ok">Valid</Status>
                                            }
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </PreviewTable>
                </div>
            )}

            <div className="flex flex-wrap gap-2">
                <Button
                    className="flex-1"
                    onClick={handleCheckConflicts}
                    disabled={isCheckingConflicts || !canCheckConflicts || !!rangeError}
                    title={!canCheckConflicts ? "Pick a campus, fee head and a valid month range first" : undefined}
                >
                    {isCheckingConflicts ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check conflicts"}
                </Button>
                <Button
                    variant="primary"
                    className="flex-[2]"
                    onClick={handleConfirmWithStudents}
                    disabled={isConfirming || !canConfirm || !!rangeError}
                    title={!canConfirm ? "Fill every required field first" : undefined}
                >
                    {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <><CheckCircle2 className="h-4 w-4" /> Add heads across {validCount} months</>}
                </Button>
            </div>

            {result && (
                <div className="space-y-2">
                    <button
                        type="button"
                        onClick={() => setShowBreakdown(p => !p)}
                        aria-expanded={showBreakdown}
                        className="flex w-full items-center justify-between rounded-xl bg-ok-tint px-4 py-3 text-left text-[13px] text-ink"
                    >
                        <span className="inline-flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden />
                            {result.total_added} heads added. {result.total_skipped} skipped.
                        </span>
                        <ChevronRight className={cx("h-4 w-4 text-ink-3 transition-transform duration-100", showBreakdown && "rotate-90")} aria-hidden />
                    </button>
                    {showBreakdown && (
                        <PreviewTable scroll={false}>
                            <thead>
                                <tr>
                                    <th className={pth}>Month</th>
                                    <th className={pth}>Added</th>
                                    <th className={pth}>Skipped</th>
                                </tr>
                            </thead>
                            <tbody>
                                {result.summary?.map((s: any) => (
                                    <tr key={s.month}>
                                        <td className={cx(ptd, "font-medium")}>{MONTH_LABELS[(s.month ?? 1) - 1]}</td>
                                        <td className={cx(ptd, "tabular-nums")}>{s.added ?? "—"}</td>
                                        <td className={cx(ptd, "text-ink-3")}>{s.skipped ?? (s.skipped_reason ? `Skipped (${s.skipped_reason})` : "—")}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </PreviewTable>
                    )}
                </div>
            )}
        </div>
    );
}
