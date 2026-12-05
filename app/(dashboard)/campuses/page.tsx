"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Building2, Save, Loader2, RefreshCw, AlertCircle, CheckCircle, Plus, Trash2, X, ChevronDown, ChevronRight, GraduationCap, ToggleLeft, ToggleRight, LayoutGrid, MapPin, Phone, ShieldAlert, FileText, Hash } from "lucide-react";
import { campusesService, Campus, CampusClassInfo, SectionInfo, UAN_PATTERN, formatUan, GR_PREFIX_PATTERN, GR_PREFIX_MAX, formatGrPrefix, describeGrSeries } from "@/lib/campuses.service";
import { useDeleteGuard } from "@/hooks/use-delete-guard";
import { useCampusesAccess } from "@/hooks/use-campuses-access";
import { DocumentFooterEditor } from "./_components/DocumentFooterEditor";
import { SubCampusesSection } from "./_components/SubCampusesSection";

function toUpperName(str: string): string {
    return str.toUpperCase();
}

function grPrefixChanged(original: Campus | undefined, updated: Campus): boolean {
    return (original?.gr_prefix ?? "") !== (updated.gr_prefix ?? "");
}

/** TAFSD-672: what a blank Student G.R. prefix means today, for its placeholder. */
function grPrefixPlaceholder(campus: Campus): string {
    if (campus.legacy_gr_prefix === undefined) return "e.g. K-1-";
    return `${describeGrSeries(campus.legacy_gr_prefix)} (current)`;
}

export default function CampusesPage() {
    const access = useCampusesAccess();
    const [campuses, setCampuses] = useState<Campus[]>([]);
    const [originalCampuses, setOriginalCampuses] = useState<Campus[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [isConfiguring, setIsConfiguring] = useState(false);

    // State for Configuration Panel
    const [configCampusId, setConfigCampusId] = useState<number | null>(null);
    const [classOptions, setClassOptions] = useState<CampusClassInfo[]>([]);
    const [sectionOptions, setSectionOptions] = useState<SectionInfo[]>([]);
    const [selectedClassId, setSelectedClassId] = useState<Record<number, string>>({});
    const [selectedSectionId, setSelectedSectionId] = useState<Record<string, string>>({}); // key: campusId-classId

    // TAFSD-603: the campus whose document footer is open in the editor.
    const [footerCampusId, setFooterCampusId] = useState<number | null>(null);

    // State for Add Modal
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isAdding, setIsAdding] = useState(false);
    const [newCampus, setNewCampus] = useState({ campus_code: "", campus_name: "", address: "", uan_number: "", campus_prefix: "" });

    // State for Delete Confirmation
    const [deleteId, setDeleteId] = useState<number | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);
    const deleteGuard = useDeleteGuard("campuses");
    const [confirmRemoveClass, setConfirmRemoveClass] = useState<{ campusId: number; classId: number; className: string } | null>(null);
    const [confirmRemoveSection, setConfirmRemoveSection] = useState<{ campusId: number; classId: number; sectionId: number; sectionName: string } | null>(null);

    const fetchCampuses = async () => {
        setIsLoading(true);
        setError(null);
        try {
            const [data, cOptions, sOptions] = await Promise.all([
                campusesService.list(),
                campusesService.listAllClasses(),
                campusesService.listAllSections()
            ]);
            setCampuses(data);
            setOriginalCampuses(JSON.parse(JSON.stringify(data)));
            setClassOptions(cOptions);
            setSectionOptions(sOptions);
        } catch (err: any) {
            console.error("Error fetching data:", err);
            setError("Failed to load data. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchCampuses();
    }, []);

    const handleChange = (id: number, field: keyof Campus, value: string) => {
        setCampuses(prev =>
            prev.map(c =>
                c.id === id ? { ...c, [field]: value } : c
            )
        );
        if (successMessage) setSuccessMessage(null);
    };

    const updateLocalCampus = (updatedCampus: Campus) => {
        setCampuses(prev => prev.map(c => c.id === updatedCampus.id ? updatedCampus : c));
        // Also update original campuses so the "Save Changes" button state is accurate for basic fields
        setOriginalCampuses(prev => prev.map(c => c.id === updatedCampus.id ? JSON.parse(JSON.stringify(updatedCampus)) : c));
    };

    const handleSave = async () => {
        if (!access.can("edit")) return;
        setError(null);
        setSuccessMessage(null);
        const badUan = campuses.find((c) => c.uan_number && !UAN_PATTERN.test(c.uan_number));
        if (badUan) {
            setError(`The UAN for ${badUan.campus_name} must be written as 111-XXX-XXX (nine digits).`);
            return;
        }
        const badGr = campuses.find((c) => c.gr_prefix && !GR_PREFIX_PATTERN.test(c.gr_prefix));
        if (badGr) {
            setError(`The student G.R. prefix for ${badGr.campus_name} must be letters/digits in parts joined by hyphens, ending with a hyphen (e.g. K-1-), or blank.`);
            return;
        }
        setIsSaving(true);

        // Filter campuses that are completely new (no ID) or have modified basic fields
        const itemsToSave = campuses.map(updated => {
            const original = originalCampuses.find(o => o.id === updated.id);
            const isModified = !original ||
                original.campus_code !== updated.campus_code ||
                original.campus_name !== updated.campus_name ||
                original.address !== updated.address ||
                (original.uan_number ?? "") !== (updated.uan_number ?? "") ||
                original.campus_prefix !== updated.campus_prefix ||
                grPrefixChanged(original, updated);

            if (isModified) {
                return {
                    id: updated.id > 0 ? updated.id : undefined,
                    campus_code: updated.campus_code,
                    campus_name: updated.campus_name,
                    address: updated.address,
                    uan_number: updated.uan_number ?? "",
                    campus_prefix: updated.campus_prefix,
                    // TAFSD-672: sent only when edited; '' puts the campus back on its legacy series.
                    ...(grPrefixChanged(original, updated) ? { gr_prefix: updated.gr_prefix ?? "" } : {}),
                };
            }
            return null;
        }).filter(Boolean) as any[];

        if (itemsToSave.length === 0) {
            setSuccessMessage("No changes to save.");
            setIsSaving(false);
            return;
        }

        try {
            await campusesService.bulkUpdate({ items: itemsToSave });
            setSuccessMessage(`Successfully saved ${itemsToSave.length} records.`);
            await fetchCampuses();
        } catch (err: any) {
            console.error("Error saving data:", err);
            const errMsg = err.response?.data?.message || "Failed to save changes.";
            setError(Array.isArray(errMsg) ? errMsg.join("; ") : errMsg);
        } finally {
            setIsSaving(false);
        }
    };

    const handleAddCampus = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!access.can("create")) return;
        setError(null);
        if (newCampus.uan_number && !UAN_PATTERN.test(newCampus.uan_number)) {
            setError("The UAN must be written as 111-XXX-XXX (nine digits).");
            return;
        }
        setIsAdding(true);
        try {
            await campusesService.create({ ...newCampus, uan_number: newCampus.uan_number || undefined });
            setSuccessMessage("Campus added successfully.");
            setIsAddModalOpen(false);
            setNewCampus({ campus_code: "", campus_name: "", address: "", uan_number: "", campus_prefix: "" });
            fetchCampuses();
        } catch (err: any) {
            const errMsg = err.response?.data?.message || "Failed to add campus.";
            setError(Array.isArray(errMsg) ? errMsg.join("; ") : errMsg);
        } finally {
            setIsAdding(false);
        }
    };

    const handleDelete = async () => {
        if (!access.can("delete")) return;
        if (deleteId === null) return;
        await deleteGuard.check(deleteId);
        if (!deleteGuard.canDelete) {
            const deps = deleteGuard.dependencies ?? {};
            const details = Object.entries(deps).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${k}`).join(", ");
            setDeleteError(`Cannot delete: ${details || "has dependencies"}. Remove them first.`);
            return;
        }
        setIsDeleting(true);
        setDeleteError(null);
        try {
            await campusesService.delete(deleteId);
            setSuccessMessage("Campus deleted successfully.");
            setDeleteId(null);
            deleteGuard.reset();
            fetchCampuses();
        } catch (err: any) {
            const errMsg = err.response?.data?.message || "Failed to delete campus.";
            setDeleteError(Array.isArray(errMsg) ? errMsg.join("; ") : errMsg);
        } finally {
            setIsDeleting(false);
        }
    };

    // --- Class Management Handlers ---

    const handleAddClass = async (campusId: number) => {
        if (!access.can("classes.manage")) return;
        const classId = parseInt(selectedClassId[campusId]);
        if (!classId) return;

        setIsConfiguring(true);
        try {
            const updatedCampus = await campusesService.upsertCampusClass(campusId, classId);
            setSuccessMessage("Class added to campus.");
            updateLocalCampus(updatedCampus);
            setSelectedClassId(prev => ({ ...prev, [campusId]: "" }));
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to add class.");
        } finally {
            setIsConfiguring(false);
        }
    };

    const handleRemoveClass = async (campusId: number, classId: number) => {
        if (!access.can("classes.manage")) return;
        setIsConfiguring(true);
        try {
            const updatedCampus = await campusesService.removeClassFromCampus(campusId, classId);
            setSuccessMessage("Class removed from campus.");
            updateLocalCampus(updatedCampus);
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to remove class.");
        } finally {
            setIsConfiguring(false);
        }
    };

    // --- Section Management Handlers ---

    const handleAddSection = async (campusId: number, classId: number) => {
        if (!access.can("classes.manage")) return;
        const comboKey = `${campusId}-${classId}`;
        const sectionId = parseInt(selectedSectionId[comboKey]);
        if (!sectionId) return;

        setIsConfiguring(true);
        try {
            const updatedCampus = await campusesService.upsertCampusSection(campusId, classId, sectionId);
            setSuccessMessage("Section added.");
            updateLocalCampus(updatedCampus);
            setSelectedSectionId(prev => ({ ...prev, [comboKey]: "" }));
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to add section.");
        } finally {
            setIsConfiguring(false);
        }
    };

    const handleRemoveSection = async (campusId: number, classId: number, sectionId: number) => {
        if (!access.can("classes.manage")) return;
        setIsConfiguring(true);
        try {
            const updatedCampus = await campusesService.removeSectionFromCampus(campusId, classId, sectionId);
            setSuccessMessage("Section removed.");
            updateLocalCampus(updatedCampus);
        } catch (err: any) {
            setError(err.response?.data?.message || "Failed to remove section.");
        } finally {
            setIsConfiguring(false);
        }
    };

    const hasChanges = JSON.stringify(campuses.map(c => ({ id: c.id, code: c.campus_code, name: c.campus_name, address: c.address, uan: c.uan_number ?? "", prefix: c.campus_prefix, gr: c.gr_prefix ?? "" }))) !==
        JSON.stringify(originalCampuses.map(c => ({ id: c.id, code: c.campus_code, name: c.campus_name, address: c.address, uan: c.uan_number ?? "", prefix: c.campus_prefix, gr: c.gr_prefix ?? "" })));

    const activeCampus = campuses.find(c => c.id === configCampusId);
    // What a sub-campus inherits is the campus as saved, not an unsaved card edit.
    const savedActiveCampus = originalCampuses.find(c => c.id === configCampusId);
    const footerCampus = campuses.find(c => c.id === footerCampusId);

    // The footer saves on its own, so it never counts as an unsaved card edit.
    const onFooterSaved = (id: number, lines: string[]) => {
        const set = (list: Campus[]) => list.map((c) => (c.id === id ? { ...c, document_footer: lines } : c));
        setCampuses(set);
        setOriginalCampuses(set);
        setFooterCampusId(null);
        setSuccessMessage(lines.length ? "Document footer saved." : "Document footer cleared: each document prints its own.");
        setTimeout(() => setSuccessMessage(null), 3000);
    };

    return (
        <div className="space-y-6 relative pb-20 max-w-7xl mx-auto">
            {/* Destructive setup warning */}
            <div className="flex items-center gap-3 px-4 py-3 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-2xl text-indigo-700 dark:text-indigo-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <p className="text-[11px] font-bold">Setup zone — campuses are referenced by students, staff, and classes. Deletions are blocked if active dependencies exist.</p>
            </div>
            {/* Header Section */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Campus Management</h1>
                    <p className="text-zinc-500 dark:text-zinc-400 mt-1 flex items-center gap-2">
                        <Building2 className="h-4 w-4" />
                        Configure branches, classes, and academic sections.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={fetchCampuses}
                        disabled={isLoading || isSaving}
                        className="inline-flex items-center justify-center h-10 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 font-medium rounded-xl shadow-sm transition-all active:scale-95 disabled:opacity-50"
                    >
                        <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? 'animate-spin' : ''}`} />
                        Refresh
                    </button>
                    <Link
                        href="/campuses/class-setup"
                        className="inline-flex items-center justify-center h-10 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300 font-medium rounded-xl shadow-sm transition-all active:scale-95"
                    >
                        <GraduationCap className="h-4 w-4 mr-2 text-primary" />
                        Class Setup
                    </Link>
                    <Link
                        href="/campuses/section-setup"
                        className="inline-flex items-center justify-center h-10 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300 font-medium rounded-xl shadow-sm transition-all active:scale-95"
                    >
                        <LayoutGrid className="h-4 w-4 mr-2 text-secondary" />
                        Section Setup
                    </Link>
                    {access.can("create") && (
                        <button
                            onClick={() => setIsAddModalOpen(true)}
                            className="inline-flex items-center justify-center h-10 px-6 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold rounded-xl shadow-sm transition-all active:scale-95"
                        >
                            <Plus className="h-4 w-4 mr-2" />
                            New Campus
                        </button>
                    )}
                    {hasChanges && access.can("edit") && (
                        <>
                            <button
                                onClick={handleSave}
                                disabled={isLoading || isSaving}
                                className="inline-flex items-center justify-center h-10 px-6 bg-primary hover:bg-primary/90 text-white font-semibold rounded-xl shadow-md shadow-primary/20 transition-all active:scale-95"
                            >
                                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                                Save Changes
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Notifications */}
            <div className="space-y-3">
                {error && (
                    <div className="flex items-center gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm animate-in fade-in slide-in-from-top-2 duration-300">
                        <AlertCircle className="h-5 w-5 text-rose-500 flex-shrink-0" />
                        <p className="flex-1">{error}</p>
                        <button onClick={() => setError(null)} className="text-rose-400 hover:text-rose-600"><X className="h-4 w-4" /></button>
                    </div>
                )}
                {successMessage && (
                    <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm animate-in fade-in slide-in-from-top-2 duration-300">
                        <CheckCircle className="h-5 w-5 text-emerald-600 flex-shrink-0" />
                        <p className="flex-1">{successMessage}</p>
                        <button onClick={() => setSuccessMessage(null)} className="text-emerald-400 hover:text-emerald-600"><X className="h-4 w-4" /></button>
                    </div>
                )}
            </div>

            {/* Main Content Grid */}
            {isLoading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3].map(i => (
                        <div key={i} className="h-48 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl animate-pulse shadow-sm" />
                    ))}
                </div>
            ) : campuses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-32 bg-white dark:bg-zinc-950 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-3xl text-center">
                    <div className="p-4 bg-zinc-50 dark:bg-zinc-900 rounded-full mb-4">
                        <Building2 className="text-zinc-400 h-12 w-12" />
                    </div>
                    <h3 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">No Campuses Found</h3>
                    <p className="mt-2 text-zinc-500 dark:text-zinc-400 max-w-xs">Get started by creating your school's first campus or branch.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {campuses.map((item) => (
                        <div key={item.id} className="group bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-sm hover:shadow-xl hover:border-primary/20 transition-all duration-300 overflow-hidden flex flex-col">
                            <div className="p-6 flex-1">
                                <div className="flex items-start justify-between mb-4">
                                    <div className="p-3 bg-zinc-100 dark:bg-zinc-800 rounded-2xl group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                                        <Building2 className="h-6 w-6" />
                                    </div>
                                    <div className="flex items-center gap-1">
                                        {access.can("delete") && (
                                            <button
                                                type="button"
                                                onClick={() => setDeleteId(item.id)}
                                                className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                                                title="Delete Campus"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <div className="flex gap-2 items-center mb-1">
                                        <input
                                            type="text"
                                            value={item.campus_code}
                                            maxLength={10}
                                            onChange={(e) => handleChange(item.id, 'campus_code', e.target.value.toUpperCase())}
                                            className="text-xs font-mono font-bold tracking-widest text-primary/70 bg-transparent border-none p-0 focus:ring-0 uppercase w-20"
                                            placeholder="CODE"
                                        />
                                        <span className="text-zinc-300">|</span>
                                        <input
                                            type="text"
                                            value={item.campus_prefix || ""}
                                            maxLength={10}
                                            onChange={(e) => handleChange(item.id, 'campus_prefix', e.target.value)}
                                            className="text-xs font-mono font-bold tracking-widest text-zinc-500 bg-transparent border-none p-0 focus:ring-0 placeholder:text-zinc-300 w-24"
                                            placeholder="EMP"
                                            title="Employee code prefix (e.g. GEJ) — not student G.R."
                                        />
                                    </div>
                                    <input
                                        type="text"
                                        value={toUpperName(item.campus_name)}
                                        onChange={(e) => handleChange(item.id, 'campus_name', toUpperName(e.target.value))}
                                        className="w-full text-xl font-bold text-zinc-900 dark:text-zinc-100 bg-transparent border-none p-0 focus:ring-0 block"
                                        placeholder="Campus Name"
                                    />
                                    <div className="flex items-start gap-2 pt-1">
                                        <MapPin className="h-3.5 w-3.5 text-zinc-400 mt-1 flex-shrink-0" />
                                        <textarea
                                            value={item.address || ""}
                                            onChange={(e) => handleChange(item.id, 'address', e.target.value)}
                                            className="w-full text-xs text-zinc-500 dark:text-zinc-400 bg-transparent border-none p-0 focus:ring-0 resize-none min-h-[40px]"
                                            placeholder="Add address..."
                                            rows={2}
                                        />
                                    </div>
                                    {/* TAFSD-549: printed on the campus's statements of entry and admit cards. */}
                                    <div className="flex items-center gap-2">
                                        <Phone className="h-3.5 w-3.5 text-zinc-400 flex-shrink-0" />
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            value={item.uan_number || ""}
                                            maxLength={11}
                                            onChange={(e) => handleChange(item.id, 'uan_number', formatUan(e.target.value))}
                                            className={`w-full text-xs bg-transparent border-none p-0 focus:ring-0 font-mono ${item.uan_number && !UAN_PATTERN.test(item.uan_number) ? "text-red-600" : "text-zinc-500 dark:text-zinc-400"}`}
                                            placeholder="UAN 111-XXX-XXX"
                                            aria-label="UAN number"
                                            title="UAN number as 111-XXX-XXX, printed on this campus's statements of entry and admit cards"
                                        />
                                    </div>
                                    {/* TAFSD-672: the campus's student G.R. series. Blank: the legacy series still applies. */}
                                    <div className="flex items-center gap-2">
                                        <Hash className="h-3.5 w-3.5 text-zinc-400 flex-shrink-0" />
                                        <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest whitespace-nowrap">Student G.R. prefix</span>
                                        <input
                                            type="text"
                                            value={item.gr_prefix ?? ""}
                                            maxLength={GR_PREFIX_MAX}
                                            onChange={(e) => handleChange(item.id, 'gr_prefix', formatGrPrefix(e.target.value))}
                                            className={`w-full text-xs bg-transparent border-none p-0 focus:ring-0 font-mono uppercase placeholder:normal-case placeholder:text-zinc-400 ${item.gr_prefix && !GR_PREFIX_PATTERN.test(item.gr_prefix) ? "text-red-600" : "text-zinc-500 dark:text-zinc-400"}`}
                                            placeholder={grPrefixPlaceholder(item)}
                                            aria-label="Student G.R. prefix"
                                            title="Student G.R. series for new students, e.g. K-1-: letters/digits in parts joined by hyphens, ending with a hyphen. Blank keeps the current series. Not the employee code prefix."
                                        />
                                    </div>
                                </div>

                                <div className="mt-6 flex items-center gap-4 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 rounded-full">
                                        <GraduationCap className="h-3.5 w-3.5" />
                                        {item.offered_classes?.length || 0} Classes
                                    </div>
                                    <div className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 rounded-full">
                                        <LayoutGrid className="h-3.5 w-3.5" />
                                        {item.offered_classes?.reduce((acc, cc) => acc + (cc.sections?.length || 0), 0) || 0} Sections
                                    </div>
                                </div>
                            </div>

                            <div className="p-4 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 flex flex-wrap items-center justify-end gap-2">
                                <span className="mr-auto text-[10px] font-mono text-zinc-400 uppercase tracking-tighter whitespace-nowrap">ID: #{item.id}</span>
                                <button
                                    onClick={() => setFooterCampusId(item.id)}
                                    aria-label={`Document footer for ${item.campus_name}`}
                                    title={item.document_footer?.length ? item.document_footer.join("\n") : "No footer set: each document prints its own"}
                                    className="whitespace-nowrap px-3 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold rounded-xl hover:border-primary hover:text-primary shadow-sm active:scale-95 transition-all flex items-center gap-1.5"
                                >
                                    <FileText className="h-3.5 w-3.5" />
                                    Document Footer
                                    <span className={`h-1.5 w-1.5 rounded-full ${item.document_footer?.length ? "bg-emerald-500" : "bg-zinc-300"}`} />
                                </button>
                                <button
                                    onClick={() => setConfigCampusId(item.id)}
                                    className="whitespace-nowrap px-4 py-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 text-xs font-bold rounded-xl hover:border-primary hover:text-primary shadow-sm active:scale-95 transition-all flex items-center gap-2"
                                >
                                    Manage Classes
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Configuration Side Drawer */}
            {configCampusId && activeCampus && (
                <>
                    <div
                        className="fixed inset-0 bg-zinc-950/20 backdrop-blur-sm z-40 animate-in fade-in duration-300"
                        onClick={() => setConfigCampusId(null)}
                    />
                    <div className="fixed inset-y-0 right-0 w-full sm:w-[500px] bg-white dark:bg-zinc-950 shadow-2xl z-50 animate-in slide-in-from-right duration-500 ease-out border-l border-zinc-200 dark:border-zinc-800 flex flex-col">
                        {/* Drawer Header */}
                        <div className="p-6 border-b border-zinc-100 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/50">
                            <div>
                                <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">{toUpperName(activeCampus.campus_name)}</h2>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono uppercase tracking-widest flex items-center gap-1.5">
                                    <MapPin className="h-3 w-3" />
                                    {activeCampus.address || "NO ADDRESS SET"}
                                </p>
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 font-mono uppercase tracking-widest flex items-center gap-1.5">
                                    <Phone className="h-3 w-3" />
                                    {activeCampus.uan_number ? `UAN ${activeCampus.uan_number}` : "NO UAN SET"}
                                </p>
                            </div>
                            <button
                                onClick={() => setConfigCampusId(null)}
                                className="p-2 hover:bg-zinc-200 rounded-full transition-colors"
                            >
                                <X className="h-5 w-5 text-zinc-500 dark:text-zinc-400" />
                            </button>
                        </div>

                        {/* Drawer content with internal scroll */}
                        <div className="flex-1 overflow-y-auto p-6 space-y-8 custom-scrollbar">
                            {/* Inventory Section */}
                            <section>
                                <div className="flex items-center gap-2 mb-4">
                                    <div className="h-1 w-4 bg-primary rounded-full" />
                                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">Active Classes</h3>
                                </div>

                                {!activeCampus.offered_classes?.length ? (
                                    <div className="text-center py-12 bg-zinc-50 dark:bg-zinc-900 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-3xl">
                                        <GraduationCap className="h-10 w-10 text-zinc-300 mx-auto mb-3" />
                                        <p className="text-zinc-500 dark:text-zinc-400 text-sm">No classes assigned yet.</p>
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 gap-4">
                                        {activeCampus.offered_classes.map((cc) => (
                                            <div key={cc.id} className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden hover:border-primary/30 transition-all shadow-sm group/class">
                                                <div className="p-4 flex items-center justify-between border-b border-zinc-100 bg-zinc-50 dark:bg-zinc-900/30">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-2 bg-white dark:bg-zinc-950 rounded-xl shadow-sm border border-zinc-100 text-primary">
                                                            <GraduationCap className="h-5 w-5" />
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-zinc-900 dark:text-zinc-100 text-sm leading-tight">{cc.description}</p>
                                                            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 font-mono mt-0.5">{cc.class_code} · {cc.academic_system}</p>
                                                        </div>
                                                    </div>
                                                    {access.can("classes.manage") && (
                                                        <button
                                                            onClick={() => setConfirmRemoveClass({ campusId: activeCampus.id, classId: cc.id, className: cc.description })}
                                                            disabled={isConfiguring}
                                                            className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all disabled:opacity-30"
                                                        >
                                                            {isConfiguring ? <Loader2 className="h-4 w-4 animate-spin text-zinc-400" /> : <Trash2 className="h-4 w-4" />}
                                                        </button>
                                                    )}
                                                </div>

                                                <div className="p-4 space-y-4">
                                                    <div className="flex items-center justify-between">
                                                        <h4 className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Assigned Sections</h4>
                                                    </div>

                                                    <div className="flex flex-wrap gap-2">
                                                        {cc.sections?.map(cs => (
                                                            <div
                                                                key={cs.id}
                                                                className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-white dark:bg-zinc-950 hover:border-primary/30 transition-all group/section"
                                                            >
                                                                {cs.description}
                                                                {access.can("classes.manage") && (
                                                                    <button
                                                                        onClick={() => setConfirmRemoveSection({ campusId: activeCampus.id, classId: cc.id, sectionId: cs.id, sectionName: cs.description })}
                                                                        disabled={isConfiguring}
                                                                        className="text-zinc-400 hover:text-rose-600 transition-colors disabled:opacity-30"
                                                                    >
                                                                        {isConfiguring ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        ))}

                                                        <div className="flex items-center gap-2">
                                                            <select
                                                                className="text-xs bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-2 py-1.5 outline-none focus:ring-1 focus:ring-primary/20 w-32"
                                                                value={selectedSectionId[`${activeCampus.id}-${cc.id}`] || ""}
                                                                onChange={(e) => setSelectedSectionId({ ...selectedSectionId, [`${activeCampus.id}-${cc.id}`]: e.target.value })}
                                                            >
                                                                <option value="">Add...</option>
                                                                {sectionOptions
                                                                    .filter(opt => !cc.sections?.some(cs => cs.id === opt.id))
                                                                    .map(opt => (
                                                                        <option key={opt.id} value={opt.id}>{opt.description}</option>
                                                                    ))
                                                                }
                                                            </select>
                                                            {access.can("classes.manage") && (
                                                                <button
                                                                    onClick={() => handleAddSection(activeCampus.id, cc.id)}
                                                                    disabled={!selectedSectionId[`${activeCampus.id}-${cc.id}`] || isConfiguring}
                                                                    className="p-1.5 bg-zinc-900 text-white rounded-xl hover:bg-zinc-800 disabled:opacity-30 transition-all flex items-center justify-center min-w-[32px] min-h-[32px]"
                                                                >
                                                                    {isConfiguring ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>

                            <div className="h-px bg-zinc-100 dark:bg-zinc-800" />

                            {/* TAFSD-672: sub-campuses and the classes each covers */}
                            <SubCampusesSection
                                campus={savedActiveCampus ?? activeCampus}
                                canEdit={access.can("edit")}
                                onMessage={(text) => setSuccessMessage(text)}
                            />

                            <div className="h-px bg-zinc-100 dark:bg-zinc-800" />

                            {/* Provisioning Section */}
                            <section>
                                <div className="flex items-center gap-2 mb-4">
                                    <div className="h-1 w-4 bg-emerald-500 rounded-full" />
                                    <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 uppercase tracking-wider">Add New Class</h3>
                                </div>

                                <div className="p-6 bg-emerald-50/50 border border-emerald-100 rounded-3xl space-y-4">
                                    <div className="space-y-1.5">
                                        <label className="text-[10px] font-bold text-emerald-700 uppercase tracking-widest ml-1">Select Catalog Item</label>
                                        <select
                                            className="w-full h-12 px-4 bg-white dark:bg-zinc-950 border border-emerald-200 rounded-2xl outline-none focus:ring-2 focus:ring-emerald-500/20 text-sm font-medium"
                                            value={selectedClassId[activeCampus.id] || ""}
                                            onChange={(e) => setSelectedClassId({ ...selectedClassId, [activeCampus.id]: e.target.value })}
                                        >
                                            <option value="">Choose a class from catalog...</option>
                                            {classOptions
                                                .filter(opt => !activeCampus.offered_classes?.some(cc => cc.id === opt.id))
                                                .map(opt => (
                                                    <option key={opt.id} value={opt.id}>
                                                        {opt.description} ({opt.class_code})
                                                    </option>
                                                ))
                                            }
                                        </select>
                                    </div>
                                    {access.can("classes.manage") && (
                                        <button
                                            onClick={() => handleAddClass(activeCampus.id)}
                                            disabled={!selectedClassId[activeCampus.id] || isConfiguring}
                                            className="w-full h-12 bg-zinc-900 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-zinc-800 active:scale-[0.98] transition-all disabled:opacity-50"
                                        >
                                            {isConfiguring ? (
                                                <Loader2 className="h-5 w-5 animate-spin" />
                                            ) : (
                                                <>
                                                    Provision Class
                                                    <Plus className="h-4 w-4" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>
                            </section>
                        </div>
                    </div>
                </>
            )}

            {/* TAFSD-603: document footer editor with its live preview */}
            {footerCampus && (
                <DocumentFooterEditor
                    campus={footerCampus}
                    canEdit={access.can("edit")}
                    onClose={() => setFooterCampusId(null)}
                    onSaved={(lines) => onFooterSaved(footerCampus.id, lines)}
                />
            )}

            {/* Add Modal */}
            {isAddModalOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-zinc-950/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-300">
                        <form onSubmit={handleAddCampus}>
                            <div className="p-8 border-b border-zinc-100">
                                <div className="flex items-center justify-between mb-6">
                                    <div className="h-12 w-12 bg-primary/10 text-primary rounded-2xl flex items-center justify-center">
                                        <Plus className="h-6 w-6" />
                                    </div>
                                    <button type="button" onClick={() => setIsAddModalOpen(false)} className="text-zinc-400 hover:text-zinc-600 dark:text-zinc-400 transition-colors">
                                        <X className="h-6 w-6" />
                                    </button>
                                </div>
                                <h2 className="text-2xl font-bold text-zinc-900 dark:text-zinc-100">New Campus</h2>
                                <p className="text-zinc-500 dark:text-zinc-400 mt-1">Initialize a new school branch in the system.</p>
                            </div>

                            <div className="p-8 bg-zinc-50 dark:bg-zinc-900/30 space-y-6">
                                <div className="grid grid-cols-1 gap-6">
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1">Campus Code</label>
                                        <input
                                            required
                                            maxLength={10}
                                            value={newCampus.campus_code}
                                            onChange={(e) => setNewCampus({ ...newCampus, campus_code: e.target.value.toUpperCase() })}
                                            className="w-full h-12 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all font-mono uppercase focus:border-primary"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1">Employee code prefix (HR)</label>
                                        <input
                                            maxLength={10}
                                            value={newCampus.campus_prefix}
                                            onChange={(e) => setNewCampus({ ...newCampus, campus_prefix: e.target.value.toUpperCase() })}
                                            className="w-full h-12 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all focus:border-primary font-mono uppercase"
                                            placeholder="e.g. GEJ"
                                        />
                                        <p className="text-[10px] text-zinc-400 ml-1">Not the student G.R. series — set that as the Student G.R. prefix on the campus card.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1">Campus Name</label>
                                        <input
                                            required
                                            value={newCampus.campus_name}
                                            onChange={(e) => setNewCampus({ ...newCampus, campus_name: toUpperName(e.target.value) })}
                                            className="w-full h-12 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all focus:border-primary"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1">Address</label>
                                        <textarea
                                            value={newCampus.address}
                                            onChange={(e) => setNewCampus({ ...newCampus, address: e.target.value })}
                                            className="w-full h-24 p-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all focus:border-primary resize-none"
                                            placeholder="Enter full campus address..."
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest ml-1">UAN Number</label>
                                        <input
                                            inputMode="numeric"
                                            value={newCampus.uan_number}
                                            maxLength={11}
                                            onChange={(e) => setNewCampus({ ...newCampus, uan_number: formatUan(e.target.value) })}
                                            className="w-full h-12 px-4 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl outline-none focus:ring-2 focus:ring-primary/20 transition-all focus:border-primary font-mono"
                                            placeholder="111-XXX-XXX"
                                        />
                                        <p className={`text-[10px] ml-1 ${newCampus.uan_number && !UAN_PATTERN.test(newCampus.uan_number) ? "text-red-600" : "text-zinc-400"}`}>
                                            Format 111-XXX-XXX (type the nine digits; the dashes are added). Printed on this campus&apos;s statements of entry and admit cards.
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <div className="p-8 flex justify-end gap-4 bg-white dark:bg-zinc-950">
                                <button
                                    type="button"
                                    onClick={() => setIsAddModalOpen(false)}
                                    className="px-6 h-12 font-bold text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:text-zinc-100 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isAdding}
                                    className="px-8 h-12 bg-zinc-900 text-white font-bold rounded-2xl hover:bg-zinc-800 transition-all active:scale-95 disabled:opacity-50"
                                >
                                    {isAdding ? <Loader2 className="h-5 w-5 animate-spin" /> : "Create Campus"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {deleteId !== null && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/60 backdrop-blur-lg p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 text-center">
                        <div className="p-8">
                            <div className="h-20 w-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <Trash2 className="h-10 w-10" />
                            </div>
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Delete Campus?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm leading-relaxed">
                                This action is permanent. You cannot delete a campus if it contains active student records.
                            </p>
                            
                            {deleteError && (
                                <div className="mt-4 p-4 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl text-xs font-semibold flex items-start gap-2.5 text-left">
                                    <AlertCircle className="h-4 w-4 text-rose-500 flex-shrink-0 mt-0.5" />
                                    <p className="flex-1">{deleteError}</p>
                                </div>
                            )}
                        </div>
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-900 flex gap-3">
                            <button
                                onClick={() => { setDeleteId(null); setDeleteError(null); }}
                                className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 dark:bg-zinc-900 transition-all"
                            >
                                Nevermind
                            </button>
                            <button
                                onClick={handleDelete}
                                disabled={isDeleting}
                                className="flex-1 h-12 font-bold text-white bg-rose-600 rounded-2xl hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-200 disabled:opacity-50"
                            >
                                {isDeleting ? "..." : "Confirm Delete"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Remove Class Confirmation */}
            {confirmRemoveClass && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 text-center border border-zinc-200 dark:border-zinc-800">
                        <div className="p-8">
                            <div className="h-16 w-16 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <Trash2 className="h-8 w-8" />
                            </div>
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Remove Class?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm leading-relaxed">
                                Are you sure you want to remove <span className="font-bold text-zinc-900 dark:text-zinc-100">{confirmRemoveClass.className}</span> from this campus? This will also remove any assigned sections.
                            </p>
                        </div>
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 flex gap-3">
                            <button
                                onClick={() => setConfirmRemoveClass(null)}
                                className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all font-sans"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => {
                                    handleRemoveClass(confirmRemoveClass.campusId, confirmRemoveClass.classId);
                                    setConfirmRemoveClass(null);
                                }}
                                disabled={isConfiguring}
                                className="flex-1 h-12 font-bold text-white bg-rose-600 rounded-2xl hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-200 dark:shadow-rose-900/20 disabled:opacity-50"
                            >
                                {isConfiguring ? "..." : "Remove"}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Remove Section Confirmation */}
            {confirmRemoveSection && (
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 backdrop-blur-md p-4 animate-in fade-in duration-300">
                    <div className="bg-white dark:bg-zinc-950 rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-300 text-center border border-zinc-200 dark:border-zinc-800">
                        <div className="p-8">
                            <div className="h-16 w-16 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
                                <Trash2 className="h-8 w-8" />
                            </div>
                            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100">Remove Section?</h2>
                            <p className="text-zinc-500 dark:text-zinc-400 mt-2 text-sm leading-relaxed">
                                Are you sure you want to remove section <span className="font-bold text-zinc-900 dark:text-zinc-100">{confirmRemoveSection.sectionName}</span>?
                            </p>
                        </div>
                        <div className="p-6 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-100 dark:border-zinc-800 flex gap-3">
                            <button
                                onClick={() => setConfirmRemoveSection(null)}
                                className="flex-1 h-12 font-bold text-zinc-600 dark:text-zinc-400 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all font-sans"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => {
                                    handleRemoveSection(confirmRemoveSection.campusId, confirmRemoveSection.classId, confirmRemoveSection.sectionId);
                                    setConfirmRemoveSection(null);
                                }}
                                disabled={isConfiguring}
                                className="flex-1 h-12 font-bold text-white bg-rose-600 rounded-2xl hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-200 dark:shadow-rose-900/20 disabled:opacity-50"
                            >
                                {isConfiguring ? "..." : "Remove"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
