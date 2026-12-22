import type { RowChange, RunRow } from "./exam-runs.service";

type Part = Pick<RunRow, "node_id">;
export type MaximumMode = "total" | "papers";

/** One request changes the whole breakdown. A blank total clears all maxima. */
export function maximumChanges(
    subjectId: number,
    parts: Part[],
    mode: MaximumMode,
    values: Record<number, string>,
): RowChange[] | null {
    const parse = (id: number) => {
        const text = values[id]?.trim();
        if (!text) return null;
        const n = Number(text);
        return n > 0 && n <= 99999 && /^\d*(?:\.\d{0,2})?$/.test(text) ? n : NaN;
    };
    if (mode === "total") {
        const total = parse(subjectId);
        if (Number.isNaN(total)) return null;
        return [
            { node_id: subjectId, max_marks: total },
            ...parts.map(({ node_id }) => ({ node_id, max_marks: null, counts_as: null })),
        ];
    }
    const changes: RowChange[] = [{ node_id: subjectId, max_marks: null }];
    for (const { node_id } of parts) {
        const max = parse(node_id);
        if (max == null || Number.isNaN(max)) return null;
        changes.push({ node_id, max_marks: max });
    }
    return changes;
}
