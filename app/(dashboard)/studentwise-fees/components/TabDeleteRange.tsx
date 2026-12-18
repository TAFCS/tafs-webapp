"use client";
import { useState } from "react";
import { useAppSelector } from "@/store/hooks";
import { ChevronRight, Loader2, Trash2 } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { Optional, PreviewTable, Req, ptd, pth } from "./bulk-shared";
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

export function TabDeleteRange() {
    const feeTypes = useAppSelector((s: any) => s.feeTypes.items);

    const [scope, setScope] = useState<ScopeValue>({ campusId: "", classId: "", sectionId: "" });
    const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
    const [startMonth, setStartMonth] = useState("");
    const [endMonth, setEndMonth] = useState("");
    const [day, setDay] = useState("");
    const [feeTypeId, setFeeTypeId] = useState("");

    const [rangePreview, setRangePreview] = useState<any>(null);
    const [isChecking, setIsChecking] = useState(false);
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
            rangeError = "End month must be after Start month (academic order)";
        }
    }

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
            rows.push({ month: m, label: MONTH_LABELS[m - 1], calYear, valid, dateStr: valid ? `${calYear}-${String(m).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}` : null });
        }
        return rows;
    })();

    const validCount = localMonths.filter(m => m.valid).length;

    const handleCheckMatches = async () => {
        if (!scope.campusId || !startNum || !endNum || !dayNum || !!rangeError) return;
        setIsChecking(true);
        setRangePreview(null);
        try {
            const params: any = { campus_id: scope.campusId, academic_year: academicYear, start_month: startNum, end_month: endNum, day: dayNum };
            if (scope.classId) params.class_id = scope.classId;
            if (scope.sectionId) params.section_id = scope.sectionId;
            if (feeTypeId) params.fee_type_id = feeTypeId;
            const { data } = await api.get("/v1/student-fees/bulk-delete-range-preview", { params });
            setRangePreview(data?.data);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Check failed.");
        } finally {
            setIsChecking(false);
        }
    };

    const handleConfirm = async () => {
        const ids = rangePreview?.all_deletable_fee_ids ?? [];
        if (!ids.length) return;
        if (!confirm(`Delete ${ids.length} fee head(s) across ${validCount} months? This cannot be undone.`)) return;
        setIsConfirming(true);
        try {
            const { data } = await api.delete("/v1/student-fees/bulk-delete", { data: { student_fee_ids: ids } });
            const r = data?.data;
            setResult(r);
            toast.success(`${r?.deleted ?? 0} heads deleted. ${r?.blocked ?? 0} blocked.`);
            setRangePreview(null);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Delete failed.");
        } finally {
            setIsConfirming(false);
        }
    };

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setRangePreview(null); }} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <FieldLabel htmlFor="bdr-year">Academic year <Req /></FieldLabel>
                    <Select id="bdr-year" value={academicYear} onChange={setAcademicYear}>
                        {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bdr-fee">Fee head <Optional /></FieldLabel>
                    <Select id="bdr-fee" value={feeTypeId} onChange={setFeeTypeId}>
                        <option value="">Every fee head</option>
                        {feeTypes.map((ft: any) => <option key={ft.id} value={ft.id}>{ft.description}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bdr-start">Start month <Req /></FieldLabel>
                    <Select id="bdr-start" value={startMonth} onChange={(v) => { setStartMonth(v); setRangePreview(null); }}>
                        <option value="">Select…</option>
                        {MONTH_NAMES.map((m) => (
                            <option key={m} value={MONTH_TO_NUM[m]}>{m}</option>
                        ))}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bdr-end">End month <Req /></FieldLabel>
                    <Select id="bdr-end" value={endMonth} onChange={(v) => { setEndMonth(v); setRangePreview(null); }}>
                        <option value="">Select…</option>
                        {MONTH_NAMES.map((m) => (
                            <option key={m} value={MONTH_TO_NUM[m]}>{m}</option>
                        ))}
                    </Select>
                    {rangeError && <p className="mt-1 text-[12px] text-bad" role="alert">{rangeError}</p>}
                </div>

                <div className="sm:col-span-2">
                    <FieldLabel htmlFor="bdr-day">Day of the month <Req /></FieldLabel>
                    <input id="bdr-day" type="number" min={1} max={31} value={day} onChange={e => { setDay(e.target.value); setRangePreview(null); }} placeholder="1–31" className={cx(inputCls, "tabular-nums sm:max-w-[160px]")} />
                </div>
            </div>

            {/* Local month validity table */}
            {localMonths.length > 0 && (
                <div className="space-y-2">
                    <p className="text-[13px] font-semibold text-ink">Months</p>
                    <PreviewTable scroll={false}>
                        <thead>
                            <tr>
                                <th className={pth}>Month</th>
                                <th className={pth}>Fee date</th>
                                <th className={pth}>Matches</th>
                            </tr>
                        </thead>
                        <tbody>
                            {localMonths.map(m => {
                                const rp = rangePreview?.months?.find((r: any) => r.month === m.month);
                                return (
                                    <tr key={m.month} className={!m.valid ? "text-ink-3" : undefined}>
                                        <td className={cx(ptd, "font-medium")}>{m.label} {m.calYear}</td>
                                        <td className={cx(ptd, "tabular-nums text-ink-2")}>{m.dateStr ?? "—"}</td>
                                        <td className={ptd}>
                                            {!m.valid
                                                ? <Status tone="muted">Skipped</Status>
                                                : rp
                                                    ? <span className="text-ink-2">
                                                        <b className="font-semibold tabular-nums text-ink">{rp.can_delete}</b> deletable
                                                        {rp.blocked > 0 && <>, <b className="font-semibold tabular-nums text-ink">{rp.blocked}</b> on a voucher</>}
                                                    </span>
                                                    : <span className="text-ink-3">Check matches to see</span>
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
                    onClick={handleCheckMatches}
                    disabled={isChecking || !scope.campusId || !startNum || !endNum || !dayNum || !!rangeError}
                    title={!scope.campusId || !startNum || !endNum || !dayNum ? "Pick a campus, a month range and a day first" : undefined}
                >
                    {isChecking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check matches"}
                </Button>
                <Button
                    variant="danger"
                    className="flex-[2]"
                    onClick={handleConfirm}
                    disabled={isConfirming || !rangePreview || (rangePreview?.total_can_delete ?? 0) === 0}
                    title={!rangePreview ? "Check matches first" : (rangePreview?.total_can_delete ?? 0) === 0 ? "Nothing in this range can be deleted" : undefined}
                >
                    {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    {rangePreview ? `Delete ${rangePreview.total_can_delete} heads across ${validCount} months` : `Delete across ${validCount} months`}
                </Button>
            </div>

            {result && (
                <button
                    type="button"
                    onClick={() => setShowBreakdown(p => !p)}
                    aria-expanded={showBreakdown}
                    className="flex w-full items-center justify-between rounded-xl bg-brand-tint px-4 py-3 text-left text-[13px] text-ink"
                >
                    <span className="inline-flex items-center gap-2">
                        <Trash2 className="h-4 w-4 text-brand" aria-hidden />
                        {result.deleted} deleted. {result.blocked} kept on a voucher.
                    </span>
                    <ChevronRight className={cx("h-4 w-4 text-ink-3 transition-transform duration-100", showBreakdown && "rotate-90")} aria-hidden />
                </button>
            )}
        </div>
    );
}
