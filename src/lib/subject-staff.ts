export type StaffRole = "maker" | "checker";
export type Person = {
    id: string; name: string; username: string;
    canMake: boolean; canGrantMaker: boolean; canCheck: boolean; canGrant?: boolean;
};
export type RunChoice = { id: number; name: string; year: string; className: string };
export type SubjectRow = {
    runId: number; year: string; className: string; exam: string;
    subjectId: number; name: string; subjectKey: number | null; paperCount: number;
    revision: number; maker: string[]; checker: string[]; makerInherited: boolean; checkerInherited: boolean;
};
export type Catalog = { rows: SubjectRow[]; people: Person[] };
export type Outcome = SubjectRow & {
    status: "ready" | "unchanged" | "saved" | "skipped"; reason: string;
    proposed: string[]; grants: string[]; preview: string;
};
export type Target = Pick<SubjectRow, "runId" | "subjectId" | "revision"> & { preview?: string };

export function toggle<T>(values: T[], id: T) {
    return values.includes(id) ? values.filter(v => v !== id) : [...values, id];
}

// Never treat matching labels as authority. Only a shared catalogue subject
// can select several classes at once. Local paper names stay independent.
export function subjectGroups(rows: SubjectRow[]) {
    const base = (row: SubjectRow) => row.subjectKey == null ? "local-" + row.subjectId : "subject-" + row.subjectKey;
    const groups = new Map<string, { name: string; rows: SubjectRow[] }>();
    for (const row of rows) {
        const ambiguous = rows.some(r => r.runId === row.runId && r.subjectId !== row.subjectId && base(r) === base(row));
        const key = ambiguous ? "local-" + row.subjectId : base(row);
        const group = groups.get(key) ?? { name: row.name, rows: [] };
        group.rows.push(row);
        groups.set(key, group);
    }
    return [...groups].map(([key, group]) => ({ key, ...group,
        name: key.startsWith("local-") ? group.name + " · " + group.rows[0].className + " #" + group.rows[0].subjectId : group.name,
    }));
}

export function selection(runs: RunChoice[], groups: ReturnType<typeof subjectGroups>, keys: string[]) {
    const selected = groups.filter(g => keys.includes(g.key));
    const rows = selected.flatMap(g => g.rows);
    const missing = selected.flatMap(g => runs.filter(run => !g.rows.some(r => r.runId === run.id))
        .map(run => ({ run, name: g.name, key: g.key })));
    return { rows, missing };
}

export function targets(rows: (SubjectRow | Outcome)[]): Target[] {
    return rows.map(({ runId, subjectId, revision, ...row }) => ({
        runId, subjectId, revision, ...("preview" in row && { preview: row.preview }),
    }));
}

export function staffAccess(person: Person, role: StaffRole) {
    const granted = role === "maker" ? person.canMake : person.canCheck;
    const grantable = role === "maker" ? person.canGrantMaker : person.canGrant;
    return granted ? "ready" : grantable ? "grant" : "blocked";
}

export function entryLinks(run: { id: number; is_maker: boolean; is_checker: boolean; has_checker_only?: boolean }) {
    return (["maker", "checker"] as const).filter(role => role === "maker" ? run.is_maker : run.is_checker)
        .map(role => ({
            role,
            path: "/exams/runs/" + run.id + "/marks?role=" + role,
            label: role === "maker" ? "Maker entry" : run.has_checker_only === false ? "Checker approval" : "Checker entry",
        }));
}
