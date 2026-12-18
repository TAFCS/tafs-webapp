"use client";

import { Check } from "lucide-react";
import { cx } from "@/components/ui";

export type StepNo = 1 | 2 | 3;

const STEPS: Array<{ n: StepNo; label: string }> = [
    { n: 1, label: "Student" },
    { n: 2, label: "Voucher settings" },
    { n: 3, label: "Review and issue" },
];

/**
 * The three steps as a strip: done steps sit on an ok tint with a check, the
 * current one is ink with an orange number, the rest are grey.
 */
export function Stepper({ step, reachable, onGo }: { step: StepNo; reachable: (n: StepNo) => boolean; onGo: (n: StepNo) => void }) {
    return (
        <ol className="flex flex-wrap items-center gap-2" aria-label="Steps">
            {STEPS.map((x, i) => {
                const active = x.n === step;
                const done = x.n < step;
                const canGo = !active && reachable(x.n);
                return (
                    <li key={x.n} className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={!canGo}
                            title={!active && !canGo ? "Pick a student first" : undefined}
                            onClick={() => onGo(x.n)}
                            aria-current={active ? "step" : undefined}
                            className={cx(
                                "flex h-10 items-center gap-2.5 rounded-full pl-1.5 pr-4 text-[13px] font-semibold transition-colors duration-100",
                                // On phones only the current step keeps its name, so the strip stays one line.
                                !active && "max-sm:pr-1.5",
                                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-default",
                                active ? "bg-brand-ink text-white" : done ? "bg-ok-tint text-ink hover:bg-fill" : cx("bg-fill text-ink-3", canGo && "hover:bg-fill-2 hover:text-ink"),
                            )}
                        >
                            <span
                                className={cx(
                                    "flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold tabular-nums",
                                    active ? "bg-highlight-ink text-white" : done ? "bg-ok text-white" : "bg-canvas text-ink-3",
                                )}
                            >
                                {done ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : x.n}
                            </span>
                            <span className={cx(!active && "max-sm:sr-only")}>{x.label}</span>
                        </button>
                        {i < STEPS.length - 1 && <span className="hidden h-px w-8 bg-line-strong sm:block" aria-hidden />}
                    </li>
                );
            })}
        </ol>
    );
}
