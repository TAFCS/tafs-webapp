"use client";

// Mirror of app/(dashboard)/vouchers/page.tsx: one stat per status, the
// filter panel, the 15-column voucher table, partial-payment split, regenerate
// and the newest-first delete rule.
import { useMemo, useState } from "react";
import {
    BadgeMinus,
    Bell,
    Calendar,
    CheckCircle2,
    Clock,
    FileText,
    Download,
    GraduationCap,
    Hourglass,
    Lock,
    Receipt,
    RefreshCw,
    Search,
    SlidersHorizontal,
    Split,
    Stamp,
    Trash2,
    X,
    XCircle,
    Info,
} from "lucide-react";
import { Button, cx, inputCls } from "../../_components/ui";
import {
    BANKS,
    CAMPUSES,
    CLASSES,
    SECTIONS,
    VOUCHERS,
    balanceOf,
    campusById,
    classById,
    fmtDate,
    fmtMoney,
    studentByCc,
    type Student,
    type StudentStatus,
    type Voucher,
    type VoucherStatus,
} from "../fixtures";
import { VoucherDoc } from "../voucher-doc";
import { Banner, Checkbox, FieldLabel, FilterDropdown, Modal, PageHeader, Panel, Segmented, Select, Stat, StudentSearch, VoucherStatusDot, toggleIn, useToast } from "../ui";

const STATUS_OPTS: Array<{ value: VoucherStatus; label: string; icon: typeof Clock }> = [
    { value: "UNPAID", label: "Unpaid", icon: Clock },
    { value: "PARTIALLY_PAID", label: "Partially paid", icon: FileText },
    { value: "PAID", label: "Paid", icon: CheckCircle2 },
    { value: "OVERDUE", label: "Overdue", icon: XCircle },
    { value: "VOID", label: "Void", icon: XCircle },
    { value: "EXPIRED", label: "Expired", icon: Hourglass },
    { value: "WAIVED", label: "Waived", icon: BadgeMinus },
];
const STUDENT_STATUSES: Array<{ id: StudentStatus; label: string }> = [
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft admission" },
    { id: "LEFT", label: "Left" },
    { id: "GRADUATED", label: "Graduated" },
];
const COLUMNS = ["ID", "Student", "Campus", "Class (at issue)", "Section (at issue)", "For the month(s) of", "Fee date", "Issue date", "Due date", "Validity", "Original", "Net", "Status", "Bank", "Actions"];

const iconBtn = "rounded-md p-1.5 text-ink-3 hover:bg-sunken hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function VouchersPage() {
    const toast = useToast();
    const [vouchers, setVouchers] = useState<Voucher[]>(VOUCHERS);
    const [showFilters, setShowFilters] = useState(true);
    const [showMore, setShowMore] = useState(false);
    const [statuses, setStatuses] = useState<VoucherStatus[]>([]);
    const [student, setStudent] = useState<Student | null>(null);
    const [classScope, setClassScope] = useState<"current" | "as_issued">("current");
    const [campusIds, setCampusIds] = useState<number[]>([]);
    const [classIds, setClassIds] = useState<number[]>([]);
    const [sections, setSections] = useState<string[]>([]);
    const [studentStatuses, setStudentStatuses] = useState<StudentStatus[]>([]);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [perPage, setPerPage] = useState(10);
    const [page, setPage] = useState(1);
    const [selected, setSelected] = useState<number[]>([]);
    const [splitting, setSplitting] = useState<Voucher | null>(null);
    const [deleting, setDeleting] = useState<Voucher | null>(null);
    const [bulkDelete, setBulkDelete] = useState(false);
    const [regen, setRegen] = useState<Voucher | null>(null);
    const [doc, setDoc] = useState<Voucher | null>(null);

    const newest = useMemo(() => {
        const m = new Map<number, number>();
        vouchers.filter((v) => v.status !== "VOID").forEach((v) => m.set(v.cc, Math.max(m.get(v.cc) ?? 0, v.id)));
        return m;
    }, [vouchers]);

    // Every filter but status, so the status cards add up to Total.
    const scoped = vouchers.filter((v) => {
        const st = studentByCc(v.cc)!;
        if (student && v.cc !== student.cc) return false;
        const campus = classScope === "current" ? st.campus_id : v.campus_id;
        const cls = classScope === "current" ? st.class_id : v.class_id;
        const sec = classScope === "current" ? st.section : v.section;
        if (campusIds.length && !campusIds.includes(campus)) return false;
        if (classIds.length && !classIds.includes(cls)) return false;
        if (sections.length && !sections.includes(sec)) return false;
        if (studentStatuses.length && !studentStatuses.includes(st.status)) return false;
        if (dateFrom && v.fee_date < dateFrom) return false;
        if (dateTo && v.fee_date > dateTo) return false;
        return true;
    });
    const rows = scoped.filter((v) => statuses.length === 0 || statuses.includes(v.status));
    const count = (s?: VoucherStatus) => (s ? scoped.filter((v) => v.status === s).length : scoped.length);
    const pages = Math.max(1, Math.ceil(rows.length / perPage));
    const shown = rows.slice((Math.min(page, pages) - 1) * perPage, Math.min(page, pages) * perPage);
    const activeFilterCount = [statuses.length, student ? 1 : 0, campusIds.length, classIds.length, sections.length, studentStatuses.length, dateFrom ? 1 : 0, dateTo ? 1 : 0].filter(Boolean).length;

    const clearAll = () => {
        setStatuses([]);
        setStudent(null);
        setCampusIds([]);
        setClassIds([]);
        setSections([]);
        setStudentStatuses([]);
        setDateFrom("");
        setDateTo("");
        setPage(1);
    };

    const STATS: Array<{ label: string; status?: VoucherStatus; icon: typeof Clock }> = [
        { label: "Total", icon: FileText },
        { label: "Paid", status: "PAID", icon: CheckCircle2 },
        { label: "Unpaid", status: "UNPAID", icon: Clock },
        { label: "Partially paid", status: "PARTIALLY_PAID", icon: FileText },
        { label: "Overdue", status: "OVERDUE", icon: XCircle },
        { label: "Expired", status: "EXPIRED", icon: Hourglass },
        { label: "Waived", status: "WAIVED", icon: BadgeMinus },
        { label: "Void", status: "VOID", icon: XCircle },
    ];

    const doSplit = (v: Voucher, bankId: number, hold: boolean) => {
        const id = Math.max(...vouchers.map((x) => x.id)) + 1;
        const unpaid = v.heads.filter((h) => h.net - h.deposited > 0).map((h) => ({ ...h, id: h.id + 10000, net: h.net - h.deposited, deposited: 0, arrear: true }));
        const paidV: Voucher = { ...v, status: "PAID", net: v.heads.reduce((a, h) => a + h.deposited, 0), heads: v.heads.filter((h) => h.deposited > 0).map((h) => ({ ...h, net: h.deposited })) };
        const balV: Voucher = {
            ...v,
            id,
            status: "UNPAID",
            original: unpaid.reduce((a, h) => a + h.net, 0),
            net: unpaid.reduce((a, h) => a + h.net, 0),
            issue_date: "2026-12-18",
            due_date: "2026-12-28",
            validity: "2026-12-31",
            bank_id: bankId,
            held: hold,
            heads: unpaid,
        };
        setVouchers((l) => [balV, ...l.map((x) => (x.id === v.id ? paidV : x))].sort((a, b) => b.id - a.id));
        setSplitting(null);
        toast(`VCH-${v.id} is now paid for Rs ${fmtMoney(paidV.net)}. Balance of Rs ${fmtMoney(balV.net)} moved to VCH-${id}${hold ? ", held until released" : ""}.`);
    };

    return (
        <div className="space-y-4">
            <PageHeader
                icon={Receipt}
                title="Vouchers"
                subtitle="Browse and filter fee vouchers across campuses and classes."
                actions={
                    <>
                        <Button onClick={() => setShowFilters((f) => !f)} className={showFilters ? "border-brand text-brand" : ""} aria-pressed={showFilters}>
                            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters
                            {activeFilterCount > 0 && <span className="rounded bg-brand px-1.5 font-mono text-[11px] text-white">{activeFilterCount}</span>}
                        </Button>
                        <Button onClick={() => toast("Vouchers refreshed.", "info")}>
                            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                        </Button>
                    </>
                }
            />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
                {STATS.map((s) => (
                    <Stat
                        key={s.label}
                        label={s.label}
                        icon={s.icon}
                        value={count(s.status)}
                        active={s.status ? statuses.length === 1 && statuses[0] === s.status : statuses.length === 0}
                        onClick={() => {
                            setStatuses(s.status ? [s.status] : []);
                            setPage(1);
                        }}
                    />
                ))}
            </div>

            {showFilters && (
                <Panel className="space-y-4 p-4">
                    <div className="flex items-center justify-between">
                        <span className="text-[13px] font-semibold text-ink">Filter vouchers</span>
                        {activeFilterCount > 0 && (
                            <Button variant="ghost" size="sm" onClick={clearAll}>
                                <X className="h-3.5 w-3.5" aria-hidden /> Clear all
                            </Button>
                        )}
                    </div>
                    <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_2fr]">
                        <div>
                            <FieldLabel htmlFor="v-search" icon={Search}>
                                Search student
                            </FieldLabel>
                            {student ? (
                                <div className={cx(inputCls, "flex items-center justify-between border-brand")}>
                                    <span className="truncate">
                                        {student.name} <span className="font-mono text-[12px] text-ink-3">CC {student.cc}</span>
                                    </span>
                                    <button type="button" onClick={() => setStudent(null)} className="text-ink-3 hover:text-ink" aria-label="Clear student">
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            ) : (
                                <StudentSearch
                                    id="v-search"
                                    onPick={(s) => {
                                        setStudent(s);
                                        setPage(1);
                                    }}
                                />
                            )}
                        </div>
                        <div>
                            <FieldLabel icon={CheckCircle2}>Status</FieldLabel>
                            <div className="flex flex-wrap gap-1.5">
                                {STATUS_OPTS.map((o) => {
                                    const on = statuses.includes(o.value);
                                    return (
                                        <button
                                            key={o.value}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => {
                                                setStatuses((l) => toggleIn(l, o.value));
                                                setPage(1);
                                            }}
                                            className={cx(
                                                "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px] transition-colors duration-100",
                                                on ? "border-brand bg-brand-tint text-brand" : "border-line-strong text-ink-2 hover:bg-sunken",
                                            )}
                                        >
                                            <o.icon className="h-3.5 w-3.5" aria-hidden /> {o.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                    <button type="button" onClick={() => setShowMore((m) => !m)} className="text-[13px] font-medium text-brand hover:underline">
                        {showMore ? "Fewer filters" : "More filters: campus, class, section, dates"}
                    </button>
                    {showMore && (
                        <div className="space-y-4 border-t border-line pt-4">
                            <div className="max-w-[360px]">
                                <FieldLabel icon={GraduationCap}>Match campus / class / section by</FieldLabel>
                                <Segmented
                                    label="Match campus, class and section by"
                                    value={classScope}
                                    onChange={setClassScope}
                                    options={[
                                        { value: "current", label: "Current placement" },
                                        { value: "as_issued", label: "As issued" },
                                    ]}
                                />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <FilterDropdown label="Campus" value={campusIds} options={CAMPUSES.slice(0, 2).map((c) => ({ id: c.id, label: c.name }))} placeholder="All Campuses" onToggle={(v) => setCampusIds((l) => toggleIn(l, v))} onClear={() => setCampusIds([])} />
                                <FilterDropdown label="Class" value={classIds} options={CLASSES.map((c) => ({ id: c.id, label: c.description }))} placeholder="All Classes" onToggle={(v) => setClassIds((l) => toggleIn(l, v))} onClear={() => setClassIds([])} />
                                <FilterDropdown label="Section" value={sections} options={SECTIONS.map((s) => ({ id: s, label: s }))} placeholder="All Sections" onToggle={(v) => setSections((l) => toggleIn(l, v))} onClear={() => setSections([])} />
                                <FilterDropdown label="Student status" value={studentStatuses} options={STUDENT_STATUSES} placeholder="All Student Statuses" onToggle={(v) => setStudentStatuses((l) => toggleIn(l, v))} onClear={() => setStudentStatuses([])} />
                                <div>
                                    <FieldLabel htmlFor="v-from" icon={Calendar}>
                                        Fee date from
                                    </FieldLabel>
                                    <input id="v-from" type="date" className={cx(inputCls, "font-mono")} value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                                </div>
                                <div>
                                    <FieldLabel htmlFor="v-to" icon={Calendar}>
                                        Fee date to
                                    </FieldLabel>
                                    <input id="v-to" type="date" className={cx(inputCls, "font-mono")} value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
                                </div>
                            </div>
                        </div>
                    )}
                </Panel>
            )}

            {student && (
                <Banner tone="info" icon={Info} title="Single-student view: vouchers are sorted most recent first.">
                    To delete a voucher for this student, delete the topmost (most recent) one first so the previous voucher can be reactivated.
                </Banner>
            )}

            <Panel className="overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
                    <p className="text-[13px] text-ink-2">
                        <span className="font-mono text-ink">{rows.length}</span> vouchers
                    </p>
                    <label className="flex items-center gap-2 text-[12px] text-ink-2">
                        Per page
                        <Select value={perPage} onChange={(v) => { setPerPage(Number(v)); setPage(1); }} className="w-20" aria-label="Vouchers per page">
                            {[10, 25, 50].map((n) => (
                                <option key={n}>{n}</option>
                            ))}
                        </Select>
                    </label>
                </div>
                {rows.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                        <p className="text-[15px] font-semibold text-ink">No vouchers found</p>
                        <p className="mt-1 text-[13px] text-ink-2">{activeFilterCount > 0 ? "Try adjusting your filters." : "No vouchers have been generated yet."}</p>
                        {activeFilterCount > 0 && (
                            <Button className="mt-4" onClick={clearAll}>
                                <X className="h-4 w-4" aria-hidden /> Clear filters
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1500px] text-[13px]">
                            <thead>
                                <tr className="bg-sunken text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
                                    <th className="h-9 w-10 border-b border-line px-3">
                                        <Checkbox label="Select all on this page" checked={shown.length > 0 && shown.every((v) => selected.includes(v.id))} onChange={(on) => setSelected(on ? [...new Set([...selected, ...shown.map((v) => v.id)])] : selected.filter((id) => !shown.some((v) => v.id === id)))} />
                                    </th>
                                    {COLUMNS.map((h) => (
                                        <th key={h} className={cx("whitespace-nowrap border-b border-line px-3", (h === "Original" || h === "Net") && "text-right")}>
                                            {h}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((v) => {
                                    const st = studentByCc(v.cc)!;
                                    const sel = selected.includes(v.id);
                                    const isNewest = newest.get(v.cc) === v.id;
                                    const settled = v.status === "PAID" || v.status === "PARTIALLY_PAID";
                                    return (
                                        <tr key={v.id} className={cx("border-b border-line", sel ? "bg-brand-tint shadow-[inset_2px_0_0_var(--color-brand)]" : "hover:bg-sunken")}>
                                            <td className="h-11 px-3">
                                                <Checkbox label={`Select VCH-${v.id}`} checked={sel} onChange={() => setSelected((l) => toggleIn(l, v.id))} />
                                            </td>
                                            <td className="whitespace-nowrap px-3 font-mono text-[12px] text-ink">
                                                VCH-{v.id}
                                                {v.held && (
                                                    <span className="ml-1.5 inline-flex items-center gap-0.5 font-sans text-[11px] text-warn" title="Held: parents cannot see it until it is released">
                                                        <Lock className="h-3 w-3" aria-hidden /> Held
                                                    </span>
                                                )}
                                            </td>
                                            <td className="whitespace-nowrap px-3">
                                                <button type="button" onClick={() => { setStudent(st); setPage(1); }} className="text-left hover:text-brand" title="Show only this student's vouchers">
                                                    <span className="block font-medium text-ink">{st.name}</span>
                                                    <span className="block font-mono text-[11px] text-ink-3">CC {st.cc} · GR {st.gr}</span>
                                                </button>
                                            </td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{campusById(v.campus_id)?.name}</td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{classById(v.class_id)?.description}</td>
                                            <td className="px-3 text-ink-2">{v.section}</td>
                                            <td className="whitespace-nowrap px-3 text-ink">{v.months.join(", ")}</td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{fmtDate(v.fee_date)}</td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{fmtDate(v.issue_date)}</td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{fmtDate(v.due_date)}</td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{fmtDate(v.validity)}</td>
                                            <td className="px-3 text-right font-mono tabular-nums text-ink-3">{fmtMoney(v.original)}</td>
                                            <td className="px-3 text-right font-mono tabular-nums text-ink">{fmtMoney(v.net)}</td>
                                            <td className="px-3">
                                                <VoucherStatusDot status={v.status} />
                                                {v.status === "PARTIALLY_PAID" && <span className="block font-mono text-[11px] text-ink-3">Rs {fmtMoney(balanceOf(v))} due</span>}
                                            </td>
                                            <td className="whitespace-nowrap px-3 text-ink-2">{BANKS.find((b) => b.id === v.bank_id)?.bank_name}</td>
                                            <td className="px-3">
                                                <div className="flex items-center gap-0.5">
                                                    {v.status === "PAID" && (
                                                        <button type="button" className={iconBtn} title="Download the PAID receipt" onClick={() => setDoc(v)}>
                                                            <Stamp className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                    {v.status === "PARTIALLY_PAID" && (
                                                        <button type="button" onClick={() => setSplitting(v)} title="View breakdown and create new unpaid voucher" className="inline-flex h-7 items-center gap-1 rounded-md border border-line-strong px-2 text-[12px] font-medium text-ink hover:bg-sunken">
                                                            <Split className="h-3.5 w-3.5" aria-hidden /> Split
                                                        </button>
                                                    )}
                                                    {v.status !== "PAID" && (
                                                        <button type="button" className={iconBtn} title="Open the voucher PDF" onClick={() => setDoc(v)}>
                                                            <Download className="h-3.5 w-3.5" />
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className={iconBtn}
                                                        disabled={!isNewest || settled || v.status === "VOID"}
                                                        title={!isNewest ? "Only the latest voucher can be reissued" : settled ? "Paid vouchers cannot be reissued" : "Reissue with new dates, bank or visibility"}
                                                        onClick={() => setRegen(v)}
                                                    >
                                                        <RefreshCw className="h-3.5 w-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={cx(iconBtn, "hover:bg-bad-tint hover:text-bad")}
                                                        disabled={!isNewest || settled}
                                                        title={!isNewest ? "Only the most recent voucher for this student can be deleted. Delete newer vouchers first." : settled ? "Paid and partially paid vouchers cannot be deleted" : "Delete voucher & reset heads"}
                                                        onClick={() => setDeleting(v)}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
                {rows.length > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                        <span className="text-ink-3">
                            {(Math.min(page, pages) - 1) * perPage + 1}–{Math.min(Math.min(page, pages) * perPage, rows.length)} of {rows.length}
                        </span>
                        <div className="flex gap-1">
                            <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                                Previous
                            </Button>
                            {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
                                <button key={p} type="button" onClick={() => setPage(p)} aria-current={p === page ? "page" : undefined} className={cx("h-7 min-w-7 rounded-md px-2 font-mono text-[12px]", p === Math.min(page, pages) ? "bg-brand text-white" : "text-ink-2 hover:bg-sunken")}>
                                    {p}
                                </button>
                            ))}
                            <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                                Next
                            </Button>
                        </div>
                    </div>
                )}
            </Panel>

            {selected.length > 0 && (
                <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-lg bg-brand-ink px-4 py-2.5 text-[13px] text-on-brand shadow-float">
                    <span>
                        <span className="font-medium text-white">Selection active</span> · {selected.length} voucher{selected.length === 1 ? "" : "s"}
                    </span>
                    <Button size="sm" disabled title="ZIP export builds PDFs on the server, which this demo does not have">
                        ZIP
                    </Button>
                    <Button size="sm" disabled title="Merged PDF export builds PDFs on the server, which this demo does not have">
                        Merge PDF
                    </Button>
                    <Button size="sm" onClick={() => setBulkDelete(true)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                    </Button>
                    <button type="button" className="ml-auto text-[12px] hover:text-white" onClick={() => setSelected([])}>
                        Clear selection
                    </button>
                </div>
            )}

            {splitting && <SplitModal voucher={splitting} onClose={() => setSplitting(null)} onSplit={doSplit} />}

            {deleting && (
                <Modal
                    title={`Delete VCH-${deleting.id}?`}
                    icon={Trash2}
                    onClose={() => setDeleting(null)}
                    footer={
                        <>
                            <Button onClick={() => setDeleting(null)}>Cancel</Button>
                            <Button
                                variant="danger"
                                onClick={() => {
                                    setVouchers((l) => l.filter((x) => x.id !== deleting.id));
                                    setSelected((l) => l.filter((id) => id !== deleting.id));
                                    toast(`VCH-${deleting.id} deleted. Its ${deleting.heads.length} fee heads are back to Not issued.`);
                                    setDeleting(null);
                                }}
                            >
                                Delete voucher
                            </Button>
                        </>
                    }
                >
                    <p className="text-[14px] text-ink-2">
                        {studentByCc(deleting.cc)?.name}&apos;s {deleting.months.join(", ")} voucher is removed and its {deleting.heads.length} fee heads go back to <span className="font-mono text-[13px]">NOT_ISSUED</span>, ready for the next voucher. The previous voucher becomes the newest.
                    </p>
                </Modal>
            )}

            {bulkDelete && (() => {
                const skip = vouchers.filter((v) => selected.includes(v.id) && (v.status === "PAID" || v.status === "PARTIALLY_PAID")).length;
                return (
                    <Modal
                        title="Delete vouchers?"
                        icon={Trash2}
                        onClose={() => setBulkDelete(false)}
                        footer={
                            <>
                                <Button onClick={() => setBulkDelete(false)}>Cancel</Button>
                                <Button
                                    variant="danger"
                                    disabled={selected.length === skip}
                                    title={selected.length === skip ? "Every selected voucher is paid or partially paid" : undefined}
                                    onClick={() => {
                                        const del = vouchers.filter((v) => selected.includes(v.id) && v.status !== "PAID" && v.status !== "PARTIALLY_PAID").map((v) => v.id);
                                        setVouchers((l) => l.filter((v) => !del.includes(v.id)));
                                        setSelected([]);
                                        setBulkDelete(false);
                                        toast(`${del.length} voucher${del.length === 1 ? "" : "s"} deleted${skip ? `, ${skip} skipped (paid)` : ""}.`);
                                    }}
                                >
                                    Delete {selected.length - skip} voucher{selected.length - skip === 1 ? "" : "s"}
                                </Button>
                            </>
                        }
                    >
                        <p className="text-[14px] text-ink-2">
                            You selected {selected.length} voucher{selected.length === 1 ? "" : "s"}. Paid and partially paid vouchers are skipped automatically{skip ? ` (${skip} here)` : ""}. Deleted vouchers have their fee heads reset to <span className="font-mono text-[13px]">NOT_ISSUED</span>.
                        </p>
                    </Modal>
                );
            })()}

            {regen && <RegenModal voucher={regen} onClose={() => setRegen(null)} onDone={(hold, notify) => {
                setVouchers((l) => l.map((x) => (x.id === regen.id ? { ...x, held: hold, revised: true } : x)));
                toast(`VCH-${regen.id} reissued${hold ? " and held" : ""}${!hold && notify ? "; parents notified" : ""}. The new PDF carries a REVISED stamp.`);
                setRegen(null);
            }} />}

            {doc && (
                <Modal title={`VCH-${doc.id}`} subtitle={`${studentByCc(doc.cc)?.name} · ${doc.months.join(", ")}`} icon={FileText} onClose={() => setDoc(null)} width={560}>
                    <VoucherDoc
                        id={doc.id}
                        student={studentByCc(doc.cc)!}
                        feeDate={doc.fee_date}
                        issueDate={doc.issue_date}
                        dueDate={doc.due_date}
                        validity={doc.validity}
                        bankId={doc.bank_id}
                        lines={doc.heads.map((h) => ({ label: `${h.fee} · ${h.month}`, amount: h.net }))}
                        lateFee={1000}
                        paid={doc.status === "PAID"}
                        revised={doc.revised}
                        held={doc.held}
                    />
                </Modal>
            )}
        </div>
    );
}

function SplitModal({ voucher, onClose, onSplit }: { voucher: Voucher; onClose: () => void; onSplit: (v: Voucher, bankId: number, hold: boolean) => void }) {
    const [bankId, setBankId] = useState(voucher.bank_id);
    const [hold, setHold] = useState(false);
    const st = studentByCc(voucher.cc)!;
    const paid = voucher.heads.filter((h) => h.deposited > 0);
    const unpaid = voucher.heads.filter((h) => h.net - h.deposited > 0);
    const paidTotal = paid.reduce((a, h) => a + h.deposited, 0);
    const unpaidTotal = unpaid.reduce((a, h) => a + h.net - h.deposited, 0);
    return (
        <Modal
            title={`Partially paid voucher — VCH-${voucher.id}`}
            subtitle={`${st.name} · CC-${st.cc}`}
            icon={Split}
            width={680}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={() => onSplit(voucher, bankId, hold)}>
                        Split and issue balance voucher
                    </Button>
                </>
            }
        >
            <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border border-ok-tint bg-ok-tint px-4 py-3">
                    <p className="text-[12px] text-ink-2">Already deposited</p>
                    <p className="font-mono text-[20px] font-semibold tabular-nums text-ok">{fmtMoney(paidTotal)}</p>
                    <p className="text-[12px] text-ink-3">
                        {paid.length} head{paid.length === 1 ? "" : "s"} → stays on VCH-{voucher.id}, marked paid
                    </p>
                </div>
                <div className="rounded-md border border-warn-tint bg-warn-tint px-4 py-3">
                    <p className="text-[12px] text-ink-2">Outstanding balance</p>
                    <p className="font-mono text-[20px] font-semibold tabular-nums text-warn">{fmtMoney(unpaidTotal)}</p>
                    <p className="text-[12px] text-ink-3">
                        {unpaid.length} head{unpaid.length === 1 ? "" : "s"} → new unpaid voucher
                    </p>
                </div>
            </div>
            <div className="mt-4 overflow-x-auto rounded-md border border-line">
                <table className="w-full min-w-[520px] text-[13px]">
                    <thead>
                        <tr className="bg-sunken text-left text-[11px] font-medium uppercase tracking-wide text-ink-3">
                            {["Fee head", "Net amount", "Deposited", "Balance", "Goes to"].map((h, i) => (
                                <th key={h} className={cx("h-8 px-3", i > 0 && i < 4 && "text-right")}>
                                    {h}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {voucher.heads.map((h) => {
                            const bal = h.net - h.deposited;
                            return (
                                <tr key={h.id} className="border-t border-line">
                                    <td className="px-3 py-2">
                                        <span className="text-ink">{h.fee}</span>
                                        <span className="ml-2 text-[11px] text-ink-3">
                                            {h.arrear ? "Arrear" : "Current"} · {h.month}
                                            {h.installment ? " · Installment" : ""}
                                        </span>
                                    </td>
                                    <td className="px-3 text-right font-mono tabular-nums">{fmtMoney(h.net)}</td>
                                    <td className="px-3 text-right font-mono tabular-nums text-ok">{fmtMoney(h.deposited)}</td>
                                    <td className="px-3 text-right font-mono tabular-nums text-warn">{fmtMoney(bal)}</td>
                                    <td className="px-3 text-[12px] text-ink-2">{bal > 0 && h.deposited > 0 ? "Both" : bal > 0 ? "New voucher" : "Paid voucher"}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                    <FieldLabel htmlFor="split-bank">Collection bank for the balance</FieldLabel>
                    <Select id="split-bank" value={bankId} onChange={(v) => setBankId(Number(v))}>
                        {BANKS.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.bank_name} — {b.account_number}
                            </option>
                        ))}
                    </Select>
                </div>
                <div>
                    <FieldLabel icon={Lock}>Balance voucher visibility</FieldLabel>
                    <Segmented label="Balance voucher visibility" value={hold ? "hold" : "release"} onChange={(v) => setHold(v === "hold")} options={[{ value: "release", label: "Release now" }, { value: "hold", label: "Hold" }]} />
                </div>
            </div>
        </Modal>
    );
}

function RegenModal({ voucher, onClose, onDone }: { voucher: Voucher; onClose: () => void; onDone: (hold: boolean, notify: boolean) => void }) {
    const [hold, setHold] = useState(voucher.held);
    const [notify, setNotify] = useState(true);
    return (
        <Modal
            title={`Reissue VCH-${voucher.id}`}
            subtitle="Rebuilds the PDF with today's settings"
            icon={RefreshCw}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={() => onDone(hold, notify)}>
                        <RefreshCw className="h-4 w-4" aria-hidden /> Refresh PDF
                    </Button>
                </>
            }
        >
            <div className="grid gap-4 sm:grid-cols-2">
                <div>
                    <FieldLabel icon={Lock}>Visibility</FieldLabel>
                    <Segmented label="Visibility" value={hold ? "hold" : "release"} onChange={(v) => setHold(v === "hold")} options={[{ value: "release", label: "Release now" }, { value: "hold", label: "Hold" }]} />
                </div>
                <div>
                    <FieldLabel icon={Bell}>Parent notification</FieldLabel>
                    <Segmented label="Parent notification" disabled={hold} value={notify ? "now" : "off"} onChange={(v) => setNotify(v === "now")} options={[{ value: "now", label: "Notify now" }, { value: "off", label: "Don't notify" }]} />
                </div>
            </div>
        </Modal>
    );
}
