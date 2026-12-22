"use client";

import type { StrengthColumn, StrengthGrid, StrengthRow } from "@/lib/student-reports.service";

/**
 * TAFSD-451: the Student Strength grid. Campus, class and section rows nest
 * (each a subtotal of the rows under it); crossed splits get a second header
 * row. Every number opens the students behind it.
 */
export function StrengthTable({
    grid,
    onCell,
    totalLabel = "Total",
}: {
    /** TAFSD-730: Admissions at a Glance draws its day-by-class grid here too. */
    grid: Pick<StrengthGrid, "columns" | "rows" | "totals">;
    /** TAFSD-453: "Net" on Admissions and Withdrawals. */
    totalLabel?: string;
    onCell: (cell: { row?: StrengthRow; column?: StrengthColumn }) => void;
}) {
    const crossed = grid.columns.some((c) => c.group);
    // Runs of columns sharing a group, for the top header row.
    const groups: { label: string; span: number }[] = [];
    for (const c of grid.columns) {
        const last = groups[groups.length - 1];
        if (last && last.label === c.group) last.span++;
        else groups.push({ label: c.group ?? "", span: 1 });
    }

    const num = (n: number | undefined, onClick: () => void, strong = false) =>
        n ? (
            <button
                type="button"
                onClick={onClick}
                className={`tabular-nums hover:text-brand hover:underline underline-offset-2 ${strong ? "font-semibold" : "font-semibold"}`}
            >
                {n.toLocaleString()}
            </button>
        ) : (
            <span className="text-ink-3 tabular-nums">0</span>
        );

    const rowTone = (r: StrengthRow) =>
        r.level === "campus"
            ? "bg-fill font-semibold text-ink"
            : r.level === "class" || r.level === "day"
              ? "bg-canvas font-semibold text-ink"
              : "bg-canvas font-medium text-ink-2";
    const indent = { campus: "pl-3", class: "pl-7", section: "pl-12", day: "pl-3" } as const;
    const th = "px-3 py-2 text-xs font-medium text-ink-3 whitespace-nowrap";
    const td = "px-3 py-2 text-[13px] text-right border-l border-line";

    return (
        <div className="overflow-auto max-h-[70vh] rounded-xl border border-line">
            <table className="min-w-full border-separate border-spacing-0">
                <thead className="sticky top-0 z-10 bg-sunken">
                    {crossed && (
                        <tr>
                            <th className={`${th} text-left sticky left-0 bg-sunken`} rowSpan={2} />
                            {groups.map((g, i) => (
                                <th key={i} colSpan={g.span} className={`${th} text-center border-l border-b border-line`}>
                                    {g.label}
                                </th>
                            ))}
                            <th className={`${th} text-right border-l border-line`} rowSpan={2}>
                                {totalLabel}
                            </th>
                        </tr>
                    )}
                    <tr>
                        {!crossed && <th className={`${th} text-left sticky left-0 bg-sunken`} />}
                        {grid.columns.map((c) => (
                            <th
                                key={c.key}
                                className={`${th} text-right border-l border-b border-line ${c.subtotal ? "text-ink-2" : ""}`}
                            >
                                {c.label}
                            </th>
                        ))}
                        {!crossed && (
                            <th className={`${th} text-right border-l border-b border-line`}>
                                {grid.columns.length ? totalLabel : "Students"}
                            </th>
                        )}
                    </tr>
                </thead>
                <tbody>
                    {grid.rows.map((r) => (
                        <tr key={r.key} className={rowTone(r)}>
                            <td className={`${indent[r.level]} pr-4 py-2 text-[13px] whitespace-nowrap sticky left-0 ${rowTone(r)} border-t border-line`}>
                                {r.label}
                            </td>
                            {grid.columns.map((c) => (
                                <td key={c.key} className={`${td} border-t ${c.subtotal ? "bg-sunken" : ""}`}>
                                    {num(r.counts[c.key], () => onCell({ row: r, column: c }), c.subtotal)}
                                </td>
                            ))}
                            <td className={`${td} border-t bg-sunken`}>{num(r.total, () => onCell({ row: r }), true)}</td>
                        </tr>
                    ))}
                </tbody>
                <tfoot className="sticky bottom-0 bg-brand-ink text-white">
                    <tr>
                        <td className="pl-3 pr-4 py-2.5 text-xs font-semibold sticky left-0 bg-inherit">Total</td>
                        {grid.columns.map((c) => (
                            <td key={c.key} className="px-3 py-2.5 text-[13px] text-right font-semibold tabular-nums">
                                {num(grid.totals.counts[c.key], () => onCell({ column: c }), true)}
                            </td>
                        ))}
                        <td className="px-3 py-2.5 text-[13px] text-right font-semibold tabular-nums">
                            {num(grid.totals.total, () => onCell({}), true)}
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}
