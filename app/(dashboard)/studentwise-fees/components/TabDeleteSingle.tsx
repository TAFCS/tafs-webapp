"use client";
import { useState } from "react";
import { useAppSelector } from "@/store/hooks";
import { Loader2, Trash2, AlertTriangle } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { Optional, PreviewTable, Req, ptd, pth, pthNum } from "./bulk-shared";
import { Banner, Button, Checkbox, FieldLabel, Select, Status, cx, inputCls } from "@/components/ui";
import { getAcademicYears, getCurrentAcademicYear } from "@/lib/fee-utils";
import api from "@/lib/api";
import toast from "react-hot-toast";

const ACADEMIC_YEARS = getAcademicYears(1, 2);

export function TabDeleteSingle() {
    const feeTypes = useAppSelector((s: any) => s.feeTypes.items);

    const [scope, setScope] = useState<ScopeValue>({ campusId: "", classId: "", sectionId: "" });
    const [academicYear, setAcademicYear] = useState(getCurrentAcademicYear());
    const [feeDate, setFeeDate] = useState("");
    const [feeTypeId, setFeeTypeId] = useState("");

    const [isPreviewing, setIsPreviewing] = useState(false);
    const [previewData, setPreviewData] = useState<any>(null);
    const [checkedIds, setCheckedIds] = useState<number[]>([]);
    const [isConfirming, setIsConfirming] = useState(false);
    const [result, setResult] = useState<any>(null);

    const handlePreview = async () => {
        if (!scope.campusId || !feeDate || !academicYear) {
            toast.error("Campus, academic year and fee date are required.");
            return;
        }
        setIsPreviewing(true);
        setPreviewData(null);
        setResult(null);
        try {
            const params: any = { campus_id: scope.campusId, academic_year: academicYear, fee_date: feeDate };
            if (scope.classId) params.class_id = scope.classId;
            if (scope.sectionId) params.section_id = scope.sectionId;
            if (feeTypeId) params.fee_type_id = feeTypeId;

            const { data } = await api.get("/v1/student-fees/bulk-delete-preview", { params });
            setPreviewData(data?.data);
            setCheckedIds(data?.data?.rows?.filter((r: any) => r.status === "can_delete").map((r: any) => r.id) ?? []);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Preview failed.");
        } finally {
            setIsPreviewing(false);
        }
    };

    const handleConfirm = async () => {
        if (!checkedIds.length) return;
        if (!confirm(`Delete ${checkedIds.length} fee head(s)? This cannot be undone.`)) return;
        setIsConfirming(true);
        try {
            const { data } = await api.delete("/v1/student-fees/bulk-delete", { data: { student_fee_ids: checkedIds } });
            const r = data?.data;
            setResult(r);
            toast.success(`${r?.deleted ?? 0} heads deleted. ${r?.blocked ?? 0} blocked (vouchers).`);
            setPreviewData(null);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Delete failed.");
        } finally {
            setIsConfirming(false);
        }
    };

    const toggleCheck = (id: number) =>
        setCheckedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

    const canDeleteRows = previewData?.rows?.filter((r: any) => r.status === "can_delete") ?? [];

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setPreviewData(null); }} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                    <FieldLabel htmlFor="bds-year">Academic year <Req /></FieldLabel>
                    <Select id="bds-year" value={academicYear} onChange={setAcademicYear}>
                        {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                    </Select>
                </div>

                <div>
                    <FieldLabel htmlFor="bds-date">Fee date <Req /></FieldLabel>
                    <input id="bds-date" type="date" value={feeDate} onChange={e => { setFeeDate(e.target.value); setPreviewData(null); }} className={cx(inputCls, "tabular-nums")} />
                </div>

                <div className="sm:col-span-2">
                    <FieldLabel htmlFor="bds-fee">Fee head <Optional /></FieldLabel>
                    <Select id="bds-fee" value={feeTypeId} onChange={setFeeTypeId}>
                        <option value="">Every fee head on this date</option>
                        {feeTypes.map((ft: any) => <option key={ft.id} value={ft.id}>{ft.description}</option>)}
                    </Select>
                </div>
            </div>

            <Button
                className="w-full"
                onClick={handlePreview}
                disabled={isPreviewing || !scope.campusId || !feeDate}
                title={!scope.campusId || !feeDate ? "Pick a campus and a fee date first" : undefined}
            >
                {isPreviewing ? <><Loader2 className="h-4 w-4 animate-spin" /> Finding heads…</> : "Preview matches"}
            </Button>

            {previewData && (
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-2">
                        <p>
                            <span className="font-semibold tabular-nums text-ink">{previewData.can_delete}</span> can be deleted
                            {previewData.blocked > 0 && <> · <span className="tabular-nums">{previewData.blocked}</span> on a voucher, kept</>}
                        </p>
                        <p className="tabular-nums text-ink-3">{checkedIds.length} selected</p>
                    </div>

                    {previewData.total === 0 && (
                        <p className="py-6 text-center text-[13px] text-ink-3">No fee heads on this date in this scope.</p>
                    )}

                    {previewData.total > 0 && canDeleteRows.length === 0 && (
                        <Banner tone="warn" icon={AlertTriangle}>Nothing to delete. Every matching head is on a voucher.</Banner>
                    )}

                    {previewData.total > 0 && (
                        <PreviewTable wide>
                            <thead>
                                <tr>
                                    <th className={cx(pth, "w-10")}>
                                        <Checkbox
                                            label="Select every head that can be deleted"
                                            checked={canDeleteRows.length > 0 && checkedIds.length === canDeleteRows.length}
                                            onChange={(on) => setCheckedIds(on ? canDeleteRows.map((r: any) => r.id) : [])}
                                        />
                                    </th>
                                    <th className={pth}>Student</th>
                                    <th className={pth}>GR</th>
                                    <th className={pth}>Fee head</th>
                                    <th className={pthNum}>Amount (Rs)</th>
                                    <th className={pth}>Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {previewData.rows.map((r: any) => (
                                    <tr key={r.id} className={r.status === "blocked" ? "text-ink-3" : "hover:bg-sunken"}>
                                        <td className={ptd}>
                                            {r.status === "can_delete" && (
                                                <Checkbox label={`Select ${r.student_name}`} checked={checkedIds.includes(r.id)} onChange={() => toggleCheck(r.id)} />
                                            )}
                                        </td>
                                        <td className={cx(ptd, "font-medium")}>{r.student_name}</td>
                                        <td className={cx(ptd, "tabular-nums text-ink-2")}>{r.gr_number}</td>
                                        <td className={cx(ptd, "text-ink-2")}>{r.fee_type}</td>
                                        <td className={cx(ptd, "text-right tabular-nums")}>{Number(r.amount).toLocaleString()}</td>
                                        <td className={ptd}>
                                            {r.status === "can_delete"
                                                ? <Status tone="ok">Can delete</Status>
                                                : <Status tone="muted">On a voucher</Status>
                                            }
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </PreviewTable>
                    )}

                    {canDeleteRows.length > 0 && (
                        <Button variant="danger" className="w-full" onClick={handleConfirm} disabled={isConfirming || checkedIds.length === 0} title={checkedIds.length === 0 ? "Tick at least one head" : undefined}>
                            {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                            Delete {checkedIds.length} heads
                        </Button>
                    )}
                </div>
            )}

            {result && (
                <Banner tone="info" icon={Trash2}>
                    {result.deleted} heads deleted. {result.blocked} kept because a voucher still holds them.
                </Banner>
            )}
        </div>
    );
}
