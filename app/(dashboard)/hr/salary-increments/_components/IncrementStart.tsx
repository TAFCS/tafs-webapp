"use client";

import { fmtDate, payMonthName, startNote, upcomingPayMonths } from "@/lib/pay-months";
import { todayPk } from "@/lib/report-url-params";

/** When an increment starts: a salary month, or any date. */
export function IncrementStart({
    id,
    value,
    onChange,
    inputClass,
    labelClass = "text-xs font-semibold",
    noteClass = "text-xs text-zinc-500",
}: {
    id: string;
    value: string;
    onChange: (date: string) => void;
    inputClass: string;
    labelClass?: string;
    noteClass?: string;
}) {
    const today = todayPk();
    const months = upcomingPayMonths(today);
    return (
        <div>
            <div className="flex flex-wrap gap-3">
                <label className={labelClass} htmlFor={`${id}-month`}>
                    Starting month
                    <select
                        id={`${id}-month`}
                        className={`${inputClass} mt-1 block`}
                        value={months.includes(value) ? value : ""}
                        onChange={(e) => onChange(e.target.value || today)}
                    >
                        <option value="">Use the date</option>
                        {months.map((m) => (
                            <option key={m} value={m}>
                                {payMonthName(m)} (from {fmtDate(m)})
                            </option>
                        ))}
                    </select>
                </label>
                <label className={labelClass} htmlFor={`${id}-date`}>
                    Effective from (date)
                    <input
                        id={`${id}-date`}
                        type="date"
                        className={`${inputClass} mt-1 block`}
                        value={value}
                        onChange={(e) => onChange(e.target.value)}
                    />
                </label>
            </div>
            <p className={`mt-1 ${noteClass}`}>{startNote(value, today)}</p>
        </div>
    );
}
