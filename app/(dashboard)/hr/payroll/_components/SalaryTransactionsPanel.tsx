"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2, Plus, Trash2, Wallet } from "lucide-react";
import { Banner, Button, Field, IconButton, Select, cx, inputCls, num, td, th, thNum } from "@/components/ui";
import { hrService, SALARY_PAYMENT_METHODS, SalaryPaymentMethod, SalaryPayments } from "@/lib/hr.service";
import { todayPk } from "@/lib/report-url-params";

interface Props {
  runId: number;
  employeeId: number;
  /** Super admins record and remove transactions; everyone else who can see the line reads them. */
  canManage: boolean;
  /** Called after a change: the payslip was regenerated. */
  onChanged?: () => void;
}

function formatPkr(value: number): string {
  return `₨ ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function errorMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(message) ? message.join(" ") : message || fallback;
}

/**
 * TAFSD-814: a salary taken in parts. Lists the transactions recorded
 * against a paid line with what it is due, what has been paid and the
 * balance. A super admin can record another or remove one entered by
 * mistake; either regenerates the payslip.
 */
export function SalaryTransactionsPanel({ runId, employeeId, canManage, onChanged }: Props) {
  const [data, setData] = useState<SalaryPayments | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [paidOn, setPaidOn] = useState(todayPk());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<SalaryPaymentMethod>("CASH");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [removeReason, setRemoveReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    hrService
      .getSalaryPayments(runId, employeeId)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorMessage(err, "Could not load the salary transactions."));
      });
    return () => {
      cancelled = true;
    };
  }, [runId, employeeId]);

  const resetForm = () => {
    setAdding(false);
    setPaidOn(todayPk());
    setAmount("");
    setMethod("CASH");
    setReference("");
    setNotes("");
  };

  const amountValue = Number(amount);
  const amountValid = amount.trim() !== "" && amountValue > 0;
  const overBalance = data !== null && amountValid && amountValue > data.balance + 0.0001;

  const handleRecord = async () => {
    setSaving(true);
    setError(null);
    try {
      const next = await hrService.recordSalaryPayment(runId, employeeId, {
        paid_on: paidOn,
        amount: amountValue,
        method,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setData(next);
      resetForm();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Could not record the transaction."));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (paymentId: number) => {
    setSaving(true);
    setError(null);
    try {
      const next = await hrService.removeSalaryPayment(runId, employeeId, paymentId, removeReason.trim());
      setData(next);
      setRemovingId(null);
      setRemoveReason("");
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err, "Could not remove the transaction."));
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <Banner tone="bad" icon={AlertCircle} title="Salary transactions">
        {loadError}
      </Banner>
    );
  }

  if (!data) {
    return (
      <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Loading salary transactions…
      </p>
    );
  }

  const hasPayments = data.payments.length > 0;
  // Nothing recorded and nothing a reader can do: a salary paid in one go needs no section.
  if (!hasPayments && !canManage) return null;

  return (
    <section className="rounded-xl border border-line bg-canvas p-4" aria-labelledby="salary-transactions-title">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 id="salary-transactions-title" className="flex items-center gap-2 text-[14px] font-semibold text-ink">
          <Wallet className="h-4 w-4 text-ink-3" aria-hidden /> Salary transactions
        </h3>
        {canManage && !adding && data.balance > 0 && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden /> Record transaction
          </Button>
        )}
      </div>

      {!hasPayments ? (
        <p className="text-[12px] text-ink-3">
          None recorded: the salary counts as paid in one go. If it was taken in parts, record each transaction here and the
          payslip will list them with the balance.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Date</th>
                <th className={th}>Method</th>
                <th className={th}>Reference</th>
                <th className={thNum}>Amount</th>
                {canManage && <th className={th}><span className="sr-only">Remove</span></th>}
              </tr>
            </thead>
            <tbody>
              {data.payments.map((p) => (
                <tr key={p.id}>
                  <td className={td}>{formatDate(p.paid_on)}</td>
                  <td className={td}>{p.method_label}</td>
                  <td className={cx(td, "max-w-[140px] truncate")} title={p.notes ?? undefined}>
                    {p.reference ?? "—"}
                  </td>
                  <td className={cx(td, num)}>{formatPkr(p.amount)}</td>
                  {canManage && (
                    <td className={cx(td, "w-10 px-1")}>
                      <IconButton
                        icon={Trash2}
                        label={`Remove the ${formatPkr(p.amount)} transaction of ${formatDate(p.paid_on)}`}
                        onClick={() => {
                          setRemovingId(p.id);
                          setRemoveReason("");
                          setError(null);
                        }}
                        disabled={saving}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dl className="mt-3 space-y-1 text-[13px]">
        <div className="flex justify-between">
          <dt className="text-ink-2">Due</dt>
          <dd className="tabular-nums text-ink">{formatPkr(data.due)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-2">Paid so far</dt>
          <dd className="tabular-nums text-ink">{formatPkr(data.total_paid)}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-1">
          <dt className="font-semibold text-ink">{data.balance < 0 ? "Paid over what is due" : "Balance"}</dt>
          <dd className={cx("font-semibold tabular-nums", data.balance === 0 ? "text-ink" : "text-bad")}>
            {formatPkr(Math.abs(data.balance))}
          </dd>
        </div>
      </dl>

      {error && (
        <div className="mt-3">
          <Banner tone="bad" icon={AlertCircle}>
            {error}
          </Banner>
        </div>
      )}

      {removingId !== null && (
        <div className="mt-3 space-y-3 rounded-xl bg-bad-tint p-3">
          <Field label="Reason for removing this transaction (required)" htmlFor="salary-remove-reason">
            <input
              id="salary-remove-reason"
              className={inputCls}
              value={removeReason}
              onChange={(e) => setRemoveReason(e.target.value)}
              placeholder="e.g. Entered twice"
              maxLength={500}
            />
          </Field>
          <p className="text-[12px] text-ink-2">The payslip is reissued marked Revised, and the reason is kept in the history.</p>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setRemovingId(null)} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" onClick={() => handleRemove(removingId)} disabled={saving || !removeReason.trim()}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Trash2 className="h-3.5 w-3.5" aria-hidden />}
              Remove transaction
            </Button>
          </div>
        </div>
      )}

      {adding && (
        <div className="mt-3 space-y-3 rounded-xl bg-sunken p-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date paid" htmlFor="salary-paid-on">
              <input id="salary-paid-on" type="date" className={inputCls} value={paidOn} max={todayPk()} onChange={(e) => setPaidOn(e.target.value)} />
            </Field>
            <Field label="Amount (₨)" htmlFor="salary-amount" hint={`Balance: ${formatPkr(data.balance)}`}>
              <input
                id="salary-amount"
                type="number"
                inputMode="decimal"
                min={0.01}
                step="0.01"
                className={inputCls}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
              />
            </Field>
            <Field label="Method" htmlFor="salary-method">
              <Select id="salary-method" value={method} onChange={(v) => setMethod(v as SalaryPaymentMethod)}>
                {SALARY_PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reference (optional)" htmlFor="salary-reference">
              <input
                id="salary-reference"
                className={inputCls}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Cheque or transfer no."
                maxLength={120}
              />
            </Field>
          </div>
          <Field label="Notes (optional)" htmlFor="salary-notes">
            <input id="salary-notes" className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
          </Field>
          {overBalance && <p className="text-[12px] text-bad">That is more than the balance of {formatPkr(data.balance)}.</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={resetForm} disabled={saving}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={handleRecord} disabled={saving || !amountValid || overBalance || !paidOn}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
              Record transaction
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
