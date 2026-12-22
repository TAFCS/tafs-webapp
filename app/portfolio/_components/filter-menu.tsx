"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cx } from "./ui";

/**
 * Multi-select filter (CLAUDE.md Rule 1, DESIGN.md §6): a button showing
 * "Label" or "Label · n", opening a checklist. Empty means all.
 */
export function FilterMenu<T extends string | number>({
    label,
    options,
    value,
    onChange,
}: {
    label: string;
    options: Array<{ value: T; label: string }>;
    value: T[];
    onChange: (next: T[]) => void;
}) {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onDown = (e: MouseEvent) => {
            if (!ref.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [open]);

    const toggle = (v: T) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

    return (
        <div ref={ref} className="relative">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                className={cx(
                    "inline-flex h-8 items-center gap-1.5 rounded-md border bg-canvas px-2.5 text-[13px] transition-colors duration-100 hover:bg-sunken",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                    value.length ? "border-brand text-ink" : "border-line-strong text-ink-2",
                )}
            >
                {label}
                {value.length > 0 && <span className="font-mono tabular-nums text-brand">· {value.length}</span>}
                <ChevronDown className="h-3.5 w-3.5 text-ink-3" aria-hidden />
            </button>
            {open && (
                <div
                    role="listbox"
                    aria-multiselectable
                    className="absolute left-0 top-9 z-20 min-w-[200px] rounded-lg border border-line bg-canvas p-1 shadow-float"
                >
                    {options.map((o) => {
                        const on = value.includes(o.value);
                        return (
                            <button
                                key={String(o.value)}
                                type="button"
                                role="option"
                                aria-selected={on}
                                onClick={() => toggle(o.value)}
                                className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-ink hover:bg-sunken"
                            >
                                <span
                                    className={cx(
                                        "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                                        on ? "border-brand bg-brand text-white" : "border-line-strong",
                                    )}
                                >
                                    {on && <Check className="h-3 w-3" strokeWidth={3} />}
                                </span>
                                {o.label}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/** Underline tabs (DESIGN.md §6). */
export function Tabs<T extends string>({
    tabs,
    value,
    onChange,
}: {
    tabs: Array<{ value: T; label: string; count?: number }>;
    value: T;
    onChange: (v: T) => void;
}) {
    return (
        <div role="tablist" className="flex gap-5 overflow-x-auto border-b border-line px-5">
            {tabs.map((t) => {
                const on = t.value === value;
                return (
                    <button
                        key={t.value}
                        role="tab"
                        aria-selected={on}
                        type="button"
                        onClick={() => onChange(t.value)}
                        className={cx(
                            "-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-[13px] font-medium transition-colors duration-100",
                            on ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink",
                        )}
                    >
                        {t.label}
                        {t.count != null && <span className="font-mono text-[12px] tabular-nums text-ink-3">{t.count}</span>}
                    </button>
                );
            })}
        </div>
    );
}
