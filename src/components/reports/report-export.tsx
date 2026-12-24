"use client";

import { useEffect, useState, type ReactNode } from "react";
import { FileDown, Loader2, type LucideIcon } from "lucide-react";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { Button, Checkbox, Modal } from "@/components/ui";
import { downloadReportFile, reportExportErrorMessage } from "@/lib/download-report";
import {
    pickedColumns,
    pickedGroup,
    reportExportParams,
    standardColumns,
    storedColumns,
    type ExportFormat,
    type PdfPaper,
    type ReportExportChoice,
    type ReportExportSpec,
} from "@/lib/report-export";
import { PaperPicker, loadSavedPaper, savePaper } from "./pdf-paper";

/**
 * TAFSD-837: the export of every report. One dialog: file type, columns,
 * grouping and paper. What a report offers comes from the server's report
 * catalog, so adding a report there and putting this on its page is all it takes.
 */

const FORMATS: ReadonlyArray<{ id: ExportFormat; label: string }> = [
    { id: "xlsx", label: "Excel" },
    { id: "csv", label: "CSV" },
    { id: "pdf", label: "PDF" },
];

let catalog: Promise<Record<string, ReportExportSpec>> | null = null;
const loadCatalog = () =>
    (catalog ??= api
        .get("/v1/report-exports")
        .then((r) => r.data.data)
        .catch((err) => {
            catalog = null;
            throw err;
        }));

const choiceKey = (report: string) => "report-export:" + report;
/** The last choice for this report on this browser. */
function savedChoice(report: string): ReportExportChoice {
    try {
        const saved = JSON.parse(window.localStorage.getItem(choiceKey(report)) ?? "{}");
        return { columns: Array.isArray(saved.columns) ? saved.columns : [], group: typeof saved.group === "string" ? saved.group : "" };
    } catch {
        return { columns: [], group: "" };
    }
}

/** Choices a page keeps in its own URL, so a shared link or quick report opens with them. */
export type ExportValues = Partial<ReportExportChoice> & { format?: ExportFormat; paper?: PdfPaper };

export type ReportExportProps = {
    /** The report's key in the server's report catalog. */
    report: string;
    /** "Deposits": the dialog's title reads "Export Deposits". */
    name: string;
    description?: string;
    path: string;
    /** The page's filters, as the API takes them. */
    params: Record<string, unknown>;
    /** File name without its extension, for when the server doesn't send one. */
    fileName: string;
    /** Why exporting is off right now, e.g. "Wait for the report to load". */
    disabledReason?: string | false;
    /** One button that opens the dialog, instead of Excel / CSV / PDF. */
    button?: { label: string; icon?: LucideIcon; title?: string };
    /** Options only this report has (layout, breakdown…). Their values go in `params`. */
    options?: ReactNode;
    /** An extra control shown while a column is ticked, by column key. */
    columnOptions?: Record<string, ReactNode>;
    values?: ExportValues;
    onChange?: (patch: ExportValues) => void;
    tooWideForA4?: (columns: string[]) => boolean;
    paperNote?: string;
    /** Set to open the dialog from outside, as a quick report does. */
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
};

export function ReportExport(props: ReportExportProps) {
    const { button, disabledReason, open, onOpenChange } = props;
    const [opened, setOpened] = useState(false);
    const [format, setFormat] = useState<ExportFormat>("xlsx");
    const [busy, setBusy] = useState(false);
    const disabled = busy || !!disabledReason;
    const title = busy ? "Preparing the download" : disabledReason || undefined;
    const start = (next?: ExportFormat) => {
        if (next) {
            setFormat(next);
            props.onChange?.({ format: next });
        }
        setOpened(true);
        onOpenChange?.(true);
    };
    const close = () => {
        setOpened(false);
        onOpenChange?.(false);
    };
    const Icon = button?.icon;
    return (
        <>
            {button ? (
                <Button disabled={disabled} title={title ?? button.title} onClick={() => start()}>
                    {Icon && <Icon className="h-4 w-4" />}
                    {button.label}
                </Button>
            ) : (
                FORMATS.map((f) => (
                    <Button key={f.id} disabled={disabled} title={title} onClick={() => start(f.id)}>
                        {f.label}
                    </Button>
                ))
            )}
            {(opened || open) && (
                <ExportDialog
                    // A different layout is a different sheet, with its own columns.
                    key={props.report}
                    {...props}
                    format={props.values?.format ?? format}
                    setFormat={(f) => {
                        setFormat(f);
                        props.onChange?.({ format: f });
                    }}
                    busy={busy}
                    setBusy={setBusy}
                    close={close}
                />
            )}
        </>
    );
}

function ExportDialog({
    report,
    name,
    description,
    path,
    params,
    fileName,
    options,
    columnOptions,
    values,
    onChange,
    tooWideForA4,
    paperNote,
    format,
    setFormat,
    busy,
    setBusy,
    close,
}: ReportExportProps & {
    format: ExportFormat;
    setFormat: (f: ExportFormat) => void;
    busy: boolean;
    setBusy: (b: boolean) => void;
    close: () => void;
}) {
    const [spec, setSpec] = useState<ReportExportSpec | null>(null);
    const [failed, setFailed] = useState(false);
    const [own, setOwn] = useState(() => savedChoice(report));
    const [ownPaper, setOwnPaper] = useState<PdfPaper>(loadSavedPaper);
    // "Clear" leaves nothing ticked, which is not the same as the standard sheet.
    const [cleared, setCleared] = useState(false);

    useEffect(() => {
        let live = true;
        loadCatalog()
            .then((all) => (all[report] ? live && setSpec(all[report]) : live && setFailed(true)))
            .catch(() => live && setFailed(true));
        return () => {
            live = false;
        };
    }, [report]);

    const choice: ReportExportChoice = { columns: values?.columns ?? own.columns, group: values?.group ?? own.group };
    const change = (patch: Partial<ReportExportChoice>) => {
        const next = { ...own, ...patch };
        setOwn(next);
        onChange?.(patch);
        try {
            window.localStorage.setItem(choiceKey(report), JSON.stringify(next));
        } catch {
            // Not remembering is fine.
        }
    };
    const picked = !spec || cleared ? [] : pickedColumns(spec, choice.columns);
    const setPicked = (columns: string[]) => {
        setCleared(!columns.length);
        if (spec && columns.length) change({ columns: storedColumns(spec, columns) });
    };
    const toggle = (key: string) => setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]);

    const wide = !!tooWideForA4?.(picked);
    const pagePaper = values?.paper ?? ownPaper;
    const paper: PdfPaper = wide ? "A3" : pagePaper;
    const setPaper = (p: PdfPaper) => {
        setOwnPaper(p);
        savePaper(p);
        onChange?.({ paper: p });
    };
    // Only S# is no sheet at all.
    const nothing = !!spec && !picked.some((k) => k !== "sno");

    const submit = async () => {
        setBusy(true);
        try {
            await downloadReportFile(path, { ...params, ...reportExportParams(spec, choice, format, paper) }, `${fileName}.${format}`);
            close();
        } catch (err) {
            toast.error(await reportExportErrorMessage(err, `Could not export ${name}.`));
        } finally {
            setBusy(false);
        }
    };

    const formatLabel = FORMATS.find((f) => f.id === format)!.label;
    const waiting = !spec && !failed;
    return (
        <Modal
            title={"Export " + name}
            subtitle={description ?? "Uses the filters on this page. Untick any column you don't need."}
            icon={FileDown}
            width={560}
            onClose={close}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={close}>Cancel</Button>
                    <Button
                        variant="primary"
                        onClick={submit}
                        disabled={busy || waiting || nothing}
                        title={nothing ? "Pick at least one column besides S#" : waiting ? "Loading the columns" : undefined}
                    >
                        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                        {busy ? "Preparing…" : "Export " + formatLabel}
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                <OptionChoice label="File" value={format} options={FORMATS} columns={3} onChange={setFormat} />
                {options}
                {waiting && <p className="text-sm text-ink-3">Loading the columns…</p>}
                {failed && <p className="text-sm text-warn">The column list could not be loaded. Exporting now gives the standard sheet.</p>}
                {spec && (
                    <fieldset className="min-w-0">
                        <legend className="text-xs font-medium text-ink-3">Columns</legend>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                            <button type="button" className="min-h-8 text-ink hover:underline" onClick={() => setPicked(spec.columns.map((c) => c.key))}>
                                Select all
                            </button>
                            <button type="button" className="min-h-8 text-ink-2 hover:underline" onClick={() => setPicked(standardColumns(spec))}>
                                Standard sheet
                            </button>
                            <button type="button" className="min-h-8 text-ink-2 hover:underline" onClick={() => setPicked([])}>
                                Clear
                            </button>
                            <span className="ml-auto tabular-nums text-ink-3">
                                {picked.length} of {spec.columns.length}
                            </span>
                        </div>
                        <div className="grid gap-x-4 sm:grid-cols-2">
                            {spec.columns.map((c) => (
                                <label key={c.key} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-[13px] text-ink hover:bg-sunken">
                                    <span className="flex shrink-0"><Checkbox checked={picked.includes(c.key)} onChange={() => toggle(c.key)} /></span>
                                    {c.label}
                                </label>
                            ))}
                        </div>
                        {Object.entries(columnOptions ?? {}).map(([key, node]) => picked.includes(key) && <div key={key} className="mt-3">{node}</div>)}
                    </fieldset>
                )}
                {!!spec?.groups?.length && (
                    <OptionChoice
                        label="Group by"
                        value={pickedGroup(spec, choice.group)}
                        options={[{ id: "none", label: "None" }, ...spec.groups]}
                        columns={3}
                        onChange={(group) => change({ group })}
                    />
                )}
                {format === "pdf" && <PaperPicker paper={pagePaper} onChange={setPaper} tooWideForA4={wide} note={paperNote} />}
            </div>
        </Modal>
    );
}

/** A labelled set of mutually exclusive choices, optionally with a hint each. */
export function OptionChoice<T extends string>({
    label,
    value,
    options,
    onChange,
    columns = 1,
}: {
    label: string;
    value: T;
    options: ReadonlyArray<{ id: T; label: string; hint?: string }>;
    onChange: (value: T) => void;
    columns?: 1 | 2 | 3;
}) {
    const grid = { 1: "grid-cols-1", 2: "sm:grid-cols-2", 3: "grid-cols-3" }[columns];
    return (
        <div role="group" aria-label={label} className="flex flex-col gap-2">
            <span className="text-xs font-medium text-ink-3">{label}</span>
            <div className={`grid ${grid} gap-2`}>
                {options.map((option) => (
                    <button
                        key={option.id}
                        type="button"
                        onClick={() => onChange(option.id)}
                        aria-pressed={value === option.id}
                        className={`min-h-10 rounded-xl border px-3 py-2 text-left transition-colors ${
                            value === option.id ? "border-brand bg-sunken text-ink" : "border-line text-ink-2 hover:bg-sunken"
                        }`}
                    >
                        <span className="block text-sm font-semibold">{option.label}</span>
                        {option.hint && <span className="block text-xs text-ink-3">{option.hint}</span>}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** A checkbox with a title and a one-line explanation. */
export function OptionCheck({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <label className="flex cursor-pointer items-start gap-3">
            <span className="mt-0.5 flex shrink-0"><Checkbox checked={checked} onChange={onChange} /></span>
            <span>
                <span className="block text-sm font-semibold text-ink">{label}</span>
                {hint && <span className="block text-xs text-ink-3">{hint}</span>}
            </span>
        </label>
    );
}
