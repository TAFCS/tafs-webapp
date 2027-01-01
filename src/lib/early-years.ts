export type Skill = {
    id: number;
    code: string;
    tracing?: boolean;
    domain: string;
    group: string;
    label: string;
    page: number;
    kind: "rating" | "english" | "urdu" | "numbers" | "names" | "backward" | "text" | "promotion";
};
export type ResponseCell = {
    selectedLetters?: string[] | null;
    value: string;
    revision: number;
    assignment: number;
    hasMaker: boolean;
    final: boolean;
    history?: {
        actor: string;
        role: string;
        at: string;
        value: string | null;
        reason: string | null;
        revision: number;
        final: boolean;
    }[];
};
export type Child = {
    cc: number;
    name: string;
    sectionKey: string;
    campus: string;
    section: string;
    cells: Record<number, ResponseCell>;
};
export type Evaluation = {
    fields: Skill[];
    rows: Child[];
    ratings: string[];
    letters: { english: string[]; urdu: string[] };
    promotion: string[];
};
export type Target = { child: Child; skill: Skill; cell: ResponseCell };
export type Action = "save" | "approve" | "correct";
export const skillTitle = (s: Skill) =>
    [...new Set([s.group, s.label + (s.code === "EY2-english-4-2" ? " (upper and lower case)" : "")].filter(Boolean))].join(" / ");
export function isTracing(skill: Skill) {
    return skill.tracing === true || (skill.kind !== "rating" &&
        ["EY1-english-4-3", "EY1-urdu-3-3", "EY2-english-4-3", "EY2-urdu-4-3"].includes(skill.code));
}

export function legacyTracing({ skill, cell }: Target) {
    return isTracing(skill) && !!cell.value && (cell.selectedLetters === null || cell.value.includes(" – "));
}

export function editBody(action: Action, targets: Target[], value?: string, reason?: string) {
    return {
        action,
        reason,
        cells: targets.map(({ child, skill, cell }) => ({
            cc: child.cc,
            node: skill.id,
            revision: cell.revision,
            assignment: cell.assignment,
            value: value ?? cell.value,
            ...(isTracing(skill) && { selectedLetters: (value ?? cell.value).split(", ").filter(Boolean) }),
        })),
    };
}
export function validRange(kind: Skill["kind"], from: string, to: string) {
    return (
        [from, to].every((x) => /^(0|[1-9]\d{0,3})$/.test(x)) &&
        (kind === "backward" ? Number(from) >= Number(to) : Number(from) <= Number(to))
    );
}
