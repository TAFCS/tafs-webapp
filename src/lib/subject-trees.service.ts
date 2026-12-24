import api from "./api";

/**
 * TAFSD-736: subjects base layer. The catalogue, each segment's template and
 * each class's subject tree per academic year, and students' electives. Every
 * rule (inheritance, overrides, warnings) is the backend's; this only carries requests.
 */

export type SubjectType = "ACADEMIC" | "CO_CURRICULAR" | "ACTIVITY";
export type SorChildrenMode = "LISTED" | "ROLLED_UP";
export type GradingKind = "MARKS" | "GRADES" | "REMARKS";
export type TreeKind = "TEMPLATE" | "CLASS";

export const SUBJECT_TYPE_LABEL: Record<SubjectType, string> = {
    ACADEMIC: "Academic",
    CO_CURRICULAR: "Co-curricular",
    ACTIVITY: "Activity",
};
export const GRADING_LABEL: Record<GradingKind, string> = { MARKS: "Marks", GRADES: "Grades", REMARKS: "Remarks" };

export interface CatalogueSubject {
    id: number;
    name: string;
    code: string | null;
    subject_type: SubjectType;
    is_active: boolean;
    usage: { timetable_slots: number; teaching_groups: number; tree_nodes: number };
}

export interface TreeSummary {
    id: number;
    template_id: number | null;
    node_count: number;
    removed_count: number;
    overridden_count: number;
    own_count: number;
}

export interface OverviewClass {
    id: number;
    description: string;
    class_code: string;
    segment_id: number | null;
    tree: TreeSummary | null;
}

export interface Overview {
    academic_year: string;
    years: string[];
    segments: { id: number; name: string; code: string; template: TreeSummary | null; classes: OverviewClass[] }[];
    unsegmented_classes: OverviewClass[];
}

export interface NodeCode {
    board: string;
    code: string;
}

export interface TreeNode {
    id: number;
    tree_id: number;
    parent_id: number | null;
    subject_id: number | null;
    subject_type: SubjectType | null;
    subject_active: boolean | null;
    paper_name: string | null;
    name: string;
    label: string;
    sor_label: string | null;
    sort_order: number;
    children_on_sor: SorChildrenMode;
    weight: number | null;
    counts_toward_parent: boolean;
    counts_toward_total: boolean;
    grading_kind: GradingKind;
    is_compulsory: boolean;
    option_group_id: number | null;
    short_code: string | null;
    paper_code: string | null;
    is_taught: boolean;
    template_node_id: number | null;
    overridden_fields: string[];
    is_removed: boolean;
    codes: NodeCode[];
    excluded_campus_ids: number[];
    open_choices?: number;
}

export type NestedNode = TreeNode & { children: NestedNode[] };

export interface OptionGroup {
    id: number;
    name: string;
    pick_count: number;
    template_group_id?: number | null;
}

export interface Warning {
    code: "OPTION_GROUP" | "MIN_SUBJECTS" | "MAX_SUBJECTS" | "WEIGHTS";
    message: string;
    node_id?: number;
    group_id?: number;
}

export interface TreeDetail {
    tree: {
        id: number;
        academic_year: string;
        kind: TreeKind;
        segment: { id: number; name: string; code: string } | null;
        class: { id: number; description: string; class_code: string; segment_id: number | null } | null;
        template_id: number | null;
        copied_from_id: number | null;
        min_subjects: number | null;
        max_subjects: number | null;
        notes: string | null;
        updated_at: string;
    };
    nodes: TreeNode[];
    nested: NestedNode[];
    option_groups: OptionGroup[];
    template_nodes: TreeNode[];
    class_trees: { id: number; class: { id: number; description: string } | null }[];
    /** Other classes of the same segment and year that a change can also go to. */
    other_classes: { tree_id: number; class: { id: number; description: string; class_code: string | null } | null }[];
    campuses: { id: number; campus_name: string; campus_code: string }[];
    warnings: Warning[];
}

export type NodeSettings = Partial<{
    paper_name: string | null;
    sor_label: string | null;
    sort_order: number;
    children_on_sor: SorChildrenMode;
    weight: number | null;
    counts_toward_parent: boolean;
    counts_toward_total: boolean;
    grading_kind: GradingKind;
    is_compulsory: boolean;
    option_group_id: number | null;
    short_code: string | null;
    paper_code: string | null;
    is_taught: boolean;
    codes: NodeCode[];
    excluded_campus_ids: number[];
    parent_id: number | null;
}>;

export interface Choice {
    id: number;
    node_id: number;
    starts_on: string;
    ends_on: string | null;
    note: string | null;
    created_by: string | null;
    ended_by: string | null;
}

export interface ElectivesView {
    tree: { id: number; academic_year: string; class: { description: string } | null; min_subjects: number | null; max_subjects: number | null };
    on: string;
    electives: TreeNode[];
    nodes: TreeNode[];
    option_groups: OptionGroup[];
    students: {
        cc: number;
        full_name: string;
        gr_number: string | null;
        campus_id: number | null;
        section: string | null;
        offered_elective_ids: number[];
        choices: Choice[];
        taken_node_ids: number[];
        warnings: Warning[];
    }[];
}

/** TAFSD-778: the Student subjects grid for one class and year. */
export interface StudentSubjectsGrid {
    academic_year: string;
    on: string;
    class: { id: number; description: string; class_code: string };
    campuses: { id: number; name: string }[];
    sections: { id: number; name: string }[];
    teaching_groups: { id: number; campus_id: number; subject_id: number; subject: string; teacher: string | null; label: string | null }[];
    tree: { id: number; min_subjects: number | null; max_subjects: number | null } | null;
    electives: { id: number; parent_id: number | null; subject_id: number | null; label: string; short_code: string | null; is_compulsory: boolean; option_group_id: number | null; excluded_campus_ids: number[] }[];
    compulsory: { id: number; label: string }[];
    option_groups: { id: number; name: string; pick_count: number }[];
    warnings: { code: string; message: string }[];
    students: {
        cc: number;
        full_name: string;
        gr_number: string | null;
        campus_id: number | null;
        section_id: number | null;
        section: string | null;
        ticked: number[];
        not_offered: number[];
        /** Elective node id → the active teaching groups of that subject holding the student. */
        groups: Record<number, { group_id: number; teacher: string | null; label: string | null }[]>;
        option_groups: { group_id: number; name: string; pick_count: number; picked: number; ok: boolean }[];
    }[];
}

/** TAFSD-782: why a bulk tick / untick left a student as they were. */
export type BulkSkipReason = "not_offered" | "already_ticked" | "not_ticked" | "in_teaching_group";

/** TAFSD-782: what one bulk tick / untick did. */
export interface StudentSubjectsBulkResult {
    action: "tick" | "untick";
    node_id: number;
    changed: number;
    changed_ccs: number[];
    removed_from_groups: number;
    skipped: { cc: number; reason: BulkSkipReason }[];
}

/** TAFSD-782: pasted G.R. numbers matched against one class's students. */
export interface ResolvedGr {
    students: { cc: number; full_name: string; gr_number: string | null; campus_id: number | null; section_id: number | null; section: string | null }[];
    not_found: string[];
}

/** Most students the bulk endpoint takes per request. */
export const STUDENT_SUBJECTS_BULK_MAX = 500;

/** A change made in several classes: which other classes got it, and which lacked the subject. */
export type SpreadResult = TreeDetail & { spread?: { done: string[]; skipped: string[] }; added_node_id?: number };

/** TAFSD-783: one subject or paper another class of the segment has and this class doesn't. */
export interface MissingItem {
    source_node_id: number;
    parent_source_node_id: number | null;
    label: string;
    parent_label: string | null;
    codes: string[];
    kind: "subject" | "part";
    /** This class had it and removed it earlier. */
    removed_here: boolean;
}

/** TAFSD-783: what one other class (same segment and year) has that this class doesn't, in that class's order. */
export interface MissingFromSister {
    tree_id: number;
    class: { id: number; description: string } | null;
    items: MissingItem[];
}

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

/** TAFSD-769: exams that would be touched by a remove or delete in Subjects. */
export interface ExamUsage {
    runs: { id: number; name: string; status: "DRAFT" | "PUBLISHED"; tree_id: number; class: string | null }[];
}

/** "• JR-I — First Semester Exams (published)" lines, at most 8. */
export function examUsageLines(u: ExamUsage): string {
    const lines = u.runs.slice(0, 8).map((r) => `• ${r.class ?? "?"} — ${r.name}${r.status === "PUBLISHED" ? " (published)" : " (draft)"}`);
    if (u.runs.length > 8) lines.push(`• and ${u.runs.length - 8} more`);
    return lines.join("\n");
}

export const subjectTreesService = {
    catalogue: (q?: string) => data<CatalogueSubject[]>(api.get("/v1/subject-trees/catalogue", { params: q?.trim() ? { q: q.trim() } : {} })),
    createSubject: (body: { name: string; subject_type: SubjectType }) => data<CatalogueSubject>(api.post("/v1/subject-trees/catalogue", body)),
    updateSubject: (id: number, body: Partial<{ name: string; subject_type: SubjectType; is_active: boolean }>) =>
        data<CatalogueSubject>(api.patch(`/v1/subject-trees/catalogue/${id}`, body)),
    removeSubject: (id: number) => data<{ id: number; deleted?: boolean; is_active?: boolean }>(api.delete(`/v1/subject-trees/catalogue/${id}`)),

    overview: (year?: string) => data<Overview>(api.get("/v1/subject-trees", { params: year ? { year } : {} })),
    createTree: (body: { academic_year: string; kind: TreeKind; segment_id?: number; class_id?: number; start_from?: "TEMPLATE" | "EMPTY" | "COPY"; copy_from_tree_id?: number }) =>
        data<TreeDetail>(api.post("/v1/subject-trees", body)),
    copyYear: (from_year: string, to_year: string) => data<{ created: number; academic_year: string }>(api.post("/v1/subject-trees/copy-year", { from_year, to_year })),
    get: (id: number) => data<TreeDetail>(api.get(`/v1/subject-trees/${id}`)),
    updateTree: (id: number, body: Partial<{ min_subjects: number | null; max_subjects: number | null; notes: string | null }>) =>
        data<TreeDetail>(api.patch(`/v1/subject-trees/${id}`, body)),
    deleteTree: (id: number) => data<{ id: number }>(api.delete(`/v1/subject-trees/${id}`)),

    addNode: (treeId: number, body: NodeSettings & { subject_id?: number | null }) => data<TreeDetail>(api.post(`/v1/subject-trees/${treeId}/nodes`, body)),
    updateNode: (id: number, body: NodeSettings) => data<TreeDetail>(api.patch(`/v1/subject-trees/nodes/${id}`, body)),

    /*
     * The class page's calls: each change also goes to the other classes in
     * `also` (tree ids). Ticking every class also changes the hidden segment
     * template, so a class set up later starts the same.
     */
    addToClasses: (treeId: number, also: number[], body: NodeSettings & { subject_id?: number | null }) =>
        data<SpreadResult>(api.post(`/v1/subject-trees/${treeId}/nodes`, { ...body, also_tree_ids: also })),
    updateInClasses: (id: number, also: number[], body: NodeSettings) =>
        data<SpreadResult>(api.patch(`/v1/subject-trees/nodes/${id}`, { ...body, also_tree_ids: also })),
    removeFromClasses: (id: number, also: number[]) =>
        data<SpreadResult>(api.delete(`/v1/subject-trees/nodes/${id}`, { params: { also: also.join(",") } })),
    /** `also` undefined: this tree only (a template). */
    moveInClasses: (id: number, also: number[] | undefined, body: { parent_id: number | null; after_id: number | null }) =>
        data<SpreadResult>(api.post(`/v1/subject-trees/nodes/${id}/move`, also ? { ...body, also_tree_ids: also } : body)),
    /** TAFSD-783: for each other class of the segment and year, what it has that this class doesn't. */
    missingFromSisters: (treeId: number) => data<MissingFromSister[]>(api.get(`/v1/subject-trees/${treeId}/missing-from-sisters`)),
    /** TAFSD-783: adds those nodes of the other class to this class only (a missing subject above a paper comes too). */
    addFromSister: (treeId: number, source_tree_id: number, source_node_ids: number[]) =>
        data<TreeDetail & { added: number; skipped: number }>(api.post(`/v1/subject-trees/${treeId}/add-from-sister`, { source_tree_id, source_node_ids })),
    resetField: (id: number, field: string) => data<TreeDetail>(api.post(`/v1/subject-trees/nodes/${id}/reset/${field}`)),
    removeNode: (id: number) => data<TreeDetail>(api.delete(`/v1/subject-trees/nodes/${id}`)),
    restoreNode: (id: number) => data<TreeDetail>(api.post(`/v1/subject-trees/nodes/${id}/restore`)),
    /** TAFSD-769: the exams that use a node (or what is under it) here and in `also`; read only. */
    nodeExamUsage: (id: number, also?: number[]) =>
        data<ExamUsage>(api.get(`/v1/subject-trees/nodes/${id}/exam-usage`, { params: also?.length ? { also: also.join(",") } : {} })),
    /** TAFSD-769: the exams built on a tree. */
    treeExamUsage: (id: number) => data<ExamUsage>(api.get(`/v1/subject-trees/${id}/exam-usage`)),

    addGroup: (treeId: number, body: { name: string; pick_count: number }) => data<TreeDetail>(api.post(`/v1/subject-trees/${treeId}/groups`, body)),
    updateGroup: (id: number, body: { name: string; pick_count: number }) => data<TreeDetail>(api.patch(`/v1/subject-trees/groups/${id}`, body)),
    removeGroup: (id: number) => data<TreeDetail>(api.delete(`/v1/subject-trees/groups/${id}`)),

    electives: (treeId: number, params: { campus_ids?: number[]; q?: string; on?: string }) =>
        data<ElectivesView>(
            api.get(`/v1/subject-trees/${treeId}/electives`, {
                params: {
                    ...(params.campus_ids?.length ? { campus_ids: params.campus_ids.join(",") } : {}),
                    ...(params.q?.trim() ? { q: params.q.trim() } : {}),
                    ...(params.on ? { on: params.on } : {}),
                },
            }),
        ),
    setChoice: (body: { student_id: number; node_id: number; starts_on: string; note?: string }) => data<Choice>(api.post("/v1/subject-trees/choices", body)),
    endChoice: (id: number, ends_on: string) => data<Choice>(api.post(`/v1/subject-trees/choices/${id}/end`, { ends_on })),
    deleteChoice: (id: number) => data<{ id: number }>(api.delete(`/v1/subject-trees/choices/${id}`)),

    /** TAFSD-778: one class's students × electives. `q` is searched on the server. */
    studentSubjectsGrid: (params: { class_id: number; year?: string; campus_ids?: number[]; section_ids?: number[]; q?: string }) =>
        data<StudentSubjectsGrid>(
            api.get("/v1/subject-trees/student-subjects/grid", {
                params: {
                    class_id: params.class_id,
                    ...(params.year ? { year: params.year } : {}),
                    ...(params.campus_ids?.length ? { campus_ids: params.campus_ids.join(",") } : {}),
                    ...(params.section_ids?.length ? { section_ids: params.section_ids.join(",") } : {}),
                    ...(params.q?.trim() ? { q: params.q.trim() } : {}),
                },
            }),
        ),
    tickStudentSubject: (student_id: number, node_id: number) =>
        data<{ ticked: boolean }>(api.post("/v1/subject-trees/student-subjects/tick", { student_id, node_id })),
    /** Refused with 409 while a teaching group holds the student, unless `remove_from_groups`. */
    untickStudentSubject: (student_id: number, node_id: number, remove_from_groups = false) =>
        data<{ ticked: boolean; removed_from_groups: number[] }>(api.post("/v1/subject-trees/student-subjects/untick", { student_id, node_id, remove_from_groups })),
    /**
     * TAFSD-782: one elective ticked or unticked for many students of one class (at most
     * STUDENT_SUBJECTS_BULK_MAX). Students already in that state, or not offered it, are skipped;
     * on untick, teaching-group members are skipped unless `remove_from_groups`.
     */
    bulkStudentSubjects: (body: { class_id: number; year?: string; node_id: number; action: "tick" | "untick"; student_ccs: number[]; remove_from_groups?: boolean }) =>
        data<StudentSubjectsBulkResult>(api.post("/v1/subject-trees/student-subjects/bulk", body)),
    /** TAFSD-782: pasted G.R. numbers → the class's students (every campus and section in scope). */
    resolveStudentGr: (body: { class_id: number; year?: string; gr_numbers: string[] }) =>
        data<ResolvedGr>(api.post("/v1/subject-trees/student-subjects/resolve-gr", body)),
};

/** G.R. numbers as pasted from a sheet: one per line, or separated by commas, semicolons, spaces or tabs. */
export function splitGrNumbers(text: string): string[] {
    return text
        .split(/[\s,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
}

export function subjectErrMsg(err: unknown, fallback: string): string {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    if (Array.isArray(m)) return m.join(", ");
    return typeof m === "string" && m.trim() ? m : fallback;
}

/** Settings a class can override, as the backend names them, with a label. */
export const FIELD_LABEL: Record<string, string> = {
    name: "Name",
    sor_label: "SOR label",
    sort_order: "Order",
    children_on_sor: "Children on SOR",
    weight: "Weight",
    counts_toward_parent: "Counts toward parent",
    counts_toward_total: "Counts toward total",
    grading_kind: "Grading",
    is_compulsory: "Compulsory",
    option_group: "Option group",
    short_code: "Short code",
    paper_code: "Paper code",
    is_taught: "Taught",
    codes: "Board codes",
    campuses: "Campuses",
    parent: "Position",
};
