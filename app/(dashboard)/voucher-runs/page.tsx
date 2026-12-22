"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarPlus, ChevronRight, Loader2, Lock, RefreshCw, Unlock } from "lucide-react";
import toast from "react-hot-toast";
import { useVoucherRunsAccess } from "@/hooks/use-voucher-runs-access";
import { runErrMsg, voucherRunsService, type VoucherRunSummary } from "@/lib/voucher-runs.service";

function nextMonthKey(): string {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return d.toISOString().slice(0, 7);
}

function formatWhen(value?: string | null) {
    if (!value) return "-";
    return new Date(value).toLocaleString("en-PK", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/**
 * TAFSD-729: Voucher Runs. One Run per month: every bulk job for that month
 * joins it and holds back students who still owe; closing it tells held
 * families why, and their voucher is issued as soon as they pay.
 */
export default function VoucherRunsPage() {
    const access = useVoucherRunsAccess();
    const [runs, setRuns] = useState<VoucherRunSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [month, setMonth] = useState(nextMonthKey());
    const [opening, setOpening] = useState(false);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setRuns(await voucherRunsService.list());
        } catch (err) {
            toast.error(runErrMsg(err, "Couldn't load voucher Runs"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const openRun = async () => {
        if (!/^\d{4}-\d{2}$/.test(month)) return toast.error("Pick a month");
        setOpening(true);
        try {
            const run = await voucherRunsService.open(`${month}-01`);
            toast.success(`Opened the ${run.month ?? month} Run`);
            if (run.already_issued_heads > 0) {
                toast(`${run.already_issued_heads} fee head(s) for this month were already issued before the Run opened.`, { icon: "⚠️", duration: 8000 });
            }
            await load();
        } catch (err) {
            toast.error(runErrMsg(err, "Couldn't open the Run"));
        } finally {
            setOpening(false);
        }
    };

    const open = runs.find((r) => r.status !== "CLOSED");

    return (
        <div className="space-y-6 p-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Voucher Runs</h1>
                    <p className="mt-1 max-w-2xl text-sm text-zinc-500">
                        One Run per month. While it is open, every bulk job for that month joins it and holds back students who still owe.
                        Closing it tells held families why; their voucher is issued as soon as they pay.
                    </p>
                </div>
                <button onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-zinc-200 px-4 text-sm font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
                    <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
                </button>
            </div>

            {access.can("manage") && !open && (
                <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                    <div>
                        <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-400">Month to issue</label>
                        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-11 rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm font-semibold dark:border-zinc-700 dark:bg-zinc-800" />
                    </div>
                    <button onClick={() => void openRun()} disabled={opening} className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white shadow disabled:opacity-60">
                        {opening ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarPlus className="h-4 w-4" />} Open Run
                    </button>
                    <p className="text-xs text-zinc-500">Open it before the month&apos;s bulk jobs run (around the 20th of the month before).</p>
                </div>
            )}

            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                {loading && runs.length === 0 ? (
                    <div className="flex items-center justify-center gap-2 p-10 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
                ) : runs.length === 0 ? (
                    <div className="p-10 text-center text-sm text-zinc-500">No Runs yet.</div>
                ) : (
                    <table className="w-full text-sm">
                        <thead className="bg-zinc-50 text-left text-xs font-bold uppercase tracking-wider text-zinc-400 dark:bg-zinc-800/50">
                            <tr>
                                <th className="px-5 py-3">Month</th>
                                <th className="px-5 py-3">Status</th>
                                <th className="px-5 py-3 text-right">Issued</th>
                                <th className="px-5 py-3 text-right">Held</th>
                                <th className="px-5 py-3 text-right">Paid, then issued</th>
                                <th className="px-5 py-3 text-right">Left out</th>
                                <th className="px-5 py-3">Opened / closed</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {runs.map((r) => (
                                <tr key={r.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                                    <td className="px-5 py-3 font-bold text-zinc-900 dark:text-zinc-100">
                                        <Link href={`/voucher-runs/${r.id}`}>{r.month}</Link>
                                    </td>
                                    <td className="px-5 py-3">
                                        {r.status === "CLOSED" ? (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-bold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Lock className="h-3 w-3" /> Closed</span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"><Unlock className="h-3 w-3" /> {r.status === "CLOSING" ? "Closing" : "Open"}</span>
                                        )}
                                    </td>
                                    <td className="px-5 py-3 text-right tabular-nums">{r.counts.good}</td>
                                    <td className="px-5 py-3 text-right tabular-nums font-semibold text-amber-600">{r.counts.held + r.counts.issuing}</td>
                                    <td className="px-5 py-3 text-right tabular-nums">{r.counts.late_issued}</td>
                                    <td className="px-5 py-3 text-right tabular-nums text-zinc-500">{r.counts.excluded}</td>
                                    <td className="px-5 py-3 text-xs text-zinc-500">
                                        <div>{r.opened_by_name ?? "-"} · {formatWhen(r.opened_at)}</div>
                                        {r.closed_at && <div>{r.closed_by_name ?? "-"} · {formatWhen(r.closed_at)}</div>}
                                    </td>
                                    <td className="px-5 py-3 text-right">
                                        <Link href={`/voucher-runs/${r.id}`} className="inline-flex items-center text-zinc-400 hover:text-primary"><ChevronRight className="h-4 w-4" /></Link>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
