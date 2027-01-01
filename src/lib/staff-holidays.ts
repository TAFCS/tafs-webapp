export type HolidayEmployee = {
  id: number;
  campus_id: number;
  full_name: string | null;
  employee_code: string | null;
  department_id: number | null;
  departments: { name: string } | null;
  staff_category_id: number | null;
  staff_categories: { name: string } | null;
  segment_id: number | null;
  segments: { name: string } | null;
  job_title: string | null;
  employment_type: string | null;
  employment_subtype: string | null;
  days_per_week: number | null;
  check_in_source: string | null;
};

export const staffFields = {
  department_id: "Department",
  staff_category_id: "Subdepartment / staff category",
  segment_id: "Segment",
  job_title: "Job title",
  employment_type: "Employment type",
  employment_subtype: "Employment subtype",
  days_per_week: "Days per week",
  check_in_source: "Check-in method",
  id: "Individual staff",
};

export type Field = keyof typeof staffFields;
export type Picks = Partial<Record<Field, string[]>>;
export const fields = Object.keys(staffFields) as Field[];

export function staffLabel(e: HolidayEmployee, field: Field) {
  switch (field) {
    case "id": return [e.full_name || "Employee #" + e.id, e.employee_code].filter(Boolean).join(" · ");
    case "department_id": return e.departments?.name || "Department #" + e.department_id;
    case "staff_category_id": return e.staff_categories?.name || "Category #" + e.staff_category_id;
    case "segment_id": return e.segments?.name || "Segment #" + e.segment_id;
    default: return String(e[field]).replaceAll("_", " ");
  }
}

export function matchingStaff(staff: HolidayEmployee[], campuses: number[], picks: Picks, except?: Field) {
  return staff.filter(e => campuses.includes(e.campus_id) && fields.every(field =>
    field === except || !picks[field]?.length || picks[field]?.includes(String(e[field]))));
}

export function staffSelection(staff: HolidayEmployee[], campuses: number[], picks: Picks, restricted: boolean) {
  const matches = matchingStaff(staff, campuses, picks);
  const individual = restricted || fields.some(f => f !== "department_id" && f !== "staff_category_id" && picks[f]?.length);
  const department_ids = (picks.department_id || []).map(Number);
  const staff_category_ids = (picks.staff_category_id || []).map(Number);
  const groups = new Set(matches.map(e => [
    e.campus_id, department_ids.length ? e.department_id : "", staff_category_ids.length ? e.staff_category_id : "",
  ].join("/")));
  return {
    matches, targets: individual ? matches.length : groups.size,
    payload: { campus_ids: campuses, department_ids, staff_category_ids, individual, employee_ids: matches.map(e => e.id) },
  };
}
