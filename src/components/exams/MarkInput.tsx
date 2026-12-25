"use client";

import { useId, useState } from "react";
import { inputCls } from "@/components/ui";
import { markInputPattern, validMark } from "@/lib/checker-marks";

/** Keep partial decimals editable. Never convert an invalid paste to a different score. */
export function MarkInput({ value, label, max, disabled, required, onChange, onCommit }: {
    value: string;
    label: string;
    max: number;
    disabled: boolean;
    required: boolean;
    onChange: (value: string) => void;
    onCommit?: (value: string) => void;
}) {
    const hintId = useId();
    const [rejected, setRejected] = useState(false);
    const absent = value === "AB";
    const bad = (required || !!value) && !validMark(value, max);
    return (
        <div className="space-y-1" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget) && !rejected) onCommit?.(value);
        }}>
            <div className="flex flex-wrap items-center gap-2">
                <input className={inputCls + " max-w-24 tabular-nums max-sm:min-h-11 max-sm:text-base"} aria-label={`Mark for ${label}`}
                    inputMode="decimal" autoComplete="off" disabled={disabled || absent}
                    value={absent ? "" : value} aria-invalid={bad} placeholder={absent ? "—" : "Blank"}
                    aria-describedby={rejected || bad ? hintId : undefined}
                    onKeyDown={event => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            const row = event.currentTarget.closest("tr");
                            const next = row?.nextElementSibling?.querySelector<HTMLInputElement>('input[inputmode="decimal"]:not(:disabled)');
                            if (next) next.focus();
                            else event.currentTarget.blur();
                        }
                    }}
                    onBlur={() => setRejected(false)}
                    onChange={event => {
                        const next = event.target.value;
                        const allowed = markInputPattern.test(next);
                        setRejected(!allowed);
                        if (allowed) onChange(next);
                    }} />
                <label className="inline-flex items-center gap-1.5 text-xs font-medium max-sm:min-h-11">
                    <input type="checkbox" className="size-4" aria-label={`Absent for ${label}`} checked={absent} disabled={disabled}
                        onChange={event => { setRejected(false); onChange(event.target.checked ? "AB" : ""); if (event.target.checked) onCommit?.("AB"); }} />
                    Absent
                </label>
            </div>
            {rejected && <p id={hintId} className="text-xs text-warn" role="alert">Use numbers with up to two decimal places.</p>}
            {bad && !rejected && <p id={hintId} className="text-xs text-warn" role="alert">Enter 0 to {max} or select Absent.</p>}
        </div>
    );
}
