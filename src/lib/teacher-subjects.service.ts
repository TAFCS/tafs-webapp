import api from "./api";

/**
 * TAFSD-782: Teacher subjects. One class at a time: its sections × its
 * top-level subjects and who teaches each. The write rules (an "All subjects"
 * teacher is never changed here, taking out a teacher's last subject in a
 * section unlinks them from it) are the backend's; this only carries requests.
 */

export interface MatrixTeacher {
    employee_id: number;
    name: string;
    /** specific: linked to this subject. all: teaches "All subjects" in the section (set in the employee form). */
    kind: "specific" | "all";
}

/** A teaching group's teacher in one section (TAFSD-784). Read-only: edited on Teaching Groups. */
export interface MatrixGroup {
    group_id: number;
    employee_id: number;
    name: string;
    /** e.g. "Physics Practical"; null for the main group. */
    label: string | null;
    /** The group's students who are in this section. */
    students: number;
}

export interface TeacherMatrix {
    academic_year: string;
    class: { id: number; description: string; class_code: string };
    /** TREE: the class's subject tree for the year. CATALOGUE: no tree, so every active subject. */
    source: "TREE" | "CATALOGUE";
    /** The campus filter's options: every campus the class runs at, in scope. */
    campuses: { id: number; name: string }[];
    /** offered false: teachers are linked to it, but the class does not run that section at that campus. */
    sections: { campus_id: number; campus: string; section_id: number; section: string; offered: boolean }[];
    subjects: { subject_id: number; label: string; code: string | null }[];
    /** Keyed by `${campus_id}:${section_id}:${subject_id}`. */
    cells: Record<string, MatrixTeacher[]>;
    /** Teaching-group teachers, same keys. Older backends leave it out. */
    groups?: Record<string, MatrixGroup[]>;
}

export interface TeacherHit {
    id: number;
    full_name: string | null;
    employee_code: string | null;
    campus_id: number | null;
    campus: string | null;
}

export interface TeacherCell {
    campus_id: number;
    class_id: number;
    section_id: number;
    subject_id: number;
    year?: string;
}

export interface TeacherWriteResult {
    changes: { employee_id: number; op: "ADD" | "REMOVE"; campus_id: number; section_id: number; subject_id: number; effect: string }[];
    skipped: { employee_id: number; op: "ADD" | "REMOVE"; reason: string }[];
}

export const matrixCellKey = (campusId: number, sectionId: number, subjectId: number) => `${campusId}:${sectionId}:${subjectId}`;

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const teacherSubjectsService = {
    matrix: (params: { class_id: number; year?: string; campus_ids?: number[] }) =>
        data<TeacherMatrix>(
            api.get("/v1/teacher-subjects/class-matrix", {
                params: {
                    class_id: params.class_id,
                    ...(params.year ? { year: params.year } : {}),
                    ...(params.campus_ids?.length ? { campus_ids: params.campus_ids.join(",") } : {}),
                },
            }),
        ),
    /** Active staff in scope matching `q`, `campus_id`'s own first. An empty `q` returns []. */
    searchTeachers: (q: string, campus_id?: number) =>
        q.trim()
            ? data<TeacherHit[]>(api.get("/v1/teacher-subjects/teachers/search-simple", { params: { q: q.trim(), ...(campus_id ? { campus_id } : {}) } }))
            : Promise.resolve([] as TeacherHit[]),
    add: (employee_id: number, cell: TeacherCell) => data<TeacherWriteResult>(api.post("/v1/teacher-subjects/add", { employee_id, ...cell })),
    remove: (employee_id: number, cell: TeacherCell) => data<TeacherWriteResult>(api.post("/v1/teacher-subjects/remove", { employee_id, ...cell })),
    /** "Same for all sections": the subject's specific teachers in `to` become `from`'s. */
    copy: (body: {
        class_id: number;
        subject_id: number;
        year?: string;
        from: { campus_id: number; section_id: number };
        to: { campus_id: number; section_id: number }[];
    }) => data<TeacherWriteResult>(api.post("/v1/teacher-subjects/copy", body)),
};
