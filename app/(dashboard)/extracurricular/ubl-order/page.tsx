"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Info, ListOrdered, Loader2, RotateCcw, Save, ShieldAlert } from "lucide-react";
import toast from "react-hot-toast";
import { useAuthState } from "@/context/AuthContext";
import { ecFeesService } from "@/lib/ec-fees.service";
import { ecDate, ecErrMsg, type EcUblOrder, type EcUblVoucher } from "@/lib/ec-fees.types";
import { useUrlSync } from "@/features/extracurricular/url-state";
import { EcPageFallback, EcPageHeader, ecPrimaryButton, ecSecondaryButton } from "@/features/extracurricular/ui";
import { EcStudentPicker, type EcPickedStudent } from "@/features/extracurricular/EcStudentPicker";

/**
 * TAFSD-697: EC Fees → EC UBL Payment Order. UBL looks a student up by CC or
 * 1Bill number and collects the school-fee voucher first. Only once no school-fee voucher is
 * pending does it reach the student's open EC vouchers, one at a time, in the
 * order set here: the first row is the one UBL collects next. Unranked
 * vouchers (never ordered here, or issued since) come after, oldest first.
 *
 * Super admins only: the API refuses everyone else by role, and the tile is
 * superAdminOnly, so it can't be granted away.
 */
export default function EcUblOrderPage() {
    return (
        <Suspense fallback={<EcPageFallback />}>
            <EcUblOrderInner />
        </Suspense>
    );
}

function EcUblOrderInner() {
    const { user } = useAuthState();
    const isSuperAdmin = user?.role === "SUPER_ADMIN";
    const params = useSearchParams();
    const [cc, setCc] = useState<number | null>(Number(params.get("student")) || null);
    const [picked, setPicked] = useState<EcPickedStudent | null>(null);
    useUrlSync({ student: cc ?? undefined });

    const [data, setData] = useState<EcUblOrder | null>(null);
    const [order, setOrder] = useState<EcUblVoucher[]>([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async (studentCc: number) => {
        setLoading(true);
        try {
            const res = await ecFeesService.ublOrder(studentCc);
            setData(res);
            setOrder(res.vouchers);
            setPicked((p) =>
                p?.cc === res.student.cc
                    ? p
                    : { cc: res.student.cc, full_name: res.student.full_name, gr_number: res.student.gr_number, class_name: res.student.class, campus_name: res.student.campus },
            );
        } catch (err) {
            toast.error(ecErrMsg(err, "Couldn't load this student's EC vouchers"));
            setData(null);
            setOrder([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (cc && isSuperAdmin) void load(cc);
    }, [cc, isSuperAdmin, load]);

    const changed = useMemo(() => !!data && order.some((v, i) => v.id !== data.vouchers[i]?.id), [data, order]);
    // Saving pins every row; a list nobody has ranked yet is worth saving as it stands too.
    const unranked = order.some((v) => v.ubl_rank == null);

    const move = (from: number, to: number) => {
        if (to < 0 || to >= order.length) return;
        setOrder((prev) => {
            const next = [...prev];
            const [row] = next.splice(from, 1);
            next.splice(to, 0, row);
            return next;
        });
    };

    const save = async () => {
        if (!cc) return;
        setSaving(true);
        try {
            const res = await ecFeesService.setUblOrder(cc, order.map((v) => v.id));
            setData(res);
            setOrder(res.vouchers);
            toast.success("Order saved. UBL collects the first voucher next.");
        } catch (err) {
            toast.error(ecErrMsg(err, "Couldn't save the order"));
            // The usual cause is a voucher issued, paid or reissued meanwhile: show what is open now.
            await load(cc);
        } finally {
            setSaving(false);
        }
    };

    if (!isSuperAdmin) {
        return (
            <div className="space-y-6 pb-12">
                <EcPageHeader icon={ListOrdered} title="EC UBL Payment Order" description="The order UBL collects a student's open extracurricular vouchers in." />
                <div className="rounded-2xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900/50 p-5 text-sm text-amber-800 dark:text-amber-200 flex gap-3">
                    <ShieldAlert className="h-5 w-5 shrink-0" /> Only a super admin can view or change this order.
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-6 pb-12">
            <EcPageHeader
                icon={ListOrdered}
                title="EC UBL Payment Order"
                description="Which open extracurricular voucher UBL collects first when a family pays by the student's C.C. # or 1Bill number."
                actions={
                    data && order.length > 0 ? (
                        <>
                            <button type="button" className={ecSecondaryButton} onClick={() => setOrder(data.vouchers)} disabled={!changed || saving}>
                                <RotateCcw className="h-4 w-4" /> Undo changes
                            </button>
                            <button type="button" className={ecPrimaryButton} onClick={save} disabled={saving || (!changed && !unranked)}>
                                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save order
                            </button>
                        </>
                    ) : null
                }
            />

            <div className="rounded-2xl border border-sky-200 bg-sky-50 dark:bg-sky-950/30 dark:border-sky-900/50 p-4 text-sm text-sky-900 dark:text-sky-200 flex gap-3">
                <Info className="h-5 w-5 shrink-0 mt-0.5" />
                <ul className="space-y-1 list-disc ml-4">
                    <li>UBL always collects the school-fee voucher first. While one is pending (unpaid, expired unpaid, or not yet released), UBL is never shown an EC voucher.</li>
                    <li>After that, UBL collects these EC vouchers one at a time, top first, and moves to the next once one is paid in full.</li>
                    <li>This works by the C.C. # at UBL and by the 1Bill consumer number; 1Bill adds its charge on top.</li>
                    <li>A voucher issued after you save goes to the end, oldest first. A reissued voucher keeps its place.</li>
                </ul>
            </div>

            <div className="max-w-2xl">
                <EcStudentPicker
                    value={picked}
                    onChange={(s) => {
                        setPicked(s);
                        setCc(s?.cc ?? null);
                        if (!s) {
                            setData(null);
                            setOrder([]);
                        }
                    }}
                />
            </div>

            {cc && loading && !data && (
                <div className="py-10 text-center text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin inline" />
                </div>
            )}

            {data && (
                <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden">
                    <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-900 flex items-center justify-between gap-3">
                        <h2 className="font-black text-zinc-900 dark:text-zinc-100">Open EC vouchers, in UBL order</h2>
                        {changed && <span className="text-xs font-semibold text-amber-600">Unsaved changes</span>}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-xs text-zinc-500 bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-100 dark:border-zinc-900">
                                    <th className="py-2.5 px-4 font-medium w-16">Order</th>
                                    <th className="py-2.5 px-2 font-medium">Voucher</th>
                                    <th className="py-2.5 px-2 font-medium">For</th>
                                    <th className="py-2.5 px-2 font-medium">Issued</th>
                                    <th className="py-2.5 px-2 font-medium">Valid till</th>
                                    <th className="py-2.5 px-2 font-medium text-right">Balance (Rs)</th>
                                    <th className="py-2.5 px-4 font-medium text-right">Move</th>
                                </tr>
                            </thead>
                            <tbody>
                                {order.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="py-10 text-center text-zinc-400">
                                            No open EC vouchers for this student, so UBL has no EC voucher to collect.
                                        </td>
                                    </tr>
                                ) : (
                                    order.map((v, i) => (
                                        <tr key={v.id} className="border-b border-zinc-50 dark:border-zinc-900/60 last:border-0">
                                            <td className="py-2.5 px-4 font-black tabular-nums text-zinc-900 dark:text-zinc-100">{i + 1}</td>
                                            <td className="py-2.5 px-2">
                                                <div className="font-semibold">{v.voucher_number}</div>
                                                {i === 0 && <div className="text-[11px] font-semibold text-emerald-600">UBL collects this next</div>}
                                                {v.ubl_rank == null && <div className="text-[11px] text-zinc-400">not ordered yet (oldest first)</div>}
                                            </td>
                                            <td className="py-2.5 px-2 text-xs text-zinc-600 dark:text-zinc-300 max-w-xs">{v.label}</td>
                                            <td className="py-2.5 px-2 whitespace-nowrap">{ecDate(v.issue_date)}</td>
                                            <td className="py-2.5 px-2 whitespace-nowrap">{ecDate(v.expiry_date)}</td>
                                            <td className="py-2.5 px-2 text-right tabular-nums font-semibold">{v.remaining.toLocaleString("en-PK")}</td>
                                            <td className="py-2.5 px-4">
                                                <div className="flex justify-end gap-1">
                                                    <button
                                                        type="button"
                                                        onClick={() => move(i, i - 1)}
                                                        disabled={i === 0 || saving}
                                                        aria-label={`Move ${v.voucher_number} up`}
                                                        title="Move up"
                                                        className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-30"
                                                    >
                                                        <ArrowUp className="h-4 w-4" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => move(i, i + 1)}
                                                        disabled={i === order.length - 1 || saving}
                                                        aria-label={`Move ${v.voucher_number} down`}
                                                        title="Move down"
                                                        className="p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-30"
                                                    >
                                                        <ArrowDown className="h-4 w-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </div>
    );
}
