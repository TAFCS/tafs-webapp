"use client";
import { useState } from "react";
import { useAppSelector } from "@/store/hooks";
import { ChevronDown, Loader2, Trash2, AlertTriangle } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { getAcademicYears, getCurrentAcademicYear } from "@/lib/fee-utils";
import api from "@/lib/api";
import toast from "react-hot-toast";

const ACADEMIC_YEARS = getAcademicYears(1, 2);
const sel = "w-full h-10 px-3 appearance-none bg-sunken border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:border-brand transition-all cursor-pointer";
const inp = "w-full h-10 px-3 bg-sunken border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:border-brand transition-all";
const label = "block text-[12px] font-semibold text-ink-3 mb-1.5";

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
    const blockedRows = previewData?.rows?.filter((r: any) => r.status === "blocked") ?? [];

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setPreviewData(null); }} />

            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className={label}>Academic Year <span className="text-bad">*</span></label>
                    <div className="relative">
                        <select value={academicYear} onChange={e => setAcademicYear(e.target.value)} className={sel}>
                            {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3 pointer-events-none" />
                    </div>
                </div>

                <div>
                    <label className={label}>Fee Date <span className="text-bad">*</span></label>
                    <input type="date" value={feeDate} onChange={e => { setFeeDate(e.target.value); setPreviewData(null); }} className={inp} />
                </div>

                <div className="col-span-2">
                    <label className={label}>Fee Type Filter <span className="text-line-strong">(optional — leave blank to target all types on this date)</span></label>
                    <div className="relative">
                        <select value={feeTypeId} onChange={e => setFeeTypeId(e.target.value)} className={sel}>
                            <option value="">All fee types</option>
                            {feeTypes.map((ft: any) => <option key={ft.id} value={ft.id}>{ft.description}</option>)}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3 pointer-events-none" />
                    </div>
                </div>
            </div>

            <button
                onClick={handlePreview}
                disabled={isPreviewing || !scope.campusId || !feeDate}
                className="w-full h-10 bg-brand-ink text-white text-sm font-semibold rounded-xl disabled:opacity-40 flex items-center justify-center gap-2 hover:bg-brand-ink transition-all"
            >
                {isPreviewing ? <><Loader2 className="h-4 w-4 animate-spin" /> Fetching...</> : "Preview Matches"}
            </button>

            {previewData && (
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <p className="text-[11px] text-ink-3 font-semibold">
                            <span className="text-bad font-semibold">{previewData.can_delete} will be deleted</span>
                            {previewData.blocked > 0 && <span className="text-ink-3"> · {previewData.blocked} blocked (vouchers exist)</span>}
                        </p>
                        <p className="text-[12px] text-ink-3">{checkedIds.length} selected</p>
                    </div>

                    {previewData.total === 0 && (
                        <div className="py-6 text-center text-ink-3 text-sm">No matching fee heads found for this date and scope.</div>
                    )}

                    {previewData.total > 0 && canDeleteRows.length === 0 && (
                        <div className="flex items-center gap-3 px-4 py-3 bg-warn-tint border border-warn-tint rounded-xl">
                            <AlertTriangle className="h-5 w-5 text-warn shrink-0" />
                            <p className="text-sm text-warn font-semibold">Nothing to delete. All matched heads are attached to existing vouchers.</p>
                        </div>
                    )}

                    {previewData.total > 0 && (
                        <div className="border border-line rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-sunken sticky top-0">
                                    <tr>
                                        <th className="p-2 w-8 text-left">
                                            <input 
                                                type="checkbox" 
                                                className="accent-brand"
                                                checked={canDeleteRows.length > 0 && checkedIds.length === canDeleteRows.length}
                                                onChange={(e) => {
                                                    if (e.target.checked) {
                                                        setCheckedIds(canDeleteRows.map((r: any) => r.id));
                                                    } else {
                                                        setCheckedIds([]);
                                                    }
                                                }}
                                            />
                                        </th>
                                        <th className="p-2 text-left font-semibold text-ink-3">Student</th>
                                        <th className="p-2 text-left font-semibold text-ink-3">G.R. #</th>
                                        <th className="p-2 text-left font-semibold text-ink-3">Fee Type</th>
                                        <th className="p-2 text-right font-semibold text-ink-3">Amount</th>
                                        <th className="p-2 text-left font-semibold text-ink-3">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {previewData.rows.map((r: any) => (
                                        <tr key={r.id} className={`border-t border-line ${r.status === "blocked" ? "opacity-50" : ""}`}>
                                            <td className="p-2">
                                                {r.status === "can_delete" && (
                                                    <input type="checkbox" checked={checkedIds.includes(r.id)} onChange={() => toggleCheck(r.id)} className="accent-brand" />
                                                )}
                                            </td>
                                            <td className="p-2 font-semibold text-ink">{r.student_name}</td>
                                            <td className="p-2 text-ink-3">{r.gr_number}</td>
                                            <td className="p-2 text-ink-3">{r.fee_type}</td>
                                            <td className="p-2 text-right font-mono text-ink-2">PKR {Number(r.amount).toLocaleString()}</td>
                                            <td className="p-2">
                                                {r.status === "can_delete"
                                                    ? <span className="px-1.5 py-0.5 bg-ok-tint text-ok rounded font-semibold text-[11px]">Can Delete</span>
                                                    : <span className="px-1.5 py-0.5 bg-bad-tint text-bad rounded font-semibold text-[11px]">Blocked · Voucher</span>
                                                }
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {canDeleteRows.length > 0 && (
                        <button
                            onClick={handleConfirm}
                            disabled={isConfirming || checkedIds.length === 0}
                            className="w-full h-10 bg-bad text-white text-sm font-semibold rounded-xl disabled:opacity-40 flex items-center justify-center gap-2 hover:bg-[#9a1e14] transition-all"
                        >
                            {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                            Delete {checkedIds.length} heads
                        </button>
                    )}
                </div>
            )}

            {result && (
                <div className="flex items-center gap-3 px-4 py-3 bg-bad-tint border border-bad-tint rounded-xl">
                    <Trash2 className="h-5 w-5 text-bad shrink-0" />
                    <p className="text-sm text-bad font-semibold">{result.deleted} heads deleted. {result.blocked} blocked (vouchers still exist).</p>
                </div>
            )}
        </div>
    );
}
