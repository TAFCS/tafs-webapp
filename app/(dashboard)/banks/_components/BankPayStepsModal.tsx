"use client";

import { useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { Button, Field, Modal, Select, cx, inputBox } from "@/components/ui";
import type { BankPaySteps, PayNumberKind } from "@/lib/bank-accounts.service";

/** TAFSD-803: the numbers a part can show under its steps, with a copy button. */
const NUMBER_OPTIONS: Array<{ value: PayNumberKind; label: string }> = [
    { value: "none", label: "No number" },
    { value: "cc", label: "Student's C.C. number (5 digits)" },
    { value: "ubl_1bill", label: "UBL 1Bill consumer number" },
    { value: "challan", label: "Challan number" },
];

const PARTS = [
    { steps: "branch_steps", number: "branch_number", label: "Pay at a branch", hint: "Shown first. Leave empty to hide this part." },
    { steps: "app_steps", number: "app_number", label: "Pay in the bank's app", hint: "Leave empty to hide this part." },
    { steps: "other_bank_steps", number: "other_bank_number", label: "Pay from any other bank", hint: "For example 1LINK / 1Bill. Leave empty to hide this part." },
] as const;

/**
 * Edits one bank's payment steps. A challan in the parent app shows the steps
 * of the bank it was issued against.
 */
export function BankPayStepsModal({
    bankName,
    initial,
    onClose,
    onSave,
}: {
    bankName: string;
    initial: BankPaySteps;
    onClose: () => void;
    onSave: (steps: BankPaySteps) => Promise<void>;
}) {
    const [steps, setSteps] = useState<BankPaySteps>(initial);
    const [saving, setSaving] = useState(false);
    const changed = PARTS.some((p) => steps[p.steps] !== initial[p.steps] || steps[p.number] !== initial[p.number]);

    const save = async () => {
        setSaving(true);
        try {
            await onSave(steps);
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            title="App payment steps"
            subtitle={`${bankName}: shown on challans issued against this bank`}
            icon={Smartphone}
            onClose={onClose}
            width={640}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={onClose}>Cancel</Button>
                    <Button variant="primary" onClick={save} disabled={!changed || saving} title={!changed ? "No changes to save" : undefined}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Save steps
                    </Button>
                </>
            }
        >
            <div className="space-y-5">
                {PARTS.map((p) => (
                    <div key={p.steps} className="space-y-2">
                        <Field label={p.label} htmlFor={`pay-${p.steps}`} hint={p.hint}>
                            <textarea
                                id={`pay-${p.steps}`}
                                className={cx(inputBox, "min-h-[104px] w-full px-3 py-2")}
                                value={steps[p.steps]}
                                onChange={(e) => setSteps({ ...steps, [p.steps]: e.target.value })}
                                maxLength={1000}
                            />
                        </Field>
                        <Field label="Number shown under it" htmlFor={`pay-${p.number}`}>
                            <Select id={`pay-${p.number}`} value={steps[p.number]} onChange={(v) => setSteps({ ...steps, [p.number]: v as PayNumberKind })}>
                                {NUMBER_OPTIONS.map((o) => (
                                    <option key={o.value} value={o.value}>
                                        {o.label}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    </div>
                ))}
            </div>
        </Modal>
    );
}
