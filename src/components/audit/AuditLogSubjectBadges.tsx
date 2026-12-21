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

/** "#30200, #30199, #30198 and 17 more": up to `max` labels, then a count. */
function listOf(labels: string[], max: number) {
  const shown = labels.slice(0, max).join(", ");
  return labels.length > max ? `${shown} and ${labels.length - max} more` : shown;
}

/**
 * Who or what a Home activity row touched, as one quiet line: staff by name
 * and code, otherwise record numbers, then the students' CC numbers.
 */
export function AuditLogSubjects({
  employees = [],
  entityIds = [],
  studentIds = [],
  max = 3,
}: {
  employees?: AuditEmployeeSubject[];
  entityIds?: string[];
  studentIds?: number[];
  max?: number;
}) {
  const parts =
    employees.length > 0
      ? [listOf(employees.map((e) => [e.name, e.code].filter(Boolean).join(" ") || `#${e.id}`), max)]
      : [entityIds.length > 0 ? listOf(entityIds.map((id) => `#${id}`), max) : "", studentIds.length > 0 ? listOf(studentIds.map((cc) => `C.C. # ${cc}`), max) : ""].filter(Boolean);
  if (parts.length === 0) return null;
  const text = parts.join(" · ");
  return (
    <p className="mt-0.5 truncate text-[12px] tabular-nums text-ink-3" title={text}>
      {text}
    </p>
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
    return <span className="text-[12px] font-medium tabular-nums text-brand">C.C. # {log.student_id}</span>;
  }

  return <span className="text-[12px] tabular-nums text-ink-3">#{log.entity_id}</span>;
}
