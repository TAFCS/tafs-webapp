"use client";

import { useRef, useState } from "react";
import { Bell, Lock, Smartphone } from "lucide-react";
import {
    ALLOWED_PLACEHOLDERS,
    APP_TEXT_LABEL,
    APP_TEXT_MAX,
    DEFAULT_APP_TEXTS,
    PLACEHOLDER_HELP,
    appTextError,
    renderAppText,
    renderHeldTexts,
    type AppTextField,
    type AppTexts,
} from "@/lib/exam-app-texts";

/**
 * TAFSD-676: every word the parent app shows for this schedule, written by the
 * school. Every field is required. Placeholders are filled per student; the
 * preview fills them for a sample student exactly as the app will.
 */

const input =
    "w-full px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm outline-none focus:ring-2 focus:ring-primary/20";
const label = "text-[10px] font-black text-zinc-400 uppercase tracking-[0.18em] ml-1";

const GROUPS: { title: string; hint: string; fields: { f: AppTextField; rows?: number }[] }[] = [
    {
        title: "When a document is released",
        hint: "Sent by hand from the roster or automatically when a payment clears the student.",
        fields: [{ f: "app_push_title" }, { f: "app_push_body", rows: 2 }, { f: "app_card_message", rows: 3 }],
    },
    {
        title: "While a document is on hold for fees",
        hint: "Shown on the parent's Home in the document's place until the dues are cleared.",
        fields: [
            { f: "app_held_title" },
            { f: "app_held_due", rows: 3 },
            { f: "app_held_due_unbilled", rows: 3 },
            { f: "app_held_unbilled", rows: 3 },
            { f: "app_held_first_paper" },
            { f: "app_held_button" },
        ],
    },
];

const HELD_CASES = [
    { id: "due", label: "Fees due", reason: "DUES" as const, amountDue: 17995, notBilled: 0 },
    { id: "both", label: "Due + not billed", reason: "DUES" as const, amountDue: 17995, notBilled: 5000 },
    { id: "unbilled", label: "Not billed only", reason: "NOT_BILLED" as const, amountDue: 0, notBilled: 5000 },
];

/** The first message among the texts, or null when they can all be saved. */
export function appTextsBlocking(texts: AppTexts): string | null {
    for (const g of GROUPS) for (const { f } of g.fields) {
        const e = appTextError(f, texts[f]);
        if (e) return e;
    }
    return null;
}

export function AppTextsSection({
    value,
    onChange,
    readOnly,
    assessment,
    sample,
}: {
    value: AppTexts;
    onChange: (next: AppTexts) => void;
    readOnly: boolean;
    assessment: string;
    /** A class on the schedule, its document type and first paper, for the preview. */
    sample: { className: string; docType: "ADMIT_CARD" | "STATEMENT_OF_ENTRY"; firstPaper: string | null };
}) {
    const refs = useRef<Partial<Record<AppTextField, HTMLInputElement | HTMLTextAreaElement | null>>>({});
    const [focused, setFocused] = useState<AppTextField>("app_push_body");
    const [heldCase, setHeldCase] = useState(HELD_CASES[0].id);

    const set = (f: AppTextField, text: string) => onChange({ ...value, [f]: text });

    /** Put a placeholder where the cursor is in the last field used. */
    const insert = (key: string) => {
        const el = refs.current[focused];
        const text = value[focused];
        const at = el?.selectionStart ?? text.length;
        const end = el?.selectionEnd ?? at;
        const token = `{${key}}`;
        set(focused, text.slice(0, at) + token + text.slice(end));
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(at + token.length, at + token.length);
        });
    };

    const facts = {
        studentName: "Ayesha Khan",
        className: sample.className,
        docType: sample.docType,
        assessment: assessment || "FIRST SEMESTER ASSESSMENTS",
        firstPaper: sample.firstPaper,
    };
    const c = HELD_CASES.find((x) => x.id === heldCase)!;
    const held = renderHeldTexts(value, { ...facts, reason: c.reason, amountDue: c.amountDue, notBilled: c.notBilled, totalDue: c.amountDue + c.notBilled });
    const allowed = ALLOWED_PLACEHOLDERS[focused];

    return (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h3 className="flex items-center gap-2 font-bold text-zinc-900 dark:text-zinc-100">
                        <Smartphone className="h-4 w-4 text-zinc-400" /> Parent app messages
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1 max-w-2xl">
                        Everything parents see about this schedule in the app. Every field is required. Words in {"{BRACES}"} are filled in for each student.
                    </p>
                </div>
                {!readOnly && (
                    <button
                        type="button"
                        onClick={() => onChange({ ...DEFAULT_APP_TEXTS })}
                        className="h-8 px-3 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                    >
                        Use the standard wording
                    </button>
                )}
            </div>

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="space-y-5 min-w-0">
                    {!readOnly && (
                        <div className="sticky top-0 z-10 -mx-1 px-1 py-2 bg-white/95 dark:bg-zinc-950/95 backdrop-blur">
                            <p className="text-[11px] text-zinc-500 mb-1.5">
                                Insert into <b>{APP_TEXT_LABEL[focused]}</b>:
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                                {allowed.map((k) => (
                                    <button
                                        key={k}
                                        type="button"
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => insert(k)}
                                        title={PLACEHOLDER_HELP[k]}
                                        className="h-7 px-2 rounded-md border border-zinc-200 dark:border-zinc-800 text-[11px] font-mono hover:bg-zinc-50 dark:hover:bg-zinc-900"
                                    >
                                        {`{${k}}`}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                    {GROUPS.map((g) => (
                        <div key={g.title} className="space-y-3">
                            <div>
                                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">{g.title}</p>
                                <p className="text-xs text-zinc-500">{g.hint}</p>
                            </div>
                            {g.fields.map(({ f, rows }) => {
                                const err = appTextError(f, value[f]);
                                const common = {
                                    id: `app-text-${f}`,
                                    disabled: readOnly,
                                    value: value[f],
                                    maxLength: APP_TEXT_MAX[f],
                                    onFocus: () => setFocused(f),
                                    "aria-invalid": Boolean(err),
                                    className: `${input} ${err ? "border-red-300 dark:border-red-900" : ""}`,
                                };
                                return (
                                    <div key={f} className="flex flex-col gap-1">
                                        <label htmlFor={`app-text-${f}`} className={label}>
                                            {APP_TEXT_LABEL[f]}
                                        </label>
                                        {rows ? (
                                            <textarea
                                                {...common}
                                                ref={(el) => {
                                                    refs.current[f] = el;
                                                }}
                                                rows={rows}
                                                onChange={(e) => set(f, e.target.value)}
                                                className={`${common.className} py-2 leading-relaxed`}
                                            />
                                        ) : (
                                            <input
                                                {...common}
                                                ref={(el) => {
                                                    refs.current[f] = el;
                                                }}
                                                onChange={(e) => set(f, e.target.value.replace(/\n/g, " "))}
                                                className={`${common.className} h-10`}
                                            />
                                        )}
                                        <div className="flex justify-between gap-3 ml-1 text-[11px]">
                                            <span className="text-red-600">{err ?? ""}</span>
                                            <span className="text-zinc-400 shrink-0">
                                                {value[f].length}/{APP_TEXT_MAX[f]}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ))}
                </div>

                <aside className="space-y-4 min-w-0 lg:sticky lg:top-4 self-start">
                    <p className={label}>Preview · {sample.className || "a class"} · Ayesha Khan</p>

                    <div className="rounded-2xl bg-zinc-100 dark:bg-zinc-900 p-3">
                        <div className="flex items-start gap-2 rounded-xl bg-white dark:bg-zinc-950 p-3 shadow-sm">
                            <Bell className="h-4 w-4 mt-0.5 text-zinc-400 shrink-0" />
                            <div className="min-w-0">
                                <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 break-words">{renderAppText(value.app_push_title, facts) || "…"}</p>
                                <p className="text-[12px] text-zinc-600 dark:text-zinc-400 break-words">{renderAppText(value.app_push_body, facts) || "…"}</p>
                            </div>
                        </div>
                        <p className="text-[10px] text-zinc-400 mt-1.5 ml-1">Push notification</p>
                    </div>

                    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-1.5">
                        <p className="text-[10px] font-semibold tracking-wider text-zinc-400 uppercase">{sample.docType === "ADMIT_CARD" ? "Admit Card" : "SOE"}</p>
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Ayesha Khan</p>
                        <p className="text-[13px] text-zinc-700 dark:text-zinc-300 whitespace-pre-line rounded-lg bg-zinc-50 dark:bg-zinc-900 p-2 break-words">
                            {renderAppText(value.app_card_message, facts) || "…"}
                        </p>
                        <p className="text-[10px] text-zinc-400">Document card, and above the document</p>
                    </div>

                    <div className="space-y-2">
                        <div className="flex flex-wrap gap-1" role="tablist" aria-label="On-hold case">
                            {HELD_CASES.map((x) => (
                                <button
                                    key={x.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={heldCase === x.id}
                                    onClick={() => setHeldCase(x.id)}
                                    className={`h-7 px-2 rounded-md text-[11px] font-semibold border ${
                                        heldCase === x.id ? "border-zinc-900 dark:border-zinc-100 text-zinc-900 dark:text-zinc-100" : "border-zinc-200 dark:border-zinc-800 text-zinc-500"
                                    }`}
                                >
                                    {x.label}
                                </button>
                            ))}
                        </div>
                        <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/30 p-3 space-y-1.5">
                            <p className="flex items-center gap-1.5 text-sm font-bold text-zinc-900 dark:text-zinc-100 break-words">
                                <Lock className="h-4 w-4 text-amber-600 shrink-0" /> {held.title || "…"}
                            </p>
                            <p className="text-[13px] text-zinc-800 dark:text-zinc-200 whitespace-pre-line break-words">{held.message || "…"}</p>
                            {held.first_paper_line && <p className="text-[11px] text-zinc-500">{held.first_paper_line}</p>}
                            {held.button && (
                                <span className="inline-flex h-8 items-center rounded-lg bg-zinc-900 px-3 text-xs font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                                    {held.button}
                                </span>
                            )}
                        </div>
                        <p className="text-[10px] text-zinc-400">On-hold card on Home (from the next parent app update)</p>
                    </div>
                </aside>
            </div>
        </section>
    );
}

/** The schedule's texts, or the standard wording for a new schedule. */
export function appTextsFrom(s: Partial<AppTexts> | null | undefined): AppTexts {
    return Object.fromEntries(
        (Object.keys(DEFAULT_APP_TEXTS) as AppTextField[]).map((f) => [f, s?.[f] ?? DEFAULT_APP_TEXTS[f]]),
    ) as AppTexts;
}
