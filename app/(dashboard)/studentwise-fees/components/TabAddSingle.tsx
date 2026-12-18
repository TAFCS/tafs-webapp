"use client";
import { useState, useCallback } from "react";
import { useAppSelector } from "@/store/hooks";
import { Loader2, CheckCircle2 } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { PreviewTable, Req, freqLabel, ptd, pth } from "./bulk-shared";
import { getAcademicYears, getCurrentAcademicYear, MONTHS, MONTH_TO_NUM } from "@/lib/fee-utils";
import { Banner, Button, Checkbox, FieldLabel, Select, Status, cx, inputCls } from "@/components/ui";
import api from "@/lib/api";
import toast from "react-hot-toast";

const ACADEMIC_YEARS = getAcademicYears(1, 2);
const MONTH_NAMES = MONTHS;

export function TabAddSingle() {
    const feeTypes = useAppSelector((s: any) => s.feeTypes.items);

    const [scope, setScope] = useState<ScopeValue>({ campusId: "", classId: "", sectionId: "" });
    const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
    const [feeTypeId, setFeeTypeId] = useState("");
    const [month, setMonth] = useState("");
    const [feeDate, setFeeDate] = useState("");
    const [amount, setAmount] = useState("");

    const [isPreviewing, setIsPreviewing] = useState(false);
    const [previewData, setPreviewData] = useState<any>(null);
    const [checkedIds, setCheckedIds] = useState<number[]>([]);

    const [isConfirming, setIsConfirming] = useState(false);
    const [result, setResult] = useState<any>(null);

    // Auto-fetch amount from class schedule when fee type + class are selected
    const handleFeeTypeChange = useCallback(async (ftId: string) => {
        setFeeTypeId(ftId);
        setAmount("");
        if (!ftId || !scope.classId || !scope.campusId) return;
        try {
            const { data } = await api.get("/v1/class-fee-schedule/by-class", {
                params: {
                    class_id: scope.classId,
                    campus_id: scope.campusId,
                    academic_year: academicYear,
                },
            });
            const rows: any[] = Array.isArray(data?.data) ? data.data : [];
            const match = rows.find((r: any) => r.fee_id === Number(ftId));
            if (match) setAmount(match.amount);
        } catch { /* leave blank if not found */ }
    }, [scope.classId, scope.campusId, academicYear]);

    const handlePreview = async () => {
        if (!scope.campusId || !feeTypeId || !feeDate || !academicYear) {
            toast.error("Fill all required fields before previewing.");
            return;
        }
        setIsPreviewing(true);
        setPreviewData(null);
        setResult(null);
        try {
            const params: any = { campus_id: scope.campusId, academic_year: academicYear, fee_type_id: feeTypeId, fee_date: feeDate };
            if (scope.classId) params.class_id = scope.classId;
            if (scope.sectionId) params.section_id = scope.sectionId;
            const { data } = await api.get("/v1/student-fees/bulk-preview", { params });
            setPreviewData(data?.data);
            setCheckedIds(data?.data?.students?.filter((s: any) => s.status === "will_add").map((s: any) => s.student_id) ?? []);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Preview failed.");
        } finally {
            setIsPreviewing(false);
        }
    };

    const handleConfirm = async () => {
        if (!checkedIds.length) return;
        setIsConfirming(true);
        try {
            const { data } = await api.post("/v1/student-fees/bulk-add", {
                academic_year: academicYear,
                fee_type_id: Number(feeTypeId),
                month: MONTH_TO_NUM[month] || 1,
                fee_date: feeDate,
                amount: Number(amount),
                student_ids: checkedIds,
            });
            const r = data?.data;
            setResult(r);
            toast.success(`${r?.added ?? 0} heads added. ${r?.skipped ?? 0} skipped.`);
            setPreviewData(null);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Operation failed.");
        } finally {
            setIsConfirming(false);
        }
    };

    const toggleCheck = (id: number) =>
        setCheckedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

    const willAddRows = previewData?.students?.filter((s: any) => s.status === "will_add") ?? [];
    const canPreview = !!scope.campusId && !!feeTypeId && !!feeDate && !!month && !!amount;

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setPreviewData(null); setFeeTypeId(""); }} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <FieldLabel htmlFor="bas-year">Academic year <Req /></FieldLabel>
                    <Select id="bas-year" value={academicYear} onChange={setAcademicYear}>
                        {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bas-fee">Fee head <Req /></FieldLabel>
                    <Select id="bas-fee" value={feeTypeId} onChange={(v) => handleFeeTypeChange(v)}>
                        <option value="">Select fee head…</option>
                        {feeTypes.map((ft: any) => (
                            <option key={ft.id} value={ft.id}>{ft.description}{freqLabel(ft.freq) ? ` · ${freqLabel(ft.freq)}` : ""}</option>
                        ))}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bas-month">Month billed <Req /></FieldLabel>
                    <Select id="bas-month" value={month} onChange={setMonth}>
                        <option value="">Select month…</option>
                        {MONTH_NAMES.map(m => <option key={m} value={m}>{m}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bas-date">Fee date <Req /></FieldLabel>
                    <input id="bas-date" type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} className={cx(inputCls, "tabular-nums")} />
                </div>

                <div className="sm:col-span-2">
                    <FieldLabel htmlFor="bas-amount">Amount (Rs) <Req /></FieldLabel>
                    <input id="bas-amount" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={cx(inputCls, "tabular-nums sm:max-w-[240px]")} />
                </div>
            </div>

            <Button
                className="w-full"
                onClick={handlePreview}
                disabled={isPreviewing || !canPreview}
                title={!canPreview ? "Fill campus, fee head, month, fee date and amount first" : undefined}
            >
                {isPreviewing ? <><Loader2 className="h-4 w-4 animate-spin" /> Finding students…</> : "Preview students"}
            </Button>

            {previewData && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-2">
                        <p>
                            <span className="font-semibold tabular-nums text-ink">{previewData.will_add}</span> will get this head
                            {previewData.already_exists > 0 && <> · <span className="tabular-nums">{previewData.already_exists}</span> already have it</>}
                        </p>
                        <p className="tabular-nums text-ink-3">{checkedIds.length} selected</p>
                    </div>

                    <PreviewTable wide>
                        <thead>
                            <tr>
                                <th className={cx(pth, "w-10")}>
                                    <Checkbox
                                        label="Select every student who will get this head"
                                        checked={willAddRows.length > 0 && checkedIds.length === willAddRows.length}
                                        onChange={(on) => setCheckedIds(on ? willAddRows.map((s: any) => s.student_id) : [])}
                                    />
                                </th>
                                <th className={pth}>Student</th>
                                <th className={pth}>GR</th>
                                <th className={pth}>Class</th>
                                <th className={pth}>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {previewData.students.map((s: any) => (
                                <tr key={s.student_id} className={s.status === "already_exists" ? "text-ink-3" : "hover:bg-sunken"}>
                                    <td className={ptd}>
                                        {s.status === "will_add" && (
                                            <Checkbox label={`Select ${s.full_name}`} checked={checkedIds.includes(s.student_id)} onChange={() => toggleCheck(s.student_id)} />
                                        )}
                                    </td>
                                    <td className={cx(ptd, "font-medium")}>{s.full_name}</td>
                                    <td className={cx(ptd, "tabular-nums text-ink-2")}>{s.gr_number}</td>
                                    <td className={cx(ptd, "text-ink-2")}>{s.class} {s.section}</td>
                                    <td className={ptd}>
                                        {s.status === "will_add" ? <Status tone="ok">Will add</Status> : <Status tone="muted">Has it</Status>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </PreviewTable>

                    <Button variant="primary" className="w-full" onClick={handleConfirm} disabled={isConfirming || checkedIds.length === 0} title={checkedIds.length === 0 ? "Tick at least one student" : undefined}>
                        {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        Add {checkedIds.length} heads
                    </Button>
                </div>
            )}

            {result && (
                <Banner tone="ok" icon={CheckCircle2}>
                    {result.added} heads added. {result.skipped} skipped (already existed).
                </Banner>
            )}
        </div>
    );
}
