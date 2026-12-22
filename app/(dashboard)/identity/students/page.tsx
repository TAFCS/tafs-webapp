"use client";

import { useState, useEffect, useCallback, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { BarChart3, Search, X, SlidersHorizontal, Users, ChevronLeft, ChevronRight, GraduationCap, Building2, BookOpen, Layers, Download, Loader2, CheckCircle2, Camera, Fingerprint, Receipt, Play, School, CalendarRange, Atom } from "lucide-react";
import api from "@/lib/api";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { fetchCampuses } from "@/src/store/slices/campusesSlice";
import { fetchSections } from "@/src/store/slices/sectionsSlice";
import Image from "next/image";
import Link from "next/link";
import { StudentDetailPanel } from "./tabs/StudentDetailPanel";
import toast from "react-hot-toast";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { VideoDemoModal } from "@/components/VideoDemoModal";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { useStudentAccess } from "@/hooks/use-student-access";
import { useStudentCategories, type StudentCategory } from "@/lib/student-benefits";
import { todayPk } from "@/lib/report-url-params";

const DEFAULT_DEMO_VIDEO_URL =
    "https://tafs-assets.sgp1.cdn.digitaloceanspaces.com/demos/student-directory/student-directory-demo.mp4";

const demoVideoUrl =
    process.env.NEXT_PUBLIC_STUDENT_DIRECTORY_DEMO_VIDEO_URL?.trim() || DEFAULT_DEMO_VIDEO_URL;

// ── Column Configuration for Excel Export ──────────────────────────────────
interface ColumnOption {
    key: string;
    label: string;
}

const STUDENT_COLUMNS: ColumnOption[] = [
    { key: "student_name", label: "Student Name" },
    { key: "cc", label: "C.C. #" },
    { key: "gr", label: "G.R. #" },
    { key: "cnic", label: "Student CNIC" },
    { key: "dob", label: "Date of Birth" },
    { key: "gender", label: "Gender" },
    { key: "branch", label: "Branch" },
    { key: "class", label: "Class" },
    { key: "section", label: "Section" },
    { key: "discipline", label: "Academic Discipline" },
    { key: "house", label: "House" },
    { key: "status", label: "Status" },
    { key: "academic_year", label: "Academic Year" },
    // TAFSD-475: the special category columns are added from School Setup here.
    { key: "special_categories", label: "Special Categories" },
    { key: "fee_start_term", label: "Fee Start Term" },
    { key: "residential_address", label: "Residential Address" },
    { key: "sibling_count", label: "Sibling Count" },
    { key: "primary_phone", label: "Primary Phone" },
    { key: "whatsapp_number", label: "WhatsApp Number" },
];

/** One "Is <category>" column per School Setup category, after Special Categories. */
function withCategoryColumns(categories: StudentCategory[]): ColumnOption[] {
    const at = STUDENT_COLUMNS.findIndex((c) => c.key === "special_categories") + 1;
    const extra = categories.map((c) => ({ key: `is_${c.key.toLowerCase()}`, label: `Is ${c.label}` }));
    return [...STUDENT_COLUMNS.slice(0, at), ...extra, ...STUDENT_COLUMNS.slice(at)];
}

const PARENT_COLUMNS: ColumnOption[] = [
    { key: "father_name", label: "Father Name" },
    { key: "father_cnic", label: "Father CNIC" },
    { key: "father_phone", label: "Father Phone/WhatsApp" },
    { key: "mother_name", label: "Mother Name" },
    { key: "mother_cnic", label: "Mother CNIC" },
    { key: "mother_phone", label: "Mother Phone/WhatsApp" },
    { key: "emergency_contact_name", label: "Emergency Contact Name" },
    { key: "emergency_contact_phone", label: "Emergency Contact Phone" },
];

const STANDARD_COLUMNS = ["student_name", "father_name", "mother_name", "cc", "gr", "branch", "class", "section", "discipline", "gender", "cnic", "academic_year", "dob", "status"];

interface ExportColumnModalProps {
    isOpen: boolean;
    onClose: () => void;
    onExport: (selectedKeys: string[]) => void;
    isExporting: boolean;
}

function ExportColumnModal({ isOpen, onClose, onExport, isExporting }: ExportColumnModalProps) {
    const [selected, setSelected] = useState<string[]>(STANDARD_COLUMNS);
    const { categories } = useStudentCategories();

    if (!isOpen) return null;

    const handleToggle = (key: string) => {
        setSelected(prev =>
            prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
        );
    };

    const handleToggleCategory = (keys: string[], allSelected: boolean) => {
        if (allSelected) {
            setSelected(prev => prev.filter(k => !keys.includes(k)));
        } else {
            setSelected(prev => [...new Set([...prev, ...keys])]);
        }
    };

    const studentColumns = withCategoryColumns(categories);
    const studentKeys = studentColumns.map(c => c.key);
    const parentKeys = PARENT_COLUMNS.map(c => c.key);

    const allStudentSelected = studentKeys.every(k => selected.includes(k));
    const allParentSelected = parentKeys.every(k => selected.includes(k));

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-fade-in">
            <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] overflow-hidden shadow-2xl border border-zinc-100 flex flex-col animate-slide-in">
                {/* Header */}
                <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between">
                    <div>
                        <h3 className="font-extrabold text-[16px] text-zinc-900">Customize Export Columns</h3>
                        <p className="text-[11px] text-zinc-400 font-semibold uppercase tracking-wider mt-0.5">Select fields to include in your Excel report</p>
                    </div>
                    <button onClick={onClose} className="p-1.5 hover:bg-zinc-50 rounded-xl text-zinc-400 hover:text-zinc-600 transition-colors">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                {/* Content */}
                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    {/* Presets */}
                    <div className="flex flex-wrap gap-2">
                        <button
                            onClick={() => setSelected([...new Set([...studentKeys, ...parentKeys])])}
                            className="px-3 py-1.5 text-[11px] font-bold text-zinc-700 bg-zinc-50 border border-zinc-200 rounded-xl hover:bg-zinc-100 transition-colors"
                        >
                            Select All
                        </button>
                        <button
                            onClick={() => setSelected(STANDARD_COLUMNS)}
                            className="px-3 py-1.5 text-[11px] font-bold text-primary bg-primary/5 border border-primary/20 rounded-xl hover:bg-primary/10 transition-colors"
                        >
                            Standard Columns
                        </button>
                        <button
                            onClick={() => setSelected([])}
                            className="px-3 py-1.5 text-[11px] font-bold text-zinc-700 bg-zinc-50 border border-zinc-200 rounded-xl hover:bg-zinc-100 transition-colors"
                        >
                            Deselect All
                        </button>
                    </div>

                    {/* Student Info */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
                            <h4 className="text-[12px] font-extrabold text-zinc-700 uppercase tracking-wider">Student Details</h4>
                            <label className="flex items-center gap-2 text-[11px] font-bold text-zinc-500 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={allStudentSelected}
                                    onChange={() => handleToggleCategory(studentKeys, allStudentSelected)}
                                    className="rounded border-zinc-300 text-primary focus:ring-primary h-4 w-4"
                                />
                                Toggle Category
                            </label>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                            {studentColumns.map(col => (
                                <label key={col.key} className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-zinc-50 border border-transparent hover:border-zinc-100 transition-all cursor-pointer select-none text-[12px] font-medium text-zinc-600">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(col.key)}
                                        onChange={() => handleToggle(col.key)}
                                        className="rounded border-zinc-300 text-primary focus:ring-primary mt-0.5 h-4 w-4"
                                    />
                                    {col.label}
                                </label>
                            ))}
                        </div>
                    </div>

                    {/* Parent Info */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
                            <h4 className="text-[12px] font-extrabold text-zinc-700 uppercase tracking-wider">Parent / Guardian Details</h4>
                            <label className="flex items-center gap-2 text-[11px] font-bold text-zinc-500 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={allParentSelected}
                                    onChange={() => handleToggleCategory(parentKeys, allParentSelected)}
                                    className="rounded border-zinc-300 text-primary focus:ring-primary h-4 w-4"
                                />
                                Toggle Category
                            </label>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                            {PARENT_COLUMNS.map(col => (
                                <label key={col.key} className="flex items-start gap-2.5 p-2 rounded-xl hover:bg-zinc-50 border border-transparent hover:border-zinc-100 transition-all cursor-pointer select-none text-[12px] font-medium text-zinc-600">
                                    <input
                                        type="checkbox"
                                        checked={selected.includes(col.key)}
                                        onChange={() => handleToggle(col.key)}
                                        className="rounded border-zinc-300 text-primary focus:ring-primary mt-0.5 h-4 w-4"
                                    />
                                    {col.label}
                                </label>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-4 border-t border-zinc-100 bg-zinc-50/50 flex items-center justify-between gap-3">
                    <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                        {selected.length} columns selected
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={onClose}
                            className="px-4 h-9 text-[12px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors"
                        >
                            Cancel
                        </button>
                        <button
                            onClick={() => onExport(selected)}
                            disabled={selected.length === 0 || isExporting}
                            className="flex items-center gap-1.5 px-5 h-9 text-[12px] font-bold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                            Export Excel
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}


// ── Types ──────────────────────────────────────────────────────────────────
interface StudentCore {
    cc: number;
    cc_number: number;
    full_name: string;
    gr_number: string | null;
    campus_name: string | null;
    campus_code: string | null;
    class_description: string | null;
    class_code: string | null;
    section_description: string | null;
    house_name: string | null;
    house_color: string | null;
    enrollment_status: "SOFT_ADMISSION" | "ENROLLED" | "EXPELLED" | "GRADUATED" | "LEFT" | "QUICK_ADMISSION" | "UNCONFIRMED";
    class_id: number;
    photograph_url: string | null;
    /** TAFSD-527: still on the admission photo, needs one in school uniform. */
    uniform_photo_pending?: boolean;
    academic_system?: string | null;
    requested_grade?: string | null;
    discipline?: string | null;
    primary_guardian_name?: string | null;
    guardian_relationship?: string | null;
    cnic?: string | null;
    primary_guardian_cnic?: string | null;
    graduated_from_class_id?: number | null;
    graduated_from_class_description?: string | null;
    graduated_at?: string | null;
    has_biometric?: boolean;
}

interface Student {
    cc: number;
    core: StudentCore;
    /** Set when a search is active: why this student matched (TAFSD-344). */
    matched_on?: string;
}

interface PaginationMeta {
    page: number;
    limit: number;
    total: number;
    pages: number;
    hasNext: boolean;
    hasPrev: boolean;
}

const STATUS_CONFIG: Record<string, { label: string; bg: string; text: string; dot: string }> = {
    ENROLLED: { label: "ENROLLED", bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
    SOFT_ADMISSION: { label: "SOFT ADMISSION", bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
    QUICK_ADMISSION: { label: "QUICK ADMISSION", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
    UNCONFIRMED: { label: "QUICK ADMISSION", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
    EXPELLED: { label: "EXPELLED", bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500" },
    GRADUATED: { label: "GRADUATED", bg: "bg-violet-50", text: "text-violet-700", dot: "bg-violet-500" },
    LEFT: { label: "LEFT", bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
};

function StatusBadge({ status }: { status: string }) {
    const cfg = STATUS_CONFIG[status] ?? { label: status, bg: "bg-zinc-100", text: "text-zinc-600", dot: "bg-zinc-400" };
    return (
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${cfg.bg} ${cfg.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
            {cfg.label}
        </span>
    );
}

function Avatar({ url, name, size = 40 }: { url: string | null; name: string; size?: number }) {
    const initials = name.split(" ").map(n => n[0]).slice(0, 2).join("").toUpperCase();
    if (url) {
        const sanitizedUrl = url.replace(/([^:])\/\//g, '$1/');
        return <Image src={sanitizedUrl} alt={name} width={size} height={size} className="rounded-full object-cover ring-2 ring-white shadow-sm" style={{ width: size, height: size }} />;
    }
    const colors = ["bg-violet-100 text-violet-700", "bg-blue-100 text-blue-700", "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700"];
    const color = colors[name.charCodeAt(0) % colors.length];
    return (
        <div className={`rounded-full flex items-center justify-center font-bold text-xs ring-2 ring-white shadow-sm ${color}`} style={{ width: size, height: size, flexShrink: 0 }}>
            {initials}
        </div>
    );
}

function StudentCard({ student, onClick }: { student: Student; onClick: () => void }) {
    const c = student.core;
    return (
        <button
            onClick={onClick}
            className="w-full text-left bg-white border border-zinc-100 rounded-2xl p-4 hover:shadow-md hover:border-zinc-200 transition-all duration-200 active:scale-[0.99]"
        >
            <div className="flex items-start gap-3">
                <Avatar url={c.photograph_url} name={c.full_name} size={44} />
                <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                        <p className="font-bold text-zinc-900 text-[14px] leading-tight truncate group-hover:text-primary transition-colors uppercase">{c.full_name}</p>
                        <StatusBadge status={c.enrollment_status} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span className="text-[11px] text-zinc-400 font-mono font-bold">C.C. # {c.cc_number}</span>
                        {c.gr_number && <span className="text-[11px] text-zinc-400 font-mono font-bold">G.R. # {c.gr_number}</span>}
                        {c.cnic && <span className="text-[11px] text-zinc-400 font-mono font-bold">CNIC {c.cnic}</span>}
                        {c.primary_guardian_cnic && <span className="text-[11px] text-zinc-400 font-mono font-bold">G.CNIC {c.primary_guardian_cnic}</span>}
                    </div>
                    <StudentMatchReason matchedOn={student.matched_on} className="mt-1 text-[11px]" />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.campus_name && (
                            <span className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Building2 className="h-2.5 w-2.5 text-zinc-400" />{c.campus_name}
                            </span>
                        )}
                        {c.enrollment_status === "GRADUATED" ? (
                            c.graduated_from_class_description && (
                                <span className="flex items-center gap-1 text-[10px] bg-violet-50 border border-violet-100 text-violet-600 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                    <BookOpen className="h-2.5 w-2.5 text-violet-400" />
                                    Graduated from {c.graduated_from_class_description}
                                    {c.graduated_at && ` · ${new Date(c.graduated_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`}
                                </span>
                            )
                        ) : c.class_description ? (
                            <span className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <BookOpen className="h-2.5 w-2.5 text-zinc-400" />{c.class_description}
                            </span>
                        ) : c.requested_grade ? (
                            <span className="flex items-center gap-1 text-[10px] bg-blue-50 border border-blue-100 text-blue-500 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <BookOpen className="h-2.5 w-2.5 text-blue-400" />{c.requested_grade}
                            </span>
                        ) : null}
                        {c.uniform_photo_pending && (
                            <span className="flex items-center gap-1 text-[10px] bg-amber-50 border border-amber-200 text-amber-700 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Camera className="h-2.5 w-2.5 text-amber-500" />{c.photograph_url ? "Needs uniform photo" : "No photo"}
                            </span>
                        )}
                        {c.section_description && (
                            <span className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Layers className="h-2.5 w-2.5 text-zinc-400" />SEC {c.section_description}
                            </span>
                        )}
                        {c.discipline && (
                            <span className="flex items-center gap-1 text-[10px] bg-purple-50 border border-purple-100 text-purple-700 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Atom className="h-2.5 w-2.5 text-purple-500" />{c.discipline}
                            </span>
                        )}
                        {c.academic_system === 'A-Level' && (
                            <span className="flex items-center gap-1 text-[10px] bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <BookOpen className="h-2.5 w-2.5 text-indigo-400" />A-LEVEL
                            </span>
                        )}
                        {c.has_biometric ? (
                            <span className="flex items-center gap-1 text-[10px] bg-emerald-50 border border-emerald-100 text-emerald-700 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Fingerprint className="h-2.5 w-2.5 text-emerald-500" />BIOMETRIC
                            </span>
                        ) : (
                            <span className="flex items-center gap-1 text-[10px] bg-rose-50 border border-rose-100 text-rose-600 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                <Fingerprint className="h-2.5 w-2.5 text-rose-400" />NO BIOMETRIC
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </button>
    );
}

/** Newest-first "YYYY-YYYY" labels; the actual Apr-Mar vs Aug-Jul window for a
 *  given year is resolved server-side per graduated_from_class's term system. */
function generateGraduationYears(): string[] {
    const y = new Date().getFullYear();
    return Array.from({ length: 10 }, (_, i) => `${y - 8 + i}-${y - 7 + i}`).reverse();
}

function FilterSelect({ label, value, onChange, options, icon }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; icon?: React.ReactNode }) {
    return (
        <div className="relative">
            {icon && <div className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400">{icon}</div>}
            <select
                value={value}
                onChange={e => onChange(e.target.value)}
                className={`h-9 pr-3 text-[12px] font-medium text-zinc-700 bg-white border border-zinc-200 rounded-xl appearance-none outline-none hover:border-zinc-300 focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all ${icon ? "pl-8" : "pl-3"}`}
            >
                <option value="">{label}</option>
                {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        </div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────
// ── Wrapper for SearchParams ──────────────────────────────────────────────
function DirectoryContent() {
    const searchParams = useSearchParams();
    const router = useRouter();
    const dispatch = useAppDispatch();
    const { items: campuses } = useAppSelector(s => s.campuses);
    const { items: classes } = useAppSelector(s => s.classes);
    const { items: sections } = useAppSelector(s => s.sections);

    const [students, setStudents] = useState<Student[]>([]);
    const [meta, setMeta] = useState<PaginationMeta | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const access = useStudentAccess();
    const [isExporting, setIsExporting] = useState(false);
    const [selectedCc, setSelectedCc] = useState<number | null>(null);

    // Filters
    const [search, setSearch] = useState("");
    const [campusIds, setCampusIds] = useState<number[]>([]);
    const [classIds, setClassIds] = useState<number[]>([]);
    const [sectionIds, setSectionIds] = useState<number[]>([]);
    const [disciplines, setDisciplines] = useState<string[]>([]);
    const [houseIds, setHouseIds] = useState<number[]>([]);
    const [statuses, setStatuses] = useState<string[]>(() => {
        const s = searchParams?.get("status");
        return s ? s.split(",").filter(Boolean) : ["ENROLLED"];
    });
    const [graduatedFromClassIds, setGraduatedFromClassIds] = useState<number[]>([]);
    const [graduatedYearRange, setGraduatedYearRange] = useState("");
    const [auditType, setAuditType] = useState("");
    const [photoFilter, setPhotoFilter] = useState("");
    const [hadQuickAdmission, setHadQuickAdmission] = useState(false);
    // TAFSD-527: the 9 AM reminder links here with ?uniform_photo=pending.
    const [uniformPhotoPending, setUniformPhotoPending] = useState(() => searchParams?.get("uniform_photo") === "pending");
    const [page, setPage] = useState(1);
    const [isExportModalOpen, setIsExportModalOpen] = useState(false);
    const [isDemoOpen, setIsDemoOpen] = useState(false);

    useEffect(() => {
        const cc = searchParams.get("cc");
        if (cc && !isNaN(Number(cc))) {
            setSelectedCc(Number(cc));
        }
        if (searchParams.get("uniform_photo") === "pending") setUniformPhotoPending(true);
        const statusParam = searchParams.get("status");
        if (statusParam !== null) {
            setStatuses(statusParam ? statusParam.split(",").filter(Boolean) : []);
        }
    }, [searchParams]);

    const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        dispatch(fetchCampuses());
        dispatch(fetchClasses());
        dispatch(fetchSections());
    }, [dispatch]);

    const fetchStudents = useCallback(async (params: Record<string, string | number>) => {
        setIsLoading(true);
        try {
            const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== 0));
            const { data } = await api.get("/v1/students", { params: { ...clean, fields: "core", limit: 24 } });
            setStudents(data?.data?.items || []);
            setMeta(data?.data?.pagination || null);
        } catch (e: any) {
            console.error("Failed to fetch students:", e);
            const msg = e?.response?.data?.message || e?.message || "Failed to load students";
            toast.error(msg);
        } finally {
            setIsLoading(false);
        }
    }, []);

    const buildFilterParams = useCallback(() => {
        const params: Record<string, string | number> = { page, search };
        if (campusIds.length > 0) params.campus_id = campusIds.join(",");
        if (classIds.length > 0) params.class_id = classIds.join(",");
        if (sectionIds.length > 0) params.section_id = sectionIds.join(",");
        if (disciplines.length > 0) params.discipline = disciplines.join(",");
        if (houseIds.length > 0) params.house_id = houseIds.join(",");
        if (statuses.length > 0) params.status = statuses.join(",");
        if (graduatedFromClassIds.length > 0) params.graduated_from_class_id = graduatedFromClassIds.join(",");
        if (graduatedYearRange) params.graduated_year_range = graduatedYearRange;
        if (auditType) params.audit_type = auditType;
        if (photoFilter) params.has_photo = photoFilter;
        if (hadQuickAdmission) params.had_quick_admission = "true";
        if (uniformPhotoPending) params.uniform_photo = "pending";
        return params;
    }, [page, search, campusIds, classIds, sectionIds, disciplines, houseIds, statuses, graduatedFromClassIds, graduatedYearRange, auditType, photoFilter, hadQuickAdmission, uniformPhotoPending]);

    const triggerFetch = useCallback(() => {
        fetchStudents(buildFilterParams());
    }, [buildFilterParams, fetchStudents]);

    // Debounced search
    useEffect(() => {
        if (searchTimer.current) clearTimeout(searchTimer.current);
        searchTimer.current = setTimeout(() => { setPage(1); triggerFetch(); }, search ? 400 : 0);
        return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    // Instant on filter/page change
    useEffect(() => { triggerFetch(); }, [page, campusIds, classIds, sectionIds, disciplines, houseIds, statuses, graduatedFromClassIds, graduatedYearRange, auditType, photoFilter, hadQuickAdmission, uniformPhotoPending, triggerFetch]);

    const hasFilters = campusIds.length > 0 || classIds.length > 0 || sectionIds.length > 0 || disciplines.length > 0 || houseIds.length > 0 || (statuses.length > 0 && (statuses.length !== 1 || statuses[0] !== "ENROLLED")) || graduatedFromClassIds.length > 0 || !!graduatedYearRange || !!auditType || !!photoFilter || hadQuickAdmission || uniformPhotoPending;
    const clearFilters = () => {
        setCampusIds([]);
        setClassIds([]);
        setSectionIds([]);
        setDisciplines([]);
        setHouseIds([]);
        setStatuses(["ENROLLED"]);
        setGraduatedFromClassIds([]);
        setGraduatedYearRange("");
        setAuditType("");
        setPhotoFilter("");
        setHadQuickAdmission(false);
        setUniformPhotoPending(false);
        setPage(1);
    };

    const handleExportExcel = async (selectedColumns: string[]) => {
        setIsExporting(true);
        try {
            const params: Record<string, string | number> = {
                ...buildFilterParams(),
                columns: selectedColumns.join(','),
            };
            delete params.page;
            const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== "" && v !== 0));
            const response = await api.get("/v1/students/export", {
                params: clean,
                responseType: "blob"
            });
            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", `student-directory-${todayPk()}.xlsx`);
            document.body.appendChild(link);
            link.click();
            link.remove();
            toast.success("Excel export downloaded successfully!");
            setIsExportModalOpen(false);
        } catch (e) {
            console.error(e);
            toast.error("Failed to export student directory.");
        } finally {
            setIsExporting(false);
        }
    };

    const campusOptions = campuses.map((c: any) => ({ id: c.id as number, label: c.campus_name as string }));
    const classOptions = classes.map((c: any) => ({ id: c.id as number, label: c.description as string }));
    const sectionOptions = sections.map((s: any) => ({ id: s.id as number, label: s.description as string }));
    const disciplineOptions = [
        { id: "none", label: "No Discipline" },
        { id: "Biology", label: "Biology" },
        { id: "Computer", label: "Computer" },
        { id: "Pre-Engineering", label: "Pre-Engineering" },
        { id: "Pre-Medical", label: "Pre-Medical" },
        { id: "Commerce", label: "Commerce" },
    ];
    const statusOptions = [
        { id: "QUICK_ADMISSION", label: "Quick Admission" },
        { id: "ENROLLED", label: "Enrolled" },
        { id: "SOFT_ADMISSION", label: "Soft Admission" },
        { id: "EXPELLED", label: "Expelled" },
        { id: "GRADUATED", label: "Graduated" },
        { id: "LEFT", label: "Left" },
    ];
    const auditOptions = [
        { value: "missing_guardian", label: "Missing Guardians" },
        { value: "no_family", label: "Missing Families" },
        { value: "no_app_signup", label: "No Parent App Signup" },
        { value: "no_house", label: "Missing House" },
        { value: "no_biometric", label: "Not Mapped (no active PIN)" },
        { value: "has_biometric", label: "Mapped (active PIN)" },
        // TAFSD-692: AS / A2 only. Without a teaching group their statement of entry lists no papers.
        { value: "no_teaching_group", label: "No Teaching Group (AS / A2)" },
        { value: "abnormal", label: "Abnormal (All)" },
    ];
    const photoOptions = [
        { value: "true", label: "Has Photo" },
        { value: "false", label: "No Photo" },
    ];
    const graduationYearOptions = generateGraduationYears().map((yr) => ({ value: yr, label: yr }));

    const toggleId = <T extends string | number>(prev: T[], id: T): T[] =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-[22px] font-black tracking-tight text-zinc-900">Student Directory</h1>
                    <p className="text-[13px] text-zinc-500 mt-0.5">
                        {meta ? <span><strong className="text-zinc-700">{meta.total.toLocaleString()}</strong> students found</span> : "Search and manage all students"}
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                {/* TAFSD-811: Student Reports has its own grant, not the directory's view. */}
                {access.can("reports.view") && (
                <Link
                    href="/identity/students/reports"
                    className="flex items-center gap-1.5 px-4 h-9 text-[11px] font-bold text-primary bg-primary/5 border border-primary/20 rounded-xl hover:bg-primary/10 transition-colors"
                >
                    <BarChart3 className="h-3.5 w-3.5" />
                    REPORTS
                </Link>
                )}
                {/* TAFSD-483: CC-named photo batches; each becomes the current photo, older ones stay in the progression. TAFSD-811: own grant. */}
                {access.can("photos.bulk") && (
                    <Link
                        href="/identity/students/photos"
                        className="flex items-center gap-1.5 px-4 h-9 text-[11px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors"
                    >
                        <Camera className="h-3.5 w-3.5" />
                        BULK PHOTOS
                    </Link>
                )}
                <button
                    type="button"
                    onClick={() => setIsDemoOpen(true)}
                    className="flex items-center gap-1.5 px-4 h-9 text-[11px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors shrink-0"
                >
                    <Play className="h-3.5 w-3.5" />
                    DEMO
                </button>
                </div>
            </div>

            {/* Search + Filters */}
            <div className="space-y-3">
                {/* Search */}
                <div className="relative flex-1 min-w-[260px] max-w-xl">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                    <input
                        type="text"
                        placeholder={STUDENT_SEARCH_PLACEHOLDER}
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        className="w-full h-10 pl-10 pr-10 text-[13px] font-medium bg-white border border-zinc-200 rounded-xl outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-zinc-400"
                    />
                    {search && (
                        <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-600">
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>

                {/* Filter dropdowns */}
                <div className="flex items-end gap-2 flex-wrap">
                    <SlidersHorizontal className="h-4 w-4 text-zinc-400 shrink-0 mb-3.5" />
                    <div className="w-[180px]">
                        <FilterDropdown
                            label="Campus"
                            icon={Building2}
                            value={campusIds}
                            options={campusOptions}
                            placeholder="All Campuses"
                            onToggle={id => { setCampusIds(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setCampusIds([]); setPage(1); }}
                        />
                    </div>
                    <div className="w-[180px]">
                        <FilterDropdown
                            label="Class"
                            icon={GraduationCap}
                            value={classIds}
                            options={classOptions}
                            placeholder="All Classes"
                            onToggle={id => { setClassIds(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setClassIds([]); setPage(1); }}
                        />
                    </div>
                    <div className="w-[160px]">
                        <FilterDropdown
                            label="Section"
                            icon={Layers}
                            value={sectionIds}
                            options={sectionOptions}
                            placeholder="All Sections"
                            onToggle={id => { setSectionIds(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setSectionIds([]); setPage(1); }}
                        />
                    </div>
                    <div className="w-[180px]">
                        <FilterDropdown
                            label="Discipline"
                            icon={Atom}
                            value={disciplines}
                            options={disciplineOptions}
                            placeholder="All Disciplines"
                            onToggle={id => { setDisciplines(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setDisciplines([]); setPage(1); }}
                        />
                    </div>
                    <div className="w-[180px]">
                        <FilterDropdown
                            label="Status"
                            icon={CheckCircle2}
                            value={statuses}
                            options={statusOptions}
                            placeholder="All Statuses"
                            onToggle={id => { setStatuses(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setStatuses([]); setPage(1); }}
                        />
                    </div>

                    <div className="w-[180px]">
                        <FilterDropdown
                            label="Graduated From"
                            icon={School}
                            value={graduatedFromClassIds}
                            options={classOptions}
                            placeholder="Any Class"
                            onToggle={id => { setGraduatedFromClassIds(prev => toggleId(prev, id)); setPage(1); }}
                            onClear={() => { setGraduatedFromClassIds([]); setPage(1); }}
                        />
                    </div>

                    <div className="flex items-center gap-2 pb-0.5">
                        <FilterSelect
                            label="Graduation Year"
                            value={graduatedYearRange}
                            onChange={v => { setGraduatedYearRange(v); setPage(1); }}
                            options={graduationYearOptions}
                            icon={<CalendarRange className="h-3.5 w-3.5" />}
                        />
                        <FilterSelect
                            label="Data Audit"
                            value={auditType}
                            onChange={v => { setAuditType(v); setPage(1); }}
                            options={auditOptions}
                            icon={<div className={`h-2 w-2 rounded-full ${auditType ? "bg-rose-500 animate-pulse" : "bg-zinc-300"}`} />}
                        />
                        <FilterSelect
                            label="All Photos"
                            value={photoFilter}
                            onChange={v => { setPhotoFilter(v); setPage(1); }}
                            options={photoOptions}
                            icon={<Camera className="h-3.5 w-3.5" />}
                        />
                        <button
                            type="button"
                            onClick={() => { setHadQuickAdmission((on) => !on); setPage(1); }}
                            className={`flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold rounded-xl transition-colors ${hadQuickAdmission
                                    ? "text-amber-800 bg-amber-100 hover:bg-amber-200"
                                    : "text-zinc-600 bg-white border border-zinc-200 hover:bg-zinc-50"
                                }`}
                        >
                            <Receipt className="h-3.5 w-3.5" />
                            Quick admission
                        </button>
                        <button
                            type="button"
                            onClick={() => { setUniformPhotoPending((on) => !on); setPage(1); }}
                            title="New students (after C.C. # 7525) still on their admission photo, or with no photo"
                            className={`flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold rounded-xl transition-colors ${uniformPhotoPending
                                    ? "text-amber-800 bg-amber-100 hover:bg-amber-200"
                                    : "text-zinc-600 bg-white border border-zinc-200 hover:bg-zinc-50"
                                }`}
                        >
                            <Camera className="h-3.5 w-3.5" />
                            Needs uniform photo
                        </button>

                        {access.can("export") && (
                            <button
                                onClick={() => setIsExportModalOpen(true)}
                                disabled={isExporting}
                                className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-emerald-700 bg-emerald-50 rounded-xl hover:bg-emerald-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                                Download Excel
                            </button>
                        )}

                        {hasFilters && (
                            <button onClick={clearFilters} className="flex items-center gap-1.5 px-3 h-9 text-[11px] font-bold text-rose-600 bg-rose-50 rounded-xl hover:bg-rose-100 transition-colors">
                                <X className="h-3 w-3" /> Clear
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Side-by-Side Split Panel Layout changed to modal */}
            <div className="flex flex-col gap-6 items-start">
                {/* Directory List (Always Full Width) */}
                <div className="w-full space-y-6">
                    {/* Grid */}
                    {isLoading ? (
                        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 animate-pulse">
                            {Array.from({ length: 12 }).map((_, i) => (
                                <div key={i} className="bg-white border border-zinc-100 rounded-2xl p-4">
                                    <div className="flex items-start gap-3">
                                        <div className="h-11 w-11 rounded-full bg-zinc-100 shrink-0" />
                                        <div className="flex-1 space-y-2 pt-1">
                                            <div className="h-3.5 bg-zinc-100 rounded w-3/4" />
                                            <div className="h-2.5 bg-zinc-100 rounded w-1/2" />
                                            <div className="flex gap-1.5 mt-2">
                                                <div className="h-4 bg-zinc-100 rounded w-16" />
                                                <div className="h-4 bg-zinc-100 rounded w-14" />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : students.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-32 bg-zinc-50 border border-zinc-100 rounded-2xl gap-4">
                            <div className="p-5 bg-white rounded-2xl border border-zinc-100 shadow-sm">
                                <Users className="h-8 w-8 text-zinc-300" />
                            </div>
                            <div className="text-center">
                                <p className="font-bold text-zinc-700">No students found</p>
                                <p className="text-sm text-zinc-400 mt-1">{search || hasFilters ? "Try adjusting your search or filters" : "No students available"}</p>
                            </div>
                        </div>
                    ) : (
                        <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                            {students.map(s => (
                                <StudentCard
                                    key={s.cc}
                                    student={s}
                                    onClick={() => {
                                        // Quick admission records open the registration form, prefilled, to complete them.
                                        if (
                                            s.core?.enrollment_status === "QUICK_ADMISSION" ||
                                            s.core?.enrollment_status === "UNCONFIRMED"
                                        ) {
                                            router.push(`/identity/register/registration-form?cc=${s.cc}`);
                                        } else {
                                            setSelectedCc(s.cc);
                                        }
                                    }}
                                />
                            ))}
                        </div>
                    )}

                    {/* Pagination */}
                    {meta && meta.pages > 1 && (
                        <div className="flex items-center justify-between pt-2">
                            <p className="text-[12px] text-zinc-400">
                                Page <strong className="text-zinc-600">{meta.page}</strong> of <strong className="text-zinc-600">{meta.pages}</strong>
                            </p>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setPage(p => Math.max(1, p - 1))}
                                    disabled={!meta.hasPrev}
                                    className="h-8 w-8 flex items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:bg-zinc-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    <ChevronLeft className="h-4 w-4" />
                                </button>
                                {Array.from({ length: Math.min(5, meta.pages) }, (_, i) => {
                                    const p = meta.page <= 3 ? i + 1 : meta.page - 2 + i;
                                    if (p < 1 || p > meta.pages) return null;
                                    return (
                                        <button key={p} onClick={() => setPage(p)} className={`h-8 w-8 text-[12px] font-bold rounded-xl transition-all ${p === meta.page ? "bg-primary text-white shadow-sm" : "border border-zinc-200 text-zinc-500 hover:bg-zinc-50"}`}>
                                            {p}
                                        </button>
                                    );
                                })}
                                <button
                                    onClick={() => setPage(p => Math.min(meta.pages, p + 1))}
                                    disabled={!meta.hasNext}
                                    className="h-8 w-8 flex items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 hover:bg-zinc-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                                >
                                    <ChevronRight className="h-4 w-4" />
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Modal Overlay for Student Profile details */}
            {selectedCc && (
                <StudentDetailPanel
                    cc={selectedCc}
                    onClose={() => setSelectedCc(null)}
                    onSwitchStudent={(newCc: number) => setSelectedCc(newCc)}
                    classes={classes}
                    sections={sections}
                    campuses={campuses}
                    onUpdated={triggerFetch}
                />
            )}

            <ExportColumnModal
                isOpen={isExportModalOpen}
                onClose={() => setIsExportModalOpen(false)}
                onExport={handleExportExcel}
                isExporting={isExporting}
            />

            <VideoDemoModal
                isOpen={isDemoOpen}
                onClose={() => setIsDemoOpen(false)}
                videoUrl={demoVideoUrl}
                title="Student Directory Demo"
            />
        </div>
    );
}

export default function StudentsDirectoryPage() {
    return (
        <Suspense fallback={<div className="p-8 text-center text-zinc-400 font-medium animate-pulse">Loading Student Directory...</div>}>
            <DirectoryContent />
        </Suspense>
    );
}