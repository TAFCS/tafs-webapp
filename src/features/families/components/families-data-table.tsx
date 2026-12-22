"use client";

import React, { useState, useEffect, ReactNode } from "react";
import {
    Search,
    Users,
    GraduationCap,
    ChevronLeft,
    ChevronRight,
    X,
    Mail,
    MapPin,
    UserPlus,
    AlertCircle,
    RefreshCw,
} from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useDebounce } from "@/hooks/use-debounce";
import { STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import api from "@/lib/api";
import {
    familiesService,
    type Family,
    type PaginationMeta,
} from "@/lib/families.service";
import { useFamiliesAccess } from "@/hooks/use-families-access";
import { FamilyDetailModal } from "./family-detail-modal";

type FamilyFilterType = 'not_signed_up' | 'signed_up' | 'email_only' | 'no_children';

interface FamiliesDataTableProps {
    isCreateOpen?: boolean;
    onCloseCreate?: () => void;
    isAssignOpen?: boolean;
    onCloseAssign?: () => void;
    refreshTrigger?: number;
}

export function FamiliesDataTable({
    isCreateOpen = false,
    onCloseCreate,
    isAssignOpen = false,
    onCloseAssign,
    refreshTrigger = 0,
}: FamiliesDataTableProps = {}) {
    const access = useFamiliesAccess();
    // ── Live data state ──────────────────────────────────────────────────────
    const [families, setFamilies] = useState<Family[]>([]);
    const [meta, setMeta] = useState<PaginationMeta | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [page, setPage] = useState(1);

    // State: Filters
    const [searchQuery, setSearchQuery] = useState("");
    const debouncedSearch = useDebounce(searchQuery, 300);
    const [activeTypes, setActiveTypes] = useState<FamilyFilterType[]>([]);

    // Actions Menu
    const [openActionRowId, setOpenActionRowId] = useState<number | null>(null);

    // Detail modal
    const [selectedFamilyId, setSelectedFamilyId] = useState<number | null>(null);
    // The open family lives in the URL (?family=ID), so a student's Guardians
    // tab can link to it and the link can be shared.
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const detailFamilyId = Number(searchParams.get("family")) || null;
    const setDetailFamilyId = (id: number | null) => {
        const params = new URLSearchParams(searchParams.toString());
        if (id) params.set("family", String(id));
        else params.delete("family");
        const query = params.toString();
        router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    };

    // Aliases so the rest of the component can use concise names
    const isCreateFamilyModalOpen = isCreateOpen;
    const setIsCreateFamilyModalOpen = (open: boolean) => { if (!open) onCloseCreate?.(); };
    const isChangeFamilyModalOpen = isAssignOpen;
    const setIsChangeFamilyModalOpen = (open: boolean) => { if (!open) onCloseAssign?.(); };

    // Reset all assign-modal state whenever the modal opens (prevents stale selectedFamilyId
    // from a previous row action causing a 409 conflict on submit)
    useEffect(() => {
        if (isAssignOpen) {
            setSelectedFamilyId(null);
            setSelectedStudentId(null);
            setSelectedStudentName("");
            setAssignStudentSearch("");
            setAssignFamilySearch("");
            setAssignError(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAssignOpen]);

    // ── Fetch families from API ───────────────────────────────────────────────
    // Only the newest request may fill the list: a slow early search must not
    // replace the results of what was typed after it.
    const fetchSeq = React.useRef(0);
    const fetchFamilies = React.useCallback(async (currentPage: number, search: string, types: FamilyFilterType[]) => {
        const seq = ++fetchSeq.current;
        setIsLoading(true);
        setError(null);
        try {
            const result = await familiesService.list({
                page: currentPage,
                limit: 10,
                search: search || undefined,
                types: types.length > 0 ? types : undefined,
            });
            if (seq !== fetchSeq.current) return;
            setFamilies(result.data);
            setMeta(result.meta);
        } catch {
            if (seq === fetchSeq.current) setError("Failed to load families. Please try again.");
        } finally {
            if (seq === fetchSeq.current) setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        setPage(1);
    }, [debouncedSearch, activeTypes]);

    useEffect(() => {
        fetchFamilies(page, debouncedSearch, activeTypes);
    }, [page, debouncedSearch, activeTypes, fetchFamilies, refreshTrigger]);

    // ── Create family state ───────────────────────────────────────────────────
    type CreateFamilyMode = "manual" | "from-student";
    const [createMode, setCreateMode] = useState<CreateFamilyMode>("manual");
    const [createHouseholdName, setCreateHouseholdName] = useState("");
    const [createPrimaryAddress, setCreatePrimaryAddress] = useState("");
    const [createEmail, setCreateEmail] = useState("");
    const [createPassword, setCreatePassword] = useState("");
    const [createStudentSearch, setCreateStudentSearch] = useState("");
    const [createStudentResults, setCreateStudentResults] = useState<StudentHit[]>([]);
    const [createSelectedStudent, setCreateSelectedStudent] = useState<StudentHit | null>(null);
    const [isCreating, setIsCreating] = useState(false);
    const [createError, setCreateError] = useState<string | null>(null);
    const debouncedCreateSearch = useDebounce(createStudentSearch, 350);

    const resetCreateModalState = () => {
        setCreateMode("manual");
        setCreateHouseholdName("");
        setCreatePrimaryAddress("");
        setCreateEmail("");
        setCreatePassword("");
        setCreateStudentSearch("");
        setCreateStudentResults([]);
        setCreateSelectedStudent(null);
        setCreateError(null);
    };

    useEffect(() => {
        if (createMode !== "from-student" || !debouncedCreateSearch) {
            setCreateStudentResults([]);
            return;
        }
        api.get('/v1/students', { params: { search: debouncedCreateSearch, limit: 8, fields: 'core,family' } })
            .then(r => setCreateStudentResults((r.data as { data: { items: StudentHit[] } }).data?.items ?? []))
            .catch(() => setCreateStudentResults([]));
    }, [debouncedCreateSearch, createMode]);

    const handleCreateFamily = async () => {
        setIsCreating(true);
        setCreateError(null);
        try {
            if (createMode === "manual") {
                const household_name = createHouseholdName.trim();
                if (!household_name) {
                    setCreateError("Household name is required.");
                    setIsCreating(false);
                    return;
                }
                if (createPassword && createPassword.length < 6) {
                    setCreateError("Password must be at least 6 characters.");
                    setIsCreating(false);
                    return;
                }
                await familiesService.create({
                    household_name,
                    primary_address: createPrimaryAddress.trim() || undefined,
                    email: createEmail.trim() || undefined,
                    password: createPassword || undefined,
                });
            } else {
                if (!createSelectedStudent) {
                    setCreateError("Please select a student.");
                    setIsCreating(false);
                    return;
                }
                const cc = createSelectedStudent.core?.cc_number
                    ? Number(createSelectedStudent.core.cc_number)
                    : createSelectedStudent.id;
                if (!cc) {
                    setCreateError("Could not determine student C.C. #.");
                    setIsCreating(false);
                    return;
                }
                await familiesService.initializeFromStudent(cc);
            }
            resetCreateModalState();
            setIsCreateFamilyModalOpen(false);
            fetchFamilies(page, debouncedSearch, activeTypes);
        } catch (err: any) {
            setCreateError(err?.response?.data?.message || "Failed to create family. Please try again.");
        } finally {
            setIsCreating(false);
        }
    };

    const canSubmitCreate =
        createMode === "manual"
            ? createHouseholdName.trim().length > 0
            : !!createSelectedStudent;

    // Reset create modal state when opened
    useEffect(() => {
        if (isCreateOpen) {
            resetCreateModalState();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isCreateOpen]);

    // ── Assign child state ────────────────────────────────────────────────────
    const [assignStudentSearch, setAssignStudentSearch] = useState("");
    const [assignFamilySearch, setAssignFamilySearch] = useState("");
    const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
    const [selectedStudentName, setSelectedStudentName] = useState("");
    const [isAssigning, setIsAssigning] = useState(false);
    const [assignError, setAssignError] = useState<string | null>(null);

    const handleAssignChild = async () => {
        if (!selectedStudentId || !selectedFamilyId) return;
        setIsAssigning(true);
        setAssignError(null);
        try {
            await familiesService.assignChild(selectedFamilyId, selectedStudentId);
            setIsChangeFamilyModalOpen(false);
            setSelectedStudentId(null);
            setSelectedStudentName("");
            setSelectedFamilyId(null);
            setAssignStudentSearch("");
            setAssignFamilySearch("");
            fetchFamilies(page, debouncedSearch, activeTypes);
        } catch {
            setAssignError("Failed to assign student. Please try again.");
        } finally {
            setIsAssigning(false);
        }
    };

    // Click outside listener
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as Element;
            if (target && typeof target.closest === 'function') {
                if (!target.closest('.action-menu-container')) {
                    setOpenActionRowId(null);
                }
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const FAMILY_TYPE_OPTIONS: { value: FamilyFilterType; label: string; description: string }[] = [
        { value: 'not_signed_up', label: 'Not Signed Up', description: 'No email or password set' },
        { value: 'signed_up', label: 'Signed Up', description: 'Has both email and password' },
        { value: 'email_only', label: 'Email Only', description: 'Email set, no password yet' },
        { value: 'no_children', label: 'No Children', description: 'No linked students' },
    ];

    const toggleType = (t: FamilyFilterType) =>
        setActiveTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);

    return (
        <div className="space-y-6 w-full">
            {/* Search + Filters */}
            <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                    {/* Search */}
                    <div className="relative flex-1 min-w-[260px]">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                        <input
                            type="text"
                            placeholder={STUDENT_SEARCH_PLACEHOLDER}
                            className="w-full h-11 pl-10 pr-10 text-sm font-semibold bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-zinc-400"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                        {searchQuery && (
                            <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 text-zinc-400 hover:text-zinc-655">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    {activeTypes.length > 0 && (
                        <button
                            onClick={() => setActiveTypes([])}
                            className="h-11 px-3 text-xs font-semibold text-zinc-500 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 flex items-center gap-1.5 transition-colors"
                        >
                            <X className="h-3 w-3" /> Clear
                        </button>
                    )}
                </div>
                {/* Type filter chips */}
                <div className="flex flex-wrap gap-2">
                    {FAMILY_TYPE_OPTIONS.map(opt => {
                        const active = activeTypes.includes(opt.value);
                        return (
                            <button
                                key={opt.value}
                                onClick={() => toggleType(opt.value)}
                                title={opt.description}
                                className={`h-8 px-3 rounded-xl text-xs font-bold border transition-all ${
                                    active
                                        ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                                        : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800 hover:border-violet-400 hover:text-violet-600'
                                }`}
                            >
                                {opt.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Content Area */}
            <div className={`w-full transition-opacity duration-200 ${isLoading ? 'opacity-60 pointer-events-none' : 'opacity-100'}`}>
                {error ? (
                    <div className="py-12 text-center text-red-500">{error}</div>
                ) : families.length === 0 && !isLoading ? (
                    <div className="flex flex-col items-center justify-center py-32 bg-zinc-50 dark:bg-zinc-900/10 border border-zinc-100 dark:border-zinc-800/50 rounded-2xl gap-4">
                        <div className="p-5 bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-100 dark:border-zinc-800 shadow-sm">
                            <Users className="h-8 w-8 text-zinc-300 dark:text-zinc-700" />
                        </div>
                        <div className="text-center">
                            <p className="font-bold text-zinc-700 dark:text-zinc-350">No families found</p>
                            <p className="text-sm text-zinc-400 mt-1">Try adjusting your search query</p>
                        </div>
                    </div>
                ) : (
                    <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {families.map((family) => {
                            const initials = family.household_name
                                ? family.household_name.split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()
                                : "?";
                            const colors = ["bg-violet-100 text-violet-700", "bg-blue-100 text-blue-700", "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700"];
                            const color = colors[family.household_name?.charCodeAt(0) % colors.length] ?? colors[0];
                            return (
                                <button
                                    key={family.id}
                                    onClick={() => setDetailFamilyId(family.id)}
                                    className="w-full text-left bg-white border border-zinc-100 rounded-2xl p-4 hover:shadow-md hover:border-zinc-200 transition-all duration-200 active:scale-[0.99]"
                                >
                                    <div className="flex items-start gap-3">
                                        {/* Avatar */}
                                        <div className={`rounded-full flex items-center justify-center font-bold text-xs ring-2 ring-white shadow-sm shrink-0 ${color}`} style={{ width: 44, height: 44 }}>
                                            {initials}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            {/* Name + ID */}
                                            <div className="flex items-start justify-between gap-2 flex-wrap">
                                                <p className="font-bold text-zinc-900 text-[14px] leading-tight truncate uppercase">{family.household_name}</p>
                                                <span className="text-[10px] font-mono font-bold text-zinc-400">#{family.id}</span>
                                            </div>
                                            {/* Guardian */}
                                            {family.primary_guardian && (
                                                <p className="mt-0.5 text-[11px] text-zinc-500 font-semibold truncate">
                                                    {family.primary_guardian.name}
                                                    {family.primary_guardian.cnic && (
                                                        <span className="text-zinc-400 font-mono"> · {family.primary_guardian.cnic}</span>
                                                    )}
                                                </p>
                                            )}
                                            {/* Contact chips */}
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {family.email && (
                                                    <span className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold truncate max-w-[160px]">
                                                        <Mail className="h-2.5 w-2.5 text-zinc-400 shrink-0" />{family.email}
                                                    </span>
                                                )}
                                                {family.primary_address && (
                                                    <span className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold truncate max-w-[160px]" title={family.primary_address}>
                                                        <MapPin className="h-2.5 w-2.5 text-zinc-400 shrink-0" />{family.primary_address}
                                                    </span>
                                                )}
                                            </div>
                                            {/* Students */}
                                            {family.students && family.students.length > 0 && (
                                                <div className="mt-1.5 flex flex-wrap gap-1">
                                                    {family.students.map((s) => (
                                                        <span key={s.cc} className="flex items-center gap-1 text-[10px] bg-zinc-50 border border-zinc-100 text-zinc-500 rounded-md px-1.5 py-0.5 font-bold uppercase tracking-tight">
                                                            <GraduationCap className="h-2.5 w-2.5 text-zinc-400" />{s.full_name}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Pagination */}
            {meta && meta.pages > 1 && (
                <div className="flex items-center justify-between pt-2">
                    <p className="text-[12px] text-zinc-400 dark:text-zinc-500">
                        Page <strong className="text-zinc-600 dark:text-zinc-400">{meta.page}</strong> of <strong className="text-zinc-600 dark:text-zinc-400">{meta.pages}</strong>
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setPage(p => Math.max(1, p - 1))}
                            disabled={!meta.hasPrev}
                            className="h-8 w-8 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        {Array.from({ length: Math.min(5, meta.pages) }, (_, i) => {
                            const p = meta.page <= 3 ? i + 1 : meta.page - 2 + i;
                            if (p < 1 || p > meta.pages) return null;
                            return (
                                <button key={p} onClick={() => setPage(p)} className={`h-8 w-8 text-[12px] font-bold rounded-xl transition-all ${p === meta.page ? "bg-primary text-white shadow-sm" : "border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900"}`}>
                                    {p}
                                </button>
                            );
                        })}
                        <button
                            onClick={() => setPage(p => Math.min(meta.pages, p + 1))}
                            disabled={!meta.hasNext}
                            className="h-8 w-8 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                </div>
            )}

            {/* Family Detail Modal */}
            {detailFamilyId !== null && access.can("view") && (
                <FamilyDetailModal
                    familyId={detailFamilyId}
                    onClose={() => setDetailFamilyId(null)}
                />
            )}

            {/* Create Family Modal — manual or from-student */}
            {isCreateFamilyModalOpen && access.can("create") && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
                    <div className="bg-white dark:bg-zinc-950 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col animate-in zoom-in-95 duration-200 max-h-[90vh]">
                        {/* Header */}
                        <div className="px-6 py-4 border-b flex justify-between items-center bg-gradient-to-r from-violet-600 to-indigo-600 shrink-0">
                            <div className="flex items-center gap-3">
                                <div className="h-8 w-8 rounded-xl bg-white/20 flex items-center justify-center">
                                    <UserPlus className="h-4 w-4 text-white" />
                                </div>
                                <div>
                                    <h3 className="font-bold text-white">Create New Family</h3>
                                    <p className="text-[10px] text-white/70">Create a household, or seed one from a student&apos;s guardians</p>
                                </div>
                            </div>
                            <button
                                onClick={() => { resetCreateModalState(); setIsCreateFamilyModalOpen(false); }}
                                className="h-7 w-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                            >
                                <X className="h-3.5 w-3.5 text-white" />
                            </button>
                        </div>

                        <div className="p-6 space-y-4 overflow-y-auto">
                            {/* Mode toggle */}
                            <div className="flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                                <button
                                    type="button"
                                    onClick={() => { setCreateMode("manual"); setCreateError(null); }}
                                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                                        createMode === "manual"
                                            ? "bg-white dark:bg-zinc-800 text-violet-700 dark:text-violet-300 shadow-sm"
                                            : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                                    }`}
                                >
                                    Manual household
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setCreateMode("from-student"); setCreateError(null); }}
                                    className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                                        createMode === "from-student"
                                            ? "bg-white dark:bg-zinc-800 text-violet-700 dark:text-violet-300 shadow-sm"
                                            : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                                    }`}
                                >
                                    From student
                                </button>
                            </div>

                            {/* How it works */}
                            <div className="flex items-start gap-3 p-3 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900 rounded-xl">
                                <AlertCircle className="h-4 w-4 text-indigo-500 shrink-0 mt-0.5" />
                                <p className="text-[11px] text-indigo-700 dark:text-indigo-300 leading-relaxed">
                                    {createMode === "manual" ? (
                                        <>
                                            Create an empty household with just a name. You can attach students later using <strong>Change Family</strong>. Guardians are linked through students, not set here.
                                        </>
                                    ) : (
                                        <>
                                            Search for a student by <strong>name or C.C. #</strong>. The system will automatically build a family household using their existing guardian records (father, mother, address, home phone).
                                        </>
                                    )}
                                </p>
                            </div>

                            {createError && (
                                <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl">
                                    <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                                    <p className="text-xs text-red-700">{createError}</p>
                                </div>
                            )}

                            {createMode === "manual" ? (
                                <div className="space-y-3">
                                    <div>
                                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                                            Household name <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full px-3 py-2.5 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm bg-white dark:bg-zinc-900 transition-all"
                                            placeholder="e.g. Family of Ahmad"
                                            value={createHouseholdName}
                                            onChange={e => setCreateHouseholdName(e.target.value)}
                                            maxLength={100}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                                            Primary address
                                        </label>
                                        <input
                                            type="text"
                                            className="w-full px-3 py-2.5 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm bg-white dark:bg-zinc-900 transition-all"
                                            placeholder="Optional"
                                            value={createPrimaryAddress}
                                            onChange={e => setCreatePrimaryAddress(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                                            Email <span className="text-zinc-400 font-medium">(parent portal)</span>
                                        </label>
                                        <input
                                            type="email"
                                            className="w-full px-3 py-2.5 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm bg-white dark:bg-zinc-900 transition-all"
                                            placeholder="Optional"
                                            value={createEmail}
                                            onChange={e => setCreateEmail(e.target.value)}
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                                            Password <span className="text-zinc-400 font-medium">(min 6 if set)</span>
                                        </label>
                                        <input
                                            type="password"
                                            className="w-full px-3 py-2.5 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm bg-white dark:bg-zinc-900 transition-all"
                                            placeholder="Optional"
                                            value={createPassword}
                                            onChange={e => setCreatePassword(e.target.value)}
                                            autoComplete="new-password"
                                        />
                                    </div>
                                </div>
                            ) : (
                                /* Student search */
                                <div>
                                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">Select Student <span className="text-red-500">*</span></label>
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                                        <input
                                            type="text"
                                            className="w-full pl-9 pr-4 py-2.5 border border-zinc-200 dark:border-zinc-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500 text-sm bg-white dark:bg-zinc-900 transition-all"
                                            placeholder="Search by name, C.C. # or G.R. #..."
                                            value={createStudentSearch}
                                            onChange={e => { setCreateStudentSearch(e.target.value); setCreateSelectedStudent(null); }}
                                        />
                                    </div>

                                    {/* Results dropdown */}
                                    {createStudentResults.length > 0 && !createSelectedStudent && (
                                        <div className="mt-1 border border-zinc-200 dark:border-zinc-700 rounded-xl bg-white dark:bg-zinc-900 shadow-lg max-h-52 overflow-y-auto divide-y divide-zinc-100 dark:divide-zinc-800">
                                            {createStudentResults.map(s => {
                                                const name = s.core?.full_name ?? `${s.core?.first_name ?? ''} ${s.core?.last_name ?? ''}`.trim();
                                                const cc = s.core?.cc_number;
                                                const currentFamily = s.family?.household_name;
                                                return (
                                                    <button
                                                        key={s.id}
                                                        type="button"
                                                        className="w-full text-left px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors flex items-center justify-between gap-4"
                                                        onClick={() => {
                                                            setCreateSelectedStudent(s);
                                                            setCreateStudentSearch(name);
                                                            setCreateStudentResults([]);
                                                        }}
                                                    >
                                                        <div>
                                                            <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200 uppercase">{name}</p>
                                                            <p className="text-[10px] text-zinc-400 font-medium mt-0.5">C.C. # {cc ?? '—'}</p>
                                                        </div>
                                                        {currentFamily ? (
                                                            <span className="text-[9px] font-bold text-amber-600 bg-amber-50 border border-amber-100 px-2 py-0.5 rounded-full shrink-0">Has family</span>
                                                        ) : (
                                                            <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-full shrink-0">No family</span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Selected chip */}
                                    {createSelectedStudent && (
                                        <div className="mt-2 flex items-center gap-2 px-3 py-2.5 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-800 rounded-xl">
                                            <div className="h-6 w-6 rounded-lg bg-violet-500 flex items-center justify-center shrink-0">
                                                <GraduationCap className="h-3.5 w-3.5 text-white" />
                                            </div>
                                            <div className="flex-1">
                                                <p className="text-xs font-bold text-violet-800 dark:text-violet-200 uppercase">
                                                    {createSelectedStudent.core?.full_name ?? `${createSelectedStudent.core?.first_name} ${createSelectedStudent.core?.last_name}`}
                                                </p>
                                                <p className="text-[10px] text-violet-500 font-medium">C.C. # {createSelectedStudent.core?.cc_number ?? '—'}</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => { setCreateSelectedStudent(null); setCreateStudentSearch(''); }}
                                                className="text-violet-400 hover:text-violet-600 transition-colors"
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="px-6 py-4 border-t bg-zinc-50 dark:bg-zinc-900 flex justify-end gap-3 shrink-0">
                            <button
                                type="button"
                                onClick={() => { resetCreateModalState(); setIsCreateFamilyModalOpen(false); }}
                                className="px-4 py-2 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={handleCreateFamily}
                                disabled={isCreating || !canSubmitCreate}
                                className="px-5 py-2 bg-violet-600 text-white rounded-xl text-sm font-bold hover:bg-violet-700 shadow-sm transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {isCreating ? (
                                    <><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Creating...</>
                                ) : (
                                    <><UserPlus className="h-3.5 w-3.5" /> Create Family</>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Change Student's Family Modal */}
            {isChangeFamilyModalOpen && access.can("assign_student") && (
                <AssignChildModal
                    studentSearch={assignStudentSearch}
                    setStudentSearch={setAssignStudentSearch}
                    familySearch={assignFamilySearch}
                    setFamilySearch={setAssignFamilySearch}
                    selectedStudentId={selectedStudentId}
                    setSelectedStudentId={setSelectedStudentId}
                    selectedStudentName={selectedStudentName}
                    setSelectedStudentName={setSelectedStudentName}
                    selectedFamilyId={selectedFamilyId}
                    setSelectedFamilyId={setSelectedFamilyId}
                    onAssign={handleAssignChild}
                    onClose={() => {
                        setIsChangeFamilyModalOpen(false);
                        setAssignStudentSearch("");
                        setAssignFamilySearch("");
                        setSelectedStudentId(null);
                        setSelectedStudentName("");
                        setSelectedFamilyId(null);
                        setAssignError(null);
                    }}
                    isAssigning={isAssigning}
                    error={assignError}
                />
            )}
        </div>
    );
}

function ActionItem({ icon, label, color = "text-zinc-700 dark:text-zinc-300", onClick }: { icon: ReactNode, label: string, color?: string, onClick?: () => void }) {
    return (
        <button onClick={onClick} className={`flex w-full items-center gap-2 px-4 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 dark:bg-zinc-800 ${color} transition-colors`}>
            <span className="h-4 w-4 opacity-70">{icon}</span>
            {label}
        </button>
    );
}

// ─── AssignChildModal ─────────────────────────────────────────────────────────

// Students API returns items in a nested shape: { id, core: {...}, family: {...} }
interface StudentHit {
    id: number;
    core?: {
        first_name: string;
        last_name: string;
        full_name: string;
        cc_number: string | null;
        gr_number: string | null;
    };
    family?: {
        household_name: string | null;
    } | null;
}

interface AssignChildModalProps {
    studentSearch: string;
    setStudentSearch: (v: string) => void;
    familySearch: string;
    setFamilySearch: (v: string) => void;
    selectedStudentId: number | null;
    setSelectedStudentId: (id: number | null) => void;
    selectedStudentName: string;
    setSelectedStudentName: (n: string) => void;
    selectedFamilyId: number | null;
    setSelectedFamilyId: (id: number | null) => void;
    onAssign: () => void;
    onClose: () => void;
    isAssigning: boolean;
    error: string | null;
}

function AssignChildModal({
    studentSearch, setStudentSearch,
    familySearch, setFamilySearch,
    selectedStudentId, setSelectedStudentId,
    selectedStudentName, setSelectedStudentName,
    selectedFamilyId, setSelectedFamilyId,
    onAssign, onClose, isAssigning, error,
}: AssignChildModalProps) {
    const debouncedStudentQ = useDebounce(studentSearch, 350);
    const debouncedFamilyQ = useDebounce(familySearch, 350);

    const [studentResults, setStudentResults] = useState<StudentHit[]>([]);
    const [selectedFamilyName, setSelectedFamilyName] = useState("");
    const [familyError, setFamilyError] = useState<string | null>(null);
    const [isLoadingFamily, setIsLoadingFamily] = useState(false);

    useEffect(() => {
        if (!debouncedStudentQ) { setStudentResults([]); return; }
        api.get('/v1/students', { params: { search: debouncedStudentQ, limit: 8, fields: 'core,family' } })
            .then(r => setStudentResults((r.data as { data: { items: StudentHit[] } }).data?.items ?? []))
            .catch(() => setStudentResults([]));
    }, [debouncedStudentQ]);

    useEffect(() => {
        const id = Number(debouncedFamilyQ.trim());
        if (!debouncedFamilyQ.trim() || isNaN(id)) {
            setSelectedFamilyId(null);
            setSelectedFamilyName("");
            setFamilyError(null);
            return;
        }

        setIsLoadingFamily(true);
        setFamilyError(null);
        familiesService.getById(id)
            .then(f => {
                setSelectedFamilyId(f.id);
                setSelectedFamilyName(f.household_name);
            })
            .catch(() => {
                setSelectedFamilyId(null);
                setSelectedFamilyName("");
                setFamilyError("Family ID not found");
            })
            .finally(() => {
                setIsLoadingFamily(false);
            });
    }, [debouncedFamilyQ, setSelectedFamilyId, setSelectedFamilyName]);

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white dark:bg-zinc-950 rounded-xl shadow-xl w-full max-w-4xl overflow-hidden flex flex-col h-[90vh] md:h-auto md:max-h-[85vh]">
                <div className="px-6 py-4 border-b flex justify-between items-center bg-zinc-50 dark:bg-zinc-900 flex-shrink-0">
                    <h3 className="font-semibold text-lg text-zinc-900 dark:text-zinc-100">Change Student&apos;s Family</h3>
                    <button onClick={onClose} className="text-zinc-400 hover:text-zinc-600 dark:text-zinc-400">✕</button>
                </div>
                <div className="p-6 flex-1 overflow-y-auto bg-zinc-50 dark:bg-zinc-900/50">
                    <p className="text-zinc-500 dark:text-zinc-400 text-sm mb-6">Search for a student and select a target household to move them to.</p>
                    {error && <p className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

                    {/* Student search */}
                    <div className="mb-6">
                        <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Select Student to Move</label>
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                            <input
                                type="text"
                                className="w-full pl-9 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-1 border-zinc-300 dark:border-zinc-700 focus:ring-primary focus:border-primary text-sm shadow-sm bg-white dark:bg-zinc-950"
                                placeholder="Search by name, C.C. #, or G.R. #..."
                                value={studentSearch}
                                onChange={e => setStudentSearch(e.target.value)}
                            />
                        </div>
                        {studentResults.length > 0 && (
                            <div className="mt-1 border rounded-lg bg-white dark:bg-zinc-950 shadow-lg z-10 max-h-44 overflow-y-auto divide-y divide-zinc-100">
                                {studentResults.map(s => (
                                    <button
                                        key={s.id}
                                        className="w-full text-left px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-900 dark:bg-zinc-900 flex items-center justify-between"
                                        onClick={() => {
                                            setSelectedStudentId(s.id);
                                            setSelectedStudentName(s.core?.full_name ?? `${s.core?.first_name ?? ''} ${s.core?.last_name ?? ''}`.trim());
                                            setStudentSearch("");
                                            setStudentResults([]);
                                        }}
                                    >
                                        <span className="font-medium text-zinc-800 dark:text-zinc-200 text-xs">{s.core?.full_name ?? `${s.core?.first_name} ${s.core?.last_name}`}</span>
                                        <span className="text-zinc-400 text-[10px]">{s.core?.cc_number ?? '—'} | {s.family?.household_name ?? "No family"}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                        {selectedStudentId && (
                            <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg">
                                <span className="text-xs font-medium text-blue-800">✔ Selected: {selectedStudentName}</span>
                                <button onClick={() => { setSelectedStudentId(null); setSelectedStudentName(""); }} className="ml-auto text-blue-400 hover:text-blue-600 text-xs">✕</button>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* To Column */}
                        <div className="bg-white dark:bg-zinc-950 border rounded-xl p-5 shadow-sm md:col-span-2">
                            <h4 className="font-semibold text-zinc-800 dark:text-zinc-200 mb-4 flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> Target Family
                            </h4>
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                                <input
                                    type="text"
                                    className="w-full pl-9 pr-4 py-2 border rounded-lg focus:outline-none focus:ring-1 border-emerald-300 focus:ring-emerald-500 focus:border-emerald-500 text-sm bg-white dark:bg-zinc-950"
                                    placeholder="Enter Target Family ID..."
                                    value={familySearch}
                                    onChange={e => setFamilySearch(e.target.value)}
                                />
                            </div>
                            {isLoadingFamily && (
                                <p className="mt-2 text-xs text-zinc-500 flex items-center gap-1.5">
                                    <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Fetching family details...
                                </p>
                            )}
                            {familyError && (
                                <p className="mt-2 text-xs text-red-600">{familyError}</p>
                            )}
                            {selectedFamilyId && !isLoadingFamily && (
                                <div className="mt-2 flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                                    <span className="text-xs font-medium text-emerald-800">✔ Selected: {selectedFamilyName} (ID: {selectedFamilyId})</span>
                                    <button onClick={() => { setSelectedFamilyId(null); setSelectedFamilyName(""); setFamilySearch(""); }} className="ml-auto text-emerald-400 hover:text-emerald-600 text-xs">✕</button>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                <div className="px-6 py-4 border-t bg-zinc-50 dark:bg-zinc-900 flex justify-end gap-3 flex-shrink-0">
                    <button onClick={onClose} className="px-5 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 dark:bg-zinc-800 font-medium text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-950 shadow-sm transition-colors">Cancel</button>
                    <button
                        onClick={onAssign}
                        disabled={!selectedStudentId || !selectedFamilyId || isAssigning}
                        className="px-5 py-2 bg-primary text-white rounded-lg text-sm hover:bg-primary/90 font-medium shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    >{isAssigning ? "Moving..." : "Execute Move"}</button>
                </div>
            </div>
        </div>
    );
}
