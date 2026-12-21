"use client";
import { useState, useCallback } from "react";
import { useAppSelector } from "@/store/hooks";
import { ChevronDown, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { ScopeBlock, ScopeValue } from "./ScopeBlock";
import { getAcademicYears, getCurrentAcademicYear, MONTHS, MONTH_TO_NUM } from "@/lib/fee-utils";
import api from "@/lib/api";
import toast from "react-hot-toast";

const ACADEMIC_YEARS = getAcademicYears(1, 2);
const MONTH_NAMES = MONTHS;

const sel = "w-full h-10 px-3 appearance-none bg-sunken border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:border-brand transition-all cursor-pointer";
const inp = "w-full h-10 px-3 bg-sunken border border-line rounded-xl text-sm font-medium text-ink focus:outline-none focus:border-brand transition-all";
const label = "block text-[12px] font-semibold text-ink-3 mb-1.5";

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
    const existsRows = previewData?.students?.filter((s: any) => s.status === "already_exists") ?? [];

    return (
        <div className="space-y-6">
            <ScopeBlock value={scope} onChange={(v) => { setScope(v); setPreviewData(null); setFeeTypeId(""); }} />

            <div className="grid grid-cols-2 gap-4">
                {/* Academic Year */}
                <div>
                    <label className={label}>Academic Year <span className="text-bad">*</span></label>
                    <div className="relative">
                        <select value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className={sel}>
                            {ACADEMIC_YEARS.map(y => <option key={y} value={y}>{y}</option>)}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3 pointer-events-none" />
                    </div>
                </div>

                {/* Fee Type */}
                <div>
                    <label className={label}>Fee Type <span className="text-bad">*</span></label>
                    <div className="relative">
                        <select value={feeTypeId} onChange={(e) => handleFeeTypeChange(e.target.value)} className={sel}>
                            <option value="">Select fee type...</option>
                            {feeTypes.map((ft: any) => (
                                <option key={ft.id} value={ft.id}>{ft.description} — {ft.freq}</option>
                            ))}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3 pointer-events-none" />
                    </div>
                </div>

                {/* Month */}
                <div>
                    <label className={label}>Month (billing period) <span className="text-bad">*</span></label>
                    <div className="relative">
                        <select value={month} onChange={(e) => setMonth(e.target.value)} className={sel}>
                            <option value="">Select month...</option>
                            {MONTH_NAMES.map(m => <option key={m} value={m}>{m}</option>)}
                        </select>
                        <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-3 pointer-events-none" />
                    </div>
                </div>

                {/* Fee Date */}
                <div>
                    <label className={label}>Fee Date <span className="text-bad">*</span></label>
                    <input type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} className={inp} />
                </div>

                {/* Amount */}
                <div className="col-span-2">
                    <label className={label}>Amount <span className="text-bad">*</span></label>
                    <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Enter amount..." className={inp} />
                    {amount && <p className="text-[12px] text-ink-3 mt-1 ml-1">PKR {Number(amount).toLocaleString()}</p>}
                </div>
            </div>

            <button
                onClick={handlePreview}
                disabled={isPreviewing || !scope.campusId || !feeTypeId || !feeDate || !month || !amount}
                className="w-full h-10 bg-brand-ink text-white text-sm font-semibold rounded-xl disabled:opacity-40 flex items-center justify-center gap-2 hover:bg-brand-ink transition-all"
            >
                {isPreviewing ? <><Loader2 className="h-4 w-4 animate-spin" /> Fetching students...</> : "Preview Students"}
            </button>

            {/* Preview Table */}
            {previewData && (
                <div className="space-y-3">
                    <div className="flex items-center justify-between">
                        <p className="text-[11px] text-ink-3 font-semibold">
                            <span className="text-ok font-semibold">{previewData.will_add} will be added</span>
                            {previewData.already_exists > 0 && <span className="text-ink-3">, {previewData.already_exists} already exist (skipped)</span>}
                        </p>
                        <p className="text-[12px] text-ink-3">{checkedIds.length} selected</p>
                    </div>

                    <div className="border border-line rounded-xl overflow-hidden max-h-64 overflow-y-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-sunken sticky top-0">
                                <tr>
                                    <th className="p-2 text-left font-semibold text-ink-3 w-8">
                                        <input 
                                            type="checkbox" 
                                            className="accent-brand"
                                            checked={willAddRows.length > 0 && checkedIds.length === willAddRows.length}
                                            onChange={(e) => {
                                                if (e.target.checked) {
                                                    setCheckedIds(willAddRows.map((s: any) => s.student_id));
                                                } else {
                                                    setCheckedIds([]);
                                                }
                                            }}
                                        />
                                    </th>
                                    <th className="p-2 text-left font-semibold text-ink-3">Student</th>
                                    <th className="p-2 text-left font-semibold text-ink-3">G.R. #</th>
                                    <th className="p-2 text-left font-semibold text-ink-3">Class</th>
                                    <th className="p-2 text-left font-semibold text-ink-3">Status</th>
                                </tr>
                            </thead>
                            <tbody>
                                {previewData.students.map((s: any) => (
                                    <tr key={s.student_id} className={`border-t border-line ${s.status === "already_exists" ? "opacity-40" : ""}`}>
                                        <td className="p-2">
                                            {s.status === "will_add" && (
                                                <input type="checkbox" checked={checkedIds.includes(s.student_id)} onChange={() => toggleCheck(s.student_id)} className="accent-brand" />
                                            )}
                                        </td>
                                        <td className="p-2 font-semibold text-ink">{s.full_name}</td>
                                        <td className="p-2 text-ink-3">{s.gr_number}</td>
                                        <td className="p-2 text-ink-3">{s.class} {s.section}</td>
                                        <td className="p-2">
                                            {s.status === "will_add"
                                                ? <span className="px-1.5 py-0.5 bg-ok-tint text-ok rounded-md font-semibold text-[11px]">Will Add</span>
                                                : <span className="px-1.5 py-0.5 bg-fill text-ink-3 rounded-md font-semibold text-[11px]">Exists</span>
                                            }
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <button
                        onClick={handleConfirm}
                        disabled={isConfirming || checkedIds.length === 0}
                        className="w-full h-10 bg-ok text-white text-sm font-semibold rounded-xl disabled:opacity-40 flex items-center justify-center gap-2 hover:bg-[#19633a] transition-all"
                    >
                        {isConfirming ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                        Add {checkedIds.length} heads
                    </button>
                </div>
            )}

            {result && (
                <div className="flex items-center gap-3 px-4 py-3 bg-ok-tint border border-ok-tint rounded-xl">
                    <CheckCircle2 className="h-5 w-5 text-ok shrink-0" />
                    <p className="text-sm text-ok font-semibold">{result.added} heads added. {result.skipped} skipped (already existed).</p>
                </div>
            )}
        </div>
    );
}
