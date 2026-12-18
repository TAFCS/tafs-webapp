"use client";

// Small pieces the four bulk-operation tabs share: the required-field mark,
// the preview table cells and a free-text fee frequency. Built from the
// design tokens (DESIGN.md §6); the kit has no compact table for a drawer.
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

/** Marks a required field next to its label. */
export function Req() {
    return (
        <span className="text-bad" aria-hidden>
            *
        </span>
    );
}

/** "(optional)" after a label. */
export function Optional({ children = "optional" }: { children?: ReactNode }) {
    return <span className="font-normal text-ink-3">{children}</span>;
}

/**
 * A preview table in a hairline card that scrolls on its own. `wide` gives a
 * table of five or more columns a min width, so on a phone it scrolls sideways
 * inside the card instead of crushing its columns.
 */
export function PreviewTable({ children, scroll = true, wide = false }: { children: ReactNode; scroll?: boolean; wide?: boolean }) {
    return (
        <div className={cx("overflow-x-auto rounded-xl border border-line", scroll && "max-h-64 overflow-y-auto")}>
            <table className={cx("w-full border-collapse text-[13px] text-ink", wide && "min-w-[520px]")}>{children}</table>
        </div>
    );
}

/** Header cell for a preview table. */
export const pth = "sticky top-0 h-9 border-b border-line bg-canvas px-3 text-left text-[12px] font-medium text-ink-3";
/** Header cell over money or a count. */
export const pthNum = "sticky top-0 h-9 border-b border-line bg-canvas px-3 text-right text-[12px] font-medium text-ink-3";
/** Body cell for a preview table. Colour comes from the row or the table. */
export const ptd = "h-10 border-b border-line px-3";

export const freqLabel = (freq?: string | null) => (freq === "ONE_TIME" ? "one time" : freq === "MONTHLY" ? "monthly" : "");
