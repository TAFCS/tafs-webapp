/**
 * TAFSD-837: the choice behind every report export — which columns, which
 * group, which paper — and the query params that carry it. Pure functions, so
 * `npm run test:unit` covers them. What a report offers comes from the server
 * (GET /report-exports, tafs-backend report-catalog.ts), never from a page.
 */
export type ExportFormat = "xlsx" | "csv" | "pdf";
export type PdfPaper = "A4" | "A3";

export interface ReportExportSpec {
    /** `optional` columns are not on the standard sheet. */
    columns: { key: string; label: string; optional?: boolean }[];
    groups?: { id: string; label: string }[];
    defaultGroup?: string;
    /** The report's own param names, where they aren't export_columns / export_group. */
    params?: { columns?: string; group?: string };
}

export interface ReportExportChoice {
    /** Empty = the standard sheet. */
    columns: string[];
    /** "none", a group id, or empty for the report's default. */
    group: string;
}

export const standardColumns = (spec: ReportExportSpec) => spec.columns.filter((c) => !c.optional).map((c) => c.key);

/** The columns ticked in the dialog: the choice, less anything the report no longer has. */
export function pickedColumns(spec: ReportExportSpec, columns: string[]): string[] {
    const known = spec.columns.map((c) => c.key).filter((k) => columns.includes(k));
    return known.length ? known : standardColumns(spec);
}

/** What to keep: empty for the standard sheet, else the ticked columns in sheet order. */
export function storedColumns(spec: ReportExportSpec, picked: string[]): string[] {
    const standard = standardColumns(spec);
    const inOrder = spec.columns.map((c) => c.key).filter((k) => picked.includes(k));
    return inOrder.length === standard.length && standard.every((k) => inOrder.includes(k)) ? [] : inOrder;
}

export function pickedGroup(spec: ReportExportSpec, group: string): string {
    const fallback = spec.defaultGroup ?? "none";
    return group === "none" || spec.groups?.some((g) => g.id === group) ? group : fallback;
}

/** The query params for one download. The standard sheet and default group send nothing. */
export function reportExportParams(
    spec: ReportExportSpec | null,
    choice: ReportExportChoice,
    format: ExportFormat,
    paper: PdfPaper,
): Record<string, string | undefined> {
    const out: Record<string, string | undefined> = { format, paper: format === "pdf" ? paper : undefined };
    if (!spec) return out;
    const columns = storedColumns(spec, pickedColumns(spec, choice.columns));
    if (columns.length) out[spec.params?.columns ?? "export_columns"] = columns.join(",");
    const group = pickedGroup(spec, choice.group);
    if (group !== (spec.defaultGroup ?? "none")) out[spec.params?.group ?? "export_group"] = group;
    return out;
}
