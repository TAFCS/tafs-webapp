"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    GraduationCap,
    Loader2,
    Lock,
    RefreshCw,
    RotateCcw,
    Search,
    Tag,
    UserMinus,
    UserPlus,
} from "lucide-react";
import { CorrectionJob } from "./correction-job";
import toast from "react-hot-toast";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { serializeIds, toggleId } from "@/components/filters/filter-params";
import { useVoucherRunsAccess } from "@/hooks/use-voucher-runs-access";
import {
    RUN_STUDENT_STATUS_LABELS,
    runErrMsg,
    voucherRunsService,
    type RunBreakdownRow,
    type RunStudentStatus,
    type VoucherRunDetail,
} from "@/lib/voucher-runs.service";
import { useNoticeCheck } from "@/components/notice-check";

const STATUS_STYLE: Record<RunStudentStatus, string> = {
    GOOD: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
    LATE_ISSUED: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
    HELD: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
    ISSUING: "bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300",
    EXCLUDED: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};
const ALL_STATUSES: RunStudentStatus[] = ["GOOD", "HELD", "ISSUING", "LATE_ISSUED", "EXCLUDED"];

const pkr = (n?: number | null) => (n == null ? "-" : `Rs ${Math.round(n).toLocaleString("en-PK")}`);
const ids = (v: string | null) => (v ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
const when = (v?: string | null) =>
    v ? new Date(v).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "-";

/** One stacked bar: issued, paid-then-issued, held. Plain CSS; the webapp has no chart library. */
function RatioBar({ good, late, held, height = "h-3" }: { good: number; late: number; held: number; height?: string }) {
    const total = good + late + held;
    if (total === 0) return <div className={`${height} w-full rounded-full bg-zinc-100 dark:bg-zinc-800`} />;
    const pct = (n: number) => `${(n / total) * 100}%`;
    return (
        <div className={`flex ${height} w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800`} title={`Issued ${good} · Paid, then issued ${late} · Held ${held}`}>
            <div className="bg-emerald-500" style={{ width: pct(good) }} />
            <div className="bg-sky-500" style={{ width: pct(late) }} />
            <div className="bg-amber-500" style={{ width: pct(held) }} />
        </div>
    );
}

function Breakdown({ rows }: { rows: RunBreakdownRow[] }) {
    const byCampus = useMemo(() => {
        const m = new Map<string, RunBreakdownRow[]>();
        for (const r of rows) {
            const k = r.campus_name ?? "No campus";
            m.set(k, [...(m.get(k) ?? []), r]);
        }
        return [...m.entries()];
    }, [rows]);
    if (rows.length === 0) return <p className="text-sm text-zinc-500">No students in this Run yet.</p>;
    return (
        <div className="space-y-6">
            {byCampus.map(([campus, list]) => {
                const t = list.reduce((a, r) => ({ good: a.good + r.good, late: a.late + r.late_issued, held: a.held + r.held }), { good: 0, late: 0, held: 0 });
                return (
                    <div key={campus}>
                        <div className="mb-2 flex items-center justify-between gap-4">
                            <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-100">{campus}</h3>
                            <span className="text-xs tabular-nums text-zinc-500">
                                {t.good + t.late} issued · {t.held} held
                            </span>
                        </div>
                        <div className="space-y-1.5">
                            {list.map((r) => (
                                <div key={`${r.campus_id}:${r.class_id}`} className="grid grid-cols-[9rem_1fr_7rem] items-center gap-3 text-xs">
                                    <span className="truncate font-semibold text-zinc-600 dark:text-zinc-300">{r.class_name ?? "-"}</span>
                                    <RatioBar good={r.good} late={r.late_issued} held={r.held} height="h-2.5" />
                                    <span className="text-right tabular-nums text-zinc-500">
                                        {r.good + r.late_issued} / <span className="font-semibold text-amber-600">{r.held}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function RunDetail() {
    const params = useParams<{ id: string }>();
    const runId = Number(params.id);
    const router = useRouter();
    const pathname = usePathname();
    const search = useSearchParams();
    const access = useVoucherRunsAccess();

    const [statuses, setStatuses] = useState<RunStudentStatus[]>(
        (search.get("statuses") ?? "").split(",").filter((s): s is RunStudentStatus => ALL_STATUSES.includes(s as RunStudentStatus)),
    );
    const [campusIds, setCampusIds] = useState<number[]>(ids(search.get("campus_ids")));
    const [classIds, setClassIds] = useState<number[]>(ids(search.get("class_ids")));
    const [q, setQ] = useState(search.get("q") ?? "");
    const [debouncedQ, setDebouncedQ] = useState(q);
    const [run, setRun] = useState<VoucherRunDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);
    const reqId = useRef(0);

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(q), 300);
        return () => clearTimeout(t);
    }, [q]);

    // Filters round-trip through the URL so a filtered view can be shared.
    useEffect(() => {
        const sp = new URLSearchParams();
        if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
        const st = serializeIds(statuses);
        if (st) sp.set("statuses", st);
        const ca = serializeIds(campusIds);
        if (ca) sp.set("campus_ids", ca);
        const cl = serializeIds(classIds);
        if (cl) sp.set("class_ids", cl);
        const qs = sp.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, [debouncedQ, statuses, campusIds, classIds, pathname, router]);

    const load = useCallback(async () => {
        const id = ++reqId.current;
        setLoading(true);
        try {
            const data = await voucherRunsService.get(runId, { q: debouncedQ, statuses, campus_ids: campusIds, class_ids: classIds });
            if (id === reqId.current) setRun(data);
        } catch (err) {
            if (id === reqId.current) toast.error(runErrMsg(err, "Couldn't load the Run"));
        } finally {
            if (id === reqId.current) setLoading(false);
        }
    }, [runId, debouncedQ, statuses, campusIds, classIds]);

    useEffect(() => {
        void load();
    }, [load]);

    const campusOptions = useMemo(() => {
        const m = new Map<number, string>();
        for (const r of run?.breakdown ?? []) if (r.campus_id != null) m.set(r.campus_id, r.campus_name ?? `Campus ${r.campus_id}`);
        return [...m.entries()].map(([id, label]) => ({ id, label }));
    }, [run?.breakdown]);
    const classOptions = useMemo(() => {
        const m = new Map<number, { label: string; sub?: string }>();
        for (const r of run?.breakdown ?? []) {
            if (r.class_id == null || (campusIds.length && !campusIds.includes(r.campus_id ?? -1))) continue;
            m.set(r.class_id, { label: r.class_name ?? `Class ${r.class_id}` });
        }
        return [...m.entries()].map(([id, v]) => ({ id, ...v }));
    }, [run?.breakdown, campusIds]);

    const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
        setBusy(key);
        try {
            await fn();
            toast.success(ok);
            await load();
        } catch (err) {
            toast.error(runErrMsg(err, "That didn't work"));
        } finally {
            setBusy(null);
        }
    };

    const leaveOut = (cc: number, name: string) => {
        const reason = window.prompt(`Leave ${name} (C.C. # ${cc}) out of the ${run?.month} Run? They will get no voucher from it.\n\nReason:`);
        if (!reason?.trim()) return;
        void act(`ex-${cc}`, () => voucherRunsService.exclude(runId, cc, reason.trim()), `C.C. # ${cc} left out`);
    };

    const { checkNotice, noticeDialog } = useNoticeCheck();
    const closeRun = async () => {
        if (!run) return;
        const held = run.counts.held;
        if (!window.confirm(
            `Close the ${run.month} Run?\n\n` +
            `• Only reviewed corrections and late issues can run for ${run.month}.\n` +
            `• ${held} held student(s) get the "voucher on hold" notice in the app (text: Notification Templates → Voucher Held).\n` +
            `• From now on, each held student's voucher is issued as soon as their dues are paid.`,
        )) return;
        const notice = held > 0
            ? await checkNotice({
                  total: held,
                  subtitle: "Closing the Run sends this to the families of held students. Anyone who has paid by then gets their voucher instead.",
                  confirmLabel: "Close Run and send",
                  load: async (i) => (await voucherRunsService.heldNotice(runId, i)).notice,
              })
            : {};
        if (!notice) return;
        void act("close", () => voucherRunsService.close(runId, notice), `${run.month} Run closed`);
    };

    if (!run) {
        return (
            <div className="flex items-center justify-center gap-2 p-16 text-sm text-zinc-500">
                {loading ? <><Loader2 className="h-4 w-4 animate-spin" /> Loading…</> : "Run not found."}
            </div>
        );
    }

    const open = run.status === "OPEN";
    const issued = run.counts.good + run.counts.late_issued;
    const held = run.counts.held + run.counts.issuing;
    const ratio = issued + held > 0 ? Math.round((issued / (issued + held)) * 100) : 0;

    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="mt-1 text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">
                        {run.month} Run{" "}
                        <span className={`ml-2 align-middle rounded-full px-2.5 py-0.5 text-xs font-bold ${open ? "bg-emerald-100 text-emerald-700" : "bg-zinc-100 text-zinc-600"}`}>
                            {open ? "Open" : run.status === "CLOSING" ? "Closing" : "Closed"}
                        </span>
                    </h1>
                    <p className="mt-1 text-sm text-zinc-500">
                        {open
                            ? `Bulk jobs for ${run.month} join this Run and hold back students who still owe.`
                            : `Closed ${when(run.closed_at)} by ${run.closed_by_name ?? "-"}. Held students get their voucher as soon as they pay.`}
                    </p>
                </div>
                <div className="flex gap-2">
                    <button onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-200 px-4 text-sm font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300">
                        <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
                    </button>
                    {open && access.can("manage") && (
                        <button
                            onClick={closeRun}
                            disabled={busy === "close" || run.uncovered_total > 0}
                            title={run.uncovered_total > 0 ? "Every student billed this month must be issued, held or left out first" : undefined}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-white shadow disabled:opacity-50"
                        >
                            {busy === "close" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />} Close Run
                        </button>
                    )}
                </div>
            </div>

            {run.status === "CLOSED" && access.can("manage") && (
                <CorrectionJob key={runId} runId={runId} month={run.month} />
            )}

            {/* Totals and the GOOD / HELD ratio */}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                {[
                    { label: "Issued", value: run.counts.good, tone: "text-emerald-600" },
                    { label: "Held", value: held, tone: "text-amber-600" },
                    { label: "Paid, then issued", value: run.counts.late_issued, tone: "text-sky-600" },
                    { label: "Left out", value: run.counts.excluded, tone: "text-zinc-500" },
                    { label: "Not covered yet", value: run.uncovered_total, tone: run.uncovered_total ? "text-rose-600" : "text-zinc-400" },
                ].map((t) => (
                    <div key={t.label} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                        <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">{t.label}</div>
                        <div className={`mt-1 text-2xl font-black tabular-nums ${t.tone}`}>{t.value}</div>
                    </div>
                ))}
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Issued vs held</h2>
                    <span className="text-sm text-zinc-500"><span className="font-bold text-zinc-900 dark:text-zinc-100">{ratio}%</span> have their {run.month} voucher</span>
                </div>
                <RatioBar good={run.counts.good} late={run.counts.late_issued} held={held} height="h-4" />
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-zinc-500">
                    <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Issued by the Run</span>
                    <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-sky-500" /> Paid, then issued</span>
                    <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Held for unpaid dues</span>
                    {run.close_snapshot && (
                        <span>At closing: {run.close_snapshot.totals.good} issued, {run.close_snapshot.totals.held} held.</span>
                    )}
                </div>
                <div className="mt-6"><Breakdown rows={run.breakdown} /></div>
            </div>

            {run.uncovered_total > 0 && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/30">
                    <h2 className="flex items-center gap-2 text-base font-bold text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="h-4 w-4" /> {run.uncovered_total} student(s) billed for {run.month} are in no job yet
                    </h2>
                    <p className="mt-1 text-sm text-rose-700/80 dark:text-rose-300/80">Run a bulk job for them, or leave them out by name. The Run can&apos;t close until this list is empty.</p>
                    <ul className="mt-3 divide-y divide-rose-100 dark:divide-rose-900/50">
                        {run.uncovered.map((u) => (
                            <li key={u.cc} className="flex items-center justify-between gap-3 py-2 text-sm">
                                <span><span className="font-semibold">{u.student_name}</span> <span className="text-zinc-500">C.C. # {u.cc} · {u.gr_number ?? "-"} · {u.campus_name} · {u.class_name}{u.section_name ? ` ${u.section_name}` : ""}</span></span>
                                {open && access.can("manage") && (
                                    <button onClick={() => leaveOut(u.cc, u.student_name)} disabled={busy === `ex-${u.cc}`} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50">
                                        <UserMinus className="h-3.5 w-3.5" /> Leave out
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            {run.jobs.length > 0 && (
                <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <h2 className="mb-3 text-base font-bold text-zinc-900 dark:text-zinc-100">Jobs in this Run</h2>
                    <div className="flex flex-wrap gap-2">
                        {run.jobs.map((j) => (
                            <Link key={j.id} href={`/bulk-voucher?job=${j.id}`} className="rounded-xl border border-zinc-200 px-3 py-2 text-xs hover:border-primary dark:border-zinc-700">
                                <span className="font-bold">{j.job_type === "RUN_CORRECTION" ? "Correction" : "Job"} #{j.id}</span> · {j.status} · {j.success_count} issued · <span className="text-amber-600">{j.held_back_count} held</span> · due {j.due_date.slice(0, 10)}
                            </Link>
                        ))}
                    </div>
                </div>
            )}

            {/* Students: server-side search and multi-select filters */}
            <div className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 p-4 dark:border-zinc-800">
                    <div className="relative min-w-[16rem] flex-1">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, C.C. # or G.R. #" className="h-10 w-full rounded-xl border border-zinc-200 bg-zinc-50 pl-9 pr-3 text-sm dark:border-zinc-700 dark:bg-zinc-800" />
                    </div>
                    <FilterDropdown<RunStudentStatus>
                        label="Status" icon={Tag} placeholder="All statuses" value={statuses}
                        options={ALL_STATUSES.map((s) => ({ id: s, label: RUN_STUDENT_STATUS_LABELS[s] }))}
                        onToggle={(s) => setStatuses((p) => toggleId(p, s))} onClear={() => setStatuses([])}
                    />
                    <FilterDropdown label="Campus" icon={Building2} placeholder="All campuses" value={campusIds} options={campusOptions}
                        onToggle={(id) => setCampusIds((p) => toggleId(p, id))} onClear={() => setCampusIds([])} />
                    <FilterDropdown label="Class" icon={GraduationCap} placeholder="All classes" value={classIds} options={classOptions}
                        onToggle={(id) => setClassIds((p) => toggleId(p, id))} onClear={() => setClassIds([])} />
                    {(q || statuses.length || campusIds.length || classIds.length) ? (
                        <button onClick={() => { setQ(""); setStatuses([]); setCampusIds([]); setClassIds([]); }} className="text-xs font-semibold text-zinc-500 hover:text-primary">Clear filters</button>
                    ) : null}
                    <span className="ml-auto text-xs text-zinc-500">{run.students.length} of {run.students_total}</span>
                </div>
                {run.students.length === 0 ? (
                    <div className="p-10 text-center text-sm text-zinc-500">
                        {loading ? "Searching…" : run.students_total === 0 ? "No students in this Run yet." : "No student matches these filters."}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-zinc-50 text-left text-xs font-bold uppercase tracking-wider text-zinc-400 dark:bg-zinc-800/50">
                                <tr>
                                    <th className="px-4 py-3">Student</th>
                                    <th className="px-4 py-3">Class</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3 text-right">Owed when held</th>
                                    <th className="px-4 py-3">Detail</th>
                                    <th className="px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                                {run.students.map((s) => (
                                    <tr key={s.cc}>
                                        <td className="px-4 py-2.5">
                                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{s.student_name}</div>
                                            <div className="text-xs text-zinc-500">C.C. # {s.cc} · {s.gr_number ?? "-"}</div>
                                        </td>
                                        <td className="px-4 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">{s.campus_name} · {s.class_name}{s.section_name ? ` ${s.section_name}` : ""}</td>
                                        <td className="px-4 py-2.5">
                                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_STYLE[s.status]}`}>{RUN_STUDENT_STATUS_LABELS[s.status]}</span>
                                        </td>
                                        <td className="px-4 py-2.5 text-right tabular-nums">{s.status === "GOOD" ? "-" : pkr(s.held_arrears)}</td>
                                        <td className="px-4 py-2.5 text-xs text-zinc-500">
                                            {s.voucher_id && <div className="flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-500" /> Voucher #{s.voucher_id}</div>}
                                            {s.cleared_at && <div>Cleared {when(s.cleared_at)}{s.cleared_by_deposit_id ? ` (deposit #${s.cleared_by_deposit_id})` : s.cleared_source ? ` (${s.cleared_source.toLowerCase().replace(/_/g, " ")})` : ""}</div>}
                                            {s.notified_at && <div>Told in app {when(s.notified_at)}</div>}
                                            {s.note && <div>{s.note}</div>}
                                            {s.last_error && <div className="text-rose-600">{s.last_error}</div>}
                                        </td>
                                        <td className="px-4 py-2.5 text-right">
                                            {open && access.can("manage") && s.status === "HELD" && (
                                                <button onClick={() => leaveOut(s.cc, s.student_name)} disabled={busy === `ex-${s.cc}`} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700">
                                                    <UserMinus className="h-3.5 w-3.5" /> Leave out
                                                </button>
                                            )}
                                            {open && access.can("manage") && s.status === "EXCLUDED" && (
                                                <button onClick={() => void act(`in-${s.cc}`, () => voucherRunsService.include(runId, s.cc), `C.C. # ${s.cc} put back`)} disabled={busy === `in-${s.cc}`} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700">
                                                    <UserPlus className="h-3.5 w-3.5" /> Put back
                                                </button>
                                            )}
                                            {!open && access.can("manage") && s.status === "HELD" && s.issue_attempts >= 3 && (
                                                <button onClick={() => void act(`re-${s.cc}`, () => voucherRunsService.retry(runId, s.cc), `Retrying C.C. # ${s.cc}`)} disabled={busy === `re-${s.cc}`} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700">
                                                    <RotateCcw className="h-3.5 w-3.5" /> Retry
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
            {noticeDialog}
        </div>
    );
}

export default function VoucherRunDetailPage() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center p-16"><Loader2 className="h-5 w-5 animate-spin text-zinc-400" /></div>}>
            <RunDetail />
        </Suspense>
    );
}
