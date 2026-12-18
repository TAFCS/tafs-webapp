"use client";

import type { ReactNode } from "react";
import { Checkbox, Panel, Tag, cx, inputCls } from "@/components/ui";
import { rs } from "./format";

export type FeeLine = { key: string | number; label: string; amount: number; kind: "fee" | "discount" | "waived" };

/**
 * One voucher the run will issue: the month, its fee date, the total, its fee
 * lines and status, an optional reprint fee, and the actions on a grey strip.
 */
export function VoucherCard({
    title,
    sub,
    status,
    total,
    lines,
    reprint,
    actions,
}: {
    title: string;
    sub: string;
    /** Status dots, top right. */
    status: ReactNode;
    total: number;
    lines: FeeLine[];
    reprint?: { apply: boolean; amount: number; onApply: (v: boolean) => void; onAmount: (n: number) => void };
    actions: ReactNode;
}) {
    return (
        <Panel className="flex flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-5 pt-5">
                <div className="min-w-0">
                    <p className="truncate text-[17px] font-semibold text-ink">{title}</p>
                    <p className="text-[12px] tabular-nums text-ink-3">{sub}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">{status}</div>
            </div>
            <p className="px-5 pt-3 text-[26px] font-bold leading-8 tracking-[-0.02em] tabular-nums text-ink" title="Current fees on this voucher; arrears are added when it is issued">
                {rs(total)}
            </p>
            {lines.length > 0 && (
                <ul className="mx-5 mt-3 border-t border-line">
                    {lines.map((l) => (
                        <li key={l.key} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-[13px] last:border-0">
                            <span className={cx("flex min-w-0 items-center gap-2", l.kind === "waived" ? "text-ink-3" : "text-ink-2")}>
                                <span className="truncate">{l.label}</span>
                                {l.kind === "waived" && (
                                    <Tag tone="ok" title="Permanent write-off: shown for the record, adds nothing to the total">
                                        Waived
                                    </Tag>
                                )}
                            </span>
                            <span className={cx("shrink-0 tabular-nums", l.kind === "waived" ? "text-ink-3 line-through" : "text-ink")}>
                                {l.kind === "discount" ? `− ${rs(Math.abs(l.amount))}` : rs(l.amount)}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {reprint && (
                <div className="mx-5 mt-3 flex min-h-9 flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-ink-2">
                    <label className="flex cursor-pointer select-none items-center gap-2">
                        <Checkbox checked={reprint.apply} onChange={reprint.onApply} label="Add a reprint fee" />
                        Add a reprint fee
                    </label>
                    {reprint.apply && (
                        <label className="flex items-center gap-2 text-[12px]">
                            Amount (Rs)
                            {/* Width on a wrapper: inputCls is w-full. */}
                            <span className="block w-24">
                                <input
                                    type="number"
                                    value={reprint.amount}
                                    placeholder="100"
                                    onChange={(e) => reprint.onAmount(Number(e.target.value))}
                                    className={cx(inputCls, "text-right tabular-nums")}
                                />
                            </span>
                        </label>
                    )}
                </div>
            )}
            <div className="min-h-4 flex-1" aria-hidden />
            <div className="flex flex-wrap items-center gap-2 border-t border-line bg-sunken px-5 py-3">{actions}</div>
        </Panel>
    );
}
