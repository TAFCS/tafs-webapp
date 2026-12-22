"use client";

import { Check } from "lucide-react";

export interface ChipOption {
    id: number;
    label: string;
    /** Optional second line, e.g. which class a section belongs to. */
    hint?: string;
}

/**
 * Pick any number of options as toggle chips. `emptyLabel` says what an empty
 * pick means (e.g. "All classes") so nobody reads it as "none".
 */
export function ChipMultiSelect({
    label,
    options,
    selected,
    onChange,
    emptyLabel,
    disabled = false,
    disabledHint,
}: {
    label: string;
    options: ChipOption[];
    selected: number[];
    onChange: (next: number[]) => void;
    emptyLabel?: string;
    disabled?: boolean;
    disabledHint?: string;
}) {
    const picked = new Set(selected);
    const toggle = (id: number) =>
        onChange(picked.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    const allPicked = options.length > 0 && options.every((o) => picked.has(o.id));

    return (
        <div>
            <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-400 uppercase">{label}</span>
                {!disabled && options.length > 1 && (
                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                        {!allPicked && (
                            <button type="button" onClick={() => onChange(options.map((o) => o.id))} className="text-primary hover:underline">
                                Select all
                            </button>
                        )}
                        {selected.length > 0 && (
                            <button type="button" onClick={() => onChange([])} className="text-zinc-500 hover:underline">
                                Clear
                            </button>
                        )}
                    </div>
                )}
            </div>
            {disabled ? (
                <p className="mt-1 text-xs text-zinc-400">{disabledHint}</p>
            ) : options.length === 0 ? (
                <p className="mt-1 text-xs text-zinc-400">Nothing to pick.</p>
            ) : (
                <div className="mt-1 flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
                    {options.map((o) => {
                        const on = picked.has(o.id);
                        return (
                            <button
                                key={o.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggle(o.id)}
                                title={o.hint}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-medium transition-colors ${
                                    on
                                        ? "bg-primary text-white border-primary"
                                        : "bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800 hover:border-primary/50"
                                }`}
                            >
                                {on && <Check className="h-3 w-3" />}
                                {o.label}
                                {o.hint && <span className={on ? "text-white/70" : "text-zinc-400"}>· {o.hint}</span>}
                            </button>
                        );
                    })}
                </div>
            )}
            {!disabled && selected.length === 0 && emptyLabel && (
                <p className="mt-1 text-[11px] text-zinc-500">{emptyLabel}</p>
            )}
        </div>
    );
}
