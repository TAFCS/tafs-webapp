"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { Button, StatCard } from "@/components/ui";
import {
    feeSummaryLabels,
    formatPkr,
    getStudentFeeSummary,
    type StudentFeeSummary as Summary,
} from "@/lib/fee-summary.service";

/**
 * TAFSD-871: the student's fees for the year, paid this year and due now, above
 * the fee heads on Studentwise Fees. The same figures and labels as the A4
 * print and the parent app's Fees tab. They are the saved account: edits in
 * the grid count only once they are saved, and `version` changes after each
 * reload of the schedule (a save, a discount, a refresh) so the figures follow.
 */
export function StudentFeeSummary({ cc, academicYear, version }: { cc: number; academicYear: string; version: number }) {
    const [retry, setRetry] = useState(0);
    // Each answer is tagged with the request it answers. Switching student or
    // year shows nothing until that student's figures arrive, and the abort
    // drops a late answer for the previous one.
    const requestKey = `${cc}|${academicYear}|${version}|${retry}`;
    const [result, setResult] = useState<{ key: string; summary: Summary | null; failed: boolean } | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        getStudentFeeSummary(cc, academicYear, controller.signal)
            .then((summary) => setResult({ key: requestKey, summary, failed: false }))
            .catch((err) => {
                if (axios.isCancel(err) || err?.code === "ERR_CANCELED") return;
                setResult({ key: requestKey, summary: null, failed: true });
            });
        return () => controller.abort();
    }, [cc, academicYear, requestKey]);

    const current = result?.key === requestKey ? result : null;
    const summary = current?.summary ?? null;
    const failed = current?.failed ?? false;

    if (failed) {
        // Never a zero: a failed load must not read as nothing owed.
        return (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-bad-tint px-4 py-3 text-[13px] text-ink-2" role="alert">
                <span>Could not load this student&apos;s fees, payments and amount due.</span>
                <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>Try again</Button>
            </div>
        );
    }

    const labels = summary ? feeSummaryLabels(summary) : null;
    const loading = !summary;

    return (
        <section aria-label="Fees, payments and amount due" className="space-y-2">
            <div className="grid gap-3 sm:grid-cols-3">
                <StatCard
                    label={labels?.charged ?? "Total fees for the year"}
                    value={summary ? formatPkr(summary.totalCharged) : ""}
                    sub={labels?.year}
                    loading={loading}
                    title="The year's fees after discounts, scholarship and waivers, before payments"
                />
                <StatCard
                    label={labels?.paid ?? "Paid this year"}
                    value={summary ? formatPkr(summary.totalPaid) : ""}
                    sub={summary && summary.totalPaid === 0 ? "Nothing paid yet" : undefined}
                    loading={loading}
                    title="Money paid against this year's fees. Discounts and waivers are not payments."
                />
                <StatCard
                    tone="peach"
                    label="Due now"
                    value={summary ? formatPkr(summary.outstandingBalance) : ""}
                    sub={labels?.dueAsOf}
                    loading={loading}
                    title="Owed today on unpaid vouchers sent to the family, arrears and late fees included"
                />
            </div>
            {summary && (labels?.unbilledNote || summary.heldBalance > 0) && (
                <div className="space-y-0.5 px-1 text-[12px] leading-5 text-ink-3">
                    {labels?.unbilledNote && <p>{labels.unbilledNote}</p>}
                    {summary.heldBalance > 0 && (
                        <p>
                            Not in Due now: {formatPkr(summary.heldBalance)} on {summary.heldCount === 1 ? "a voucher" : `${summary.heldCount} vouchers`} held
                            for release, not sent to the family yet.
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}
