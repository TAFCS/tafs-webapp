"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BookmarkPlus, LayoutTemplate, Loader2, Lock, Plus, Save, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { campusesService, type Campus } from "@/lib/campuses.service";
import { useUserScope } from "@/hooks/use-tile-access";
import { useExamDocumentsAccess } from "@/hooks/use-exam-documents-access";
import { getAcademicYears } from "@/lib/fee-utils";
import { newKey, type GridRow } from "./schedule-grid";
import { FrontNotePreview, type FrontNoteVerdict } from "./FrontNotePreview";
import { BackNoticePreview, type BackNoticeVerdict } from "./BackNoticePreview";
import { AppTextsSection, appTextsBlocking, appTextsFrom } from "./AppTextsSection";
import {
    DOC_TYPE_LABELS,
    examDocumentsService,
    NOTICE_KIND_LABELS,
    inferScheduleLayout,
    scheduleHeadingFor,
    SCHEDULE_LAYOUT_LABELS,
    SCHEDULE_LAYOUTS,
    type ExamPaper,
    type ExamPreset,
    type ExamPresetRow,
    type ExamSchedule,
    type BackNoticePreview as BackPreview,
    type ExamScheduleUpsert,
    type ScheduleLayout,
} from "@/lib/exam-documents.service";

/** VI–X (15–19) get an admit card; every other class a statement of entry. Mirrors the backend. */
const SECONDARY = new Set([15, 16, 17, 18, 19]);
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];


/** TAFSD-522: sessions offered in the dropdown, last year to two ahead; the current one is the default. */
const SESSIONS = getAcademicYears(1, 2);
const CURRENT_SESSION = SESSIONS[1];

const errMsg = (err: unknown, fallback: string) => {
    const m = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
    return Array.isArray(m) ? m.join(", ") : typeof m === "string" ? m : fallback;
};

/**
 * Saved papers back into grid rows. TAFSD-690: every layout has a time per cell.
 * A row is one date with a time; a day's papers are placed earliest first, each
 * joining a row with its own time where its class is free, else any row of the
 * day where its class is free (keeping its own time), else opening a row. So a
 * class's second paper on a day opens another row under the first (TAFSD-686),
 * never " / " in one cell. A cell's own time is filled only when it differs from
 * the row's; otherwise the box stays empty and takes the row's (TAFSD-685).
 * Mirrors the backend's scheduleRows (exam-schedule-export.ts).
 */
function rowsFromPapers(papers: ExamPaper[]): GridRow[] {
    const days = new Map<string, GridRow[]>();
    const out: GridRow[] = [];
    const sorted = papers
        .map((p, i) => ({ p, i, time: p.time_text.trim() }))
        .sort((a, b) => a.p.paper_date.localeCompare(b.p.paper_date) || startMinutes(a.time) - startMinutes(b.time) || a.i - b.i);
    for (const { p, time } of sorted) {
        const day = days.get(p.paper_date) ?? days.set(p.paper_date, []).get(p.paper_date)!;
        const free = day.filter((r) => !r.cells[p.class_id]);
        let row = free.find((r) => r.time === time) ?? free[0];
        if (!row) {
            row = { key: newKey(), date: p.paper_date, time, cells: {}, times: {}, codes: {} };
            day.push(row);
            out.push(row);
        }
        row.cells[p.class_id] = p.subject;
        const code = p.code?.trim();
        if (code) row.codes![p.class_id] = code;
        if (time !== row.time) row.times![p.class_id] = time;
    }
    return out.sort((a, b) => a.date.localeCompare(b.date) || startMinutes(a.time) - startMinutes(b.time));
}

/**
 * When a time like "11:15 - 12:30" starts, in minutes. School times carry no AM / PM,
 * so 1:00 to 6:59 is the afternoon. Mirrors the backend's startMinutes.
 */
function startMinutes(time: string): number {
    const m = /(\d{1,2})[:.](\d{2})/.exec(time);
    if (!m) return 24 * 60;
    const h = Number(m[1]);
    return (h >= 1 && h < 7 ? h + 12 : h) * 60 + Number(m[2]);
}

/** TAFSD-525: a preset's rows into the grid, dates left for the admin. */
const rowsFromPreset = (rows: ExamPresetRow[]): GridRow[] =>
    rows.map((r) => ({
        key: newKey(),
        date: "",
        time: r.time,
        cells: Object.fromEntries(Object.entries(r.cells).map(([k, v]) => [Number(k), v])),
        times: Object.fromEntries(Object.entries(r.times ?? {}).map(([k, v]) => [Number(k), v])),
        codes: Object.fromEntries(Object.entries(r.codes ?? {}).map(([k, v]) => [Number(k), v])),
    }));

const input =
    "w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm outline-none focus:ring-2 focus:ring-primary/20";
const label = "text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em] ml-1";

/** TAFSD-591: the documents a field prints on, shown as small tags beside its label. */
type PrintedDoc = "schedule" | "entry" | "admit";
const PRINTED_DOC_LABELS: Record<PrintedDoc, string> = { schedule: "Schedule sheet", entry: "Statement of entry", admit: "Admit card" };
const ALL_DOCS: PrintedDoc[] = ["schedule", "entry", "admit"];
const tag = "text-[10px] font-semibold px-1.5 py-0.5 rounded-md";

function FieldLabel({ children, printsOn }: { children: React.ReactNode; printsOn: PrintedDoc[] | "nowhere" }) {
    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <span className={label}>{children}</span>
            {printsOn === "nowhere" ? (
                <span className={`${tag} bg-zinc-50 dark:bg-zinc-900 text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800`}>Not printed</span>
            ) : (
                <>
                    <span className="text-[10px] text-zinc-400">Prints on</span>
                    {printsOn.map((d) => (
                        <span key={d} className={`${tag} bg-primary/10 text-primary`}>
                            {PRINTED_DOC_LABELS[d]}
                        </span>
                    ))}
                </>
            )}
        </div>
    );
}

/** One note per line, without a typed "1." or bullet (the documents number or bullet them). */
const noteLines = (text: string) => text.split(/\r?\n/).map((n) => n.replace(/^\s*(\d+[.)]|[•·-])\s*/, "").trim()).filter(Boolean);
/** TAFSD-555: the backend takes at most this many front-note lines (one page), each at most MAX_FRONT_CHARS long. */
const MAX_FRONT_LINES = 12;
const MAX_FRONT_CHARS = 250;

/** TAFSD-631: the most rules the back of a statement of entry may have (the backend's BACK_NOTICE_MAX_ITEMS). */
const MAX_BACK_RULES = 25;
/** TAFSD-632: the reporting time, as the backend caps it. */
const MAX_REPORTING_CHARS = 20;
const SUB_POINT = /^\s*[-•]\s+/;

/** TAFSD-631: the back page's rules as the editor shows them: one rule per line, its sub-points under it as "- " lines. */
function backTextFrom(items: string[]): string {
    return items.join("\n");
}

/** TAFSD-631: the editor's text back into rules. A "- " line belongs to the rule above it; typed numbering is dropped. */
function backItemsFrom(text: string): string[] {
    const rules: string[] = [];
    for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        if (SUB_POINT.test(line) && rules.length) rules[rules.length - 1] += `\n- ${line.replace(SUB_POINT, "")}`;
        else rules.push(line.replace(/^\d+[.)]\s*/, ""));
    }
    return rules;
}

export function ScheduleEditor({
    schedule,
    readOnly,
    onSaved,
    onCancel,
}: {
    schedule?: ExamSchedule;
    readOnly?: boolean;
    onSaved: (s: ExamSchedule) => void;
    onCancel?: () => void;
}) {
    const [campuses, setCampuses] = useState<Campus[]>([]);
    // TAFSD-657: one schedule can serve several campuses.
    const [campusIds, setCampusIds] = useState<number[]>(schedule?.campus_ids ?? []);
    const [academicYear, setAcademicYear] = useState(schedule?.academic_year ?? CURRENT_SESSION);
    const [title, setTitle] = useState(schedule?.title ?? "");
    // TAFSD-591: the schedule sheet's own heading; empty builds it from the assessment name.
    const [heading, setHeading] = useState(schedule?.schedule_heading ?? "");
    const [segmentLine, setSegmentLine] = useState(schedule?.segment_line ?? "");
    const [referenceNo, setReferenceNo] = useState(schedule?.reference_no ?? "");
    const [feeDate, setFeeDate] = useState(schedule?.fee_date ?? "");
    const [issueFrom, setIssueFrom] = useState(schedule?.issue_from ?? "");
    const [classIds, setClassIds] = useState<number[]>(schedule?.classes.map((c) => c.id) ?? []);
    // TAFSD-525: "" means the layout follows the classes.
    const [layoutChoice, setLayoutChoice] = useState<ScheduleLayout | "">(schedule?.layout_chosen ? schedule.layout : "");
    const [rows, setRows] = useState<GridRow[]>(() => (schedule ? rowsFromPapers(schedule.papers) : []));
    const [notesText, setNotesText] = useState((schedule?.notes ?? []).join("\n"));
    // TAFSD-555: the front-of-document note; empty prints no note box (TAFSD-631).
    const [frontText, setFrontText] = useState((schedule?.document_notes ?? []).join("\n"));
    // TAFSD-631: the back of the statement of entry. Null: the standard notice; text: this schedule's own rules.
    const [backText, setBackText] = useState<string | null>(schedule?.back_notice_items?.length ? backTextFrom(schedule.back_notice_items) : null);
    const [backSubtitle, setBackSubtitle] = useState(schedule?.back_notice_subtitle ?? "");
    // TAFSD-632: REPORT BY on every statement of entry (and admit card, TAFSD-636); empty prints a dash.
    const [reportingTime, setReportingTime] = useState(schedule?.reporting_time ?? "");
    // TAFSD-676: every parent-app text, required; a new schedule starts from the standard wording.
    const [appTexts, setAppTexts] = useState(() => appTextsFrom(schedule));
    const [backPreview, setBackPreview] = useState<BackPreview | null>(null);
    const [backVerdict, setBackVerdict] = useState<BackNoticeVerdict>({ blocking: null });
    const backItems = useMemo(() => (backText === null ? [] : backItemsFrom(backText)), [backText]);
    // TAFSD-555: set by the live preview when the front note is too long to print.
    const [frontVerdict, setFrontVerdict] = useState<FrontNoteVerdict>({ blocking: null });
    const [saving, setSaving] = useState(false);
    const [presets, setPresets] = useState<ExamPreset[]>([]);
    const [presetId, setPresetId] = useState<number | null>(null);
    const [presetName, setPresetName] = useState<string | null>(null);
    const [savingPreset, setSavingPreset] = useState(false);
    // TAFSD-691: only classes in your scope are offered, and the fee date is its own grant.
    const { allows } = useUserScope();
    const access = useExamDocumentsAccess();
    const feeDateLocked = Boolean(schedule) && !access.can("change_fee_dates");

    useEffect(() => {
        campusesService.list().then(setCampuses).catch(() => toast.error("Could not load campuses"));
        examDocumentsService.listPresets().then(setPresets).catch(() => toast.error("Could not load presets"));
    }, []);

    useEffect(() => {
        if (!campusIds.length && campuses.length === 1) setCampusIds([campuses[0].id]);
    }, [campuses, campusIds]);

    const sortedCampusIds = useMemo(() => [...campusIds].sort((a, b) => a - b), [campusIds]);
    const chosenCampuses = useMemo(() => campuses.filter((c) => campusIds.includes(c.id)), [campuses, campusIds]);
    // TAFSD-657: campuses whose students hold documents from this schedule stay on it.
    const lockedCampusIds = schedule?.campus_ids_with_documents ?? [];
    const campusName = (id: number) => campuses.find((c) => c.id === id)?.campus_name ?? `Campus ${id}`;
    const toggleCampus = (id: number) => {
        if (campusIds.includes(id) && lockedCampusIds.includes(id)) {
            return toast.error(`Documents have been issued to students of ${campusName(id)}, so it stays on this schedule.`);
        }
        setCampusIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    };

    // TAFSD-523: the classes on offer are the chosen campus's own. TAFSD-657: with several campuses,
    // those every one of them offers; a class only some offer shows greyed, naming the ones that don't.
    const offeredAt = useMemo(
        () => new Map(chosenCampuses.map((c) => [c.id, new Set((c.offered_classes ?? []).filter((x) => x.is_active !== false).map((x) => x.id))])),
        [chosenCampuses],
    );
    const missingAt = (classId: number) => chosenCampuses.filter((c) => !offeredAt.get(c.id)?.has(classId));
    const { campusClasses, partlyOffered } = useMemo(() => {
        const any = new Map<number, string>();
        for (const c of chosenCampuses) for (const oc of c.offered_classes ?? []) if (oc.is_active !== false) any.set(oc.id, oc.description);
        const all = [...any.entries()]
            .map(([id, description]) => ({ id, description }))
            .filter((c) => readOnly || allows("classes", c.id))
            .sort((a, b) => a.id - b.id);
        const everywhere = (id: number) => chosenCampuses.every((c) => offeredAt.get(c.id)?.has(id));
        return { campusClasses: all.filter((c) => everywhere(c.id)), partlyOffered: all.filter((c) => !everywhere(c.id)) };
    }, [chosenCampuses, offeredAt, readOnly, allows]);
    const offeredIds = useMemo(() => new Set(campusClasses.map((c) => c.id)), [campusClasses]);
    const sortedClassIds = useMemo(() => [...classIds].sort((a, b) => a - b), [classIds]);
    // Names from every campus, so a class ticked at another campus is still named after a switch.
    const classNames = useMemo(() => {
        const m = new Map<number, string>((schedule?.classes ?? []).map((c) => [c.id, c.description]));
        for (const p of presets) for (const c of p.classes) m.set(c.id, c.description);
        for (const c of campuses) for (const oc of c.offered_classes ?? []) m.set(oc.id, oc.description);
        return m;
    }, [campuses, schedule, presets]);
    const className = (id: number) => classNames.get(id) ?? `Class ${id}`;
    // Ticked classes a chosen campus does not offer (after the campuses changed); they block saving.
    const notOffered = campuses.length && campusIds.length ? sortedClassIds.filter((id) => !offeredIds.has(id)) : [];
    const notOfferedText = notOffered
        .map((id) => `${className(id)} is not offered at ${(missingAt(id).map((c) => c.campus_name).join(", ") || "the chosen campus")}`)
        .join(". ");
    // TAFSD-522: a saved session outside the usual range still shows, selected.
    const sessions = SESSIONS.includes(academicYear) ? SESSIONS : [...SESSIONS, academicYear].sort();
    const defaultTime = rows[rows.length - 1]?.time || "8:00 – 11:30";
    const layout = layoutChoice || inferScheduleLayout(sortedClassIds);

    const toggleClass = (id: number) => setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    const updateRow = (key: string, patch: Partial<GridRow>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    const setCell = (key: string, classId: number, v: string) =>
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, cells: { ...r.cells, [classId]: v } } : r)));
    const setCellTime = (key: string, classId: number, v: string) =>
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, times: { ...(r.times ?? {}), [classId]: v } } : r)));
    const setCellCode = (key: string, classId: number, v: string) =>
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, codes: { ...(r.codes ?? {}), [classId]: v } } : r)));
    /** TAFSD-658: a class's syllabus / component code in a row. Admit cards (VI–X) have no code column, so none is sent for them. */
    const cellCode = (r: GridRow, id: number) => (SECONDARY.has(id) ? "" : (r.codes?.[id] ?? "").trim());
    /** TAFSD-690: a class's time in a row: its own when set, on every layout, else the row's. */
    const cellTime = (r: GridRow, id: number) => r.times?.[id]?.trim() || r.time.trim();

    const papers = (): ExamPaper[] =>
        rows.flatMap((r) =>
            sortedClassIds
                .map((id) => ({ id, subject: (r.cells[id] ?? "").trim() }))
                .filter((c) => c.subject && c.subject !== "-")
                .map((c) => ({ class_id: c.id, paper_date: r.date, time_text: cellTime(r, c.id), subject: c.subject, code: cellCode(r, c.id) || undefined })),
        );

    // ── Presets (TAFSD-525) ──────────────────────────────────────────────
    const applyPreset = (id: number) => {
        const p = presets.find((x) => x.id === id);
        if (!p) return;
        const hasWork = rows.some((r) => Object.values(r.cells).some((v) => v.trim())) || title.trim();
        if (hasWork && !window.confirm(`Replace the assessment name, heading, classes, papers, notes and back page with "${p.name}"? The front note is cleared.`)) return;
        setPresetId(p.id);
        setTitle(p.title);
        setHeading(p.schedule_heading ?? "");
        setSegmentLine(p.segment_line ?? "");
        setClassIds(p.classes.map((c) => c.id).filter((id) => allows("classes", id)));
        setLayoutChoice(p.layout);
        setRows(rowsFromPreset(p.rows));
        setNotesText(p.notes.join("\n"));
        // TAFSD-631: the front note is written per schedule, never carried by a preset.
        setFrontText("");
        setBackText(p.back_notice_items?.length ? backTextFrom(p.back_notice_items) : null);
        setBackSubtitle(p.back_notice_subtitle ?? "");
        setReportingTime(p.reporting_time ?? "");
        toast.success("Preset filled in. Enter the date of each paper day, and check the notes for this term's dates.");
    };

    const removePreset = async () => {
        const p = presets.find((x) => x.id === presetId);
        if (!p || !window.confirm(`Remove the preset "${p.name}"? Schedules made from it are not changed.`)) return;
        try {
            await examDocumentsService.deletePreset(p.id);
            setPresets((prev) => prev.filter((x) => x.id !== p.id));
            setPresetId(null);
            toast.success("Preset removed");
        } catch (err) {
            toast.error(errMsg(err, "Could not remove the preset"));
        }
    };

    const savePreset = async () => {
        const name = (presetName ?? "").trim();
        if (!name) return toast.error("Name the preset");
        if (!title.trim()) return toast.error("Enter the assessment name first");
        if (!sortedClassIds.length) return toast.error("Tick at least one class first");
        const presetRows: ExamPresetRow[] = rows.map((r) => {
            const cells: Record<string, string> = {};
            const times: Record<string, string> = {};
            const codes: Record<string, string> = {};
            for (const id of sortedClassIds) {
                const v = (r.cells[id] ?? "").trim();
                if (v && v !== "-") cells[id] = v;
                const t = r.times?.[id]?.trim();
                if (t && t !== r.time.trim()) times[id] = t;
                const code = cellCode(r, id);
                if (cells[id] && code) codes[id] = code;
            }
            return {
                time: r.time.trim(),
                cells,
                ...(Object.keys(times).length ? { times } : {}),
                ...(Object.keys(codes).length ? { codes } : {}),
            };
        });
        setSavingPreset(true);
        try {
            const saved = await examDocumentsService.createPreset({
                name,
                layout,
                title: title.trim(),
                schedule_heading: heading.trim() || undefined,
                segment_line: segmentLine.trim() || undefined,
                class_ids: sortedClassIds,
                rows: presetRows,
                notes: noteLines(notesText),
                back_notice_items: backItems,
                back_notice_subtitle: backItems.length ? backSubtitle.trim() || undefined : undefined,
                reporting_time: reportingTime.trim() || undefined,
            });
            setPresets((prev) => [...prev, saved]);
            setPresetId(saved.id);
            setPresetName(null);
            toast.success("Saved as a preset. Its dates are left out.");
        } catch (err) {
            toast.error(errMsg(err, "Could not save the preset"));
        } finally {
            setSavingPreset(false);
        }
    };

    const save = async () => {
        if (!campusIds.length) return toast.error("Choose at least one campus");
        if (!academicYear) return toast.error("Choose the academic session");
        if (notOffered.length) return toast.error(`${notOfferedText}. Untick ${notOffered.length === 1 ? "it" : "them"} first.`);
        if (!title.trim()) return toast.error("Enter the assessment name");
        if (!feeDate) return toast.error("Choose the fee date dues must be cleared through");
        if (!sortedClassIds.length) return toast.error("Tick at least one class");
        const bad = rows.find((r) => !r.date || !r.time.trim());
        if (bad) return toast.error(bad.date ? "Every row needs a time" : "Enter the date of every paper day");
        if (noteLines(frontText).length > MAX_FRONT_LINES) return toast.error(`The front note can have at most ${MAX_FRONT_LINES} lines, so it stays on one page`);
        if (longFrontLine >= 0) return toast.error(`Line ${longFrontLine + 1} of the front note is longer than ${MAX_FRONT_CHARS} characters. Split it in two.`);
        if (frontVerdict.blocking) return toast.error(frontVerdict.blocking);
        if (backText !== null && !backItems.length) return toast.error("The back page has no rules. Add some, or go back to the standard notice.");
        if (backItems.length > MAX_BACK_RULES) return toast.error(`The back page can have at most ${MAX_BACK_RULES} rules`);
        if (backVerdict.blocking) return toast.error(backVerdict.blocking);
        const textsBlocking = appTextsBlocking(appTexts);
        if (textsBlocking) return toast.error(`Parent app messages: ${textsBlocking}`);
        const body: ExamScheduleUpsert = {
            ...appTexts,
            campus_ids: sortedCampusIds,
            academic_year: academicYear,
            title: title.trim(),
            schedule_heading: heading.trim() || undefined,
            segment_line: segmentLine.trim() || undefined,
            reference_no: referenceNo.trim() || undefined,
            layout: layoutChoice || undefined,
            fee_date: feeDate,
            issue_from: issueFrom || undefined,
            notes: noteLines(notesText),
            document_notes: noteLines(frontText),
            back_notice_items: backItems,
            back_notice_subtitle: backItems.length ? backSubtitle.trim() || undefined : undefined,
            reporting_time: reportingTime.trim() || undefined,
            class_ids: sortedClassIds,
            papers: papers(),
        };
        setSaving(true);
        try {
            const saved = schedule
                ? await examDocumentsService.updateSchedule(schedule.id, body)
                : await examDocumentsService.createSchedule(body);
            toast.success("Schedule saved");
            onSaved(saved);
        } catch (err) {
            toast.error(errMsg(err, "Could not save the schedule"));
        } finally {
            setSaving(false);
        }
    };

    const ro = Boolean(readOnly);

    // TAFSD-676: the preview's sample student sits the first class on the schedule.
    const appSample = useMemo(() => {
        const id = sortedClassIds[0];
        const dates = rows.filter((r) => r.date && id != null && (r.cells[id] ?? "").trim() && r.cells[id].trim() !== "-").map((r) => r.date).sort();
        return {
            className: id != null ? className(id) : "",
            docType: (id != null && SECONDARY.has(id) ? "ADMIT_CARD" : "STATEMENT_OF_ENTRY") as "ADMIT_CARD" | "STATEMENT_OF_ENTRY",
            firstPaper: dates[0] ?? null,
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sortedClassIds, rows]);

    // TAFSD-555: which documents this schedule issues, to name them in the front-note box.
    const hasAdmit = sortedClassIds.some((id) => SECONDARY.has(id));
    const hasEntry = sortedClassIds.some((id) => !SECONDARY.has(id));
    const docNames = [hasEntry && "statement of entry", hasAdmit && "admit card"].filter(Boolean).join(" / ") || "statement of entry / admit card";
    const frontCount = noteLines(frontText).length;
    const longFrontLine = noteLines(frontText).findIndex((l) => l.length > MAX_FRONT_CHARS);
    // TAFSD-555: the draft as the live preview lays it out, papers half filled in included.
    const previewRequest = useMemo(
        () =>
            sortedCampusIds.length && sortedClassIds.length
                ? {
                      campus_ids: sortedCampusIds,
                      academic_year: academicYear,
                      title: title.trim(),
                      segment_line: segmentLine.trim() || undefined,
                      document_notes: noteLines(frontText),
                      reporting_time: reportingTime.trim() || undefined,
                      class_ids: sortedClassIds,
                      papers: rows.flatMap((r) =>
                          sortedClassIds
                              .map((id) => ({ id, subject: (r.cells[id] ?? "").trim() }))
                              .filter((c) => c.subject && c.subject !== "-")
                              .map((c) => ({
                                  class_id: c.id,
                                  paper_date: r.date || undefined,
                                  time_text: cellTime(r, c.id) || undefined,
                                  subject: c.subject,
                                  code: cellCode(r, c.id) || undefined,
                              })),
                      ),
                  }
                : null,
        [sortedCampusIds, academicYear, title, segmentLine, frontText, reportingTime, sortedClassIds, rows],
    );

    // TAFSD-631: the back of the statement of entry. Admit-card classes (VI–X) have none.
    const entryClassIds = useMemo(() => sortedClassIds.filter((id) => !SECONDARY.has(id)), [sortedClassIds]);
    const backRequest = useMemo(
        () =>
            sortedCampusIds.length && entryClassIds.length
                ? {
                      campus_ids: sortedCampusIds,
                      title: title.trim(),
                      notes: noteLines(notesText),
                      class_ids: entryClassIds,
                      papers: [] as [],
                      document_notes: [] as [],
                      back_notice_items: backItems,
                      back_notice_subtitle: backItems.length ? backSubtitle.trim() || undefined : undefined,
                  }
                : null,
        [sortedCampusIds, title, notesText, entryClassIds, backItems, backSubtitle],
    );
    const backKinds = backPreview?.kinds ?? [];
    // Editing starts from the standard notice as it prints today, so nothing has to be retyped.
    const startBackEdit = () => {
        const std = backKinds[0]?.standard;
        if (!std) return toast.error("Wait for the back page preview to load first");
        setBackText(backTextFrom(std.items));
        setBackSubtitle("");
    };
    const resetBack = () => {
        if (backText !== null && !window.confirm("Go back to the standard Notice to Candidates? This schedule's own rules are removed.")) return;
        setBackText(null);
        setBackSubtitle("");
    };

    const presetBar = !ro && presets.length > 0 && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/30 p-4 flex flex-col md:flex-row md:items-end gap-3">
            <div className="flex flex-col gap-1.5 flex-1">
                <span className={label}>Start from a preset</span>
                <select value={presetId ?? ""} onChange={(e) => Number(e.target.value) && applyPreset(Number(e.target.value))} className={input}>
                    <option value="">Choose a preset…</option>
                    {presets.map((p) => (
                        <option key={p.id} value={p.id}>
                            {p.name} · {SCHEDULE_LAYOUT_LABELS[p.layout]}
                        </option>
                    ))}
                </select>
                <span className="text-xs text-zinc-500 ml-1">Fills the assessment name, schedule heading, classes, layout, every paper&rsquo;s subject and both notes. You enter the dates.</span>
            </div>
            {presetId && presets.find((p) => p.id === presetId)?.classes.every((c) => allows("classes", c.id)) && (
                <button type="button" onClick={removePreset} className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-red-600 whitespace-nowrap">
                    <Trash2 className="h-4 w-4" /> Remove this preset
                </button>
            )}
        </div>
    );

    return (
        <div className="space-y-6">
            {presetBar}
            {/* TAFSD-657: one schedule for every campus that sits it. */}
            <div className="flex flex-col gap-2">
                <FieldLabel printsOn={ALL_DOCS}>Campuses</FieldLabel>
                <div className="flex flex-wrap gap-2">
                    {campuses.map((c) => {
                        const on = campusIds.includes(c.id);
                        const locked = on && lockedCampusIds.includes(c.id);
                        return (
                            <button
                                key={c.id}
                                type="button"
                                disabled={ro}
                                onClick={() => toggleCampus(c.id)}
                                aria-pressed={on}
                                title={locked ? "Documents have been issued to students of this campus, so it stays on the schedule." : undefined}
                                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold border transition ${
                                    on
                                        ? "bg-primary text-white border-primary"
                                        : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
                                } disabled:opacity-70`}
                            >
                                {locked && <Lock className="h-3.5 w-3.5" />}
                                {c.campus_name}
                            </button>
                        );
                    })}
                </div>
                <span className="text-xs text-zinc-500 ml-1">
                    {campusIds.length > 1
                        ? `One schedule for ${campusIds.length} campuses. Each student's statement of entry or admit card prints their own campus, and the Excel export has a sheet per campus.`
                        : "Tick every campus that sits this schedule. Each student's document prints their own campus."}
                </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={ALL_DOCS}>Academic session</FieldLabel>
                    <select disabled={ro} value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className={input}>
                        {sessions.map((y) => (
                            <option key={y} value={y}>
                                {y}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={["schedule"]}>Reference #</FieldLabel>
                    <input disabled={ro} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} placeholder="TAFSAL-0001/…" className={input} />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-2">
                    <FieldLabel printsOn={["entry", "admit"]}>Assessment name</FieldLabel>
                    <input disabled={ro} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="FIRST SEMESTER ASSESSMENTS" className={input} />
                    <span className="text-xs text-zinc-500 ml-1">
                        The assessment only, as the statement of entry and admit card print it. Don&rsquo;t add &ldquo;Schedule of&rdquo;: the schedule heading below does that.
                    </span>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={["schedule", "entry"]}>Line under the title</FieldLabel>
                    <input disabled={ro} value={segmentLine} onChange={(e) => setSegmentLine(e.target.value)} placeholder="SENIOR CAMBRIDGE" className={input} />
                </div>
                <div className="flex flex-col gap-1.5 md:col-span-2">
                    <FieldLabel printsOn={["schedule"]}>Schedule heading</FieldLabel>
                    <input
                        disabled={ro}
                        value={heading}
                        onChange={(e) => setHeading(e.target.value.toUpperCase())}
                        placeholder={scheduleHeadingFor(title) || "SCHEDULE OF FIRST SEMESTER ASSESSMENTS"}
                        className={input}
                    />
                    <span className="text-xs text-zinc-500 ml-1">
                        {heading.trim()
                            ? "The heading of the schedule sheet and its Excel export. Clear it to go back to the one built from the assessment name."
                            : title.trim()
                              ? `Empty: the schedule prints “${scheduleHeadingFor(title)}”. Type here only to print something else.`
                              : "Empty: the schedule prints “SCHEDULE OF” and the assessment name. Type here only to print something else."}
                    </span>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={["schedule"]}>Excel layout</FieldLabel>
                    <select disabled={ro} value={layoutChoice} onChange={(e) => setLayoutChoice(e.target.value as ScheduleLayout | "")} className={input}>
                        <option value="">Match the classes ({SCHEDULE_LAYOUT_LABELS[inferScheduleLayout(sortedClassIds)]})</option>
                        {SCHEDULE_LAYOUTS.map((l) => (
                            <option key={l} value={l}>
                                {SCHEDULE_LAYOUT_LABELS[l]}
                            </option>
                        ))}
                    </select>
                    <span className="text-xs text-zinc-500 ml-1">Logos, school name, columns and footer of the exported sheet.</span>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn="nowhere">Fee date</FieldLabel>
                    <input disabled={ro || feeDateLocked} type="date" value={feeDate} onChange={(e) => setFeeDate(e.target.value)} className={input} />
                    <span className="text-xs text-zinc-500 ml-1">
                        Every fee head dated on or before this must be paid. Heads are dated the 1st, so 1 Dec means through December.
                        {feeDateLocked && !ro ? " Changing it needs the Change fee dates grant." : ""}
                    </span>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn="nowhere">Issue from</FieldLabel>
                    <input disabled={ro} type="date" value={issueFrom} onChange={(e) => setIssueFrom(e.target.value)} className={input} />
                    <span className="text-xs text-zinc-500 ml-1">No document can be issued before this date.</span>
                </div>
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={["entry", "admit"]}>Reporting time</FieldLabel>
                    <input
                        disabled={ro}
                        value={reportingTime}
                        maxLength={MAX_REPORTING_CHARS}
                        onChange={(e) => setReportingTime(e.target.value)}
                        placeholder="7:45 AM"
                        className={input}
                    />
                    <span className="text-xs text-zinc-500 ml-1">Prints as REPORT BY on every statement of entry and admit card. Empty: a dash.</span>
                </div>
            </div>

            <div className="flex flex-col gap-2">
                <FieldLabel printsOn={ALL_DOCS}>Classes</FieldLabel>
                {!campusIds.length ? (
                    <p className="text-xs text-zinc-500 ml-1">Choose the campuses to see the classes they offer.</p>
                ) : campuses.length > 0 && campusClasses.length === 0 && partlyOffered.length === 0 && notOffered.length === 0 ? (
                    <p className="text-xs text-zinc-500 ml-1">
                        {campusIds.length === 1 ? "This campus has" : "These campuses have"} no classes set up. Add them under Campuses first.
                    </p>
                ) : (
                    <div className="flex flex-wrap gap-2">
                        {campusClasses.map((c) => {
                            const on = classIds.includes(c.id);
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    disabled={ro}
                                    onClick={() => toggleClass(c.id)}
                                    className={`h-8 px-3 rounded-lg text-xs font-semibold border transition ${
                                        on
                                            ? "bg-primary text-white border-primary"
                                            : "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"
                                    } disabled:opacity-70`}
                                    title={SECONDARY.has(c.id) ? DOC_TYPE_LABELS.ADMIT_CARD : DOC_TYPE_LABELS.STATEMENT_OF_ENTRY}
                                >
                                    {c.description}
                                </button>
                            );
                        })}
                        {partlyOffered
                            .filter((c) => !classIds.includes(c.id))
                            .map((c) => (
                                <span
                                    key={`p-${c.id}`}
                                    className="inline-flex items-center h-8 px-3 rounded-lg text-xs font-semibold border border-dashed border-zinc-200 dark:border-zinc-800 text-zinc-400 cursor-not-allowed"
                                    title={`Not offered at ${missingAt(c.id).map((m) => m.campus_name).join(", ")}`}
                                >
                                    {c.description}
                                </span>
                            ))}
                        {notOffered.map((id) => (
                            <button
                                key={`x-${id}`}
                                type="button"
                                disabled={ro}
                                onClick={() => toggleClass(id)}
                                className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300 disabled:opacity-70"
                                title={`Not offered at ${missingAt(id).map((m) => m.campus_name).join(", ") || "this campus"}. Click to untick.`}
                            >
                                <AlertTriangle className="h-3.5 w-3.5" /> {className(id)}
                                {!ro && <X className="h-3.5 w-3.5" />}
                            </button>
                        ))}
                    </div>
                )}
                {notOffered.length > 0 && (
                    <p className="text-xs text-amber-700 dark:text-amber-400 ml-1">
                        {notOfferedText}. Untick {notOffered.length === 1 ? "it" : "them"} before saving; {notOffered.length === 1 ? "its" : "their"} papers go with{" "}
                        {notOffered.length === 1 ? "it" : "them"}.
                    </p>
                )}
                {partlyOffered.length > 0 && campusIds.length > 1 && (
                    <p className="text-xs text-zinc-500 ml-1">Greyed classes are not offered at every chosen campus. Hover one to see where it is missing.</p>
                )}
                {sortedClassIds.length > 0 && (
                    <p className="text-xs text-zinc-500 ml-1">
                        {sortedClassIds.filter((id) => SECONDARY.has(id)).length > 0 &&
                            `Admit card: ${sortedClassIds.filter((id) => SECONDARY.has(id)).map(className).join(", ")}. `}
                        {sortedClassIds.filter((id) => !SECONDARY.has(id)).length > 0 &&
                            `Statement of entry (Cambridge logo): ${sortedClassIds.filter((id) => !SECONDARY.has(id)).map(className).join(", ")}.`}
                    </p>
                )}
            </div>

            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-200 dark:border-zinc-800">
                    <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-bold text-sm text-zinc-900 dark:text-zinc-100 mr-1">Papers</p>
                            <span className="text-[10px] text-zinc-400">Prints on</span>
                            {ALL_DOCS.map((d) => (
                                <span key={d} className={`${tag} bg-primary/10 text-primary`}>
                                    {PRINTED_DOC_LABELS[d]}
                                </span>
                            ))}
                        </div>
                        <p className="text-xs text-zinc-500">
                            One row per paper day. Leave a cell empty, or put “-”, when that class has no paper.
                            {" Each class has its own time under its subject; left empty, it takes the row's."}
                            {hasEntry && " The code under a subject prints in the statement of entry’s Syllabus / Component Code column; left empty, it prints “-”."}
                        </p>
                    </div>
                    {!ro && (
                        <div className="flex gap-2">
                            <button
                                type="button"
                                onClick={() => setRows((prev) => [...prev, { key: newKey(), date: "", time: defaultTime, cells: {} }])}
                                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
                            >
                                <Plus className="h-4 w-4" /> Add day
                            </button>
                        </div>
                    )}
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-zinc-500 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                                <th className="py-2 px-3 font-medium min-w-[170px]">Date</th>
                                <th className="py-2 px-3 font-medium min-w-[140px]">Time (default)</th>
                                {sortedClassIds.map((id) => (
                                    <th key={id} className="py-2 px-3 font-medium min-w-[230px]">
                                        {className(id)}
                                    </th>
                                ))}
                                {!ro && <th className="w-10" />}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={sortedClassIds.length + 3} className="py-10 text-center text-zinc-400 text-sm">
                                        No papers yet. Add a day for each paper date.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((r) => (
                                    <tr key={r.key} className="border-b border-zinc-100 dark:border-zinc-800/60 last:border-0 align-top">
                                        <td className="py-2 px-3">
                                            <input disabled={ro} type="date" value={r.date} onChange={(e) => updateRow(r.key, { date: e.target.value })} className={input} />
                                            <span className="text-[11px] text-zinc-400 ml-1">{r.date ? DAYS[new Date(`${r.date}T00:00:00`).getDay()] : ""}</span>
                                        </td>
                                        <td className="py-2 px-3">
                                            <input disabled={ro} value={r.time} onChange={(e) => updateRow(r.key, { time: e.target.value })} className={input} />
                                        </td>
                                        {sortedClassIds.map((id) => (
                                            <td key={id} className="py-2 px-3">
                                                <input
                                                    disabled={ro}
                                                    value={r.cells[id] ?? ""}
                                                    onChange={(e) => setCell(r.key, id, e.target.value.toUpperCase())}
                                                    placeholder="-"
                                                    className={input}
                                                />
                                                <input
                                                    disabled={ro}
                                                    value={r.times?.[id] ?? ""}
                                                    onChange={(e) => setCellTime(r.key, id, e.target.value)}
                                                    placeholder={r.time || "Time"}
                                                    aria-label={`${className(id)} time`}
                                                    title="This class's time. Left empty, it takes the row's."
                                                    className={`${input} h-8 mt-1 text-xs`}
                                                />
                                                {/* TAFSD-658: the Cambridge code column. Statement of entry classes only: admit cards have no such column. */}
                                                {!SECONDARY.has(id) && (
                                                    <label className="mt-1 flex items-center gap-2">
                                                        <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider whitespace-nowrap">Code</span>
                                                        <input
                                                            disabled={ro}
                                                            value={r.codes?.[id] ?? ""}
                                                            maxLength={40}
                                                            onChange={(e) => setCellCode(r.key, id, e.target.value.toUpperCase())}
                                                            placeholder="Syllabus / component, e.g. 9700 / 22"
                                                            aria-label={`${className(id)} syllabus / component code`}
                                                            className={`${input} h-8 text-xs`}
                                                        />
                                                    </label>
                                                )}
                                            </td>
                                        ))}
                                        {!ro && (
                                            <td className="py-2 px-2">
                                                <button type="button" onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} className="h-10 w-8 inline-flex items-center justify-center text-zinc-400 hover:text-red-500" title="Remove this day">
                                                    <Trash2 className="h-4 w-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* TAFSD-555: two notes, each saying where it prints. */}
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start">
                <div className="flex flex-col gap-1.5">
                    <FieldLabel printsOn={["entry", "admit"]}>Front note on the {docNames} (one per line)</FieldLabel>
                    <p className="text-xs text-zinc-500 ml-1 leading-relaxed">
                        Prints in the box under the papers on the front of every {docNames} issued from this schedule
                        {hasAdmit ? " (numbered under NOTE: on an admit card)" : ""}. Leave it empty to print no note box. The preview shows whether
                        it fits.
                    </p>
                    <textarea
                        disabled={ro}
                        value={frontText}
                        onChange={(e) => setFrontText(e.target.value)}
                        rows={12}
                        placeholder="Empty: no note box prints."
                        className={`${input} h-auto py-2 leading-relaxed ${frontVerdict.blocking ? "border-red-300 dark:border-red-900 focus:ring-red-200" : ""}`}
                    />
                    <div className="flex items-center gap-3 ml-1 text-xs">
                        {frontCount ? (
                            <span className={frontCount > MAX_FRONT_LINES ? "text-red-600 font-semibold" : "text-zinc-500"}>
                                {frontCount} of {MAX_FRONT_LINES} lines
                            </span>
                        ) : (
                            <span className="text-zinc-500">Empty: no note box prints.</span>
                        )}
                        {longFrontLine >= 0 && (
                            <span className="text-red-600 font-semibold">
                                Line {longFrontLine + 1} is longer than {MAX_FRONT_CHARS} characters; split it in two.
                            </span>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5 mt-4">
                        <FieldLabel printsOn={["schedule"]}>Schedule notes, on the exported schedule only (one per line)</FieldLabel>
                        <p className="text-xs text-zinc-500 ml-1 leading-relaxed">
                            Print under the papers on the schedule sheet and its Excel export, not on admit cards or the front of a statement of
                            entry. One exception: a results / PTM line here is also the last bullet on the back of a statement of entry.
                        </p>
                        <textarea disabled={ro} value={notesText} onChange={(e) => setNotesText(e.target.value)} rows={6} className={`${input} h-auto py-2 leading-relaxed`} />
                    </div>
                </div>
                {/* TAFSD-691: the live previews are editor tools (Create and edit schedules); read-only shows none. */}
                {!ro && <FrontNotePreview request={previewRequest} maxLines={MAX_FRONT_LINES} onVerdict={setFrontVerdict} />}
            </div>

            {/* TAFSD-631: the back of the statement of entry: the standard notice unless this schedule sets its own. */}
            {entryClassIds.length > 0 && (
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start">
                    <div className="flex flex-col gap-1.5">
                        <FieldLabel printsOn={["entry"]}>Back of the statement of entry: Notice to Candidates</FieldLabel>
                        {backText === null ? (
                            <>
                                <p className="text-xs text-zinc-500 ml-1 leading-relaxed">
                                    The standard Notice to Candidates prints: the school&rsquo;s{" "}
                                    {backKinds.length ? backKinds.map((k) => NOTICE_KIND_LABELS[k.kind]).join(" / ") : "Junior, Senior or O / A Level"} sheet, with this
                                    schedule&rsquo;s assessment name filled in
                                    {backKinds.some((k) => k.standard.style === "bullets") ? " and a results / PTM line from the schedule notes as the last bullet" : ""}.
                                    Admit cards have no back page.
                                </p>
                                {!ro && (
                                    <button
                                        type="button"
                                        onClick={startBackEdit}
                                        disabled={!backKinds.length}
                                        className="self-start mt-1 inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800 disabled:opacity-50"
                                    >
                                        Edit the back page for this schedule
                                    </button>
                                )}
                            </>
                        ) : (
                            <>
                                <p className="text-xs text-zinc-500 ml-1 leading-relaxed">
                                    This schedule prints its own rules instead of the standard notice, exactly as written here: one rule per line. Start a line
                                    with <code>- </code> to make it a point under the rule above. Wrap words in <code>**</code> to print them bold on the O / A
                                    Level sheet (e.g. <code>You **must not**</code>). <code>{"{ASSESSMENT}"}</code> prints the assessment name. The layout still
                                    follows the class. No results line is added: write it here if you want one.
                                </p>
                                {backKinds.length > 1 && (
                                    <p className="text-xs text-amber-700 dark:text-amber-400 ml-1">
                                        These rules print on every statement of entry from this schedule: {backKinds.map((k) => NOTICE_KIND_LABELS[k.kind]).join(", ")}.
                                    </p>
                                )}
                                <input
                                    disabled={ro}
                                    value={backSubtitle}
                                    onChange={(e) => setBackSubtitle(e.target.value)}
                                    maxLength={200}
                                    placeholder={backKinds[0]?.standard.subtitle ?? "Line under NOTICE TO CANDIDATES (optional)"}
                                    className={input}
                                    aria-label="Line under NOTICE TO CANDIDATES"
                                />
                                <textarea
                                    disabled={ro}
                                    value={backText}
                                    onChange={(e) => setBackText(e.target.value)}
                                    rows={16}
                                    className={`${input} h-auto py-2 leading-relaxed ${backVerdict.blocking ? "border-red-300 dark:border-red-900 focus:ring-red-200" : ""}`}
                                />
                                <div className="flex items-center gap-3 ml-1 text-xs">
                                    <span className={backItems.length > MAX_BACK_RULES || !backItems.length ? "text-red-600 font-semibold" : "text-zinc-500"}>
                                        {backItems.length} of {MAX_BACK_RULES} rules
                                    </span>
                                    {!ro && (
                                        <button type="button" onClick={resetBack} className="font-semibold text-primary hover:underline">
                                            Go back to the standard notice
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                    {!ro && <BackNoticePreview request={backRequest} onPreview={setBackPreview} onVerdict={setBackVerdict} />}
                </div>
            )}

            <AppTextsSection value={appTexts} onChange={setAppTexts} readOnly={ro} assessment={title.trim()} sample={appSample} />

            {!ro && (
                <div className="flex flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        onClick={() => setPresetName(`${title.trim() || "Schedule"} — ${sortedClassIds.map(className).join(", ")}`)}
                        className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800 mr-auto"
                        title="Keep the layout, classes, subjects, schedule notes and back page to start another schedule from. Dates and the front note are not kept."
                    >
                        <BookmarkPlus className="h-4 w-4" /> Save as preset
                    </button>
                    {onCancel && (
                        <button type="button" onClick={onCancel} className="h-10 px-4 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800">
                            Cancel
                        </button>
                    )}
                    <button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl text-sm font-semibold bg-primary text-white disabled:opacity-60">
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save schedule
                    </button>
                </div>
            )}

            {presetName !== null && (
                <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => !savingPreset && setPresetName(null)}>
                    <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-2">
                            <LayoutTemplate className="h-5 w-5 text-blue-500" />
                            <p className="font-bold text-zinc-900 dark:text-zinc-100">Save as preset</p>
                        </div>
                        <p className="text-sm text-zinc-500">
                            Keeps the {SCHEDULE_LAYOUT_LABELS[layout]} layout, the assessment name and heading, {sortedClassIds.length} {sortedClassIds.length === 1 ? "class" : "classes"}, {rows.length}{" "}
                            paper {rows.length === 1 ? "day" : "days"} with their subjects and codes, and both notes. Dates and the campuses are left out.
                        </p>
                        <div className="flex flex-col gap-1.5">
                            <span className={label}>Preset name</span>
                            <input autoFocus value={presetName} onChange={(e) => setPresetName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && savePreset()} className={input} />
                        </div>
                        <div className="flex justify-end gap-2">
                            <button type="button" disabled={savingPreset} onClick={() => setPresetName(null)} className="h-10 px-4 rounded-xl text-sm font-semibold border border-zinc-200 dark:border-zinc-800">
                                Cancel
                            </button>
                            <button type="button" disabled={savingPreset} onClick={savePreset} className="inline-flex items-center gap-1.5 h-10 px-5 rounded-xl text-sm font-semibold bg-primary text-white disabled:opacity-60">
                                {savingPreset ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookmarkPlus className="h-4 w-4" />} Save preset
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
