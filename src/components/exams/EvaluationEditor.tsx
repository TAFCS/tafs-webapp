"use client";
import { useState } from "react";
import { Button, Modal, inputCls } from "@/components/ui";
import { skillTitle, validRange, type Target, type Evaluation } from "@/lib/early-years";

export const ratingLabels: Record<string, string> = { EXC: "Exceeding", EXP: "Expecting", EMG: "Emerging" };
export function EvaluationEditor({
    target,
    data,
    correction,
    busy,
    onClose,
    onSave,
    error,
}: {
    error: string;
    target: Target;
    data: Evaluation;
    correction: boolean;
    busy: boolean;
    onClose: () => void;
    onSave: (v: string, reason?: string) => void;
}) {
    const { skill, child, cell } = target;
    const { kind } = skill;
    const alphabet = kind === "english" || kind === "urdu" ? data.letters[kind] : undefined;
    const [value, setValue] = useState(cell.value);
    const [reason, setReason] = useState("");
    const [individual, setIndividual] = useState(!!alphabet && !!cell.value && !cell.value.includes(" – "));
    const [first = "", last = ""] = value.split(" – ");
    const picks = value ? value.split(", ") : [];
    const numeric = kind === "numbers" || kind === "names" || kind === "backward";
    const valid = numeric ? validRange(kind, first, last) : alphabet && !individual ? !!first && !!last : !!value.trim();
    const choose = (letter: string) => {
        if (individual) setValue((picks.includes(letter) ? picks.filter((l) => l !== letter) : [...picks, letter]).join(", "));
        else if (!first || last || alphabet!.indexOf(letter) < alphabet!.indexOf(first)) setValue(letter + " – ");
        else setValue(first + " – " + letter);
    };
    return (
        <Modal
            title={skillTitle(skill)}
            subtitle={child.name + " · " + skill.domain}
            closeOnBackdrop={false}
            onClose={() => {
                if (!busy) onClose();
            }}
            footer={
                <>
                    <Button onClick={onClose} disabled={busy}>
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        disabled={busy || !valid || (correction ? !reason.trim() : value === cell.value)}
                        onClick={() => onSave(value.trim(), correction ? reason.trim() : undefined)}
                    >
                        {correction ? "Correct and approve" : "Save response"}
                    </Button>
                </>
            }
        >
            <div className="space-y-4 py-3 text-sm">
                {error && (
                    <p role="alert" className="text-warn">
                        {error}
                    </p>
                )}
                {correction && (
                    <p>
                        Current response · <b dir="auto">{cell.value || "Blank"}</b>
                    </p>
                )}
                {kind === "text" && (
                    <label className="block">
                        Observation
                        <textarea
                            autoFocus
                            dir="auto"
                            className="mt-2 block w-full rounded-lg border border-line p-3"
                            maxLength={1000}
                            rows={6}
                            value={value}
                            onChange={(e) => setValue(e.target.value)}
                        />
                        <span className="text-xs text-ink-3">{value.length} / 1000</span>
                    </label>
                )}
                {(kind === "promotion" || kind === "rating") && (
                    <div className="flex flex-wrap gap-2">
                        {(kind === "rating" ? data.ratings : data.promotion).map((opt) => (
                            <Button
                                key={opt}
                                aria-pressed={opt === value}
                                variant={opt === value ? "primary" : "secondary"}
                                onClick={() => setValue(opt)}
                            >
                                {ratingLabels[opt] || opt}
                            </Button>
                        ))}
                    </div>
                )}
                {alphabet && (
                    <>
                        <div className="flex gap-2">
                            {["Range", "Individual letters"].map((label, i) => (
                                <Button
                                    key={label}
                                    variant={individual === !!i ? "primary" : "secondary"}
                                    onClick={() => {
                                        if (individual !== !!i) {
                                            setIndividual(!!i);
                                            setValue("");
                                        }
                                    }}
                                >
                                    {label}
                                </Button>
                            ))}
                        </div>
                        <p>
                            {individual
                                ? "Select letters in the order learned."
                                : !first
                                  ? "Choose the first letter."
                                  : !last
                                    ? "Choose the last letter."
                                    : "Select a letter to start a new range."}
                        </p>
                        <div className="grid grid-cols-7 gap-1.5" dir={kind === "urdu" ? "rtl" : "ltr"}>
                            {alphabet.map((l) => {
                                const selected = individual
                                    ? picks.includes(l)
                                    : !!first &&
                                      alphabet.indexOf(l) >= alphabet.indexOf(first) &&
                                      alphabet.indexOf(l) <= alphabet.indexOf(last || first);
                                return (
                                    <button
                                        key={l}
                                        className={
                                            "rounded-md border py-1.5 text-lg " +
                                            (selected
                                                ? "border-brand bg-brand-tint font-bold text-brand"
                                                : "border-line hover:bg-fill")
                                        }
                                        aria-pressed={selected}
                                        onClick={() => choose(l)}
                                    >
                                        {kind === "english" ? l + " " + l.toLowerCase() : l}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="font-semibold" dir="auto">
                            {value}
                        </p>
                    </>
                )}
                {numeric && (
                    <>
                        <p>
                            {kind === "backward"
                                ? "Count down from the larger number."
                                : kind === "names"
                                  ? "Enter the first and last numbers the child can name."
                                  : "Enter both ends of the range."}
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                            {[first, last].map((v, i) => (
                                <label key={i}>
                                    {i ? "To" : "From"}
                                    <input
                                        inputMode="numeric"
                                        maxLength={4}
                                        className={inputCls}
                                        value={v}
                                        onChange={(e) =>
                                            setValue(i ? first + " – " + e.target.value : e.target.value + " – " + last)
                                        }
                                    />
                                </label>
                            ))}
                        </div>
                        {!valid && first && last && <p role="alert">Check the numbers and their order.</p>}
                    </>
                )}
                {correction && (
                    <label className="block">
                        Reason for correction
                        <input className={inputCls} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
                    </label>
                )}
            </div>
        </Modal>
    );
}
