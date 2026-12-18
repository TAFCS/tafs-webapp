"use client";

// Mirror of app/(dashboard)/studentwise-fees/page.tsx: one student's fee
// heads for a session in an editable grid. Issued, paid and bundled rows lock;
// edits stay a draft until Save Schedule.
import { useMemo, useState, type KeyboardEvent } from "react";
import {
    AlertTriangle,
    Ban,
    Calendar,
    ClipboardList,
    CreditCard,
    GraduationCap,
    Info,
    Layers,
    LayoutGrid,
    Lock,
    Minus,
    Pencil,
    Plus,
    Printer,
    RefreshCw,
    Settings2,
    Trash2,
    Undo2,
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
import { Banner, Checkbox, Drawer, FieldLabel, FilterDropdown, Modal, PageHeader, Panel, Select, StudentSearch, UnderlineTabs, toggleIn, useToast } from "../ui";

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
    const [editorActive, setEditorActive] = useState(false);
    const [modal, setModal] = useState<null | "discount" | "scholarship" | "tuition" | "reset" | "transfer" | "installment" | "audit" | "bulk">(null);
    const [waiving, setWaiving] = useState<Row | null>(null);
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
    const anyLocked = rows.some(isLocked);
    const priorMtf = cls ? Math.round(cls.mtf / 1.1 / 50) * 50 : 0;

    return (
        <div className="space-y-4">
            <PageHeader
                title="Student Fees"
                subtitle="Customize individual fee schedules."
                aside={
                    <span className="hidden items-center gap-1.5 rounded-md border border-line px-2 py-0.5 text-[12px] text-ink-2 sm:inline-flex">
                        <Settings2 className="h-3.5 w-3.5" aria-hidden /> Individual schedule mode
                    </span>
                }
                actions={
                    <>
                        {student && (
                            <Button onClick={() => setModal("audit")}>
                                <ClipboardList className="h-4 w-4" aria-hidden /> Finance audit
                            </Button>
                        )}
                        {student && rows.length > 0 && (
                            <Button onClick={() => setModal("tuition")}>
                                <Pencil className="h-4 w-4" aria-hidden /> Bulk update tuition
                            </Button>
                        )}
                        <Button onClick={() => setModal("bulk")}>
                            <LayoutGrid className="h-4 w-4" aria-hidden /> Bulk operations
                        </Button>
                    </>
                }
            />

            {/* Config bar */}
            <Panel className="p-3">
                <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-[120px_150px_160px_80px_minmax(220px,1fr)_auto]">
                    <div>
                        <FieldLabel htmlFor="sf-year">Year</FieldLabel>
                        <Select id="sf-year" value={year} onChange={(y) => student && load(student, y)}>
                            {ACADEMIC_YEARS.map((y) => (
                                <option key={y}>{y}</option>
                            ))}
                        </Select>
                    </div>
                    <div>
                        <FieldLabel>Campus</FieldLabel>
                        <div className={cx(inputCls, "flex items-center bg-sunken text-ink-2")} title="Set from the student's record">
                            {student ? campusById(student.campus_id)?.name : "Campus…"}
                        </div>
                    </div>
                    <div>
                        <FieldLabel>Class</FieldLabel>
                        <div className={cx(inputCls, "flex items-center justify-between gap-2 bg-sunken text-ink-2")} title="Set from the student's record">
                            <span className="truncate">{cls?.description ?? "Class"}</span>
                            {cls && <span className="font-mono text-[11px] text-ink-3">{cls.code}</span>}
                        </div>
                    </div>
                    <div>
                        <FieldLabel>Sec</FieldLabel>
                        <div className={cx(inputCls, "flex items-center bg-sunken text-ink-2")} title="Set from the student's record">
                            {student?.section ?? "Sec…"}
                        </div>
                    </div>
                    <div className="col-span-2 md:col-span-1">
                        <FieldLabel htmlFor="sf-search">Search student</FieldLabel>
                        <StudentSearch id="sf-search" onPick={(s) => load(s, year)} />
                    </div>
                    <div className="col-span-2 flex gap-2 md:col-span-1">
                        {student && (
                            <>
                                <Button onClick={() => load(student, year)} title="Reload the stored schedule and drop unsaved edits">
                                    <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                                </Button>
                                <Button onClick={() => setModal("installment")}>
                                    <CreditCard className="h-4 w-4" aria-hidden /> Installment
                                </Button>
                                <Button variant="primary" onClick={save}>
                                    Save schedule
                                    {changes.total > 0 && <span className="rounded bg-white/20 px-1.5 font-mono text-[11px]">{changes.total}</span>}
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </Panel>

            {/* Banners */}
            {saveStatus && (
                <Banner tone="ok" icon={Info} onClose={() => setSaveStatus(null)}>
                    {saveStatus}
                </Banner>
            )}
            {student && !saveStatus && rows.length > 0 && year === CURRENT_YEAR && (
                <Banner tone="info" icon={Info} title="Editing mode active">
                    Any change to amounts, additions or deletions must be persisted by clicking <span className="font-medium text-ink">Save schedule</span>.
                    {anyLocked && <span className="mt-1 flex items-center gap-1.5 text-ink-2"><Lock className="h-3.5 w-3.5" aria-hidden /> Some rows are locked due to existing vouchers or bundling.</span>}
                </Banner>
            )}
            {student && year < CURRENT_YEAR && (
                <Banner tone="info" icon={Info} title="Previous session">
                    Every head in {year} is settled, so the whole schedule is read-only.
                </Banner>
            )}

            {/* Student + fee configuration */}
            {student && (
                <Panel className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
                    <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink">{student.name}</p>
                        <p className="font-mono text-[12px] text-ink-3">
                            CC {student.cc} · GR {student.gr} · Guardian {student.guardian}
                        </p>
                    </div>
                    <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
                        <span className="text-[12px] text-ink-3">Fee configuration</span>
                        {categories.length ? (
                            categories.map((c) => (
                                <span key={c} className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink-2">
                                    <Layers className="h-3 w-3" aria-hidden /> {c}
                                </span>
                            ))
                        ) : (
                            <span className="inline-flex h-6 items-center rounded-md border border-line px-2 text-[12px] text-ink-2">Standard</span>
                        )}
                        <span className="inline-flex h-6 items-center gap-1 rounded-md border border-line px-2 text-[12px] text-ink-2">
                            <Calendar className="h-3 w-3" aria-hidden /> Start: 2024-2025
                        </span>
                        <button type="button" onClick={() => setEditingFlags((v) => !v)} className="rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink" aria-label="Edit fee concession flags">
                            <Settings2 className="h-4 w-4" />
                        </button>
                    </div>
                    {editingFlags && (
                        <div className="flex w-full flex-wrap items-center gap-4 border-t border-line pt-3">
                            {CATEGORIES.map((c) => (
                                <label key={c} className="flex items-center gap-2 text-[13px] text-ink">
                                    <Checkbox checked={categories.includes(c)} onChange={() => setCategories((l) => toggleIn(l, c))} label={c} />
                                    {c}
                                </label>
                            ))}
                            <Button
                                variant="primary"
                                size="sm"
                                className="ml-auto"
                                onClick={() => {
                                    setEditingFlags(false);
                                    toast("Student configuration updated.");
                                }}
                            >
                                Save config
                            </Button>
                        </div>
                    )}
                </Panel>
            )}

            {student && student.child_no > 1 && year === CURRENT_YEAR && (
                <Banner tone="info" icon={Info} title={`Sibling discount: child ${student.child_no} in the family`}>
                    10% off monthly tuition (Rs {fmtMoney((cls?.mtf ?? 0) * 0.1)} a month), applied as a discount row below.
                </Banner>
            )}

            {/* Term increment projection */}
            {student && rows.length > 0 && cls && (
                <Panel className="flex flex-wrap items-center justify-between gap-4 px-4 py-3">
                    <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-highlight-tint text-highlight-ink">
                            <Plus className="h-4 w-4" aria-hidden />
                        </span>
                        <div>
                            <p className="text-[13px] font-semibold text-ink">Term increment projection</p>
                            <p className="text-[12px] text-ink-3">+10% on prior year · reference only</p>
                        </div>
                    </div>
                    <dl className="flex flex-wrap gap-6 font-mono text-[13px] tabular-nums">
                        {[
                            ["Tuition", priorMtf * 1.1],
                            ["Annual", (18000 * 1.1) / 12],
                            ["Combined /mo", priorMtf * 1.1 + (18000 * 1.1) / 12],
                        ].map(([k, v]) => (
                            <div key={k as string}>
                                <dt className="font-sans text-[11px] text-ink-3">{k}</dt>
                                <dd className="text-ink">PKR {fmtMoney(v as number)}</dd>
                            </div>
                        ))}
                    </dl>
                </Panel>
            )}

            {/* Table actions */}
            {rows.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                        <Button onClick={addRow} disabled={year < CURRENT_YEAR} title={year < CURRENT_YEAR ? "A settled session cannot take new heads" : undefined}>
                            <Plus className="h-4 w-4" aria-hidden /> Add row
                        </Button>
                        <Button onClick={() => setModal("discount")}>
                            <Minus className="h-4 w-4" aria-hidden /> Add discount
                        </Button>
                        <Button onClick={() => setModal("scholarship")} title="Sets one percentage on every existing MTF (Monthly Tuition Fee) row for this student and academic year">
                            <GraduationCap className="h-4 w-4" aria-hidden /> Set scholarship (all MTF)
                        </Button>
                        {!hasScholarship && !showSchCol && (
                            <Button variant="ghost" onClick={() => setShowSchCol(true)} title="This student has no scholarship, so the column is hidden. Show it to set a percentage on one row.">
                                <Plus className="h-4 w-4" aria-hidden /> Scholarship column
                            </Button>
                        )}
                    </div>
                    <Button disabled title="Printing builds a PDF on the server, which this demo does not have">
                        <Printer className="h-4 w-4" aria-hidden /> Print
                    </Button>
                </div>
            )}

            {/* Grid / empty states */}
            {rows.length === 0 ? (
                <Panel className="px-6 py-12 text-center">
                    <GraduationCap className="mx-auto h-6 w-6 text-ink-3" aria-hidden />
                    <p className="mt-3 text-[15px] font-semibold text-ink">{!student ? "Workspace empty" : templatePending ? "Template available" : "Individual schedule cleared"}</p>
                    <p className="mx-auto mt-1 max-w-[460px] text-[13px] text-ink-2">
                        {!student
                            ? "Search for a student by name, CC, GR or guardian to begin customizing."
                            : templatePending
                              ? `No customized schedule for ${year}. Use the standard ${cls?.description} template or start with manual entry.`
                              : `You removed every head. Saving now resets this student to the standard ${cls?.description} template.`}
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
                                <Plus className="h-4 w-4" aria-hidden /> Add new row
                            </Button>
                        </div>
                    )}
                </Panel>
            ) : (
                <Panel className="overflow-hidden">
                    <div className="max-h-[60vh] overflow-auto">
                        <table className="w-full min-w-[1080px] border-collapse text-[13px]">
                            <thead className="sticky top-0 z-10 bg-sunken">
                                <tr className="text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
                                    <th className="h-9 w-10 border-b border-line px-3">
                                        <Checkbox
                                            label="Select all rows"
                                            checked={rows.length > 0 && rows.every((r) => selected.includes(r.id))}
                                            onChange={(v) => setSelected(v ? rows.map((r) => r.id) : [])}
                                        />
                                    </th>
                                    <th className="w-16 border-b border-line px-2">Actions</th>
                                    <th className="w-10 border-b border-line px-2 text-right">#</th>
                                    <th className="min-w-[190px] border-b border-line px-3">Fee description</th>
                                    <th className="w-24 border-b border-line px-3">Frequency</th>
                                    <th className="w-32 border-b border-line px-3">Month</th>
                                    <th className="w-36 border-b border-line px-3">Fee date</th>
                                    <th className="w-52 border-b border-line px-3">Adjustments</th>
                                    <th className="w-28 border-b border-line px-3">Status</th>
                                    <th className="w-36 border-b border-line px-3 text-right" title="Amount after any discount, before scholarship">
                                        Amount (Rs.)
                                    </th>
                                    {schCol && <th className="w-28 border-b border-line px-3 text-right">Scholarship %</th>}
                                </tr>
                            </thead>
                            <tbody onKeyDown={onGridKey} onFocus={() => setEditorActive(true)} onBlur={() => setEditorActive(false)} onMouseDown={() => recent && setRecent(null)}>
                                {rows.map((r, i) => {
                                    const locked = isLocked(r) || year < CURRENT_YEAR;
                                    const sel = selected.includes(r.id);
                                    const pct = parseFloat(r.scholarship || "0");
                                    const groupStart = i > 0 && rows[i - 1].month !== r.month;
                                    const why = r.status === "NOT_ISSUED" ? "Bundled heads are locked; dissolve the bundle to edit" : `Locked: on voucher VCH-${r.voucherId}`;
                                    return (
                                        <tr
                                            key={r.id}
                                            className={cx(
                                                "group",
                                                groupStart && "border-t border-line-strong",
                                                r.id === recent ? "bg-highlight-tint" : sel ? "bg-brand-tint" : locked ? "bg-sunken/60" : "hover:bg-sunken",
                                            )}
                                        >
                                            <td className="h-10 border-b border-line px-3">
                                                <Checkbox label={`Select row ${i + 1}`} checked={sel} onChange={() => setSelected((l) => toggleIn(l, r.id))} />
                                            </td>
                                            <td className="border-b border-line px-2">
                                                <div className="flex gap-0.5">
                                                    <button
                                                        type="button"
                                                        disabled={locked}
                                                        title={locked ? why : "Remove this head"}
                                                        onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}
                                                        className="rounded p-1 text-ink-3 hover:bg-bad-tint hover:text-bad disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-3"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                    {r.voucherId && r.status === "WAIVED" && (
                                                        <button type="button" title={`Waived: ${r.waiveReason ?? "written off"}. Reverse the waiver`} onClick={() => setRows((rs) => rs.map((x) => (x.voucherId === r.voucherId ? { ...x, status: "ISSUED", waiveReason: undefined } : x)))} className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink">
                                                            <Undo2 className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                    {r.voucherId && r.status !== "WAIVED" && r.status !== "PAID" && (
                                                        <button type="button" title="Waive this voucher (write off what's still owed)" onClick={() => setWaiving(r)} className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink">
                                                            <Ban className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                            <td className="border-b border-line px-2 text-right font-mono text-[12px] text-ink-3">{i + 1}</td>
                                            <td className="border-b border-line px-1">
                                                <select
                                                    data-rid={r.id}
                                                    data-col="feeId"
                                                    value={r.feeId}
                                                    disabled={locked}
                                                    onChange={(e) => update(r.id, { feeId: Number(e.target.value), freq: feeTypeById(Number(e.target.value)).freq })}
                                                    className="h-8 w-full rounded-md bg-transparent px-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-brand disabled:text-ink-2"
                                                >
                                                    {FEE_TYPES.map((f) => (
                                                        <option key={f.id} value={f.id}>
                                                            {f.description}
                                                        </option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="border-b border-line px-3 text-[11px] font-medium uppercase tracking-wide text-ink-3">{r.freq === "MONTHLY" ? "Monthly" : "One time"}</td>
                                            <td className="border-b border-line px-1">
                                                <select
                                                    data-rid={r.id}
                                                    data-col="month"
                                                    value={r.month}
                                                    disabled={locked}
                                                    onChange={(e) => update(r.id, { month: e.target.value as Month, feeDate: feeDateOf(e.target.value as Month, year) })}
                                                    className="h-8 w-full rounded-md bg-transparent px-2 text-[13px] text-ink focus:outline-none focus:ring-2 focus:ring-brand disabled:text-ink-2"
                                                >
                                                    {MONTHS.map((m) => (
                                                        <option key={m}>{m}</option>
                                                    ))}
                                                </select>
                                            </td>
                                            <td className="border-b border-line px-1">
                                                <input
                                                    type="date"
                                                    data-rid={r.id}
                                                    data-col="feeDate"
                                                    value={r.feeDate}
                                                    disabled={locked}
                                                    onChange={(e) => update(r.id, { feeDate: e.target.value })}
                                                    className="h-8 w-full rounded-md bg-transparent px-2 font-mono text-[12px] text-ink focus:outline-none focus:ring-2 focus:ring-brand disabled:text-ink-2"
                                                />
                                            </td>
                                            <td className="border-b border-line px-3 text-[12px]">
                                                {r.installment && (
                                                    <span className="flex items-center gap-1.5 text-ink-2">
                                                        <CreditCard className="h-3.5 w-3.5 text-ink-3" aria-hidden />
                                                        {r.installment.desc} · +Rs {fmtMoney(r.installment.amount)}
                                                    </span>
                                                )}
                                                {r.bundle && (
                                                    <span className="flex items-center gap-1.5 text-ink-2">
                                                        <Layers className="h-3.5 w-3.5 text-ink-3" aria-hidden /> Bundled: {r.bundle}
                                                        {r.status === "NOT_ISSUED" && (
                                                            <button type="button" title="Dissolve bundle" onClick={() => setRows((rs) => rs.map((x) => (x.bundle === r.bundle && x.month === r.month ? { ...x, bundle: undefined } : x)))} className="rounded p-0.5 text-ink-3 hover:text-bad">
                                                                <Trash2 className="h-3 w-3" />
                                                            </button>
                                                        )}
                                                    </span>
                                                )}
                                                {r.pendingBundle && (
                                                    <span className="flex items-center gap-1.5 text-brand">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-highlight" aria-hidden /> {r.pendingBundle} (pending)
                                                        <button type="button" title="Remove pending bundle" onClick={() => update(r.id, { pendingBundle: undefined })} className="rounded p-0.5 text-ink-3 hover:text-bad">
                                                            <Trash2 className="h-3 w-3" />
                                                        </button>
                                                    </span>
                                                )}
                                                {!r.installment && !r.bundle && !r.pendingBundle && <span className="text-ink-3">—</span>}
                                            </td>
                                            <td className="border-b border-line px-3">
                                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-ink-2" title={r.status === "WAIVED" ? `Waived: ${r.waiveReason ?? "written off, never expected"}` : r.voucherId ? `VCH-${r.voucherId}` : undefined}>
                                                    <span className={cx("h-1.5 w-1.5 rounded-full", STATUS[r.status].dot)} aria-hidden />
                                                    {STATUS[r.status].label}
                                                </span>
                                                {r.heldUnreleased && (
                                                    <span className="mt-0.5 block text-[11px] text-warn" title="Held: covering voucher not yet released to parents">
                                                        Unreleased
                                                    </span>
                                                )}
                                            </td>
                                            <td className="border-b border-line px-1 text-right">
                                                <input
                                                    type="number"
                                                    data-rid={r.id}
                                                    data-col="amount"
                                                    value={r.amount}
                                                    disabled={locked}
                                                    placeholder="0"
                                                    aria-label={`Amount in rupees, row ${i + 1}`}
                                                    onChange={(e) => update(r.id, { amount: e.target.value })}
                                                    className="h-8 w-full rounded-md bg-transparent px-2 text-right font-mono text-[13px] tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand disabled:text-ink-2"
                                                />
                                                {r.feeId === 1 && pct > 0 && pct < 100 && <span className="block pr-2 font-mono text-[11px] text-ok">Final: {fmtMoney(finalOf(r))}</span>}
                                            </td>
                                            {schCol && (
                                                <td className="border-b border-line px-1 text-right">
                                                    {r.feeId === 1 ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={100}
                                                            data-rid={r.id}
                                                            data-col="scholarship"
                                                            value={r.scholarship}
                                                            disabled={locked}
                                                            placeholder="0"
                                                            aria-label={`Scholarship percent, row ${i + 1}`}
                                                            onChange={(e) => update(r.id, { scholarship: e.target.value })}
                                                            className="h-8 w-full rounded-md bg-transparent px-2 text-right font-mono text-[13px] tabular-nums text-ink focus:outline-none focus:ring-2 focus:ring-brand disabled:text-ink-2"
                                                        />
                                                    ) : (
                                                        <span className="pr-2 text-ink-3">—</span>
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
                            <select value={bundleName} onChange={(e) => setBundleName(e.target.value)} aria-label="Bundle name" className="h-8 rounded-md border border-brand-line bg-brand-ink-2 px-2 text-white">
                                <option value="" disabled>
                                    Select bundle name…
                                </option>
                                {BUNDLES.map((b) => (
                                    <option key={b}>{b}</option>
                                ))}
                            </select>
                            {dateMismatch && <span className="text-[12px]">Date mismatch: bundled heads must share a fee date.</span>}
                            {bundleBlocked && <span className="text-[12px]">Issued or bundled heads cannot be bundled again.</span>}
                            <Button variant="secondary" size="sm" disabled={!bundleName || dateMismatch || bundleBlocked} onClick={bundleSelected} title={!bundleName ? "Pick a bundle name first" : undefined}>
                                Bundle
                            </Button>
                            <button type="button" className="ml-auto text-[12px] hover:text-white" onClick={() => setSelected([])}>
                                Clear selection
                            </button>
                        </div>
                    )}

                    <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line bg-sunken px-4 py-3">
                        <dl className="flex flex-wrap gap-6">
                            <div>
                                <dt className="text-[11px] text-ink-3">Records</dt>
                                <dd className="font-mono text-[14px] text-ink">{rows.length} items</dd>
                            </div>
                            <div>
                                <dt className="text-[11px] text-ink-3">Student</dt>
                                <dd className="font-mono text-[14px] text-ink">{student ? `CC ${student.cc}` : "—"}</dd>
                            </div>
                            {discountTotal > 0 && (
                                <div>
                                    <dt className="text-[11px] text-ink-3">Discounts</dt>
                                    <dd className="font-mono text-[14px] text-ink">− PKR {fmtMoney(discountTotal)}</dd>
                                </div>
                            )}
                        </dl>
                        <div className="text-right">
                            <p className="text-[11px] text-ink-3">Total annual charges</p>
                            <p className="font-mono text-[22px] font-semibold tabular-nums text-ink">
                                <span className="mr-1 text-[13px] font-normal text-ink-3">PKR</span>
                                {fmtMoney(grand)}
                            </p>
                        </div>
                    </div>
                    {editorActive && (
                        <p className="border-t border-line px-4 py-1.5 text-[11px] text-ink-3">
                            Editor active · ↑ ↓ move between rows · Tab moves across · Enter commits and moves down · Save schedule persists
                        </p>
                    )}
                </Panel>
            )}

            {/* Custom discounts */}
            {student && discounts.length > 0 && (
                <Panel className="overflow-hidden">
                    <div className="border-b border-line px-4 py-3">
                        <p className="text-[14px] font-semibold text-ink">Custom discounts</p>
                        <p className="text-[12px] text-ink-3">Applied to this student&apos;s annual charges</p>
                    </div>
                    <table className="w-full text-[13px]">
                        <thead>
                            <tr className="bg-sunken text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
                                <th className="h-8 px-4">#</th>
                                <th className="px-4">Discount type</th>
                                <th className="px-4">Month</th>
                                <th className="px-4 text-right">Amount (Rs.)</th>
                                <th className="w-12" />
                            </tr>
                        </thead>
                        <tbody>
                            {discounts.map((d, i) => (
                                <tr key={d.id} className="border-t border-line">
                                    <td className="h-10 px-4 font-mono text-[12px] text-ink-3">{i + 1}</td>
                                    <td className="px-4 text-ink">{d.name}</td>
                                    <td className="px-4 text-ink-2">{d.month}</td>
                                    <td className="px-4 text-right font-mono tabular-nums text-ink">− {fmtMoney(parseFloat(d.amount || "0"))}</td>
                                    <td className="px-2">
                                        <button type="button" title="Remove discount" onClick={() => setDiscounts((l) => l.filter((x) => x.id !== d.id))} className="rounded p-1 text-ink-3 hover:bg-bad-tint hover:text-bad">
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Panel>
            )}

            {/* Installment plans */}
            {rows.some((r) => r.installment) && (
                <Panel className="overflow-hidden">
                    <div className="border-b border-line px-4 py-3">
                        <p className="text-[14px] font-semibold text-ink">Installment plans</p>
                        <p className="text-[12px] text-ink-3">1 plan · {year}</p>
                    </div>
                    <div className="px-4 py-3">
                        <p className="text-[13px] font-medium text-ink">Annual Charges · Rs 18,000 in 3 installments, merged into tuition</p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-3">
                            {rows
                                .filter((r) => r.installment)
                                .map((r) => (
                                    <div key={r.id} className="flex items-center justify-between rounded-md border border-line px-3 py-2 text-[13px]">
                                        <span className="text-ink-2">{r.month}</span>
                                        <span className="font-mono tabular-nums text-ink">{fmtMoney(r.installment!.amount)}</span>
                                        <span className="inline-flex items-center gap-1.5 text-ink-2">
                                            <span className={cx("h-1.5 w-1.5 rounded-full", STATUS[r.status].dot)} aria-hidden />
                                            {STATUS[r.status].label}
                                        </span>
                                    </div>
                                ))}
                        </div>
                    </div>
                </Panel>
            )}

            {/* Danger zone */}
            {student && rows.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                    <Button variant="ghost" onClick={() => setModal("transfer")} title="Danger zone: move fee heads into a different academic year (for students who changed term systems)">
                        <RefreshCw className="h-4 w-4" aria-hidden /> Transfer heads to another year
                    </Button>
                    <Button variant="ghost" onClick={() => setModal("reset")} title="Danger zone: reset all fee heads">
                        <AlertTriangle className="h-4 w-4" aria-hidden /> Reset all fee heads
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
                    <input id="d-amt" type="number" className={cx(inputCls, "font-mono")} placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
                    <input id="s-pct" type="number" min={0} max={100} className={cx(inputCls, "font-mono")} placeholder="0" value={pct} onChange={(e) => setPct(e.target.value)} />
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
            <input id="amt" type="number" className={cx(inputCls, "font-mono")} placeholder="Enter amount" value={v} onChange={(e) => setV(e.target.value)} />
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
            tabs={<UnderlineTabs tabs={(["add single", "add range", "delete single", "delete range"] as BulkTab[]).map((t) => ({ id: t, label: t }))} value={tab} onChange={(t) => { setTab(t); setPreview(null); }} />}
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
                            <input id="b-amt" type="number" className={cx(inputCls, "font-mono")} value={amount} onChange={(e) => setAmount(e.target.value)} />
                        </div>
                    )}
                </div>
                {preview && <Banner tone="info" icon={Info}>{preview}</Banner>}
            </div>
        </Drawer>
    );
}
