"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
    AlertCircle,
    Ban,
    ChevronDown,
    GraduationCap,
    Info,
    LayoutGrid,
    ListMinus,
    ListPlus,
    Loader2,
    Plus,
    RefreshCw,
    Search,
    Settings2,
    Trash2,
    Undo2,
    X,
} from "lucide-react";
import toast from "react-hot-toast";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { studentsService } from "@/lib/students.service";
import { ecFeesService } from "@/lib/ec-fees.service";
import {
    EC_LOCK_REASON_LABEL,
    EC_MONTHS,
    ecErrMsg,
    type EcCharge,
    type EcChargeCell,
    type EcChargeLockReason,
    type EcChargeStatus,
    type EcFeeFrequency,
    type EcFeeHeadOption,
    type EcStudentCharges,
    type EcStudentClassAmount,
} from "@/lib/ec-fees.types";
import { getAcademicYears, getCurrentAcademicYear } from "@/lib/fee-utils";
import { EC_TILES, useExtracurricularAccess } from "@/hooks/use-extracurricular-access";
import { useUrlSync } from "@/features/extracurricular/url-state";
import { EcBulkAssignDialog, EcBulkRemoveDialog } from "@/features/extracurricular/EcBulkChargeDialogs";

/**
 * TAFSD-605 / TAFSD-684: Extracurricular Fees → Student Charges. A copy of
 * Finance → Student Overrides (/studentwise-fees), so staff work one student's
 * EC schedule the same way they work the academic one: pick a student and a
 * year, edit the rows in a spreadsheet grid, then Save Schedule.
 *
 * An EC charge is one head in one month for one student, due on a fee date
 * (TAFSD-687); a head may be charged more than once in a month on different
 * fee dates, and vouchers are issued by fee date, as on the academic side.
 * Rows not yet on a voucher are edited here; once issued, paid or waived a row
 * is locked and changes through its voucher. What Student Overrides has and EC
 * billing does not (discounts, scholarships, bundles, installments) is left
 * out rather than faked.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

interface ChargeRow {
    __id: string;
    /** ec_student_charges.id; absent on a row added here and not yet saved. */
    dbId?: number;
    headId: number;
    headName: string;
    frequency: EcFeeFrequency;
    month: number;
    /** YYYY-MM-DD. */
    feeDate: string;
    /** Typed by hand: a head or month change no longer moves it to the default. */
    feeDateTouched?: boolean;
    amount: string;
    status: EcChargeStatus;
    lockedReason: EcChargeLockReason | null;
    voucherId: number | null;
    voucherNumber: string | null;
    amountPaid: number;
    waivedAmount: number;
    isNew?: boolean;
    isGroupStart?: boolean;
}

interface SearchHit {
    cc: number;
    full_name: string;
    gr_number: string;
    matched_on?: string;
}

const ACADEMIC_YEARS = getAcademicYears(4, 5);

const COL_ACTIONS = 0;
const COL_HEAD = 1;
const COL_FREQ = 2;
const COL_MONTH = 3;
const COL_FEE_DATE = 4;
const COL_AMOUNT = 5;
const TOTAL_COLS = 6;

/** Position in the school year, Aug first: the order EC months are shown in. */
const monthSeq = (m: number) => (m >= 8 ? m - 8 : m + 4);
const monthLong = (m: number) => EC_MONTHS.find((x) => x.num === m)?.long ?? String(m);
const rowKey = (r: { headId: number; month: number; feeDate: string }) => `${r.headId}|${r.month}|${r.feeDate}`;
const fmtFeeDate = (d: string) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "no date");
const newId = () => Math.random().toString(36).substring(2, 9);

/** Fee date first, as on Student Overrides; then school-year month, then head. */
function sortRows(rows: ChargeRow[]): ChargeRow[] {
    return [...rows]
        .sort(
            (a, b) =>
                (a.feeDate && b.feeDate ? a.feeDate.localeCompare(b.feeDate) : a.feeDate ? -1 : b.feeDate ? 1 : 0) ||
                monthSeq(a.month) - monthSeq(b.month) ||
                a.headName.localeCompare(b.headName),
        )
        .map((r, i, arr) => ({ ...r, isGroupStart: i === 0 || r.month !== arr[i - 1].month }));
}

/**
 * The fee date a new charge gets: the server's default for this student (head
 * collection day in the student's own term), else the head's collection day in
 * an Aug-Jul year, else the 1st. Mirrors ecDefaultFeeDate on the backend.
 */
function defaultFeeDate(head: EcFeeHeadOption | undefined, classAmount: EcStudentClassAmount | undefined, month: number, academicYear: string): string {
    const fromServer = classAmount?.default_fee_dates?.[String(month)];
    if (fromServer) return fromServer;
    const start = Number(academicYear.split("-")[0]);
    const year = month >= 8 ? start : start + 1;
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const day = Math.min(Math.max(Number(head?.collection_days?.[String(month)]) || 1, 1), lastDay);
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function rowFromCharge(c: EcCharge): ChargeRow {
    return {
        __id: `c${c.id}`,
        dbId: c.id,
        headId: c.fee_head_id,
        headName: c.fee_head_name,
        frequency: c.frequency,
        month: c.target_month,
        feeDate: c.fee_date,
        amount: String(c.amount),
        status: c.status,
        lockedReason: c.locked_reason,
        voucherId: c.current_voucher?.id ?? null,
        voucherNumber: c.current_voucher?.voucher_number ?? null,
        amountPaid: c.amount_paid,
        waivedAmount: c.waived_amount,
    };
}

const isRowLocked = (row?: ChargeRow) => !!row && (!!row.lockedReason || row.status !== "NOT_ISSUED");

/** What the grid holds, independent of order, to tell whether anything is unsaved. */
const signature = (rows: ChargeRow[]) =>
    rows
        .map((r) => `${r.dbId ?? "new"}:${rowKey(r)}=${r.amount.trim()}`)
        .sort()
        .join(",");

/**
 * The cells one save sends (TAFSD-687: saved charges by id): every unlocked
 * row that is new or changed, and a null for every saved charge whose row is
 * gone. A head may repeat in a month, but not on the same fee date.
 */
function buildCells(
    rows: ChargeRow[],
    saved: EcCharge[],
    classAmountByHead: Map<number, number | null>,
    headById: Map<number, EcFeeHeadOption>,
): { cells: EcChargeCell[]; error: string | null } {
    const seen = new Set<string>();
    for (const r of rows) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.feeDate)) {
            return { cells: [], error: `Give ${r.headName} (${monthLong(r.month)}) a fee date.` };
        }
        const key = rowKey(r);
        if (seen.has(key)) {
            return { cells: [], error: `${r.headName} for ${monthLong(r.month)} appears twice on ${fmtFeeDate(r.feeDate)}. Give one of them another fee date.` };
        }
        seen.add(key);
    }
    const savedById = new Map(saved.map((c) => [c.id, c]));
    const keptIds = new Set(rows.map((r) => r.dbId).filter((id): id is number => id != null));
    const cells: EcChargeCell[] = [];
    for (const r of rows) {
        if (isRowLocked(r)) continue;
        const value = r.amount.trim();
        if (!/^\d+$/.test(value) || Number(value) < 1) {
            return { cells: [], error: `Amount for ${r.headName} (${monthLong(r.month)}) must be whole rupees, 1 or more.` };
        }
        const amount = Number(value);
        const was = r.dbId != null ? savedById.get(r.dbId) : undefined;
        const moved = !was || was.fee_head_id !== r.headId || was.target_month !== r.month;
        if (moved) {
            const head = headById.get(r.headId);
            if (!head) return { cells: [], error: `${r.headName} is inactive and can't be charged.` };
            if (!head.months.includes(r.month)) return { cells: [], error: `${r.headName} isn't charged in ${monthLong(r.month)}.` };
        }
        if (was) {
            if (moved || was.amount !== amount || was.fee_date !== r.feeDate) {
                cells.push({ id: was.id, fee_head_id: r.headId, target_month: r.month, fee_date: r.feeDate, amount });
            }
        } else {
            const classAmount = classAmountByHead.get(r.headId);
            cells.push({ fee_head_id: r.headId, target_month: r.month, fee_date: r.feeDate, amount, source: classAmount === amount ? "SCHEDULE" : "CUSTOM" });
        }
    }
    for (const c of saved) {
        if (!keptIds.has(c.id) && !c.locked_reason) cells.push({ id: c.id, fee_head_id: c.fee_head_id, target_month: c.target_month, amount: null });
    }
    return { cells, error: null };
}

// ─── Component ───────────────────────────────────────────────────────────────

function EcStudentChargesEditor() {
    const params = useSearchParams();
    const access = useExtracurricularAccess(EC_TILES.studentCharges);
    const voucherAccess = useExtracurricularAccess(EC_TILES.vouchers);
    const canEdit = access.can("edit");
    const canWaive = voucherAccess.can("waive");
    const canBulkAssign = access.can("bulk_assign");
    const canBulkRemove = access.can("bulk_remove");

    const [studentCc, setStudentCc] = useState<number | null>(() => Number(params.get("ccNumber") ?? params.get("student")) || null);
    const [selectedYear, setSelectedYear] = useState<string>(() => {
        const fromUrl = params.get("academicYear") ?? (params.get("years") ?? "").split(",")[0];
        return /^\d{4}-\d{4}$/.test(fromUrl ?? "") ? fromUrl! : getCurrentAcademicYear();
    });
    useUrlSync({ ccNumber: studentCc ?? undefined, academicYear: selectedYear });

    // ─── Student search (server-side, /v1/students/search-simple) ──────────
    const [searchQuery, setSearchQuery] = useState("");
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
    const [showSearchDropdown, setShowSearchDropdown] = useState(false);
    const searchDropdownRef = useRef<HTMLDivElement>(null);
    /** The label put in the box for the loaded student; it is not a query. */
    const pickedLabelRef = useRef("");

    const [heads, setHeads] = useState<EcFeeHeadOption[]>([]);
    const [data, setData] = useState<EcStudentCharges | null>(null);
    const [classAmounts, setClassAmounts] = useState<EcStudentClassAmount[]>([]);
    const [rows, setRows] = useState<ChargeRow[]>([]);
    const [baseline, setBaseline] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [saveStatus, setSaveStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
    const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
    const [waiveBusyRow, setWaiveBusyRow] = useState<string | null>(null);
    const [bulk, setBulk] = useState<"assign" | "remove" | null>(null);
    const [showBulkMenu, setShowBulkMenu] = useState(false);
    const bulkMenuRef = useRef<HTMLDivElement>(null);
    const reqId = useRef(0);

    const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
    const tbodyRef = useRef<HTMLTableSectionElement>(null);
    const pendingFocusId = useRef<string | null>(null);

    const headById = useMemo(() => new Map(heads.map((h) => [h.id, h])), [heads]);
    const sortedHeads = useMemo(() => [...heads].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)), [heads]);
    const classAmountByHead = useMemo(() => new Map(classAmounts.map((a) => [a.fee_head_id, a.amount])), [classAmounts]);
    const classRowByHead = useMemo(() => new Map(classAmounts.map((a) => [a.fee_head_id, a])), [classAmounts]);
    const feeDateFor = (headId: number, month: number) => defaultFeeDate(headById.get(headId), classRowByHead.get(headId), month, selectedYear);
    const feeDateSortTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const savedCharges = useMemo(() => (data?.charges ?? []).filter((c) => c.academic_year === selectedYear), [data, selectedYear]);
    const dirty = signature(rows) !== baseline;
    const student = data?.student ?? null;
    const isEnrolled = !student || student.status === "ENROLLED";
    const templateRows = useMemo(() => classAmounts.filter((a) => a.amount != null && a.months.length > 0), [classAmounts]);

    useEffect(() => {
        ecFeesService.feeHeadOptions().then(setHeads).catch(() => setHeads([]));
    }, []);

    // Keep focus on the row being edited after a re-sort moves it.
    useEffect(() => {
        if (pendingFocusId.current) {
            const newIdx = rows.findIndex((r) => r.__id === pendingFocusId.current);
            if (newIdx !== -1 && activeCell?.row !== newIdx) {
                setActiveCell((prev) => (prev ? { ...prev, row: newIdx } : { row: newIdx, col: COL_AMOUNT }));
            }
            pendingFocusId.current = null;
        }
    }, [rows, activeCell]);

    useEffect(() => {
        const h = (e: MouseEvent) => {
            if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) setShowSearchDropdown(false);
            if (bulkMenuRef.current && !bulkMenuRef.current.contains(e.target as Node)) setShowBulkMenu(false);
        };
        document.addEventListener("mousedown", h);
        return () => document.removeEventListener("mousedown", h);
    }, []);

    // Debounced search. Empty text finds nothing; the loaded student's label is not searched.
    useEffect(() => {
        const q = searchQuery.trim();
        if (!q || searchQuery === pickedLabelRef.current) {
            setSearchResults([]);
            setShowSearchDropdown(false);
            setIsSearching(false);
            return;
        }
        setIsSearching(true);
        const timer = setTimeout(async () => {
            try {
                const results = await studentsService.searchSimple({ q });
                setSearchResults(results.map((r) => ({ cc: r.cc, full_name: r.full_name ?? "", gr_number: r.gr_number ?? "", matched_on: r.matched_on })));
                setShowSearchDropdown(true);
            } catch (err) {
                console.error("Search failed:", err);
            } finally {
                setIsSearching(false);
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const load = useCallback(async () => {
        if (!studentCc) {
            setData(null);
            setClassAmounts([]);
            setRows([]);
            setBaseline("");
            return;
        }
        const id = ++reqId.current;
        setIsLoading(true);
        setLoadError(null);
        setActiveCell(null);
        try {
            const [res, amounts] = await Promise.all([
                ecFeesService.studentCharges(studentCc, [selectedYear]),
                ecFeesService.studentClassAmounts(studentCc, selectedYear).catch(() => [] as EcStudentClassAmount[]),
            ]);
            if (id !== reqId.current) return;
            const next = sortRows(res.charges.filter((c) => c.academic_year === selectedYear).map(rowFromCharge));
            setData(res);
            setClassAmounts(amounts);
            setRows(next);
            setBaseline(signature(next));
            const label = `${res.student.full_name ?? "Student"} (${res.student.cc})`;
            pickedLabelRef.current = label;
            setSearchQuery(label);
        } catch (err) {
            if (id !== reqId.current) return;
            setData(null);
            setRows([]);
            setBaseline("");
            setLoadError(ecErrMsg(err, "Couldn't load the student's extracurricular charges."));
        } finally {
            if (id === reqId.current) setIsLoading(false);
        }
    }, [studentCc, selectedYear]);

    useEffect(() => {
        void load();
    }, [load]);

    const confirmDiscard = () => !dirty || window.confirm("You have unsaved changes. Discard them?");

    const handleSelectStudent = (s: SearchHit) => {
        if (!confirmDiscard()) return;
        setShowSearchDropdown(false);
        setSaveStatus(null);
        const label = `${s.full_name} (${s.cc})`;
        pickedLabelRef.current = label;
        setSearchQuery(label);
        if (s.cc === studentCc) void load();
        else setStudentCc(s.cc);
    };

    const handleClearSearch = () => {
        if (!confirmDiscard()) return;
        pickedLabelRef.current = "";
        setSearchQuery("");
        setSearchResults([]);
        setShowSearchDropdown(false);
        setSaveStatus(null);
        setStudentCc(null);
    };

    const handleYearChange = (year: string) => {
        if (year === selectedYear || !confirmDiscard()) return;
        setSaveStatus(null);
        setSelectedYear(year);
    };

    // ─── Keyboard navigation (same as Student Overrides) ───────────────────
    const navigate = useCallback(
        (dr: number, dc: number) => {
            setActiveCell((prev) => {
                const r = prev ? Math.max(0, Math.min(rows.length - 1, prev.row + dr)) : 0;
                const c = prev ? Math.max(0, Math.min(TOTAL_COLS - 1, prev.col + dc)) : COL_AMOUNT;
                return { row: r, col: c };
            });
        },
        [rows.length],
    );

    const handleTableKeyDown = useCallback(
        (e: ReactKeyboardEvent<HTMLElement>) => {
            if (!activeCell) return;
            const isInput = (e.target as HTMLElement).tagName === "INPUT";
            if (e.key === "ArrowUp") { e.preventDefault(); navigate(-1, 0); }
            if (e.key === "ArrowDown") { e.preventDefault(); navigate(1, 0); }
            if (e.key === "Tab") { e.preventDefault(); if (e.shiftKey) navigate(0, -1); else navigate(0, 1); }
            if (isInput) {
                if (e.key === "Enter") { e.preventDefault(); navigate(1, 0); }
            } else {
                if (e.key === "ArrowLeft") { e.preventDefault(); navigate(0, -1); }
                if (e.key === "ArrowRight") { e.preventDefault(); navigate(0, 1); }
                if (e.key === "Enter") { e.preventDefault(); navigate(0, 1); }
            }
        },
        [activeCell, navigate],
    );

    useEffect(() => {
        if (!activeCell || !tbodyRef.current) return;
        const el = tbodyRef.current.querySelector<HTMLElement>(`[data-row="${activeCell.row}"][data-col="${activeCell.col}"]`);
        if (!el) return;
        const target = el.tagName === "INPUT" || el.tagName === "SELECT" ? el : el.querySelector<HTMLElement>("input, select") ?? el;
        target.focus({ preventScroll: false });
        el.scrollIntoView({ block: "nearest" });
    }, [activeCell]);

    // ─── Row mutators ───────────────────────────────────────────────────────
    /** A head's months in school-year order, the ones without a row on their default fee date first. */
    const openSlots = (headId: number, current: ChargeRow[]) => {
        const taken = new Set(current.filter((r) => r.headId === headId).map(rowKey));
        const months = [...(headById.get(headId)?.months ?? [])].sort((a, b) => monthSeq(a) - monthSeq(b));
        return months.filter((m) => !taken.has(rowKey({ headId, month: m, feeDate: feeDateFor(headId, m) })));
    };

    const addRow = () => {
        if (!canEdit) {
            toast.error("You do not have permission to edit extracurricular charges.");
            return;
        }
        if (!isEnrolled) {
            toast.error("Only enrolled students can be given new extracurricular charges.");
            return;
        }
        if (sortedHeads.length === 0) {
            toast.error("There are no active extracurricular heads. Add one on EC Fee Types first.");
            return;
        }
        // The first head and month not already charged on its default date; failing
        // that, the first head's first month (a second charge that month: change its fee date).
        const head = sortedHeads.find((h) => openSlots(h.id, rows).length > 0) ?? sortedHeads[0];
        const month = openSlots(head.id, rows)[0] ?? [...head.months].sort((a, b) => monthSeq(a) - monthSeq(b))[0];
        const amount = classAmountByHead.get(head.id);
        const row: ChargeRow = {
            __id: newId(),
            headId: head.id,
            headName: head.name,
            frequency: head.frequency,
            month,
            feeDate: feeDateFor(head.id, month),
            amount: amount != null ? String(amount) : "",
            status: "NOT_ISSUED",
            lockedReason: null,
            voucherId: null,
            voucherNumber: null,
            amountPaid: 0,
            waivedAmount: 0,
            isNew: true,
        };
        pendingFocusId.current = row.__id;
        setRecentlyAddedId(row.__id);
        setRows((prev) => sortRows([...prev, row]));
    };

    const loadClassTemplate = () => {
        const next: ChargeRow[] = [];
        for (const a of templateRows) {
            for (const m of a.months) {
                const feeDate = feeDateFor(a.fee_head_id, m);
                if (rows.some((r) => rowKey(r) === rowKey({ headId: a.fee_head_id, month: m, feeDate }))) continue;
                next.push({
                    __id: newId(),
                    headId: a.fee_head_id,
                    headName: a.name,
                    frequency: a.frequency,
                    month: m,
                    feeDate,
                    amount: String(a.amount),
                    status: "NOT_ISSUED",
                    lockedReason: null,
                    voucherId: null,
                    voucherNumber: null,
                    amountPaid: 0,
                    waivedAmount: 0,
                    isNew: true,
                });
            }
        }
        setRows((prev) => sortRows([...prev, ...next]));
        toast.success("Template loaded - Click Save to persist.");
    };

    const deleteRow = (idx: number) => {
        if (!canEdit) {
            toast.error("You do not have permission to edit extracurricular charges.");
            return;
        }
        if (isRowLocked(rows[idx])) {
            toast.error("Cannot delete a row that is paid, waived, or on a voucher.");
            return;
        }
        setRows((prev) => sortRows(prev.filter((_, i) => i !== idx)));
    };

    const updateRow = (idx: number, field: "headId" | "month" | "feeDate" | "amount", val: string | number) => {
        if (!canEdit) {
            toast.error("You do not have permission to edit extracurricular charges.");
            return;
        }
        if (isRowLocked(rows[idx])) {
            toast.error("This charge is on a voucher; change it through its voucher.");
            return;
        }
        pendingFocusId.current = rows[idx].__id;
        setRows((prev) => {
            const next = prev.map((r, i) => {
                if (i !== idx) return r;
                if (field === "amount") return { ...r, amount: String(val).replace(/[^\d]/g, "") };
                if (field === "feeDate") return { ...r, feeDate: String(val), feeDateTouched: true };
                if (field === "month") {
                    const month = Number(val);
                    // Changing the month moves the fee date with it, unless the date was typed by hand.
                    return { ...r, month, feeDate: r.feeDateTouched ? r.feeDate : feeDateFor(r.headId, month) };
                }
                const head = headById.get(Number(val));
                if (!head) return r;
                const amount = classAmountByHead.get(head.id);
                const month = head.months.includes(r.month) ? r.month : [...head.months].sort((a, b) => monthSeq(a) - monthSeq(b))[0] ?? r.month;
                return {
                    ...r,
                    headId: head.id,
                    headName: head.name,
                    frequency: head.frequency,
                    month,
                    feeDate: r.feeDateTouched ? r.feeDate : feeDateFor(head.id, month),
                    amount: amount != null ? String(amount) : r.amount,
                };
            });
            if (field === "amount") return next;
            if (field === "feeDate") {
                // Don't re-sort while the date is being typed; the row would jump away.
                if (feeDateSortTimerRef.current) clearTimeout(feeDateSortTimerRef.current);
                feeDateSortTimerRef.current = setTimeout(() => {
                    setRows((p) => sortRows(p));
                    feeDateSortTimerRef.current = null;
                }, 1500);
                return next;
            }
            return sortRows(next);
        });
    };

    const flushFeeDateSort = () => {
        if (feeDateSortTimerRef.current) {
            clearTimeout(feeDateSortTimerRef.current);
            feeDateSortTimerRef.current = null;
            setRows((p) => sortRows(p));
        }
    };

    // ─── Waiver (on the covering EC voucher) ────────────────────────────────
    const handleWaiveRow = async (row: ChargeRow) => {
        if (!row.voucherId) {
            toast.error("Only a charge on a voucher can be waived. Issue it first.");
            return;
        }
        if (dirty) {
            toast.error("Save or discard your changes first.");
            return;
        }
        const reason = window.prompt(
            `This writes off everything still owed on voucher ${row.voucherNumber ?? ""} (cash already received is kept).\nReason (at least 3 characters):`,
        );
        if (reason === null) return;
        if (reason.trim().length < 3) {
            toast.error("Give a reason of at least 3 characters.");
            return;
        }
        setWaiveBusyRow(row.__id);
        try {
            await ecFeesService.waiveVoucher(row.voucherId, reason.trim());
            toast.success("Voucher waived — charges written off.");
            await load();
        } catch (err) {
            toast.error(ecErrMsg(err, "Failed to waive."));
        } finally {
            setWaiveBusyRow(null);
        }
    };

    const handleUnwaiveRow = async (row: ChargeRow) => {
        if (!row.voucherId) {
            toast.error("This waived charge isn't on a voucher, so it can't be reversed here.");
            return;
        }
        if (dirty) {
            toast.error("Save or discard your changes first.");
            return;
        }
        setWaiveBusyRow(row.__id);
        try {
            await ecFeesService.unwaiveVoucher(row.voucherId);
            toast.success("Waiver reversed.");
            await load();
        } catch (err) {
            toast.error(ecErrMsg(err, "Failed to reverse the waiver."));
        } finally {
            setWaiveBusyRow(null);
        }
    };

    // ─── Saving ─────────────────────────────────────────────────────────────
    const handleSave = async () => {
        if (!studentCc) {
            setSaveStatus({ type: "error", message: "Search for a student before saving." });
            return;
        }
        const { cells, error } = buildCells(rows, savedCharges, classAmountByHead, headById);
        if (error) {
            setSaveStatus({ type: "error", message: error });
            toast.error("Fix the highlighted problem before saving.");
            return;
        }
        if (cells.length === 0) {
            toast("Nothing to save.");
            return;
        }
        setSaveStatus(null);
        setIsSaving(true);
        try {
            const res = await ecFeesService.saveStudentCharges(studentCc, selectedYear, cells);
            setSaveStatus({
                type: "success",
                message: `Saved for student ${studentCc} (${selectedYear}): ${res.created} added, ${res.updated} changed, ${res.removed} removed.`,
            });
            toast.success("Charges saved successfully!");
            await load();
        } catch (err) {
            const msg = ecErrMsg(err, "Failed to save. Please verify all rows.");
            setSaveStatus({ type: "error", message: msg });
            toast.error(msg);
        } finally {
            setIsSaving(false);
        }
    };

    const grandTotal = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalReceived = rows.reduce((s, r) => s + r.amountPaid, 0);
    const totalWaived = rows.reduce((s, r) => s + r.waivedAmount, 0);
    const isCellActive = (r: number, c: number) => activeCell?.row === r && activeCell?.col === c;
    const hadSavedCharges = savedCharges.length > 0;

    return (
        <div className="space-y-6 pb-20">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-6">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">EC Student Overrides</h1>
                        <p className="text-zinc-500 dark:text-zinc-400 mt-0.5 text-sm italic font-medium">Customize individual extracurricular schedules.</p>
                    </div>

                    <div className="flex bg-zinc-100 dark:bg-zinc-800 px-4 py-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-inner translate-y-0.5">
                        <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                            <Settings2 className="h-4 w-4" /> Individual Schedule Mode
                        </span>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    {(canBulkAssign || canBulkRemove) && (
                        <div className="relative" ref={bulkMenuRef}>
                            <button
                                onClick={() => setShowBulkMenu((v) => !v)}
                                className="group flex items-center gap-2 px-4 py-2 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 text-sm font-bold rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-all active:scale-95 shadow-sm"
                            >
                                <LayoutGrid className="h-4 w-4 text-primary" />
                                Bulk Operations
                                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                            </button>
                            {showBulkMenu && (
                                <div className="absolute right-0 z-50 top-full mt-2 w-60 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden p-1 animate-in fade-in slide-in-from-top-2 duration-200">
                                    {canBulkAssign && (
                                        <button
                                            type="button"
                                            onClick={() => { setShowBulkMenu(false); setBulk("assign"); }}
                                            className="w-full flex items-center gap-3 px-4 h-11 text-sm rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                        >
                                            <ListPlus className="h-4 w-4 text-emerald-600" /> Add a head (bulk)
                                        </button>
                                    )}
                                    {canBulkRemove && (
                                        <button
                                            type="button"
                                            onClick={() => { setShowBulkMenu(false); setBulk("remove"); }}
                                            className="w-full flex items-center gap-3 px-4 h-11 text-sm rounded-lg text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                        >
                                            <ListMinus className="h-4 w-4 text-rose-600" /> Delete a head (bulk)
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Config Bar */}
            <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[32px] shadow-sm p-4 md:p-6 lg:px-8 lg:py-5">
                <div className="flex flex-wrap items-end gap-3 animate-in slide-in-from-right-4 duration-300">
                    {/* Academic Year Select */}
                    <div className="w-full sm:w-auto xl:w-32 shrink-0">
                        <label htmlFor="ec-year" className="text-[10px] font-bold text-zinc-400 uppercase tracking-[0.1em] block mb-1 ml-1">Year</label>
                        <div className="relative">
                            <select
                                id="ec-year"
                                value={selectedYear}
                                onChange={(e) => handleYearChange(e.target.value)}
                                className="w-full h-11 px-4 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-[13px] font-bold text-primary appearance-none outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all cursor-pointer shadow-sm"
                            >
                                {ACADEMIC_YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                            </select>
                            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400 pointer-events-none" />
                        </div>
                    </div>

                    {/* Campus / Class / Section come from the student, as on Student Overrides */}
                    <ReadOnlyBox label="Campus" width="xl:w-44" value={student?.campus_name} placeholder="Campus..." />
                    <ReadOnlyBox
                        label="Class"
                        width="xl:w-44"
                        value={student?.class_name}
                        placeholder="Class"
                        tone={student && !isEnrolled ? "indigo" : "zinc"}
                    />
                    <ReadOnlyBox label="Sec" width="xl:w-24" value={student?.section_name} placeholder="Sec..." />

                    <div className="w-full sm:w-auto xl:w-72 relative shrink-0" ref={searchDropdownRef}>
                        <label htmlFor="ec-student-search" className="text-[10px] font-bold text-zinc-400 uppercase tracking-[0.1em] block mb-1 ml-1">Search Student</label>
                        <div className="relative">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                            <input
                                id="ec-student-search"
                                type="text"
                                placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onFocus={() => searchResults.length > 0 && setShowSearchDropdown(true)}
                                className="w-full h-11 pl-11 pr-20 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 font-bold transition-all shadow-sm"
                            />
                            {searchQuery && (
                                <button
                                    onClick={handleClearSearch}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-600 transition-colors"
                                    title="Clear search"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                            {isSearching && (
                                <div className="absolute right-10 top-1/2 -translate-y-1/2 pointer-events-none">
                                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                </div>
                            )}
                        </div>

                        {showSearchDropdown && (
                            <div className="absolute z-50 top-full mt-2 w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                                <div className="max-h-80 overflow-y-auto p-2">
                                    {searchResults.length === 0 ? (
                                        <div className="px-4 py-6 text-center text-xs font-semibold text-zinc-400">No student matches “{searchQuery.trim()}”.</div>
                                    ) : (
                                        searchResults.map((s) => (
                                            <button
                                                key={s.cc}
                                                type="button"
                                                onClick={() => handleSelectStudent(s)}
                                                className="w-full flex items-center justify-between gap-3 px-4 min-h-14 py-2 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all border border-transparent hover:border-zinc-100 group"
                                            >
                                                <div className="flex min-w-0 flex-col items-start text-left">
                                                    <span className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100 group-hover:text-primary transition-colors">{s.full_name}</span>
                                                    <span className="text-[10px] font-medium text-zinc-400 uppercase tracking-widest">G.R. # {s.gr_number || "N/A"}</span>
                                                    <StudentMatchReason matchedOn={s.matched_on} className="max-w-full" />
                                                </div>
                                                <span className="text-[11px] font-black bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 px-3 py-1 rounded-full group-hover:bg-primary group-hover:text-white transition-all">{s.cc}</span>
                                            </button>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="flex gap-3">
                        {studentCc && (
                            <button
                                onClick={() => confirmDiscard() && void load()}
                                disabled={isLoading}
                                title="Refresh/Reload"
                                className="inline-flex items-center gap-2 h-11 px-4 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-sm font-medium text-zinc-700 dark:text-zinc-300 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-all shadow-sm disabled:opacity-50"
                            >
                                <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} /> Refresh
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                        {studentCc && canEdit && (
                            <button
                                onClick={handleSave}
                                disabled={isSaving || !dirty}
                                title={dirty ? undefined : "No unsaved changes"}
                                className="inline-flex items-center gap-2 h-11 px-6 bg-primary text-white text-xs font-bold rounded-xl hover:shadow-lg hover:shadow-primary/20 transition-all disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
                            >
                                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save Schedule"}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Banner Notifications & Disclaimers */}
            <div className="space-y-4">
                {saveStatus && (
                    <div className={`p-4 rounded-2xl border flex items-center gap-4 animate-in slide-in-from-top-4 duration-300 ${saveStatus.type === "success" ? "bg-emerald-50 border-emerald-100 text-emerald-800" : "bg-rose-50 border-rose-100 text-rose-800"}`}>
                        <div className={`h-7 w-7 rounded-full flex items-center justify-center font-bold text-xs ${saveStatus.type === "success" ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"}`}>
                            {saveStatus.type === "success" ? "✓" : "!"}
                        </div>
                        <span className="text-sm font-semibold">{saveStatus.message}</span>
                        <button onClick={() => setSaveStatus(null)} className="ml-auto p-1.5 hover:bg-black/5 rounded-lg transition-colors"><X className="h-4 w-4 opacity-40" /></button>
                    </div>
                )}

                {studentCc && !saveStatus && rows.length > 0 && (
                    <div className="p-4 rounded-[20px] border border-amber-100 bg-amber-50/30 flex items-center gap-4 animate-in slide-in-from-top-2 duration-500 shadow-sm border-dashed">
                        <div className="h-8 w-8 rounded-full bg-amber-100 flex items-center justify-center text-amber-600">
                            <Info className="h-4 w-4" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest leading-none mb-1">Editing Mode Active</span>
                            <span className="text-[13px] font-bold text-amber-900/70 tracking-tight">
                                Reminder: Any changes to amounts, additions, or deletions must be <span className="text-primary underline underline-offset-4 decoration-primary/30">persisted by clicking &quot;Save Schedule&quot;</span>.
                            </span>
                            {rows.some((r) => isRowLocked(r)) && (
                                <div className="mt-2.5 pt-2.5 border-t border-amber-200/50 flex items-center gap-2">
                                    <div className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                    <span className="text-[11px] font-bold text-amber-800/60 uppercase tracking-wider">Some rows are locked because they are on a voucher, paid or waived</span>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {student && !isEnrolled && (
                    <div className="p-4 rounded-[20px] border border-indigo-200 bg-indigo-50/60 dark:bg-indigo-950/20 dark:border-indigo-800 flex items-center gap-4 animate-in slide-in-from-top-2 duration-500 shadow-sm">
                        <div className="h-10 w-10 rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                            <GraduationCap className="h-5 w-5" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[10px] font-black text-indigo-600 dark:text-indigo-400 uppercase tracking-widest leading-none mb-1">Not Enrolled</span>
                            <span className="text-[13px] font-bold text-indigo-900/80 dark:text-indigo-200/70 tracking-tight">
                                This student is {student.status.toLowerCase().replace(/_/g, " ")}. Existing charges are shown and can be changed or removed; new charges can only be added for enrolled students.
                            </span>
                        </div>
                    </div>
                )}
            </div>

            {/* Error States */}
            {loadError && (
                <div className="flex items-center gap-3 bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm">
                    <AlertCircle className="h-5 w-5 text-red-400 shrink-0" /><span>{loadError}</span>
                    <button onClick={() => setLoadError(null)} className="ml-auto p-1 hover:bg-black/5 rounded-lg"><X className="h-4 w-4 opacity-40" /></button>
                </div>
            )}

            {/* Main Table Actions */}
            {rows.length > 0 && canEdit && (
                <div className="flex items-center justify-between mt-2 mb-4 px-1">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={addRow}
                            className="inline-flex items-center gap-2 px-6 h-10 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-black uppercase tracking-widest text-zinc-600 hover:bg-zinc-50 transition-all active:scale-95 shadow-sm"
                        >
                            <Plus className="h-3.5 w-3.5 text-primary" />
                            Add Row
                        </button>
                    </div>
                </div>
            )}

            {/* Main Table */}
            {isLoading ? (
                <div className="flex flex-col items-center justify-center py-40 gap-4">
                    <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
                    <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Crunching Data...</p>
                </div>
            ) : rows.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-32 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-[28px] gap-4 animate-in fade-in zoom-in-95 duration-500">
                    <div className="p-6 bg-white dark:bg-zinc-800 rounded-3xl border border-zinc-100 dark:border-zinc-800 shadow-xl shadow-zinc-200/20">
                        {studentCc && hadSavedCharges ? (
                            <Trash2 className="h-8 w-8 text-rose-500/50" />
                        ) : studentCc && templateRows.length > 0 ? (
                            <GraduationCap className="h-8 w-8 text-blue-500/50" />
                        ) : (
                            <GraduationCap className="h-8 w-8 text-zinc-300" />
                        )}
                    </div>

                    <div className="text-center space-y-2 max-w-md px-6">
                        <p className="font-black text-zinc-900 dark:text-zinc-100 tracking-tight text-lg">
                            {!studentCc
                                ? "Workspace Empty"
                                : hadSavedCharges
                                    ? "Individual Schedule Cleared"
                                    : templateRows.length > 0
                                        ? "Template Available"
                                        : "No Extracurricular Charges"}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium leading-relaxed">
                            {!studentCc
                                ? "Search for a student by name, C.C. # or G.R. # to view or customize their extracurricular charges."
                                : hadSavedCharges
                                    ? `You have removed every charge for ${selectedYear}. Saving now removes them from this student.`
                                    : templateRows.length > 0
                                        ? `No charges saved for ${selectedYear}. Use the ${student?.class_name ?? "class"} extracurricular amounts or start with manual entry.`
                                        : `No charges saved for ${selectedYear}, and no extracurricular class amounts are set for ${student?.class_name ?? "this student's class"}.`}
                        </p>
                    </div>

                    {studentCc && canEdit && (
                        <div className="flex gap-3 mt-4">
                            {hadSavedCharges ? (
                                <button
                                    onClick={() => void load()}
                                    className="px-6 py-2.5 bg-zinc-900 text-white rounded-xl text-xs font-black uppercase tracking-widest hover:bg-zinc-800 transition-all shadow-lg active:scale-95 flex items-center gap-2"
                                >
                                    <RefreshCw className="h-3.5 w-3.5" />
                                    Restore Saved Charges
                                </button>
                            ) : (
                                templateRows.length > 0 && isEnrolled && (
                                    <button
                                        onClick={loadClassTemplate}
                                        className="px-8 py-3 bg-primary text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-primary/90 transition-all shadow-xl shadow-primary/20 active:scale-95 flex items-center gap-2"
                                    >
                                        <GraduationCap className="h-4 w-4" /> Load Class Template
                                    </button>
                                )
                            )}
                            {isEnrolled && (
                                <button
                                    onClick={addRow}
                                    className="px-8 py-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs font-black uppercase tracking-widest text-zinc-600 hover:bg-zinc-50 transition-all active:scale-95 flex items-center gap-2"
                                >
                                    <Plus className="h-4 w-4 text-primary" /> Add New Row
                                </button>
                            )}
                        </div>
                    )}
                </div>
            ) : (
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-[24px] shadow-sm overflow-hidden flex flex-col">
                    <div className="overflow-auto max-h-[60vh] custom-scrollbar" onKeyDown={handleTableKeyDown}>
                        <table className="w-full border-collapse table-fixed select-none">
                            <thead className="sticky top-0 z-40 bg-zinc-50 dark:bg-zinc-900/95 backdrop-blur-md">
                                <tr>
                                    <th className="w-20 border-b border-r border-zinc-200 dark:border-zinc-800 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest whitespace-nowrap">Actions</th>
                                    <th className="w-10 border-b border-r border-zinc-200 dark:border-zinc-800 px-1 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">#</th>
                                    <th className="min-w-[180px] border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Fee Description</th>
                                    <th className="w-24 md:w-36 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-center text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Frequency</th>
                                    <th className="w-24 md:w-32 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Month</th>
                                    <th className="w-36 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-primary/70 uppercase tracking-widest">Fee Date</th>
                                    <th className="w-44 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Voucher</th>
                                    <th className="w-36 border-b border-r border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-left text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Status</th>
                                    <th className="min-w-[120px] border-b border-zinc-200 dark:border-zinc-800 px-5 py-3.5 text-right text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Amount (Rs.)</th>
                                </tr>
                            </thead>
                            <tbody ref={tbodyRef} onMouseDown={() => recentlyAddedId && setRecentlyAddedId(null)}>
                                {rows.map((row, rIdx) => {
                                    const aCell = (c: number) => isCellActive(rIdx, c);
                                    const isLocked = isRowLocked(row);
                                    const isReadOnly = isLocked || !canEdit;
                                    const head = headById.get(row.headId);
                                    // An inactive head is not in the options; keep it selectable as itself.
                                    const headChoices = head ? sortedHeads : [{ id: row.headId, name: `${row.headName} (inactive)` }, ...sortedHeads];
                                    const monthChoices = [...new Set([row.month, ...(head?.months ?? [])])].sort((a, b) => monthSeq(a) - monthSeq(b));
                                    const isCurrentRowActive = activeCell?.row === rIdx;
                                    const groupSeparator = row.isGroupStart && rIdx > 0 ? "border-t-2 border-zinc-100 dark:border-zinc-800" : "";
                                    const lockedBg = row.status === "PAID" ? "bg-emerald-50/10 dark:bg-emerald-950/20" : "bg-amber-50/20 dark:bg-amber-950/20";
                                    const isRecentlyAdded = row.__id === recentlyAddedId;
                                    const rowBg = isRecentlyAdded
                                        ? "bg-amber-100/50 dark:bg-amber-900/30 animate-in fade-in zoom-in-95 duration-300 shadow-inner"
                                        : isLocked
                                            ? lockedBg
                                            : isCurrentRowActive
                                                ? "bg-primary/[0.04]"
                                                : "bg-white dark:bg-zinc-950 hover:bg-zinc-50 dark:hover:bg-zinc-900";
                                    const activeRing = "ring-2 ring-inset ring-primary/30 z-10 bg-white dark:bg-zinc-950 shadow-inner";

                                    return (
                                        <tr key={row.__id} className={`${groupSeparator} ${rowBg} transition-all relative ${isRecentlyAdded ? "ring-2 ring-inset ring-amber-400/50" : ""}`}>
                                            <td
                                                data-row={rIdx}
                                                data-col={COL_ACTIONS}
                                                tabIndex={0}
                                                onFocus={() => setActiveCell({ row: rIdx, col: COL_ACTIONS })}
                                                className={`border-r border-b border-zinc-100 dark:border-zinc-800 text-center ${aCell(COL_ACTIONS) ? activeRing : ""}`}
                                            >
                                                <div className="flex items-center justify-center gap-1">
                                                    <button
                                                        onClick={() => deleteRow(rIdx)}
                                                        disabled={isReadOnly}
                                                        aria-label={`Delete ${row.headName} ${monthLong(row.month)}`}
                                                        className={`p-1.5 rounded-lg transition-all active:scale-90 ${isReadOnly ? "opacity-20 cursor-not-allowed" : "hover:bg-rose-50 text-zinc-300 hover:text-rose-600"}`}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                    {!canWaive || !row.voucherId ? null : row.status === "WAIVED" ? (
                                                        <button
                                                            onClick={() => handleUnwaiveRow(row)}
                                                            disabled={waiveBusyRow === row.__id}
                                                            title="Reverse waiver"
                                                            className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-teal-50 text-teal-500 hover:text-teal-700 disabled:opacity-30"
                                                        >
                                                            {waiveBusyRow === row.__id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Undo2 className="h-3.5 w-3.5" />}
                                                        </button>
                                                    ) : row.status !== "PAID" ? (
                                                        <button
                                                            onClick={() => handleWaiveRow(row)}
                                                            disabled={waiveBusyRow === row.__id}
                                                            title="Waive this voucher (write off what's still owed)"
                                                            className="p-1.5 rounded-lg transition-all active:scale-90 hover:bg-amber-50 text-zinc-300 hover:text-amber-600 disabled:opacity-30"
                                                        >
                                                            {waiveBusyRow === row.__id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                                                        </button>
                                                    ) : null}
                                                </div>
                                            </td>

                                            <td className="border-r border-b border-zinc-100 dark:border-zinc-800 text-center font-mono text-[10px] text-zinc-400">{rIdx + 1}</td>

                                            {/* Head Select */}
                                            <td data-row={rIdx} data-col={COL_HEAD} className={`p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative ${aCell(COL_HEAD) ? activeRing : ""}`}>
                                                <div className="relative">
                                                    <select
                                                        aria-label={`Head, row ${rIdx + 1}`}
                                                        value={row.headId}
                                                        disabled={isReadOnly}
                                                        onChange={(e) => updateRow(rIdx, "headId", Number(e.target.value))}
                                                        onFocus={() => setActiveCell({ row: rIdx, col: COL_HEAD })}
                                                        className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-800 dark:text-zinc-200 text-[13px] ${isReadOnly ? "cursor-not-allowed opacity-70" : "cursor-pointer"}`}
                                                    >
                                                        {headChoices.map((h) => (
                                                            <option key={h.id} value={h.id}>{h.name}</option>
                                                        ))}
                                                    </select>
                                                    {!isReadOnly && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3 w-3 text-zinc-300 pointer-events-none" />}
                                                </div>
                                            </td>

                                            {/* Frequency (Read-only) */}
                                            <td
                                                data-row={rIdx}
                                                data-col={COL_FREQ}
                                                tabIndex={0}
                                                onFocus={() => setActiveCell({ row: rIdx, col: COL_FREQ })}
                                                className={`p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative ${aCell(COL_FREQ) ? activeRing : ""}`}
                                            >
                                                <div className="relative h-10 w-full px-5 flex items-center justify-center">
                                                    <span className={`z-10 font-bold text-[10px] uppercase tracking-wider ${row.frequency === "MONTHLY" ? "text-blue-600" : "text-amber-600"}`}>
                                                        {row.frequency === "ONE_TIME" ? "ONE TIME" : "MONTHLY"}
                                                    </span>
                                                    <div className={`absolute inset-x-4 inset-y-2 rounded-md ${row.frequency === "MONTHLY" ? "bg-blue-50 dark:bg-blue-950/30" : "bg-amber-50 dark:bg-amber-950/30"}`} />
                                                </div>
                                            </td>

                                            {/* Month (Editable, limited to the head's months) */}
                                            <td data-row={rIdx} data-col={COL_MONTH} className={`p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative ${aCell(COL_MONTH) ? activeRing : ""}`}>
                                                <select
                                                    aria-label={`Month, row ${rIdx + 1}`}
                                                    value={row.month}
                                                    disabled={isReadOnly}
                                                    onChange={(e) => updateRow(rIdx, "month", Number(e.target.value))}
                                                    onFocus={() => setActiveCell({ row: rIdx, col: COL_MONTH })}
                                                    className={`w-full h-10 px-5 appearance-none outline-none bg-transparent font-semibold text-zinc-500 text-[13px] ${isReadOnly ? "cursor-not-allowed" : "cursor-pointer"}`}
                                                >
                                                    {monthChoices.map((m) => <option key={m} value={m}>{monthLong(m)}</option>)}
                                                </select>
                                                {!isReadOnly && <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-300 pointer-events-none" />}
                                            </td>

                                            {/* Fee Date: the date the charge falls due; voucher issue selects by it */}
                                            <td data-row={rIdx} data-col={COL_FEE_DATE} className={`p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative ${aCell(COL_FEE_DATE) ? activeRing : ""}`}>
                                                <input
                                                    aria-label={`Fee date, ${row.headName} ${monthLong(row.month)}`}
                                                    type="date"
                                                    value={row.feeDate}
                                                    disabled={isReadOnly}
                                                    onChange={(e) => updateRow(rIdx, "feeDate", e.target.value)}
                                                    onBlur={flushFeeDateSort}
                                                    onFocus={() => setActiveCell({ row: rIdx, col: COL_FEE_DATE })}
                                                    className={`w-full h-10 px-3 outline-none bg-transparent text-[12px] font-mono transition-colors ${row.feeDate ? "text-primary font-semibold" : "text-zinc-300"} ${isReadOnly ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
                                                />
                                            </td>

                                            {/* Voucher */}
                                            <td className="p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative bg-zinc-50/10">
                                                <div className="flex flex-col gap-1 px-4 py-2">
                                                    {row.voucherNumber || row.lockedReason ? (
                                                        <div className="flex flex-col p-1.5 bg-primary/5 border border-primary/10 rounded-lg">
                                                            {row.voucherNumber && (
                                                                <span className="text-[9px] font-black text-primary uppercase tracking-tighter truncate">{row.voucherNumber}</span>
                                                            )}
                                                            {row.lockedReason && (
                                                                <span className="text-[8px] font-bold text-zinc-400 uppercase tracking-tighter">Locked: {EC_LOCK_REASON_LABEL[row.lockedReason]}</span>
                                                            )}
                                                            {row.amountPaid > 0 && (
                                                                <span className="text-[9px] font-bold text-emerald-600 font-mono">Received: Rs. {row.amountPaid.toLocaleString()}</span>
                                                            )}
                                                            {row.waivedAmount > 0 && (
                                                                <span className="text-[9px] font-bold text-teal-600 font-mono">Waived: Rs. {row.waivedAmount.toLocaleString()}</span>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <span className="text-[9px] font-bold text-zinc-300 italic">{row.isNew ? "— Unsaved" : "— Not on a voucher"}</span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Status Column */}
                                            <td className="p-0 border-r border-b border-zinc-100 dark:border-zinc-800 relative">
                                                <div className="flex flex-wrap items-center gap-1 px-4 py-2">
                                                    <StatusChip status={row.status} />
                                                </div>
                                            </td>

                                            <td data-row={rIdx} data-col={COL_AMOUNT} className={`p-0 border-b border-zinc-100 dark:border-zinc-800 ${aCell(COL_AMOUNT) ? activeRing : ""}`}>
                                                <div className="relative h-10 flex items-center">
                                                    <span className="pl-5 text-[10px] font-bold text-zinc-300">Rs.</span>
                                                    <input
                                                        aria-label={`Amount in rupees, ${row.headName} ${monthLong(row.month)}`}
                                                        inputMode="numeric"
                                                        value={row.amount}
                                                        disabled={isReadOnly}
                                                        placeholder="0"
                                                        onChange={(e) => updateRow(rIdx, "amount", e.target.value)}
                                                        onFocus={() => setActiveCell({ row: rIdx, col: COL_AMOUNT })}
                                                        className={`w-full h-full px-5 text-right font-mono font-medium text-[13px] outline-none bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-200 ${isReadOnly ? "cursor-not-allowed opacity-70" : ""}`}
                                                    />
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>

                    {/* Stats Summary */}
                    <div className="bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 px-6 py-5 flex items-center justify-between">
                        <div className="flex gap-8">
                            <div>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Records</p>
                                <p className="text-lg font-bold text-zinc-700 dark:text-zinc-300">{rows.length} <span className="text-xs font-medium text-zinc-400 ml-1">items</span></p>
                            </div>
                            <div className="w-px h-8 bg-zinc-200 dark:bg-zinc-800 mt-2" />
                            <div>
                                <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Student</p>
                                <p className="text-lg font-bold text-zinc-700 dark:text-zinc-300 truncate max-w-[200px]">{studentCc ?? "—"}</p>
                            </div>
                            {totalReceived > 0 && (
                                <>
                                    <div className="w-px h-8 bg-zinc-200 dark:bg-zinc-800 mt-2" />
                                    <div>
                                        <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest mb-1">Received</p>
                                        <p className="text-lg font-bold text-emerald-600">PKR {Math.round(totalReceived).toLocaleString()}</p>
                                    </div>
                                </>
                            )}
                            {totalWaived > 0 && (
                                <>
                                    <div className="w-px h-8 bg-zinc-200 dark:bg-zinc-800 mt-2" />
                                    <div>
                                        <p className="text-[10px] font-bold text-teal-500 uppercase tracking-widest mb-1">Waived</p>
                                        <p className="text-lg font-bold text-teal-600">PKR {Math.round(totalWaived).toLocaleString()}</p>
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="text-right">
                            <p className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-1">Total Annual Charges</p>
                            <div className="flex items-baseline gap-2 justify-end">
                                <span className="text-zinc-300 font-mono text-sm">PKR</span>
                                <span className="text-2xl font-black text-zinc-900 dark:text-zinc-100 tracking-tight tabular-nums">{Math.round(grandTotal).toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Floating Editor Indicator */}
            {rows.length > 0 && (
                <div className="fixed bottom-6 left-6 flex items-center gap-4 px-5 py-2.5 bg-zinc-900 text-white rounded-full shadow-2xl z-50">
                    <div className="flex items-center gap-2 pr-4 border-r border-white/20">
                        <div className={`h-1.5 w-1.5 rounded-full animate-pulse ${dirty ? "bg-amber-400" : "bg-emerald-400"}`} />
                        <span className="text-[9px] font-bold uppercase tracking-widest">{dirty ? "Unsaved Changes" : "Editor Active"}</span>
                    </div>
                    <div className="flex items-center gap-4 text-[9px] font-medium text-white/50 uppercase tracking-widest">
                        <span>Arrows/Tab: Move</span>
                        <span>•</span>
                        <span>Enter: Commit</span>
                        <span>•</span>
                        <span className="text-emerald-400 font-black">Save: Persist Changes</span>
                    </div>
                </div>
            )}

            {bulk === "assign" && (
                <EcBulkAssignDialog
                    heads={heads}
                    years={ACADEMIC_YEARS}
                    defaultYear={selectedYear}
                    onClose={() => setBulk(null)}
                    onDone={() => {
                        setBulk(null);
                        if (!dirty) void load();
                    }}
                />
            )}
            {bulk === "remove" && (
                <EcBulkRemoveDialog
                    heads={heads}
                    years={ACADEMIC_YEARS}
                    defaultYear={selectedYear}
                    onClose={() => setBulk(null)}
                    onDone={() => {
                        setBulk(null);
                        if (!dirty) void load();
                    }}
                />
            )}
        </div>
    );
}

function ReadOnlyBox({
    label,
    width,
    value,
    placeholder,
    tone = "zinc",
}: {
    label: string;
    width: string;
    value: string | null | undefined;
    placeholder: string;
    tone?: "zinc" | "indigo";
}) {
    return (
        <div className={`w-full sm:w-auto ${width} shrink-0`}>
            <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-[0.1em] block mb-1 ml-1">{label}</span>
            <div
                aria-label={`${label}: ${value ?? "none"}`}
                className={`w-full h-11 flex items-center justify-between px-4 border rounded-xl text-[13px] cursor-not-allowed opacity-70 ${
                    tone === "indigo"
                        ? "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800"
                        : "bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800"
                }`}
            >
                <span className={value ? "text-zinc-800 dark:text-zinc-200 font-semibold truncate mr-2" : "text-zinc-400"}>{value ?? placeholder}</span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
            </div>
        </div>
    );
}

const STATUS_CHIP: Record<EcChargeStatus, { label: string; dot: string; box: string; text: string }> = {
    PAID: { label: "Paid", dot: "bg-emerald-500", box: "bg-emerald-500/10 border-emerald-500/20", text: "text-emerald-600" },
    PARTIALLY_PAID: { label: "Partial", dot: "bg-cyan-500", box: "bg-cyan-500/10 border-cyan-500/20", text: "text-cyan-600" },
    ISSUED: { label: "Locked", dot: "bg-amber-500", box: "bg-amber-500/10 border-amber-500/20", text: "text-amber-600" },
    NOT_ISSUED: { label: "Pending", dot: "bg-zinc-300", box: "bg-zinc-100 border-zinc-200 dark:bg-zinc-800 dark:border-zinc-700", text: "text-zinc-400" },
    WAIVED: { label: "Waived", dot: "bg-teal-500", box: "bg-teal-500/10 border-teal-500/20", text: "text-teal-600" },
};

function StatusChip({ status }: { status: EcChargeStatus }) {
    const s = STATUS_CHIP[status];
    return (
        <div className={`flex items-center gap-1 px-1.5 py-0.5 border rounded-md ${s.box}`}>
            <span className={`h-1 w-1 rounded-full ${s.dot}`} />
            <span className={`text-[8px] font-black uppercase tracking-tighter text-nowrap ${s.text}`}>{s.label}</span>
        </div>
    );
}

export default function EcStudentChargesPage() {
    return (
        <Suspense
            fallback={
                <div className="flex flex-col items-center justify-center py-40 gap-4">
                    <Loader2 className="h-10 w-10 animate-spin text-primary/30" />
                    <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">Initializing...</p>
                </div>
            }
        >
            <EcStudentChargesEditor />
        </Suspense>
    );
}
