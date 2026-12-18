"use client";

// Mirror of app/(dashboard)/vouchers/page.tsx: stat tiles, the filter toolbar
// (search, Status, Campus and Class pills, and the All filters panel), the
// 15-column voucher table, partial-payment split, regenerate and the
// newest-first delete rule.
import Link from "next/link";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Bell, Download, FileText, Info, Lock, Plus, RefreshCw, Split, Stamp, Trash2, X } from "lucide-react";
import { Button, cx } from "../../_components/ui";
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
import { erpLink } from "../nav";
import { VoucherDoc } from "../voucher-doc";
import {
    AllFiltersButton,
    Banner,
    CheckList,
    Checkbox,
    CheckGrid,
    MultiSelect,
    DateField,
    FieldLabel,
    FilterChips,
    FilterDropdown,
    FilterGroup,
    FilterLayout,
    FiltersPanel,
    Modal,
    PageHeader,
    Panel,
    Segmented,
    Select,
    StatCard,
    StudentSearch,
    ToggleTiles,
    VoucherStatusDot,
    toggleIn,
    useFiltersPanel,
    useToast,
    voucherStatusLabel,
    type FilterChip,
} from "../ui";

const STATUS_OPTS: Array<{ value: VoucherStatus; label: string }> = [
    { value: "UNPAID", label: "Unpaid" },
    { value: "PARTIALLY_PAID", label: "Partially paid" },
    { value: "OVERDUE", label: "Overdue" },
    { value: "PAID", label: "Paid" },
    { value: "EXPIRED", label: "Expired" },
    { value: "WAIVED", label: "Waived" },
    { value: "VOID", label: "Void" },
];
type FilterDim = "status" | "campus" | "class" | "section" | "studentStatus";
const STUDENT_STATUSES: Array<{ id: StudentStatus; label: string }> = [
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft admission" },
    { id: "LEFT", label: "Left" },
    { id: "GRADUATED", label: "Graduated" },
];
const COLUMNS = ["ID", "Student", "Campus", "Class (at issue)", "Section (at issue)", "For the month(s) of", "Fee date", "Issue date", "Due date", "Validity", "Original", "Net", "Status", "Bank", "Actions"];

const iconBtn = "rounded-lg p-1.5 text-ink-3 hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function VouchersPage() {
    const toast = useToast();
    const [vouchers, setVouchers] = useState<Voucher[]>(VOUCHERS);
    const [panelOpen, setPanelOpen] = useFiltersPanel("vouchers");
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

    // Where a voucher sits for the campus, class and section filters: the
    // student's current placement, or where it was issued.
    const placeOf = (v: Voucher) => {
        const st = studentByCc(v.cc)!;
        return classScope === "current"
            ? { campus: st.campus_id, cls: st.class_id, sec: st.section, status: st.status }
            : { campus: v.campus_id, cls: v.class_id, sec: v.section, status: st.status };
    };
    // Every filter but `skip`, so each option's count says what picking it would show.
    const passes = (v: Voucher, skip?: FilterDim) => {
        const p = placeOf(v);
        if (student && v.cc !== student.cc) return false;
        if (skip !== "status" && statuses.length && !statuses.includes(v.status)) return false;
        if (skip !== "campus" && campusIds.length && !campusIds.includes(p.campus)) return false;
        if (skip !== "class" && classIds.length && !classIds.includes(p.cls)) return false;
        if (skip !== "section" && sections.length && !sections.includes(p.sec)) return false;
        if (skip !== "studentStatus" && studentStatuses.length && !studentStatuses.includes(p.status)) return false;
        if (dateFrom && v.fee_date < dateFrom) return false;
        if (dateTo && v.fee_date > dateTo) return false;
        return true;
    };
    const countBy = (skip: FilterDim, hit: (v: Voucher) => boolean) => vouchers.filter((v) => passes(v, skip) && hit(v)).length;
    const rows = vouchers.filter((v) => passes(v));
    const pages = Math.max(1, Math.ceil(rows.length / perPage));
    const shown = rows.slice((Math.min(page, pages) - 1) * perPage, Math.min(page, pages) * perPage);

    const statusOpts = STATUS_OPTS.map((o) => ({ id: o.value, label: o.label, count: countBy("status", (v) => v.status === o.value) }));
    const campusOpts = CAMPUSES.slice(0, 2).map((c) => ({ id: c.id, label: c.name, count: countBy("campus", (v) => placeOf(v).campus === c.id) }));
    const classOpts = CLASSES.map((c) => ({ id: c.id, label: c.description, group: c.segment, count: countBy("class", (v) => placeOf(v).cls === c.id) }));
    const sectionOpts = SECTIONS.map((s) => ({ id: s, label: s }));
    const studentStatusOpts = STUDENT_STATUSES.map((s) => ({ ...s, count: countBy("studentStatus", (v) => placeOf(v).status === s.id) }));

    // Filter groups that are set: the All filters badge and "Clear n".
    const setCount = [statuses.length, campusIds.length, classIds.length, sections.length, studentStatuses.length, dateFrom || dateTo ? 1 : 0].filter(Boolean).length;
    const activeFilterCount = setCount + (student ? 1 : 0);

    const toggler =
        <A,>(set: Dispatch<SetStateAction<A[]>>) =>
        (id: A) => {
            set((l) => toggleIn(l, id));
            setPage(1);
        };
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

    const chips: FilterChip[] = [
        ...statuses.map((s) => ({ key: `status-${s}`, label: voucherStatusLabel(s), onRemove: () => toggler(setStatuses)(s) })),
        ...campusIds.map((id) => ({ key: `campus-${id}`, label: campusById(id)?.name ?? "", onRemove: () => toggler(setCampusIds)(id) })),
        ...classIds.map((id) => ({ key: `class-${id}`, label: classById(id)?.description ?? "", onRemove: () => toggler(setClassIds)(id) })),
        ...sections.map((s) => ({ key: `section-${s}`, label: `Section ${s}`, onRemove: () => toggler(setSections)(s) })),
        ...studentStatuses.map((s) => ({ key: `st-${s}`, label: STUDENT_STATUSES.find((x) => x.id === s)?.label ?? s, onRemove: () => toggler(setStudentStatuses)(s) })),
        ...(dateFrom ? [{ key: "from", label: `Fee date from ${fmtDate(dateFrom)}`, onRemove: () => setDateFrom("") }] : []),
        ...(dateTo ? [{ key: "to", label: `Fee date to ${fmtDate(dateTo)}`, onRemove: () => setDateTo("") }] : []),
    ];

    // The tiles count every voucher, whatever the filters say.
    const live = vouchers.filter((v) => v.status !== "VOID" && v.status !== "WAIVED");
    const billed = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.net, 0), 0);
    const collected = live.reduce((a, v) => a + v.heads.reduce((b, h) => b + h.deposited, 0), 0);
    const outstanding = live.reduce((a, v) => a + balanceOf(v), 0);
    const stillOpen = live.filter((v) => balanceOf(v) > 0).length;
    const onlyOverdue = statuses.length === 1 && statuses[0] === "OVERDUE";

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

    const panel = (
        <FiltersPanel id="v-filters" setCount={setCount} onClear={clearAll} onClose={() => setPanelOpen(false)}>
            <FilterGroup label="Status" empty="Any status" set={statuses.length > 0}>
                <CheckList options={statusOpts} value={statuses} onToggle={toggler(setStatuses)} />
            </FilterGroup>
            <FilterGroup label="Campus" empty="Any campus" set={campusIds.length > 0}>
                <ToggleTiles options={campusOpts} value={campusIds} onToggle={toggler(setCampusIds)} unit="vouchers" />
            </FilterGroup>
            <FilterGroup label="Class">
                <MultiSelect label="Class" placeholder="Any class" options={classOpts} value={classIds} onToggle={toggler(setClassIds)} onClear={() => { setClassIds([]); setPage(1); }} />
            </FilterGroup>
            <FilterGroup label="Section" empty="Any section" set={sections.length > 0}>
                <CheckGrid columns={3} options={sectionOpts} value={sections} onToggle={toggler(setSections)} />
            </FilterGroup>
            <FilterGroup label="Student status">
                <MultiSelect label="Student status" placeholder="Any status" options={studentStatusOpts} value={studentStatuses} onToggle={toggler(setStudentStatuses)} onClear={() => { setStudentStatuses([]); setPage(1); }} />
            </FilterGroup>
            <FilterGroup label="Fee date" empty="Any date" set={Boolean(dateFrom || dateTo)}>
                <div className="flex gap-2">
                    <DateField id="v-from" label="From" value={dateFrom} onChange={(d) => { setDateFrom(d); setPage(1); }} />
                    <DateField id="v-to" label="To" value={dateTo} onChange={(d) => { setDateTo(d); setPage(1); }} />
                </div>
            </FilterGroup>
            <FilterGroup label="Match campus, class and section by">
                <Segmented
                    label="Match campus, class and section by"
                    value={classScope}
                    onChange={(v) => { setClassScope(v); setPage(1); }}
                    options={[
                        { value: "current", label: "Current placement" },
                        { value: "as_issued", label: "As issued" },
                    ]}
                />
            </FilterGroup>
        </FiltersPanel>
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="Vouchers"
                subtitle="Every fee voucher across campuses and classes, with what has been paid against each. Split a part payment, reissue, or delete the newest one."
                actions={
                    <>
                        <Button onClick={() => toast("Vouchers refreshed.", "info")}>
                            <RefreshCw className="h-4 w-4" aria-hidden /> Refresh
                        </Button>
                        <Link href={erpLink("/fee-challan")} className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-highlight-ink px-4 text-[13px] font-semibold text-white transition-colors duration-100 hover:bg-[#9c4519]">
                            <Plus className="h-4 w-4" aria-hidden /> Issue a voucher
                        </Link>
                    </>
                }
                side={
                    <>
                        <StatCard tone="peach" label="Collected" value={`Rs ${fmtMoney(collected)}`} progress={billed ? collected / billed : 0} sub={`${billed ? Math.round((collected / billed) * 100) : 0}% of Rs ${fmtMoney(billed)} billed`} />
                        <StatCard tone="blue" label="Outstanding" value={`Rs ${fmtMoney(outstanding)}`} sub={`${stillOpen} voucher${stillOpen === 1 ? "" : "s"} still open`} />
                        <StatCard label="Overdue" value={vouchers.filter((v) => v.status === "OVERDUE").length} valueTone="bad" sub={onlyOverdue ? "Showing only these" : "Past the due date. Show them"} active={onlyOverdue} onClick={() => { setStatuses(onlyOverdue ? [] : ["OVERDUE"]); setPage(1); }} />
                        <StatCard label="Held for release" value={vouchers.filter((v) => v.held).length} sub="Parents can't see them yet" />
                    </>
                }
            />

            <FilterLayout open={panelOpen} onClose={() => setPanelOpen(false)} panel={panel}>
                <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="w-full sm:w-[300px]">
                            {student ? (
                                <div className="flex h-9 items-center justify-between gap-2 rounded-full bg-brand-ink pl-4 pr-1.5 text-[13px] text-white">
                                    <span className="truncate font-semibold">
                                        {student.name} <span className="font-normal tabular-nums text-on-brand-2">CC {student.cc}</span>
                                    </span>
                                    <button type="button" onClick={() => setStudent(null)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-ink-2 text-on-brand hover:text-white" aria-label="Clear student">
                                        <X className="h-3.5 w-3.5" />
                                    </button>
                                </div>
                            ) : (
                                <StudentSearch
                                    id="v-search"
                                    filled
                                    onPick={(s) => {
                                        setStudent(s);
                                        setPage(1);
                                    }}
                                />
                            )}
                        </div>
                        <FilterDropdown label="Status" value={statuses} options={statusOpts} placeholder="All statuses" onToggle={toggler(setStatuses)} onClear={() => { setStatuses([]); setPage(1); }} />
                        <FilterDropdown label="Campus" value={campusIds} options={campusOpts} placeholder="All campuses" onToggle={toggler(setCampusIds)} onClear={() => { setCampusIds([]); setPage(1); }} />
                        <FilterDropdown label="Class" value={classIds} options={classOpts} placeholder="All classes" onToggle={toggler(setClassIds)} onClear={() => { setClassIds([]); setPage(1); }} />
                        <AllFiltersButton open={panelOpen} count={setCount} onClick={() => setPanelOpen(!panelOpen)} controls="v-filters" />
                    </div>
                    <FilterChips chips={chips} onClearAll={clearAll} trailing={`${rows.length} of ${vouchers.length} vouchers`} />
                </div>

                {student && (
                    <Banner tone="info" icon={Info} title="Single-student view: vouchers are sorted most recent first.">
                        To delete a voucher for this student, delete the topmost (most recent) one first so the previous voucher can be reactivated.
                    </Banner>
                )}

                <Panel className="overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
                        <h2 className="text-[15px] font-semibold text-ink">
                            All vouchers <span className="ml-1 text-[13px] tabular-nums text-highlight-ink">{rows.length}</span>
                        </h2>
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
                            <p className="mt-1 text-[13px] text-ink-2">{activeFilterCount > 0 ? "Nothing matches these filters. Clear them to see every voucher." : "No vouchers have been generated yet."}</p>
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
                                    <tr className="bg-canvas text-left text-[12px] font-medium text-ink-3">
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
                                                <td className="whitespace-nowrap px-3 tabular-nums text-[12px] text-ink">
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
                                                        <span className="block tabular-nums text-[11px] text-ink-3">CC {st.cc} · GR {st.gr}</span>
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
                                                <td className="px-3 text-right tabular-nums text-ink-3">{fmtMoney(v.original)}</td>
                                                <td className="px-3 text-right tabular-nums text-ink">{fmtMoney(v.net)}</td>
                                                <td className="px-3">
                                                    <VoucherStatusDot status={v.status} />
                                                    {v.status === "PARTIALLY_PAID" && <span className="block tabular-nums text-[11px] text-ink-3">Rs {fmtMoney(balanceOf(v))} due</span>}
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
                                                            <button type="button" onClick={() => setSplitting(v)} title="View breakdown and create new unpaid voucher" className="inline-flex h-7 items-center gap-1 rounded-lg bg-canvas px-2.5 text-[12px] font-medium text-ink shadow-thumb hover:bg-sunken">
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
                            <div className="flex flex-wrap gap-1">
                                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                                    Previous
                                </Button>
                                {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
                                    <button key={p} type="button" onClick={() => setPage(p)} aria-current={p === page ? "page" : undefined} className={cx("h-8 min-w-8 rounded-full px-2 tabular-nums text-[13px] font-semibold", p === Math.min(page, pages) ? "bg-brand-ink text-white" : "text-ink-2 hover:bg-fill")}>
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
            </FilterLayout>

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
                        {studentByCc(deleting.cc)?.name}&apos;s {deleting.months.join(", ")} voucher is removed and its {deleting.heads.length} fee heads go back to <span className="tabular-nums text-[13px]">NOT_ISSUED</span>, ready for the next voucher. The previous voucher becomes the newest.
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
                            You selected {selected.length} voucher{selected.length === 1 ? "" : "s"}. Paid and partially paid vouchers are skipped automatically{skip ? ` (${skip} here)` : ""}. Deleted vouchers have their fee heads reset to <span className="tabular-nums text-[13px]">NOT_ISSUED</span>.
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
                <div className="rounded-lg border border-ok-tint bg-ok-tint px-4 py-3">
                    <p className="text-[12px] text-ink-2">Already deposited</p>
                    <p className="tabular-nums text-[20px] font-semibold tabular-nums text-ok">{fmtMoney(paidTotal)}</p>
                    <p className="text-[12px] text-ink-3">
                        {paid.length} head{paid.length === 1 ? "" : "s"} → stays on VCH-{voucher.id}, marked paid
                    </p>
                </div>
                <div className="rounded-lg border border-warn-tint bg-warn-tint px-4 py-3">
                    <p className="text-[12px] text-ink-2">Outstanding balance</p>
                    <p className="tabular-nums text-[20px] font-semibold tabular-nums text-warn">{fmtMoney(unpaidTotal)}</p>
                    <p className="text-[12px] text-ink-3">
                        {unpaid.length} head{unpaid.length === 1 ? "" : "s"} → new unpaid voucher
                    </p>
                </div>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-line">
                <table className="w-full min-w-[520px] text-[13px]">
                    <thead>
                        <tr className="bg-canvas text-left text-[12px] font-medium text-ink-3">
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
                                    <td className="px-3 text-right tabular-nums">{fmtMoney(h.net)}</td>
                                    <td className="px-3 text-right tabular-nums text-ok">{fmtMoney(h.deposited)}</td>
                                    <td className="px-3 text-right tabular-nums text-warn">{fmtMoney(bal)}</td>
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
