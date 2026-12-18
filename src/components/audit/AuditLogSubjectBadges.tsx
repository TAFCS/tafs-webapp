"use client";

import type { AuditLog } from "@/lib/audit-logs.service";
import { isEmployeeAuditLog } from "@/lib/audit-entity";

export type AuditEmployeeSubject = {
  id: string;
  name?: string | null;
  code?: string | null;
};

export function employeeSubjectFromLog(log: AuditLog): AuditEmployeeSubject | null {
  if (!isEmployeeAuditLog(log)) return null;
  return {
    id: log.employee_id != null ? String(log.employee_id) : log.entity_id,
    name: log.employee_name,
    code: log.employee_code,
  };
}

const chip = "inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-[11px] tabular-nums";

/** Compact name + code chips for dashboard activity rows. */
export function AuditLogSubjectBadges({
  employees = [],
  entityIds = [],
  studentIds = [],
  max = 5,
}: {
  employees?: AuditEmployeeSubject[];
  entityIds?: string[];
  studentIds?: number[];
  max?: number;
}) {
  if (employees.length > 0) {
    const shown = employees.slice(0, max);
    return (
      <div className="mt-1 flex flex-wrap gap-1">
        {shown.map((emp) => (
          <span key={emp.id} className={`${chip} bg-fill text-ink-2`}>
            {emp.name ? <span className="text-ink">{emp.name}</span> : null}
            {emp.code ? <span className="font-medium">{emp.code}</span> : null}
            <span className="text-ink-3">#{emp.id}</span>
          </span>
        ))}
        {employees.length > max && <span className={`${chip} bg-fill text-ink-3`}>+{employees.length - max} more</span>}
      </div>
    );
  }

  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {entityIds.slice(0, max).map((id) => (
        <span key={id} className={`${chip} bg-fill text-ink-3`}>
          #{id}
        </span>
      ))}
      {entityIds.length > max && <span className={`${chip} bg-fill text-ink-3`}>+{entityIds.length - max} more</span>}
      {studentIds.slice(0, 3).map((cc) => (
        <span key={cc} className={`${chip} bg-brand-tint font-medium text-brand`}>
          CC {cc}
        </span>
      ))}
    </div>
  );
}

/** Inline subject label for a single attendance activity row. */
export function AuditLogSubjectLine({ log }: { log: AuditLog }) {
  const emp = employeeSubjectFromLog(log);
  if (emp?.name || emp?.code) {
    return (
      <span className="text-[12px] tabular-nums text-ink-2">
        {emp.name ? <span className="font-medium text-ink">{emp.name}</span> : null}
        {emp.name && emp.code ? " · " : null}
        {emp.code ? <span>{emp.code}</span> : null}
        {(emp.name || emp.code) && emp.id ? (
          <>
            {" · "}
            <span className="text-ink-3">#{emp.id}</span>
          </>
        ) : null}
      </span>
    );
  }

  if (log.student_id) {
    return <span className="text-[12px] font-medium tabular-nums text-brand">CC {log.student_id}</span>;
  }

  return <span className="text-[12px] tabular-nums text-ink-3">#{log.entity_id}</span>;
}
