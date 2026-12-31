"use client";

// Mirror of app/(dashboard)/identity/students/page.tsx: every student as a
// card, searched and filtered, opening the full record. Runs on fixtures.
import { useMemo, useState, type ReactNode } from "react";
import {
    Atom,
    BarChart3,
    BookOpen,
    Building2,
    Camera,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Download,
    Fingerprint,
    GraduationCap,
    Layers,
    Play,
    Users,
    type LucideIcon,
} from "lucide-react";
import { Avatar, Button, Checkbox, EmptyState, IconButton, Status, Tag, cx } from "@/components/ui/primitives";
import { CAMPUSES, CLASSES, SECTIONS, classById, fmtDate } from "../fixtures";
import {
    AUDITS,
    DIRECTORY,
    DIRECTORY_STATUSES,
    DISCIPLINES,
    START_FILTERS,
    matchOf,
    passesFilters,
    placeOf,
    statusOf,
    type DirectoryFilters,
    type DirectoryStudent,
} from "../directory";
import {
    AllFiltersButton,
    CheckList,
    FilterChips,
    FilterDropdown,
    FilterGroup,
    FilterLayout,
    FiltersPanel,
    Modal,
    MultiSelect,
    PageHeader,
    SearchPill,
    toggleIn,
    useFiltersPanel,
    useToast,
    type FilterChip,
} from "../ui";
import { StudentPanel } from "./student-panel";

const NOT_IN_DEMO = "Not part of this demo";
const PAGE_SIZE = 24;

const campusOptions = CAMPUSES.filter((c) => c.code !== "HO").map((c) => ({ id: c.id, label: c.name }));
const classOptions = CLASSES.map((c) => ({ id: c.id, label: c.description, group: c.segment }));
const sectionOptions = SECTIONS.map((s) => ({ id: s, label: `Section ${s}` }));
const disciplineOptions = [{ id: "none", label: "No discipline" }, ...DISCIPLINES.map((d) => ({ id: d, label: d }))];
const statusOptions = DIRECTORY_STATUSES.map(({ id, label }) => ({ id, label }));
const yearOptions = ["2026-2027", "2025-2026", "2024-2025", "2023-2024"].map((y) => ({ id: y, label: y }));
const photoOptions = [
    { id: "yes", label: "Has photo" },
    { id: "no", label: "No photo" },
];

type ListKey = "campuses" | "classes" | "sections" | "disciplines" | "statuses" | "graduatedFrom" | "graduationYears" | "audits" | "photos";
const LISTS: Array<{ key: ListKey; prefix?: string; options: Array<{ id: string | number; label: string }> }> = [
    { key: "campuses", options: campusOptions },
    { key: "classes", options: classOptions },
    { key: "sections", options: sectionOptions },
    { key: "disciplines", options: disciplineOptions },
    { key: "statuses", options: statusOptions },
    { key: "graduatedFrom", prefix: "Graduated from ", options: classOptions },
    { key: "graduationYears", prefix: "Graduated ", options: yearOptions },
    { key: "audits", options: AUDITS },
    { key: "photos", options: photoOptions },
];

function IconTag({ icon: Icon, tone, children }: { icon: LucideIcon; tone?: "neutral" | "brand" | "warn" | "ok" | "bad"; children: ReactNode }) {
    return (
        <Tag tone={tone}>
            <Icon className="mr-1 h-3 w-3 shrink-0" aria-hidden />
            {children}
        </Tag>
    );
}

function StudentCard({ student: s, matched, onOpen }: { student: DirectoryStudent; matched: string | null; onOpen: () => void }) {
    const { campus, cls } = placeOf(s);
    const status = statusOf(s.status);
    return (
        <button
            type="button"
            onClick={onOpen}
            className="flex w-full items-start gap-3 rounded-xl border border-line bg-canvas p-4 text-left transition-colors duration-100 hover:border-line-strong hover:bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
            <Avatar name={s.name} size={44} />
            <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5">
                    <span className="min-w-0 break-words text-[14px] font-semibold leading-5 text-ink">{s.name}</span>
                    <Status tone={status.tone}>{status.label}</Status>
                </span>
                <span className="mt-1 flex flex-wrap gap-x-3 text-[12px] tabular-nums text-ink-3">
                    <span>C.C. # {s.cc}</span>
                    {s.gr && <span>G.R. # {s.gr}</span>}
                    {s.cnic && <span>CNIC {s.cnic}</span>}
                    {s.guardian && <span>G.CNIC {s.guardian.cnic}</span>}
                </span>
                {matched && <span className="mt-1 block truncate text-[12px] font-medium text-brand">Matched: {matched}</span>}
                <span className="mt-2.5 flex flex-wrap gap-1.5">
                    {campus && <IconTag icon={Building2}>{campus}</IconTag>}
                    {s.graduated ? (
                        <IconTag icon={BookOpen} tone="brand">
                            Graduated from {classById(s.graduated.class_id)?.description} · {fmtDate(s.graduated.at)}
                        </IconTag>
                    ) : (
                        cls && <IconTag icon={BookOpen}>{cls}</IconTag>
                    )}
                    {s.uniformPhotoPending && (
                        <IconTag icon={Camera} tone="warn">
                            {s.hasPhoto ? "Needs uniform photo" : "No photo"}
                        </IconTag>
                    )}
                    {s.section && <IconTag icon={Layers}>Sec {s.section}</IconTag>}
                    {s.discipline && (
                        <IconTag icon={Atom} tone="brand">
                            {s.discipline}
                        </IconTag>
                    )}
                    <IconTag icon={Fingerprint} tone={s.biometricPin ? "ok" : "bad"}>
                        {s.biometricPin ? "Biometric" : "No biometric"}
                    </IconTag>
                </span>
            </span>
        </button>
    );
}

export function StudentDirectoryPage() {
    const toast = useToast();
    const [students, setStudents] = useState(DIRECTORY);
    const [search, setSearch] = useState("");
    const [filters, setFilters] = useState<DirectoryFilters>(START_FILTERS);
    const [page, setPage] = useState(1);
    const [openCc, setOpenCc] = useState<number | null>(null);
    const [exporting, setExporting] = useState(false);
    const [panel, setPanel] = useFiltersPanel("student-directory");

    const change = (p: Partial<DirectoryFilters>) => {
        setFilters((f) => ({ ...f, ...p }));
        setPage(1);
    };
    /** The props every list filter takes, from its key. */
    const pick = <K extends ListKey>(key: K) => ({
        value: filters[key] as Array<DirectoryFilters[K][number]>,
        onToggle: (id: DirectoryFilters[K][number]) => change({ [key]: toggleIn(filters[key] as Array<typeof id>, id) }),
        onClear: () => change({ [key]: [] }),
    });
    const clearAll = () => {
        setFilters(START_FILTERS);
        setPage(1);
    };

    const found = useMemo(
        () =>
            students.flatMap((student) => {
                const matched = matchOf(student, search);
                return matched !== false && passesFilters(student, filters) ? [{ student, matched }] : [];
            }),
        [students, search, filters],
    );
    const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
    const at = Math.min(page, pages);
    const shown = found.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);

    const chips: FilterChip[] = [
        ...LISTS.flatMap(({ key, prefix, options }) =>
            (filters[key] as Array<string | number>).map((id) => ({
                key: `${key}-${id}`,
                label: `${prefix ?? ""}${options.find((o) => o.id === id)?.label ?? id}`,
                onRemove: () => change({ [key]: (filters[key] as Array<string | number>).filter((x) => x !== id) }),
            })),
        ),
        ...(filters.quickAdmission ? [{ key: "quick", label: "Came by quick admission", onRemove: () => change({ quickAdmission: false }) }] : []),
        ...(filters.uniformPhoto ? [{ key: "uniform", label: "Needs uniform photo", onRemove: () => change({ uniformPhoto: false }) }] : []),
    ];
    const setCount = LISTS.filter(({ key }) => filters[key].length > 0).length + Number(filters.quickAdmission) + Number(filters.uniformPhoto);
    const open = students.find((s) => s.cc === openCc) ?? null;

    return (
        <div className="space-y-6 pb-8">
            <PageHeader
                title="Student Directory"
                subtitle={`${found.length} student${found.length === 1 ? "" : "s"} found`}
                actions={
                    <>
                        <Button disabled title={NOT_IN_DEMO}>
                            <BarChart3 className="h-4 w-4" aria-hidden /> Reports
                        </Button>
                        <Button disabled title={NOT_IN_DEMO}>
                            <Camera className="h-4 w-4" aria-hidden /> Bulk photos
                        </Button>
                        <Button disabled title={NOT_IN_DEMO}>
                            <Play className="h-4 w-4" aria-hidden /> Demo
                        </Button>
                    </>
                }
            />

            <FilterLayout
                open={panel}
                onClose={() => setPanel(false)}
                panel={
                    <FiltersPanel id="directory-filters" setCount={setCount} onClear={clearAll} onClose={() => setPanel(false)}>
                        <FilterGroup label="Status" empty="All statuses" set={filters.statuses.length > 0}>
                            <CheckList options={statusOptions} {...pick("statuses")} />
                        </FilterGroup>
                        <FilterGroup label="Campus" empty="All campuses" set={filters.campuses.length > 0}>
                            <CheckList options={campusOptions} {...pick("campuses")} />
                        </FilterGroup>
                        <FilterGroup label="Class" empty="All classes" set={filters.classes.length > 0}>
                            <MultiSelect label="Class" placeholder="All classes" options={classOptions} {...pick("classes")} />
                        </FilterGroup>
                        <FilterGroup label="Section" empty="All sections" set={filters.sections.length > 0}>
                            <CheckList options={sectionOptions} {...pick("sections")} />
                        </FilterGroup>
                        <FilterGroup label="Discipline" empty="All disciplines" set={filters.disciplines.length > 0}>
                            <MultiSelect label="Discipline" placeholder="All disciplines" options={disciplineOptions} {...pick("disciplines")} />
                        </FilterGroup>
                        <FilterGroup label="Graduated from" empty="Any class" set={filters.graduatedFrom.length > 0}>
                            <MultiSelect label="Graduated from" placeholder="Any class" options={classOptions} {...pick("graduatedFrom")} />
                        </FilterGroup>
                        <FilterGroup label="Graduation year" empty="Any year" set={filters.graduationYears.length > 0}>
                            <MultiSelect label="Graduation year" placeholder="Any year" options={yearOptions} {...pick("graduationYears")} />
                        </FilterGroup>
                        <FilterGroup label="Data audit" empty="No audit" set={filters.audits.length > 0}>
                            <CheckList options={AUDITS} {...pick("audits")} />
                        </FilterGroup>
                        <FilterGroup label="Photos" empty="All photos" set={filters.photos.length > 0}>
                            <CheckList options={photoOptions} {...pick("photos")} />
                        </FilterGroup>
                        <FilterGroup label="Admission">
                            <CheckList
                                options={[
                                    { id: "quickAdmission", label: "Quick admission" },
                                    { id: "uniformPhoto", label: "Needs uniform photo" },
                                ]}
                                value={(["quickAdmission", "uniformPhoto"] as const).filter((k) => filters[k])}
                                onToggle={(k) => change({ [k]: !filters[k as "quickAdmission" | "uniformPhoto"] })}
                            />
                        </FilterGroup>
                    </FiltersPanel>
                }
            >
                <div className="flex flex-wrap items-center gap-2">
                    <SearchPill
                        label="Search students"
                        placeholder="Search name, C.C. #, G.R. #, phone, CNIC or guardian…"
                        value={search}
                        onChange={(v) => {
                            setSearch(v);
                            setPage(1);
                        }}
                    />
                    <FilterDropdown label="Campus" icon={Building2} placeholder="All campuses" options={campusOptions} {...pick("campuses")} />
                    <FilterDropdown label="Class" icon={GraduationCap} placeholder="All classes" options={classOptions} {...pick("classes")} />
                    <FilterDropdown label="Status" icon={CheckCircle2} placeholder="All statuses" options={statusOptions} {...pick("statuses")} />
                    <AllFiltersButton open={panel} count={setCount} onClick={() => setPanel(!panel)} controls="directory-filters" />
                    <Button className="sm:ml-auto" onClick={() => setExporting(true)}>
                        <Download className="h-4 w-4" aria-hidden /> Download Excel
                    </Button>
                </div>
                <FilterChips chips={chips} onClearAll={clearAll} />

                {shown.length === 0 ? (
                    <div className="rounded-xl border border-line">
                        <EmptyState icon={Users} title="No students found" action={<Button onClick={clearAll}>Clear filters</Button>}>
                            Try adjusting your search or filters.
                        </EmptyState>
                    </div>
                ) : (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-3">
                        {shown.map(({ student, matched }) => (
                            <StudentCard
                                key={student.cc}
                                student={student}
                                matched={matched}
                                onOpen={() =>
                                    student.status === "QUICK_ADMISSION"
                                        ? toast("A quick admission opens the registration form, prefilled, to complete it. That form is not part of this demo.", "info")
                                        : setOpenCc(student.cc)
                                }
                            />
                        ))}
                    </div>
                )}

                {pages > 1 && (
                    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 pt-2">
                        <p className="text-[13px] tabular-nums text-ink-3">
                            Page <span className="font-semibold text-ink">{at}</span> of <span className="font-semibold text-ink">{pages}</span>
                        </p>
                        <div className="flex items-center gap-1.5">
                            <IconButton icon={ChevronLeft} label="Previous page" disabled={at === 1} onClick={() => setPage(at - 1)} />
                            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
                                <button
                                    key={p}
                                    type="button"
                                    aria-current={p === at ? "page" : undefined}
                                    onClick={() => setPage(p)}
                                    className={cx("h-8 min-w-8 rounded-full px-2 text-[13px] font-semibold tabular-nums transition-colors duration-100", p === at ? "bg-brand-ink text-white" : "text-ink-2 hover:bg-fill")}
                                >
                                    {p}
                                </button>
                            ))}
                            <IconButton icon={ChevronRight} label="Next page" disabled={at === pages} onClick={() => setPage(at + 1)} />
                        </div>
                    </nav>
                )}
            </FilterLayout>

            {open && (
                <StudentPanel
                    key={open.cc}
                    student={open}
                    all={students}
                    onClose={() => setOpenCc(null)}
                    onSwitch={setOpenCc}
                    onChange={(next) => setStudents((list) => list.map((s) => (s.cc === next.cc ? next : s)))}
                />
            )}
            {exporting && <ExportModal rows={found.length} onClose={() => setExporting(false)} />}
        </div>
    );
}

// ─── Export ──────────────────────────────────────────────────────────────────

const STUDENT_COLUMNS = [
    "Student name", "C.C. #", "G.R. #", "CNIC", "Date of birth", "Gender", "Branch", "Class", "Section", "Academic discipline", "House", "Status",
    "Academic year", "Special categories", "Fee start term", "Residential address", "Sibling count", "Primary phone", "WhatsApp number",
];
const PARENT_COLUMNS = [
    "Father name", "Father CNIC", "Father phone/WhatsApp", "Mother name", "Mother CNIC", "Mother phone/WhatsApp", "Emergency contact name", "Emergency contact phone",
];
const STANDARD_COLUMNS = [
    "Student name", "Father name", "Mother name", "C.C. #", "G.R. #", "Branch", "Class", "Section", "Academic discipline", "Gender", "CNIC", "Academic year", "Date of birth", "Status",
];

function ExportModal({ rows, onClose }: { rows: number; onClose: () => void }) {
    const toast = useToast();
    const [columns, setColumns] = useState(STANDARD_COLUMNS);
    const group = (title: string, names: string[]) => {
        const all = names.every((n) => columns.includes(n));
        return (
            <fieldset>
                <legend className="sr-only">{title}</legend>
                <div className="flex items-center justify-between gap-3 border-b border-line pb-2">
                    <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
                    <label className="flex cursor-pointer items-center gap-2 text-[12px] text-ink-2">
                        <Checkbox checked={all} onChange={() => setColumns((c) => (all ? c.filter((x) => !names.includes(x)) : [...new Set([...c, ...names])]))} />
                        Toggle category
                    </label>
                </div>
                <div className="mt-2 grid gap-x-2 sm:grid-cols-2 md:grid-cols-3">
                    {names.map((n) => (
                        <label key={n} className="flex min-h-8 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] text-ink hover:bg-sunken">
                            <Checkbox checked={columns.includes(n)} onChange={() => setColumns((c) => toggleIn(c, n))} />
                            {n}
                        </label>
                    ))}
                </div>
            </fieldset>
        );
    };
    return (
        <Modal
            icon={Download}
            title="Customize export columns"
            subtitle="Select fields to include in your Excel report"
            width={720}
            onClose={onClose}
            footer={
                <>
                    <span className="mr-auto self-center text-[13px] tabular-nums text-ink-3">{columns.length} columns selected</span>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button
                        variant="primary"
                        disabled={columns.length === 0}
                        title={columns.length === 0 ? "Pick at least one column" : undefined}
                        onClick={() => {
                            toast(`The real page downloads ${rows} students with these ${columns.length} columns. This demo doesn't save a file.`, "info");
                            onClose();
                        }}
                    >
                        <Download className="h-4 w-4" aria-hidden /> Export Excel
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => setColumns([...STUDENT_COLUMNS, ...PARENT_COLUMNS])}>
                        Select all
                    </Button>
                    <Button size="sm" onClick={() => setColumns(STANDARD_COLUMNS)}>
                        Standard columns
                    </Button>
                    <Button size="sm" onClick={() => setColumns([])}>
                        Deselect all
                    </Button>
                </div>
                {group("Student details", STUDENT_COLUMNS)}
                {group("Parent / guardian details", PARENT_COLUMNS)}
            </div>
        </Modal>
    );
}
