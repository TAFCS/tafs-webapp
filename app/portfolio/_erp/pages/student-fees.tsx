"use client";

// Mirror of app/(dashboard)/studentwise-fees/page.tsx: one student's fee
// heads for a session in the same editable grid as the real page (its
// original look: row actions, frequency, status chips, totals footer). The student sits
// on the ink band, the year's figures in tiles, and where the draft stands in
// one line of status pills. Issued, paid and bundled rows lock; edits stay a
// draft until Save schedule.
import { Fragment, useMemo, useState, type KeyboardEvent } from "react";
import {
    AlertTriangle,
    Ban,
    ChevronDown,
    ChevronsUpDown,
    ClipboardList,
    CreditCard,
    GraduationCap,
    Info,
    LayoutGrid,
    Layers,
    Lock,
    Minus,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    Settings2,
    Trash2,
    Undo2,
    X,
} from "lucide-react";
import { Button, cx, inputCls } from "../../_components/ui";
import {
    ACADEMIC_YEARS,
    AUDIT_LOGS,
    CAMPUSES,
    CLASSES,
    CURRENT_YEAR,
    FEE_TYPES,
    MONTHS,
    SECTIONS,
    STUDENTS,
    classById,
    campusById,
    discountRowsFor,
    feeDateOf,
    feeRowsFor,
    feeTypeById,
    fmtDate,
    fmtMoney,
    type FeeRow,
    type HeadStatus,
    type Month,
    type Student,
} from "../fixtures";
import { Banner, Drawer, FieldLabel, FilterDropdown, InkBand, InkChip, Modal, PageHeader, Panel, Select, StatCard, StudentSearch, Tabs, toggleIn, useToast } from "../ui";

type Row = Omit<FeeRow, "amount" | "scholarship"> & {
    amount: string;
    scholarship: string;
    pendingBundle?: string;
    waiveReason?: string;
};
type Discount = { id: string; name: string; month: Month; amount: string };

const toRows = (s: Student, year: string): Row[] =>
    feeRowsFor(s, year).map((r) => ({ ...r, amount: String(r.amount), scholarship: r.scholarship ? String(r.scholarship) : "" }));
const toDiscounts = (s: Student, year: string): Discount[] =>
    discountRowsFor(s, year).map((d) => ({ id: d.id, name: d.name, month: d.month, amount: String(d.amount) }));

const isLocked = (r: Row) => r.status !== "NOT_ISSUED" || !!r.bundle;
const finalOf = (r: Row) => {
    const amt = parseFloat(r.amount || "0");
    const pct = r.feeId === 1 ? parseFloat(r.scholarship || "0") : 0;
    return Math.round(pct > 0 && pct < 100 ? amt * (1 - pct / 100) : amt);
};

const STATUS: Record<HeadStatus, { label: string; dot: string }> = {
    PAID: { label: "Paid", dot: "bg-ok" },
    PARTIALLY_PAID: { label: "Partial", dot: "bg-brand" },
    ISSUED: { label: "Locked", dot: "bg-warn" },
    NOT_ISSUED: { label: "Pending", dot: "bg-line-strong" },
    WAIVED: { label: "Waived", dot: "bg-line-strong" },
};

const BUNDLES = ["Tech Pack", "Exam Pack", "Activity Pack"];
const CATEGORIES = ["Sibling", "Fee Endowment", "Complementary", "Merit Scholarship"];

let newId = 1;

export function StudentFeesPage() {
    const toast = useToast();
    const [year, setYear] = useState(CURRENT_YEAR);
    const [student, setStudent] = useState<Student | null>(STUDENTS[0]);
    const [rows, setRows] = useState<Row[]>(() => toRows(STUDENTS[0], CURRENT_YEAR));
    const [saved, setSaved] = useState<Row[]>(rows);
    const [discounts, setDiscounts] = useState<Discount[]>(() => toDiscounts(STUDENTS[0], CURRENT_YEAR));
    const [savedDiscounts, setSavedDiscounts] = useState<Discount[]>(discounts);
    const [templatePending, setTemplatePending] = useState(false);
    const [selected, setSelected] = useState<string[]>([]);
    const [bundleName, setBundleName] = useState("");
    const [recent, setRecent] = useState<string | null>(null);
    const [saveStatus, setSaveStatus] = useState<string | null>(null);
    const [showSchCol, setShowSchCol] = useState(false);
    const [categories, setCategories] = useState<string[]>(STUDENTS[0].categories);
    const [editingFlags, setEditingFlags] = useState(false);
    const [modal, setModal] = useState<null | "discount" | "scholarship" | "tuition" | "reset" | "transfer" | "installment" | "audit" | "bulk">(null);
    const [waiving, setWaiving] = useState<Row | null>(null);
    /** The focused grid cell, ringed as on the real page. */
    const [active, setActive] = useState<{ rid: string; col: string } | null>(null);
    const [sessionAudit, setSessionAudit] = useState<Array<{ at: string; text: string }>>([]);

    const load = (s: Student, y: string) => {
        const r = toRows(s, y);
        const d = toDiscounts(s, y);
        setStudent(s);
        setYear(y);
        setRows(r);
        setSaved(r);
        setDiscounts(d);
        setSavedDiscounts(d);
        setTemplatePending(r.length === 0);
        setSelected([]);
        setSaveStatus(null);
        setShowSchCol(false);
        setCategories(s.categories);
        setEditingFlags(false);
    };

    const cls = student ? classById(student.class_id) : null;
    const hasScholarship = rows.some((r) => r.feeId === 1 && parseFloat(r.scholarship || "0") > 0);
    const schCol = hasScholarship || showSchCol;

    const changes = useMemo(() => {
        const before = new Map(saved.map((r) => [r.id, r]));
        let added = 0,
            edited = 0,
            removed = 0;
        for (const r of rows) {
            const b = before.get(r.id);
            if (!b) added++;
            else if (b.amount !== r.amount || b.month !== r.month || b.feeDate !== r.feeDate || b.feeId !== r.feeId || b.scholarship !== r.scholarship || !!r.pendingBundle) edited++;
        }
        removed = saved.filter((r) => !rows.some((x) => x.id === r.id)).length;
        const disc = JSON.stringify(discounts) !== JSON.stringify(savedDiscounts) ? 1 : 0;
        return { added, edited, removed, disc, total: added + edited + removed + disc };
    }, [rows, saved, discounts, savedDiscounts]);

    const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

    const addRow = () => {
        const id = `new-${newId++}`;
        const month: Month = "March";
        setRows((rs) => [...rs, { id, feeId: 5, freq: "MONTHLY", month, feeDate: feeDateOf(month, year), amount: "", scholarship: "", status: "NOT_ISSUED", voucherId: null }]);
        setRecent(id);
        setTemplatePending(false);
        setTimeout(() => document.querySelector<HTMLInputElement>(`[data-rid="${id}"][data-col="amount"]`)?.focus(), 0);
    };

    const save = () => {
        if (!student) return;
        if (changes.total === 0) {
            toast("Nothing to save. The schedule matches what is stored.", "info");
            return;
        }
        const next = rows.map((r) => (r.pendingBundle ? { ...r, bundle: r.pendingBundle, pendingBundle: undefined } : r));
        const parts = [
            changes.edited && `${changes.edited} edited`,
            changes.added && `${changes.added} added`,
            changes.removed && `${changes.removed} removed`,
            changes.disc && "discounts updated",
        ].filter(Boolean);
        setRows(next);
        setSaved(next);
        setSavedDiscounts(discounts);
        setSaveStatus(`Schedule saved for ${student.name} (CC ${student.cc}): ${parts.join(", ")}.`);
        setSessionAudit((a) => [{ at: "Just now", text: `Fee schedule saved: ${parts.join(", ")}` }, ...a]);
    };

    const bundleSelected = () => {
        const picked = rows.filter((r) => selected.includes(r.id));
        setRows((rs) => rs.map((r) => (selected.includes(r.id) ? { ...r, pendingBundle: bundleName } : r)));
        toast(`Bundle "${bundleName}" queued for ${picked.length} heads. Click Save Schedule to persist.`, "info");
        setSelected([]);
        setBundleName("");
    };
    const selectedRows = rows.filter((r) => selected.includes(r.id));
    const bundleBlocked = selectedRows.some((r) => isLocked(r));
    const dateMismatch = new Set(selectedRows.map((r) => r.feeDate)).size > 1;

    const onGridKey = (e: KeyboardEvent<HTMLTableSectionElement>) => {
        const t = e.target as HTMLElement;
        const rid = t.dataset.rid;
        const col = t.dataset.col;
        if (!rid || !col) return;
        const dir = e.key === "ArrowDown" || e.key === "Enter" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        const i = rows.findIndex((r) => r.id === rid);
        for (let j = i + dir; j >= 0 && j < rows.length; j += dir) {
            const el = document.querySelector<HTMLElement>(`[data-rid="${rows[j].id}"][data-col="${col}"]`);
            if (el && !(el as HTMLInputElement).disabled) {
                el.focus();
                return;
            }
        }
    };

    const grand = rows.filter((r) => r.status !== "WAIVED").reduce((s, r) => s + finalOf(r), 0) - discounts.reduce((s, d) => s + parseFloat(d.amount || "0"), 0);
    const discountTotal = discounts.reduce((s, d) => s + parseFloat(d.amount || "0"), 0);
    const lockedCount = rows.filter(isLocked).length;
    const priorMtf = cls ? Math.round(cls.mtf / 1.1 / 50) * 50 : 0;
    const paid = rows.filter((r) => r.status === "PAID").reduce((s, r) => s + finalOf(r), 0);
    const pending = rows.filter((r) => r.status === "NOT_ISSUED");
    const readOnly = year < CURRENT_YEAR;
    const sibling = student != null && student.child_no > 1 && year === CURRENT_YEAR;

    return (
        <div className="space-y-6">
            <PageHeader
                title="Student Overrides"
                subtitle="One student's fee schedule for a session. Edits stay a draft until you save."
                actions={
                    <>
                        {student && (
                            <Button onClick={() => setModal("audit")}>
                                <ClipboardList className="h-4 w-4" aria-hidden /> Finance audit
                            </Button>
                        )}
                        <Button onClick={() => setModal("bulk")}>
                            <LayoutGrid className="h-4 w-4" aria-hidden /> Bulk operations
                        </Button>
                        {student && (
                            <Button variant="cta" onClick={save} disabled={readOnly} title={readOnly ? "A settled session is read-only" : undefined}>
                                Save schedule
                                {changes.total > 0 && <span className="rounded-full bg-white/20 px-1.5 tabular-nums text-[11px]">{changes.total}</span>}
                            </Button>
                        )}
                    </>
                }
            />

            {/* The student this page is about, on the ink band */}
            <InkBand>
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-3.5">
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-highlight-ink text-[15px] font-semibold text-white">
                            {student ? student.name.split(" ").map((w) => w[0]).join("").slice(0, 2) : "?"}
                        </span>
                        <div className="min-w-0">
                            <p className="truncate text-[20px] font-bold tracking-[-0.01em] text-white">{student ? student.name : "No student picked"}</p>
                            <p className="truncate tabular-nums text-[13px] text-on-brand-2">{student ? `CC ${student.cc} · GR ${student.gr} · ${student.guardian}` : "Search by name, CC, GR or guardian"}</p>
                        </div>
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
                        <div className="w-full md:w-[300px]">
                            <StudentSearch id="sf-search" onPick={(s) => load(s, year)} onInk />
                        </div>
                        <label htmlFor="sf-year" className="relative inline-flex h-10 items-center rounded-full bg-brand-ink-2 pl-4 text-[13px] text-on-brand-2 focus-within:ring-[3px] focus-within:ring-white/30">
                            Year
                            <select
                                id="sf-year"
                                value={year}
                                onChange={(e) => student && load(student, e.target.value)}
                                className="ml-1.5 cursor-pointer appearance-none bg-transparent pr-8 font-semibold tabular-nums text-white outline-none [&>option]:text-ink"
                            >
                                {ACADEMIC_YEARS.map((y) => (
                                    <option key={y}>{y}</option>
                                ))}
                            </select>
                            <ChevronsUpDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-on-brand-2" aria-hidden />
                        </label>
                    </div>
                </div>
                {student && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-brand-line pt-4">
                        <InkChip label="Campus" title="Set from the student's record">{campusById(student.campus_id)?.name}</InkChip>
                        <InkChip label="Class" title="Set from the student's record">{cls ? `${cls.description} · ${student.section}` : "—"}</InkChip>
                        <InkChip label="Since">2024-2025</InkChip>
                        {(categories.length ? categories : ["Standard fees"]).map((c) => (
                            <span key={c} className="inline-flex h-9 items-center gap-2 rounded-full bg-brand-ink-2 px-4 text-[13px] font-semibold text-white">
                                <span className={cx("h-2 w-2 rounded-full", categories.length ? "bg-highlight" : "bg-on-brand-2")} aria-hidden />
                                {c}
                            </span>
                        ))}
                        <Button variant="onInk" size="sm" className="h-9" onClick={() => setEditingFlags((v) => !v)} aria-expanded={editingFlags}>
                            <Settings2 className="h-3.5 w-3.5" aria-hidden /> Concessions
                        </Button>
                    </div>
                )}
                {student && editingFlags && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-brand-ink-2 p-3">
                        {CATEGORIES.map((c) => {
                            const on = categories.includes(c);
                            return (
                                <button key={c} type="button" aria-pressed={on} onClick={() => setCategories((l) => toggleIn(l, c))} className={cx("inline-flex h-8 items-center rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-100", on ? "bg-canvas text-brand-ink" : "bg-brand-line text-on-brand hover:text-white")}>
                                    {c}
                                </button>
                            );
                        })}
                        <Button
                            variant="cta"
                            size="sm"
                            className="ml-auto"
                            onClick={() => {
                                setEditingFlags(false);
                                toast("Concessions updated.");
                            }}
                        >
                            Save concessions
                        </Button>
                    </div>
                )}
            </InkBand>

            {student && rows.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <StatCard tone="peach" label="Annual charges" value={`Rs ${fmtMoney(grand)}`} progress={grand > 0 ? paid / grand : 0} sub={`Rs ${fmtMoney(paid)} paid so far`} />
                    <StatCard tone="blue" label="Not yet on a voucher" value={`Rs ${fmtMoney(pending.reduce((s, r) => s + finalOf(r), 0))}`} sub={`${pending.length} head${pending.length === 1 ? "" : "s"} you can still edit`} />
                    <StatCard label="Discounts" value={`Rs ${fmtMoney(discountTotal)}`} sub={sibling ? `Sibling: child ${student.child_no}, 10% off tuition` : `${discounts.length} on this schedule`} />
                    <StatCard label="Tuition after +10%" value={`Rs ${fmtMoney(priorMtf * 1.1)}`} sub={`From Rs ${fmtMoney(priorMtf)} last year · a projection`} />
                </div>
            )}

            {/* Where the draft stands, in a line */}
            {student && (saveStatus || changes.total > 0 || lockedCount > 0 || readOnly) && (
                <div className="flex flex-wrap items-center gap-2" role="status">
                    {saveStatus && (
                        <span className="inline-flex min-h-8 max-w-full items-center gap-2 rounded-full bg-ok-tint py-1 pl-3 pr-1 text-[13px] text-ink">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-ok" aria-hidden /> {saveStatus}
                            <button type="button" onClick={() => setSaveStatus(null)} aria-label="Dismiss" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-canvas hover:text-ink">
                                <X className="h-3.5 w-3.5" />
                            </button>
                        </span>
                    )}
                    {changes.total > 0 && (
                        <span className="inline-flex h-8 items-center gap-2 rounded-full bg-highlight-tint px-3 text-[13px] text-ink">
                            <span className="h-2 w-2 rounded-full bg-highlight" aria-hidden />
                            <span className="font-semibold">
                                {changes.total} unsaved change{changes.total === 1 ? "" : "s"}
                            </span>
                            <button type="button" onClick={() => load(student, year)} className="font-semibold text-highlight-ink hover:underline">
                                Discard
                            </button>
                        </span>
                    )}
                    {lockedCount > 0 && !readOnly && (
                        <span className="inline-flex h-8 items-center gap-2 rounded-full bg-fill px-3 text-[13px] text-ink-2" title="Heads on a voucher, paid, or bundled can't be edited here">
                            <Lock className="h-3.5 w-3.5" aria-hidden /> {lockedCount} locked by vouchers or bundles
                        </span>
                    )}
                    {readOnly && (
                        <span className="inline-flex h-8 items-center gap-2 rounded-full bg-fill px-3 text-[13px] text-ink-2">
                            <Lock className="h-3.5 w-3.5" aria-hidden /> {year} is settled, so it is read-only
                        </span>
                    )}
                </div>
            )}

            {/* Grid / empty states */}
            {rows.length === 0 ? (
                <Panel className="px-6 py-12 text-center">
                    <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-brand-tint text-brand">
                        <GraduationCap className="h-5 w-5" aria-hidden />
                    </span>
                    <p className="mt-3 text-[15px] font-semibold text-ink">{!student ? "Pick a student to begin" : templatePending ? `No custom schedule for ${year}` : "Every head removed"}</p>
                    <p className="mx-auto mt-1 max-w-[420px] text-[13px] text-ink-2">
                        {!student ? "Search by name, CC, GR or guardian above." : templatePending ? `Start from the ${cls?.description} template, or add heads by hand.` : `Saving now puts this student back on the ${cls?.description} template.`}
                    </p>
                    {student && (
                        <div className="mt-4 flex justify-center gap-2">
                            {templatePending && (
                                <Button
                                    variant="primary"
                                    onClick={() => {
                                        const t = MONTHS.map((m, i) => ({
                                            id: `tpl-${i}`,
                                            feeId: 1,
                                            freq: "MONTHLY" as const,
                                            month: m,
                                            feeDate: feeDateOf(m, year),
                                            amount: String(Math.round(((cls?.mtf ?? 0) * 1.1) / 50) * 50),
                                            scholarship: "",
                                            status: "NOT_ISSUED" as HeadStatus,
                                            voucherId: null,
                                        }));
                                        setRows(t);
                                        setTemplatePending(false);
                                        toast("Template loaded. Click Save schedule to persist.", "info");
                                    }}
                                >
                                    <GraduationCap className="h-4 w-4" aria-hidden /> Load class template
                                </Button>
                            )}
                            <Button onClick={addRow}>
                                <Plus className="h-4 w-4" aria-hidden /> Add a head
                            </Button>
                        </div>
                    )}
                </Panel>
            ) : (
                <Panel className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                        <h2 className="text-[15px] font-semibold text-ink">
                            Fee schedule <span className="ml-1 text-[13px] font-semibold tabular-nums text-highlight-ink">{year}</span>
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <Button size="sm" onClick={addRow} disabled={readOnly} title={readOnly ? "A settled session can't take new heads" : undefined}>
                                <Plus className="h-3.5 w-3.5" aria-hidden /> Head
                            </Button>
                            <Button size="sm" onClick={() => setModal("discount")} disabled={readOnly} title={readOnly ? "A settled session is read-only" : undefined}>
                                <Minus className="h-3.5 w-3.5" aria-hidden /> Discount
                            </Button>
                            <Button size="sm" onClick={() => setModal("scholarship")} title="One percentage on every unissued tuition row">
                                <GraduationCap className="h-3.5 w-3.5" aria-hidden /> Scholarship
                            </Button>
                            <Button size="sm" onClick={() => setModal("tuition")} title="New monthly tuition on every unlocked tuition row">
                                <Pencil className="h-3.5 w-3.5" aria-hidden /> Tuition
                            </Button>
                            <Button size="sm" onClick={() => setModal("installment")}>
                                <CreditCard className="h-3.5 w-3.5" aria-hidden /> Installment
                            </Button>
                            {!hasScholarship && !showSchCol && (
                                <Button size="sm" variant="ghost" onClick={() => setShowSchCol(true)} title="This student has no scholarship, so the column is hidden. Show it to set a percentage on one row.">
                                    <Plus className="h-3.5 w-3.5" aria-hidden /> Scholarship column
                                </Button>
                            )}
                            <span className="mx-1 h-5 w-px bg-line" aria-hidden />
                            <button type="button" onClick={() => student && load(student, year)} title="Reload the stored schedule and drop unsaved edits" aria-label="Reload schedule" className="flex h-7 w-7 items-center justify-center rounded-full text-ink-2 hover:bg-fill hover:text-ink">
                                <RefreshCw className="h-3.5 w-3.5" />
                            </button>
                            <button type="button" disabled title="Printing builds a PDF on the server, which this demo does not have" aria-label="Print schedule" className="flex h-7 w-7 items-center justify-center rounded-full text-ink-2 opacity-50">
                                <Printer className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                    <div className="overflow-auto max-h-[60vh] custom-scrollbar">
                        <table className="w-full border-collapse table-fixed select-none min-w-[1180px]">
                            <thead className="sticky top-0 z-40 bg-zinc-50">
                                <tr>
                                    <th className="w-10 border-b border-r border-zinc-200 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                                        <div className="flex items-center justify-center">
                                            <input
                                                type="checkbox"
                                                aria-label="Select all rows"
                                                checked={rows.length > 0 && rows.every((r) => selected.includes(r.id))}
                                                onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])}
                                                className="h-3.5 w-3.5 rounded border-zinc-300 text-primary focus:ring-primary/20"
                                            />
                                        </div>
                                    </th>
                                    <th className="w-20 border-b border-r border-zinc-200 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest whitespace-nowrap">Actions</th>
                                    <th className="w-10 border-b border-r border-zinc-200 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">#</th>
                                    <th className="min-w-[180px] border-b border-r border-zinc-200 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Fee Description</th>
                                    <th className="w-24 md:w-36 border-b border-r border-zinc-200 px-5 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Frequency</th>
                                    <th className="w-24 md:w-32 border-b border-r border-zinc-200 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Month</th>
                                    <th className="w-32 border-b border-r border-zinc-200 px-5 py-3.5 text-left text-[10px] font-bold text-primary/70 uppercase tracking-widest">Fee Date</th>
                                    <th className="w-48 border-b border-r border-zinc-200 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Adjustments</th>
                                    <th className="w-36 border-b border-r border-zinc-200 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Status</th>
                                    <th
                                        className="min-w-[120px] border-r border-b border-zinc-200 px-5 py-3.5 text-right text-[10px] font-bold text-zinc-400 uppercase tracking-widest"
                                        title="Amount after any discount, before scholarship. For MTF rows with a scholarship, a second 'Final' field appears below showing the actual to-be-received amount."
                                    >
                                        Amount (Rs.)
                                    </th>
                                    {schCol && <th className="w-28 border-b border-zinc-200 px-5 py-3.5 text-right text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Scholarship %</th>}
                                </tr>
                            </thead>
                            <tbody onKeyDown={onGridKey} onMouseDown={() => recent && setRecent(null)}>
                                {rows.map((r, i) => {
                                    const isLockedRow = isLocked(r);
                                    // Prior years are read-only on top of the status lock; kept apart so
                                    // a read-only year is not painted with the "issued" tint.
                                    const locked = isLockedRow || readOnly;
                                    const aCell = (c: string) => active?.rid === r.id && active.col === c;
                                    const pct = r.feeId === 1 ? parseFloat(r.scholarship || "0") : 0;
                                    const hasPct = pct > 0 && pct < 100;
                                    const finalAmount = finalOf(r);
                                    const isRowActive = active?.rid === r.id;
                                    const groupSeparator = i > 0 && rows[i - 1].month !== r.month ? "border-t-2 border-zinc-100" : "";
                                    const lockedBg = r.status === "PAID" ? "bg-emerald-50/10" : "bg-amber-50/20";
                                    const isRecent = r.id === recent;
                                    const rowBg = isRecent ? "bg-amber-100/50 shadow-inner" : isLockedRow ? lockedBg : isRowActive ? "bg-primary/[0.04]" : "bg-white hover:bg-zinc-50";
                                    const ring = "ring-2 ring-inset ring-primary/30 z-10 bg-white shadow-inner";
                                    const focus = (col: string) => () => setActive({ rid: r.id, col });
                                    return (
                                        <tr key={r.id} className={`${groupSeparator} ${rowBg} transition-all relative ${isRecent ? "ring-2 ring-inset ring-amber-400/50" : ""}`}>
                                            <td className="border-r border-b border-zinc-100 text-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`Select row ${i + 1}`}
                                                    checked={selected.includes(r.id)}
                                                    onChange={() => setSelected((l) => toggleIn(l, r.id))}
                                                    className="h-3.5 w-3.5 rounded border-zinc-300 text-primary focus:ring-primary/20 cursor-pointer"
                                                />
                                            </td>
                                            <td className="border-r border-b border-zinc-100 text-center">
                                                <div className="flex items-center justify-center gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                                                        disabled={locked}
                                                        aria-label={`Remove row ${i + 1}`}
                                                        className={`p-1.5 rounded-lg transition-all active:scale-90 ${locked ? "opacity-20 cursor-not-allowed" : "hover:bg-rose-50 text-zinc-300 hover:text-rose-600"}`}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                    {!r.voucherId ? null : r.status === "WAIVED" ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setRows((rs) => rs.map((x) => (x.voucherId === r.voucherId ? { ...x, status: "ISSUED", waiveReason: undefined } : x)))}
                                                            title={r.waiveReason ? `Waived: ${r.waiveReason}` : "Reverse waiver"}
                                                            className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-teal-50 text-teal-500 hover:text-teal-700"
                                                        >
                                                            <Undo2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    ) : r.status !== "PAID" ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => setWaiving(r)}
                                                            title="Waive this voucher (write off what's still owed)"
                                                            className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-amber-50 text-zinc-300 hover:text-amber-600"
                                                        >
                                                            <Ban className="h-3.5 w-3.5" />
                                                        </button>
                                                    ) : null}
                                                </div>
                                            </td>

                                            <td className="border-r border-b border-zinc-100 text-center font-mono text-[10px] text-zinc-400">{i + 1}</td>
                                            {/* Fee Type Select */}
                                            <td className={`p-0 border-r border-b border-zinc-100 relative ${aCell("feeId") ? ring : ""}`}>
                                                <div className="relative">
                                                    <select
                                                        data-rid={r.id}
                                                        data-col="feeId"
                                                        value={r.feeId}
                                                        disabled={locked}
                                                        aria-label={`Fee head, row ${i + 1}`}
                                                        onChange={(e) => update(r.id, { feeId: Number(e.target.value), freq: feeTypeById(Number(e.target.value)).freq })}
                                                        onFocus={focus("feeId")}
                                                        className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-800 text-[13px] ${locked ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
                                                    >
                                                        {FEE_TYPES.map((f) => (
                                                            <option key={f.id} value={f.id}>
                                                                {f.description}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    {!locked && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3 w-3 text-zinc-300 pointer-events-none" />}
                                                </div>
                                            </td>

                                            {/* Frequency (Read-only) */}
                                            <td className="p-0 border-r border-b border-zinc-100 relative">
                                                <div className="relative h-10 w-full px-5 flex items-center justify-center">
                                                    <span className={`z-10 font-bold text-[10px] uppercase tracking-wider ${r.freq === "MONTHLY" ? "text-blue-600" : "text-amber-600"}`}>{r.freq || "MONTHLY"}</span>
                                                    <div className={`absolute inset-x-4 inset-y-2 rounded-md ${r.freq === "MONTHLY" ? "bg-blue-50" : "bg-amber-50"}`} />
                                                </div>
                                            </td>

                                            {/* Month (Editable) */}
                                            <td className={`p-0 border-r border-b border-zinc-100 relative ${aCell("month") ? ring : ""}`}>
                                                <select
                                                    data-rid={r.id}
                                                    data-col="month"
                                                    value={r.month}
                                                    disabled={locked}
                                                    aria-label={`Month, row ${i + 1}`}
                                                    onChange={(e) => update(r.id, { month: e.target.value as Month, feeDate: feeDateOf(e.target.value as Month, year) })}
                                                    onFocus={focus("month")}
                                                    className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-500 text-[13px] ${locked ? "cursor-not-allowed" : "cursor-pointer"}`}
                                                >
                                                    {MONTHS.map((m) => (
                                                        <option key={m}>{m}</option>
                                                    ))}
                                                </select>
                                                {!locked && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-300 pointer-events-none" />}
                                            </td>
                                            {/* Fee Date (optional, for multi-voucher-per-month) */}
                                            <td className={`p-0 border-r border-b border-zinc-100 relative ${aCell("feeDate") ? ring : ""}`}>
                                                <input
                                                    type="date"
                                                    data-rid={r.id}
                                                    data-col="feeDate"
                                                    value={r.feeDate || ""}
                                                    disabled={locked}
                                                    aria-label={`Fee date, row ${i + 1}`}
                                                    onChange={(e) => update(r.id, { feeDate: e.target.value })}
                                                    onFocus={focus("feeDate")}
                                                    className={`w-full h-10 px-3 outline-none bg-transparent text-[12px] font-mono transition-colors ${r.feeDate ? "text-primary font-semibold" : "text-zinc-300"} ${locked ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                                />
                                            </td>

                                            <td className="p-0 border-r border-b border-zinc-100 relative bg-zinc-50/10">
                                                <div className="flex flex-col gap-1 px-4 py-2">
                                                    {r.installment && (
                                                        <div className="flex items-center gap-1.5 p-1.5 bg-indigo-50/50 border border-indigo-100 rounded-lg">
                                                            <CreditCard className="h-2.5 w-2.5 text-indigo-500" />
                                                            <div className="flex flex-col">
                                                                <span className="text-[8px] font-black text-indigo-600 uppercase tracking-tighter">{r.installment.desc || "Merged Installment"}</span>
                                                                <span className="text-[9px] font-bold text-indigo-400 font-mono">Added: Rs. {r.installment.amount.toLocaleString()}</span>
                                                            </div>
                                                        </div>
                                                    )}
                                                    {r.bundle && (
                                                        <div className="flex items-center gap-1.5 p-1.5 bg-primary/5 border border-primary/10 rounded-lg group/bundle">
                                                            <Layers className="h-2.5 w-2.5 text-primary" />
                                                            <span className="text-[8px] font-black text-primary uppercase tracking-tighter truncate max-w-[100px]">Bundled: {r.bundle}</span>
                                                            {r.status === "NOT_ISSUED" && (
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        setRows((rs) => rs.map((x) => (x.bundle === r.bundle && x.month === r.month ? { ...x, bundle: undefined } : x)));
                                                                    }}
                                                                    className="opacity-0 group-hover/bundle:opacity-100 pointer-coarse:opacity-100 p-0 text-zinc-300 hover:text-rose-500 transition-all ml-auto"
                                                                    title="Dissolve Bundle"
                                                                >
                                                                    <Trash2 className="h-2.5 w-2.5" />
                                                                </button>
                                                            )}
                                                        </div>
                                                    )}
                                                    {/* Pending Actions */}
                                                    {r.pendingBundle && (
                                                        <div className="flex items-center gap-1.5 p-1.5 bg-rose-500/5 border border-rose-500/10 rounded-lg group/bundle animate-pulse">
                                                            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                                            <span className="text-[8px] font-black text-rose-600 uppercase tracking-tighter">{r.pendingBundle} (Pending)</span>
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    update(r.id, { pendingBundle: undefined });
                                                                }}
                                                                className="opacity-0 group-hover/bundle:opacity-100 pointer-coarse:opacity-100 text-zinc-300 hover:text-rose-500 transition-all ml-auto"
                                                                title="Remove Pending Bundle"
                                                            >
                                                                <Trash2 className="h-2.5 w-2.5" />
                                                            </button>
                                                        </div>
                                                    )}
                                                    {!r.installment && !r.bundle && !r.pendingBundle && <span className="text-[9px] font-bold text-zinc-300 italic">— No Adjustments</span>}
                                                </div>
                                            </td>

                                            {/* Status Column */}
                                            <td className="p-0 border-r border-b border-zinc-100 relative">
                                                <div className="flex flex-wrap items-center gap-1 px-4 py-2">
                                                    {r.status === "PAID" && (
                                                        <div className="flex items-center gap-1 px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-emerald-500" />
                                                            <span className="text-[8px] font-black text-emerald-600 uppercase tracking-tighter text-nowrap">Paid</span>
                                                        </div>
                                                    )}
                                                    {r.status === "PARTIALLY_PAID" && (
                                                        <div className="flex items-center gap-1 px-1.5 py-0.5 bg-cyan-500/10 border border-cyan-500/20 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-cyan-500" />
                                                            <span className="text-[8px] font-black text-cyan-600 uppercase tracking-tighter text-nowrap">Partial</span>
                                                        </div>
                                                    )}
                                                    {r.status === "ISSUED" && (
                                                        <div className="flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/10 border border-amber-500/20 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-amber-500" />
                                                            <span className="text-[8px] font-black text-amber-600 uppercase tracking-tighter text-nowrap">Locked</span>
                                                        </div>
                                                    )}
                                                    {r.status === "NOT_ISSUED" && (
                                                        <div className="flex items-center gap-1 px-1.5 py-0.5 bg-zinc-100 border border-zinc-200 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-zinc-300" />
                                                            <span className="text-[8px] font-black text-zinc-400 uppercase tracking-tighter text-nowrap">Pending</span>
                                                        </div>
                                                    )}
                                                    {r.status === "WAIVED" && (
                                                        <div title={r.waiveReason ? `Waived: ${r.waiveReason}` : "Waived — written off, never expected"} className="flex items-center gap-1 px-1.5 py-0.5 bg-teal-500/10 border border-teal-500/20 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-teal-500" />
                                                            <span className="text-[8px] font-black text-teal-600 uppercase tracking-tighter text-nowrap">Waived</span>
                                                        </div>
                                                    )}
                                                    {r.heldUnreleased && (
                                                        <div title="Held — covering voucher not yet released to parents" className="flex items-center gap-1 px-1.5 py-0.5 bg-violet-500/10 border border-violet-500/20 rounded-md">
                                                            <span className="h-1 w-1 rounded-full bg-violet-500" />
                                                            <span className="text-[8px] font-black text-violet-600 uppercase tracking-tighter text-nowrap">Unreleased</span>
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                            <td className={`p-0 border-r border-b border-zinc-100 ${aCell("amount") ? ring : ""}`}>
                                                <div className={`flex flex-col ${hasPct ? "py-1" : ""}`}>
                                                    <div className="relative h-10 flex items-center">
                                                        <span className="pl-5 text-[10px] font-bold text-zinc-300">Rs.</span>
                                                        <input
                                                            type="number"
                                                            data-rid={r.id}
                                                            data-col="amount"
                                                            value={r.amount}
                                                            disabled={locked}
                                                            aria-label={`Amount in rupees, row ${i + 1}`}
                                                            onChange={(e) => update(r.id, { amount: e.target.value })}
                                                            onFocus={focus("amount")}
                                                            title={hasPct ? "Amount after discount, before scholarship" : undefined}
                                                            className={`w-full h-full px-5 text-right font-mono font-medium text-[13px] outline-none bg-transparent text-zinc-900 placeholder:text-zinc-200 ${locked ? "cursor-not-allowed opacity-70" : ""}`}
                                                        />
                                                    </div>
                                                    {hasPct && (
                                                        <div className="relative h-7 flex items-center border-t border-fuchsia-100 mt-0.5">
                                                            <span className="pl-5 text-[8px] font-black text-fuchsia-500 uppercase tracking-wide shrink-0">Final:</span>
                                                            <input
                                                                type="number"
                                                                disabled={locked}
                                                                step={1}
                                                                value={Number.isFinite(finalAmount) ? finalAmount : ""}
                                                                aria-label={`Final amount, row ${i + 1}`}
                                                                title="Final amount after scholarship (always a whole number) — editing this back-computes the amount above"
                                                                onChange={(e) => {
                                                                    const enteredFinal = parseFloat(e.target.value);
                                                                    if (Number.isNaN(enteredFinal)) return;
                                                                    update(r.id, { amount: (Math.round(enteredFinal) / (1 - pct / 100)).toFixed(2) });
                                                                }}
                                                                className={`w-full h-full pl-2 pr-5 text-right font-mono font-black text-[12px] outline-none bg-transparent text-fuchsia-600 placeholder:text-zinc-200 ${locked ? "cursor-not-allowed opacity-70" : ""}`}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            </td>
                                            {/* Scholarship % — MTF only (fee_type_id=1). */}
                                            {schCol && (
                                                <td className={`p-0 border-b border-zinc-100 ${aCell("scholarship") ? ring : ""}`}>
                                                    {r.feeId === 1 ? (
                                                        <div className="relative h-10 flex items-center">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                max={100}
                                                                step="0.01"
                                                                data-rid={r.id}
                                                                data-col="scholarship"
                                                                value={r.scholarship || ""}
                                                                disabled={locked}
                                                                placeholder="0"
                                                                aria-label={`Scholarship percent, row ${i + 1}`}
                                                                onChange={(e) => update(r.id, { scholarship: e.target.value })}
                                                                onFocus={focus("scholarship")}
                                                                className={`w-full h-full pl-5 pr-6 text-right font-mono font-medium text-[13px] outline-none bg-transparent text-violet-700 placeholder:text-zinc-200 ${locked ? "cursor-not-allowed opacity-70" : ""}`}
                                                            />
                                                            <span className="absolute right-3 text-[10px] font-bold text-zinc-300 pointer-events-none">%</span>
                                                        </div>
                                                    ) : (
                                                        <div className="h-10 flex items-center justify-end pr-5">
                                                            <span className="text-[10px] font-bold text-zinc-200">—</span>
                                                        </div>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {selected.length > 0 && (
                        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-brand-ink px-4 py-2.5 text-[13px] text-on-brand">
                            <span className="font-medium text-white">Bundle {selected.length} heads</span>
                            <select value={bundleName} onChange={(e) => setBundleName(e.target.value)} aria-label="Bundle name" className="h-8 rounded-lg border border-brand-line bg-brand-ink-2 px-2 text-white">
                                <option value="" disabled>
                                    Pick a bundle…
                                </option>
                                {BUNDLES.map((b) => (
                                    <option key={b}>{b}</option>
                                ))}
                            </select>
                            {dateMismatch && <span className="text-[12px]">Bundled heads must share a fee date.</span>}
                            {bundleBlocked && <span className="text-[12px]">Issued or bundled heads can&apos;t be bundled again.</span>}
                            <Button variant="secondary" size="sm" disabled={!bundleName || dateMismatch || bundleBlocked} onClick={bundleSelected} title={!bundleName ? "Pick a bundle name first" : undefined}>
                                Bundle
                            </Button>
                            <button type="button" className="ml-auto text-[12px] hover:text-white" onClick={() => setSelected([])}>
                                Clear selection
                            </button>
                        </div>
                    )}

                    {/* Stats Summary */}
                    <div className="bg-zinc-50 border-t border-zinc-200 px-6 py-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
                        <div className="flex flex-wrap gap-x-8 gap-y-3">
                            <div>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Records</p>
                                <p className="text-lg font-bold text-zinc-700">
                                    {rows.length} <span className="text-xs font-medium text-zinc-400 ml-1">items</span>
                                </p>
                            </div>
                            <div className="w-px h-8 bg-zinc-200 mt-2" />
                            <div>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Student</p>
                                <p className="text-lg font-bold text-zinc-700 truncate max-w-[200px]">{student?.cc ?? "—"}</p>
                            </div>
                            {discountTotal > 0 && (
                                <>
                                    <div className="w-px h-8 bg-zinc-200 mt-2" />
                                    <div>
                                        <p className="text-[10px] font-bold text-violet-400 uppercase tracking-widest mb-1">Discounts</p>
                                        <p className="text-lg font-bold text-violet-600">- PKR {Math.round(discountTotal).toLocaleString()}</p>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="text-right">
                            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Total Annual Charges</p>
                            <div className="flex items-baseline gap-2 justify-end">
                                <span className="text-zinc-300 font-mono text-sm">PKR</span>
                                <span className="text-2xl font-black text-zinc-900 tracking-tight tabular-nums">{Math.round(grand).toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                </Panel>
            )}

            {/* Discounts and installment plans, side by side */}
            {student && (discounts.length > 0 || rows.some((r) => r.installment)) && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                    {discounts.length > 0 && (
                        <Panel className="overflow-hidden">
                            <div className="flex items-center justify-between border-b border-line px-4 py-3">
                                <h2 className="text-[15px] font-semibold text-ink">Discounts</h2>
                                <span className="tabular-nums text-[13px] font-semibold text-ink">− Rs {fmtMoney(discountTotal)}</span>
                            </div>
                            <ul>
                                {discounts.map((d) => (
                                    <li key={d.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0">
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-[13px] font-medium text-ink">{d.name}</span>
                                            <span className="block text-[12px] text-ink-3">{d.month}</span>
                                        </span>
                                        <span className="tabular-nums text-[13px] text-ink">− {fmtMoney(parseFloat(d.amount || "0"))}</span>
                                        <button type="button" title="Remove discount" aria-label={`Remove ${d.name}`} onClick={() => setDiscounts((l) => l.filter((x) => x.id !== d.id))} className="rounded-lg p-1 text-ink-3 hover:bg-bad-tint hover:text-bad">
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    )}
                    {rows.some((r) => r.installment) && (
                        <Panel className="overflow-hidden">
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
                                <h2 className="text-[15px] font-semibold text-ink">Installment plan</h2>
                                <span className="text-[12px] text-ink-3">Annual charges · Rs 18,000 in 3</span>
                            </div>
                            <div className="grid gap-2 p-4 sm:grid-cols-3">
                                {rows
                                    .filter((r) => r.installment)
                                    .map((r) => (
                                        <div key={r.id} className="rounded-xl bg-sunken px-3 py-2.5">
                                            <p className="text-[12px] text-ink-3">{r.month}</p>
                                            <p className="tabular-nums text-[17px] font-bold text-ink">{fmtMoney(r.installment!.amount)}</p>
                                            <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] text-ink-2">
                                                <span className={cx("h-2 w-2 rounded-full", STATUS[r.status].dot)} aria-hidden />
                                                {STATUS[r.status].label}
                                            </p>
                                        </div>
                                    ))}
                            </div>
                        </Panel>
                    )}
                </div>
            )}

            {/* Rare and risky: kept out of the way */}
            {student && rows.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                    <Button variant="ghost" size="sm" onClick={() => setModal("transfer")} title="Move fee heads into a different academic year, for students who changed term systems">
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Transfer heads to another year
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setModal("reset")} title="Remove every head that is not on a voucher">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Reset fee heads
                    </Button>
                </div>
            )}

            {/* ── Modals ── */}
            {modal === "discount" && student && (
                <DiscountModal
                    onClose={() => setModal(null)}
                    onAdd={(d) => {
                        setDiscounts((l) => [...l, d]);
                        setModal(null);
                        toast(`Discount "${d.name}" added. Click Save schedule to persist.`, "info");
                    }}
                />
            )}
            {modal === "scholarship" && (
                <ScholarshipModal
                    onClose={() => setModal(null)}
                    onApply={(pct) => {
                        const n = rows.filter((r) => r.feeId === 1 && !isLocked(r)).length;
                        setRows((rs) => rs.map((r) => (r.feeId === 1 && !isLocked(r) ? { ...r, scholarship: String(pct) } : r)));
                        setModal(null);
                        toast(`${pct}% set on ${n} unissued MTF rows. Issued months keep their amounts.`, "info");
                    }}
                />
            )}
            {modal === "tuition" && (
                <AmountModal
                    title="Update tuition"
                    label="New monthly tuition (Rs.)"
                    hint="Applies to every MTF row that is not issued, paid or bundled."
                    onClose={() => setModal(null)}
                    onApply={(v) => {
                        setRows((rs) => rs.map((r) => (r.feeId === 1 && !isLocked(r) ? { ...r, amount: String(v) } : r)));
                        setModal(null);
                        toast("Tuition updated on unlocked rows. Click Save schedule to persist.", "info");
                    }}
                />
            )}
            {modal === "reset" && student && (
                <Modal
                    title="Reset all fee heads?"
                    icon={AlertTriangle}
                    onClose={() => setModal(null)}
                    footer={
                        <>
                            <Button onClick={() => setModal(null)}>Cancel</Button>
                            <Button
                                variant="danger"
                                onClick={() => {
                                    setRows((rs) => rs.filter(isLocked));
                                    setModal(null);
                                    toast("Unissued heads removed from the draft. Save to apply.", "info");
                                }}
                            >
                                Remove {rows.filter((r) => !isLocked(r)).length} unissued heads
                            </Button>
                        </>
                    }
                >
                    <p className="text-[14px] text-ink-2">
                        Every head for {student.name} in {year} that is not on a voucher is removed. Issued, paid and bundled heads stay. The student falls back to the class template for the removed months.
                    </p>
                </Modal>
            )}
            {modal === "transfer" && (
                <Modal title="Transfer heads to another year" icon={RefreshCw} onClose={() => setModal(null)} footer={<Button onClick={() => setModal(null)}>Close</Button>}>
                    <p className="text-[14px] text-ink-2">
                        For students who moved between term systems (August and April starts). It rewrites heads that may already be paid, so the real page shows every head it will move and asks for a reason first. This demo does not run it.
                    </p>
                </Modal>
            )}
            {modal === "installment" && (
                <Modal title="Installment plan" subtitle="Split a one-time head across months" icon={CreditCard} onClose={() => setModal(null)} footer={<Button onClick={() => setModal(null)}>Close</Button>}>
                    <p className="text-[14px] text-ink-2">
                        A plan splits a head like Annual Charges into equal parts and merges each part into that month&apos;s tuition, so parents get one voucher a month. Hamza Qureshi pays his Rs 18,000 annual charges this way: Rs 6,000 in August, September and October.
                    </p>
                </Modal>
            )}
            {modal === "audit" && student && (
                <Drawer title="Finance audit" subtitle={`${student.name} · CC ${student.cc}`} onClose={() => setModal(null)} width={480}>
                    <ol className="space-y-4">
                        {[
                            ...sessionAudit.map((a) => ({ key: a.text + a.at, at: a.at, by: "You", text: a.text })),
                            ...AUDIT_LOGS.filter((l) => l.student_id === student.cc && l.section === "finance").map((l) => ({
                                key: String(l.id),
                                at: fmtDate(l.changed_at),
                                by: l.changed_by,
                                text: l.field ? `${l.field.replace(/_/g, " ")}: ${l.old_value ?? "—"} → ${l.new_value}` : (l.note ?? l.action),
                            })),
                        ].map((e) => (
                            <li key={e.key} className="border-l-2 border-line pl-3">
                                <p className="text-[13px] text-ink">{e.text}</p>
                                <p className="text-[12px] text-ink-3">
                                    {e.by} · {e.at}
                                </p>
                            </li>
                        ))}
                        {sessionAudit.length === 0 && !AUDIT_LOGS.some((l) => l.student_id === student.cc && l.section === "finance") && <p className="text-[13px] text-ink-3">No finance changes recorded for this student yet.</p>}
                    </ol>
                </Drawer>
            )}
            {modal === "bulk" && <BulkDrawer onClose={() => setModal(null)} />}
            {waiving && (
                <WaiveModal
                    row={waiving}
                    onClose={() => setWaiving(null)}
                    onWaive={(reason) => {
                        setRows((rs) => rs.map((x) => (x.voucherId === waiving.voucherId ? { ...x, status: "WAIVED", waiveReason: reason } : x)));
                        setSaved((rs) => rs.map((x) => (x.voucherId === waiving.voucherId ? { ...x, status: "WAIVED", waiveReason: reason } : x)));
                        toast(`VCH-${waiving.voucherId} waived. Nothing more is expected on it.`);
                        setWaiving(null);
                    }}
                />
            )}
        </div>
    );
}

function DiscountModal({ onClose, onAdd }: { onClose: () => void; onAdd: (d: Discount) => void }) {
    const [name, setName] = useState("");
    const [amount, setAmount] = useState("");
    const [month, setMonth] = useState<Month>("January");
    const ok = name.trim() && parseFloat(amount) > 0;
    return (
        <Modal
            title="Add discount"
            icon={Minus}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={!ok} title={!ok ? "Enter a name and an amount" : undefined} onClick={() => onAdd({ id: `disc-${newId++}`, name: name.trim(), amount, month })}>
                        Add discount
                    </Button>
                </>
            }
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                    <FieldLabel htmlFor="d-name">Discount name</FieldLabel>
                    <input id="d-name" className={inputCls} placeholder="e.g. Staff Sibling Discount" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                    <FieldLabel htmlFor="d-amt">Amount (Rs.)</FieldLabel>
                    <input id="d-amt" type="number" className={cx(inputCls, "tabular-nums")} placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
                <div>
                    <FieldLabel htmlFor="d-month">Month</FieldLabel>
                    <Select id="d-month" value={month} onChange={(v) => setMonth(v as Month)}>
                        {MONTHS.map((m) => (
                            <option key={m}>{m}</option>
                        ))}
                    </Select>
                </div>
            </div>
        </Modal>
    );
}

function ScholarshipModal({ onClose, onApply }: { onClose: () => void; onApply: (pct: number) => void }) {
    const [name, setName] = useState("");
    const [pct, setPct] = useState("");
    const v = parseFloat(pct);
    const ok = v > 0 && v < 100;
    return (
        <Modal
            title="Set scholarship (all MTF)"
            icon={GraduationCap}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={!ok} title={!ok ? "Enter a percentage between 0 and 100" : undefined} onClick={() => onApply(v)}>
                        Apply to MTF rows
                    </Button>
                </>
            }
        >
            <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                <div>
                    <FieldLabel htmlFor="s-name">Scholarship name</FieldLabel>
                    <input id="s-name" className={inputCls} placeholder="e.g. Merit Scholarship" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                    <FieldLabel htmlFor="s-pct">Percentage (%)</FieldLabel>
                    <input id="s-pct" type="number" min={0} max={100} className={cx(inputCls, "tabular-nums")} placeholder="0" value={pct} onChange={(e) => setPct(e.target.value)} />
                </div>
            </div>
            <p className="mt-3 text-[12px] text-ink-3">The final amount is always a whole number of rupees. Editing the final amount on a row back-computes the amount before scholarship.</p>
        </Modal>
    );
}

function AmountModal({ title, label, hint, onClose, onApply }: { title: string; label: string; hint: string; onClose: () => void; onApply: (v: number) => void }) {
    const [v, setV] = useState("");
    const ok = parseFloat(v) > 0;
    return (
        <Modal
            title={title}
            icon={Pencil}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" disabled={!ok} title={!ok ? "Enter an amount" : undefined} onClick={() => onApply(parseFloat(v))}>
                        Update
                    </Button>
                </>
            }
        >
            <FieldLabel htmlFor="amt">{label}</FieldLabel>
            <input id="amt" type="number" className={cx(inputCls, "tabular-nums")} placeholder="Enter amount" value={v} onChange={(e) => setV(e.target.value)} />
            <p className="mt-2 text-[12px] text-ink-3">{hint}</p>
        </Modal>
    );
}

function WaiveModal({ row, onClose, onWaive }: { row: Row; onClose: () => void; onWaive: (reason: string) => void }) {
    const [reason, setReason] = useState("");
    return (
        <Modal
            title={`Waive VCH-${row.voucherId}?`}
            subtitle="Writes off what is still owed. It can be reversed."
            icon={Ban}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="danger" disabled={!reason.trim()} title={!reason.trim() ? "A reason is required" : undefined} onClick={() => onWaive(reason.trim())}>
                        Waive voucher
                    </Button>
                </>
            }
        >
            <FieldLabel htmlFor="w-reason">Reason</FieldLabel>
            <input id="w-reason" className={inputCls} placeholder="e.g. Hardship case approved by the Directress" value={reason} onChange={(e) => setReason(e.target.value)} />
            <p className="mt-2 text-[12px] text-ink-3">Every head on this voucher becomes Waived: never expected, and kept out of the defaulters list.</p>
        </Modal>
    );
}

type BulkTab = "add single" | "add range" | "delete single" | "delete range";

function BulkDrawer({ onClose }: { onClose: () => void }) {
    const [tab, setTab] = useState<BulkTab>("add range");
    const [campuses, setCampuses] = useState<number[]>([]);
    const [classes, setClasses] = useState<number[]>([6]);
    const [sections, setSections] = useState<string[]>([]);
    const [fee, setFee] = useState(5);
    const [from, setFrom] = useState<Month>("January");
    const [to, setTo] = useState<Month>("July");
    const [amount, setAmount] = useState("3500");
    const [preview, setPreview] = useState<string | null>(null);
    const range = tab.endsWith("range");
    const adding = tab.startsWith("add");
    const months = range ? MONTHS.slice(MONTHS.indexOf(from), MONTHS.indexOf(to) + 1) : [from];

    const run = () => {
        const hit = STUDENTS.filter(
            (s) =>
                s.status === "ENROLLED" &&
                (campuses.length === 0 || campuses.includes(s.campus_id)) &&
                (classes.length === 0 || classes.includes(s.class_id)) &&
                (sections.length === 0 || sections.includes(s.section)),
        );
        const heads = hit.length * months.length;
        setPreview(
            hit.length === 0
                ? "No enrolled student matches this scope."
                : `${adding ? "Would add" : "Would delete"} ${heads} ${feeTypeById(fee).description} heads (${months.length} month${months.length === 1 ? "" : "s"}) for ${hit.length} student${hit.length === 1 ? "" : "s"}: ${hit.map((s) => s.name).join(", ")}.${adding ? "" : " Issued and paid heads are skipped."}`,
        );
    };

    return (
        <Drawer
            title="Bulk operations"
            subtitle="Preview what a bulk add or delete would do, without running it"
            onClose={onClose}
            tabs={<Tabs tabs={(["add single", "add range", "delete single", "delete range"] as BulkTab[]).map((t) => ({ id: t, label: t }))} value={tab} onChange={(t) => { setTab(t); setPreview(null); }} />}
            footer={
                <>
                    <Button onClick={run}>Preview</Button>
                    <Button variant="primary" disabled title="Bulk runs write to the database; this demo only previews">
                        Run
                    </Button>
                </>
            }
        >
            <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                    <FilterDropdown label="Campus" value={campuses} options={CAMPUSES.slice(0, 2).map((c) => ({ id: c.id, label: c.name }))} placeholder="All Campuses" onToggle={(v) => setCampuses((l) => toggleIn(l, v))} onClear={() => setCampuses([])} />
                    <FilterDropdown label="Class" value={classes} options={CLASSES.map((c) => ({ id: c.id, label: c.description }))} placeholder="All Classes" onToggle={(v) => setClasses((l) => toggleIn(l, v))} onClear={() => setClasses([])} />
                    <FilterDropdown label="Section" value={sections} options={SECTIONS.map((s) => ({ id: s, label: s }))} placeholder="All Sections" onToggle={(v) => setSections((l) => toggleIn(l, v))} onClear={() => setSections([])} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                        <FieldLabel htmlFor="b-fee">Fee head</FieldLabel>
                        <Select id="b-fee" value={fee} onChange={(v) => setFee(Number(v))}>
                            {FEE_TYPES.map((f) => (
                                <option key={f.id} value={f.id}>
                                    {f.description}
                                </option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <FieldLabel htmlFor="b-from">{range ? "From month" : "Month"}</FieldLabel>
                        <Select id="b-from" value={from} onChange={(v) => setFrom(v as Month)}>
                            {MONTHS.map((m) => (
                                <option key={m}>{m}</option>
                            ))}
                        </Select>
                    </div>
                    {range && (
                        <div>
                            <FieldLabel htmlFor="b-to">To month</FieldLabel>
                            <Select id="b-to" value={to} onChange={(v) => setTo(v as Month)}>
                                {MONTHS.map((m) => (
                                    <option key={m}>{m}</option>
                                ))}
                            </Select>
                        </div>
                    )}
                    {adding && (
                        <div>
                            <FieldLabel htmlFor="b-amt">Amount (Rs.)</FieldLabel>
                            <input id="b-amt" type="number" className={cx(inputCls, "tabular-nums")} value={amount} onChange={(e) => setAmount(e.target.value)} />
                        </div>
                    )}
                </div>
                {preview && <Banner tone="info" icon={Info}>{preview}</Banner>}
            </div>
        </Drawer>
    );
}
