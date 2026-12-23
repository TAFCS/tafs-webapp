"use client";

import { useState } from "react";
import { CalendarClock, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { AmountInput, Banner, Button, EmptyState, Field, Modal, Panel, Select, cx, inputCls, num, rowCls, td, th, thNum } from "@/components/ui";
import { hrService, type SalaryIncrementMode, type ScheduledSalaryIncrement } from "@/lib/hr.service";
import { fmtDate, payMonthName } from "@/lib/pay-months";
import { todayPk } from "@/lib/report-url-params";
import { extractApiErrorMessage } from "@/lib/section-allocation";
import { IncrementStart } from "./IncrementStart";

const money = (n: number) => `Rs. ${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** Increments waiting for their start date. They start by themselves; until then they can be changed or cancelled. */
export function ScheduledIncrements({
    rows,
    error,
    canManage,
    onChanged,
}: {
    rows: ScheduledSalaryIncrement[] | null;
    error: string | null;
    canManage: boolean;
    onChanged: () => Promise<void>;
}) {
    const [editing, setEditing] = useState<ScheduledSalaryIncrement | null>(null);
    const [cancelling, setCancelling] = useState<ScheduledSalaryIncrement | null>(null);

    if (error) return <Banner tone="bad" title={error} />;
    if (!rows) return <Loader2 className="mx-auto my-10 h-5 w-5 animate-spin text-ink-3" aria-label="Loading" />;
    if (!rows.length) {
        return (
            <EmptyState icon={CalendarClock} title="No scheduled increments">
                Choose a later starting month when you give an increment and it will wait here.
            </EmptyState>
        );
    }

    return (
        <>
            <Panel>
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr>
                                <th className={th}>Employee</th>
                                <th className={th}>Department</th>
                                <th className={th}>Starts</th>
                                <th className={thNum}>Salary now</th>
                                <th className={thNum}>New salary</th>
                                <th className={th}>Scheduled by</th>
                                {canManage && <th className={th} aria-label="Actions" />}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} className={rowCls}>
                                    <td className={td}>
                                        {r.employee_name ?? "Unnamed"}
                                        <span className="block text-ink-3">{[r.employee_code, r.campus].filter(Boolean).join(" · ")}</span>
                                        {r.employment_status !== "ACTIVE" && (
                                            <span className="block text-bad">No longer active, so this will not start. Cancel it.</span>
                                        )}
                                    </td>
                                    <td className={td}>{r.department ?? "—"}</td>
                                    <td className={td}>
                                        {fmtDate(r.effective_from)}
                                        <span className="block text-ink-3">{payMonthName(r.effective_from)} salary</span>
                                    </td>
                                    <td className={cx(td, num)}>{money(r.previous_pay)}</td>
                                    <td className={cx(td, num)}>
                                        {money(r.new_pay)}
                                        <span className="block text-ink-3">
                                            +{r.mode === "PERCENTAGE" ? `${r.percentage}%` : money(r.fixed_amount ?? 0)}
                                        </span>
                                    </td>
                                    <td className={td}>
                                        {r.scheduled_by ?? "—"}
                                        {r.notes && <span className="block text-ink-3">{r.notes}</span>}
                                    </td>
                                    {canManage && (
                                        <td className={td}>
                                            <div className="flex justify-end gap-2">
                                                <Button size="sm" onClick={() => setEditing(r)}>Change</Button>
                                                <Button size="sm" variant="ghost" onClick={() => setCancelling(r)}>Cancel increment</Button>
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Panel>
            {editing && <ChangeModal row={editing} onClose={() => setEditing(null)} onChanged={onChanged} />}
            {cancelling && <CancelIncrementModal row={cancelling} onClose={() => setCancelling(null)} onChanged={onChanged} />}
        </>
    );
}

function ChangeModal({ row, onClose, onChanged }: { row: ScheduledSalaryIncrement; onClose: () => void; onChanged: () => Promise<void> }) {
    const [mode, setMode] = useState<SalaryIncrementMode>(row.mode);
    const [value, setValue] = useState(String((row.mode === "PERCENTAGE" ? row.percentage : row.fixed_amount) ?? ""));
    const [start, setStart] = useState(row.effective_from);
    const [notes, setNotes] = useState(row.notes ?? "");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const amount = Number(value);
    const problem = !(amount > 0) ? "Enter an amount above zero." : start <= todayPk() ? "Choose a date after today." : null;
    const newPay = mode === "PERCENTAGE" ? row.previous_pay * (1 + amount / 100) : row.previous_pay + amount;

    const save = async () => {
        setSaving(true);
        setError(null);
        try {
            await hrService.updateScheduledIncrement(row.id, {
                mode,
                ...(mode === "PERCENTAGE" ? { percentage: amount } : { fixed_amount: amount }),
                effective_from: start,
                notes: notes.trim() || undefined,
            });
            toast.success("Scheduled increment changed.");
            onClose();
            await onChanged();
        } catch (err) {
            setError(extractApiErrorMessage(err, "Could not change the increment."));
            setSaving(false);
        }
    };

    return (
        <Modal
            title="Change scheduled increment"
            subtitle={`${row.employee_name ?? "Unnamed"} · salary now ${money(row.previous_pay)}`}
            onClose={onClose}
            closeOnBackdrop={false}
            footer={
                <>
                    <Button onClick={onClose} disabled={saving}>Close</Button>
                    <Button variant="primary" onClick={save} disabled={saving || !!problem}>{saving ? "Saving…" : "Save changes"}</Button>
                </>
            }
        >
            <div className="space-y-4">
                {error && <Banner tone="bad" title={error} />}
                <Field label="Method" htmlFor="change-mode">
                    <Select id="change-mode" value={mode} onChange={(v) => setMode(v as SalaryIncrementMode)}>
                        <option value="PERCENTAGE">Percentage (%)</option>
                        <option value="FIXED_AMOUNT">Fixed PKR amount</option>
                    </Select>
                </Field>
                <Field label={mode === "PERCENTAGE" ? "Increase (%)" : "Increase (PKR per month)"} htmlFor="change-value">
                    <AmountInput id="change-value" min="0.01" step="0.01" className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} />
                </Field>
                <IncrementStart id="change-start" value={start} onChange={setStart} inputClass={inputCls} labelClass="text-[12px] font-medium text-ink-2" noteClass="text-[12px] text-ink-3" />
                <Field label="Notes (optional)" htmlFor="change-notes">
                    <input id="change-notes" maxLength={500} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </Field>
                <p className="text-[13px] text-ink-2">{problem ?? `New salary: ${money(newPay)}`}</p>
            </div>
        </Modal>
    );
}

export function CancelIncrementModal({
    row,
    onClose,
    onChanged,
}: {
    row: { id: number; employee_name?: string | null; effective_from: string };
    onClose: () => void;
    onChanged: () => Promise<void>;
}) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const cancel = async () => {
        setSaving(true);
        try {
            await hrService.cancelScheduledIncrement(row.id);
            toast.success("Scheduled increment cancelled.");
            onClose();
            await onChanged();
        } catch (err) {
            setError(extractApiErrorMessage(err, "Could not cancel the increment."));
            setSaving(false);
        }
    };
    return (
        <Modal
            title="Cancel this increment?"
            subtitle={row.employee_name ?? undefined}
            onClose={onClose}
            footer={
                <>
                    <Button onClick={onClose} disabled={saving}>Keep it</Button>
                    <Button variant="danger" onClick={cancel} disabled={saving}>{saving ? "Cancelling…" : "Cancel increment"}</Button>
                </>
            }
        >
            {error && <Banner tone="bad" title={error} />}
            <p className="text-[13px] text-ink-2">
                It was due to start on {fmtDate(row.effective_from.slice(0, 10))}. The salary will stay as it is now.
            </p>
        </Modal>
    );
}
