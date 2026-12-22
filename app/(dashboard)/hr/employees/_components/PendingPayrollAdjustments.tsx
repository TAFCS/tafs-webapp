"use client";

import { useEffect, useState } from "react";
import { ArrowRightCircle } from "lucide-react";
import { hrService, PayrollAdjustment } from "@/lib/hr.service";
import { usePayrollAccess } from "@/hooks/use-payroll-access";

/**
 * TAFSD-726: adjustments carried to a payroll that hasn't been generated yet,
 * so they're visible before next month's run exists. Renders nothing when
 * there are none, or when the viewer can't open payroll.
 */
export function PendingPayrollAdjustments({ employeeId }: { employeeId: number }) {
  const access = usePayrollAccess();
  const canView = access.can("view");
  const [rows, setRows] = useState<PayrollAdjustment[]>([]);

  useEffect(() => {
    if (!canView) return;
    let cancelled = false;
    hrService
      .getPendingPayrollAdjustments(employeeId)
      .then((r) => {
        if (!cancelled) setRows(r);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [employeeId, canView]);

  if (!canView || rows.length === 0) return null;
  return (
    <div className="mt-6 border-t border-zinc-100 pt-6 dark:border-zinc-800">
      <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2 flex items-center gap-1.5">
        <ArrowRightCircle className="h-3.5 w-3.5 text-sky-500" /> Waiting for a later payroll
      </p>
      <ul className="space-y-1.5">
        {rows.map((a) => (
          <li key={a.id} className="flex items-start justify-between gap-3 text-sm">
            <span className="min-w-0">
              <span className="font-semibold">{a.kind_label}</span>{" "}
              <span className="text-xs text-zinc-500">in the {a.apply_month} payroll · {a.reason}</span>
            </span>
            <span className={`font-bold whitespace-nowrap ${a.amount < 0 ? "text-rose-600" : "text-emerald-600"}`}>
              {a.amount < 0 ? "−" : "+"}₨ {Math.abs(a.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
