import type { HolidayEmployee } from "./staff-holidays";
import api from './api';
import { serializeIds } from '@/components/filters/filter-params';
import { todayPk } from "@/lib/report-url-params";

function downloadBlob(data: BlobPart, filename: string): void {
  const url = window.URL.createObjectURL(new Blob([data]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export type CheckInSource = 'FIXED' | 'TIMETABLE';

// TAFSD-275: PERMANENT and FAMILY were collapsed into ACTIVE (2026-10-08) and
// dropped from the backend enum (2026-10-09). The subtype carries the finer kind.
export type EmployeeStatus = 'ACTIVE' | 'TERMINATED' | 'LEFT';

export const EMPLOYEE_STATUS_OPTIONS: { value: EmployeeStatus; label: string }[] = [
  { value: 'ACTIVE', label: 'ACTIVE' },
  { value: 'LEFT', label: 'LEFT' },
  { value: 'TERMINATED', label: 'TERMINATED' },
];

// TAFSD-275: sub-status under ACTIVE. Null is a valid state (not yet classified).
// FAMILY was retired on 2026-10-09 — family staff are PERMANENT.
// TAFSD-321: CONTRACTUAL staff are never made permanent by length of service.
export type EmploymentSubtype = 'PERMANENT' | 'NON_PERMANENT' | 'CONTRACTUAL';

export const EMPLOYMENT_SUBTYPE_OPTIONS: { value: EmploymentSubtype; label: string }[] = [
  { value: 'PERMANENT', label: 'PERMANENT' },
  { value: 'NON_PERMANENT', label: 'NON-PERMANENT' },
  { value: 'CONTRACTUAL', label: 'CONTRACTUAL' },
];

export function employmentSubtypeLabel(subtype: EmploymentSubtype | string | null | undefined): string {
  return EMPLOYMENT_SUBTYPE_OPTIONS.find((o) => o.value === subtype)?.label ?? String(subtype ?? '');
}

export function employeeStatusBadgeClass(status: EmployeeStatus | string | null | undefined): string {
  switch (status) {
    case 'ACTIVE':
      return 'bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900';
    case 'LEFT':
      return 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700';
    case 'TERMINATED':
      return 'bg-rose-50 text-rose-700 border-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900';
    default:
      return 'bg-zinc-50 text-zinc-500 border-zinc-100 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700';
  }
}

export function employmentSubtypeBadgeClass(subtype: EmploymentSubtype | string | null | undefined): string {
  switch (subtype) {
    case 'PERMANENT':
      return 'bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900';
    case 'NON_PERMANENT':
      return 'bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900';
    case 'CONTRACTUAL':
      return 'bg-violet-50 text-violet-700 border-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900';
    default:
      return 'bg-zinc-50 text-zinc-500 border-zinc-100 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700';
  }
}

export const CHECK_IN_SOURCE_OPTIONS: { value: CheckInSource; label: string; description: string }[] = [
  { value: 'FIXED', label: 'Fixed times', description: 'Use reporting/leaving times on this profile' },
  { value: 'TIMETABLE', label: 'Derived from timetable', description: 'Earliest/latest teaching block that weekday' },
];

/** Stable codes used by timetable/Saturday logic (seeded categories). */
export const TEACHER_CATEGORY_CODES = new Set(['TEACHER', 'ASSISTANT_TEACHER']);

export interface StaffCategory {
  id: number;
  department_id: number;
  code: string;
  name: string;
  description: string | null;
  employee_code_dep?: string | null;
  _count?: { employee_profiles: number };
}

export interface SegmentClass {
  id: number;
  description: string;
  class_code: string;
  academic_system: string;
  campuses?: { id: number; campus_name: string }[];
}

export interface SegmentStaff {
  id: number;
  employee_code: string | null;
  full_name: string | null;
  job_title: string | null;
  photo_url: string | null;
  campus_id: number | null;
  campus_name: string | null;
  is_direct_segment_member: boolean;
  assigned_classes: string[];
}

export interface Segment {
  id: number;
  code: string;
  name: string;
  display_order: number;
  /** Campuses that run this segment. Undefined on older payloads; see `segmentsForCampus`. */
  campus_ids?: number[];
  classes?: SegmentClass[];
  staff?: SegmentStaff[];
  _count?: { classes: number; employee_profiles: number };
}

/** Which segments a campus runs. `segment_ids: null` means nothing is configured yet. */
export interface CampusSegmentMapEntry {
  campus_id: number;
  campus_code: string;
  campus_name: string;
  segment_ids: number[] | null;
}

export interface AvailableClass {
  id: number;
  description: string;
  class_code: string;
  academic_system: string;
  segment_id: number | null;
  campus_classes?: {
    campus_id: number;
    campuses: {
      id: number;
      campus_name: string;
    };
  }[];
}

/** Trim text; return null when empty so PATCH payloads can clear optional fields. */
export function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function optionalId(value: string): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function formatStaffCategory(
  category: Pick<StaffCategory, 'name'> | string | null | undefined,
): string | null {
  if (!category) return null;
  if (typeof category === 'string') return category.replace(/_/g, ' ').toUpperCase();
  return category.name;
}

/** What GET /hr/employees/picker returns: the identity and org fields of EmployeeProfile, and a pay flag. */
export type EmployeePickerRow = Pick<
  EmployeeProfile,
  | 'id'
  | 'full_name'
  | 'employee_code'
  | 'job_title'
  | 'photo_url'
  | 'employment_status'
  | 'campus_id'
  | 'department_id'
  | 'staff_category_id'
  | 'segment_id'
> & {
  has_monthly_pay: boolean;
  users?: { full_name: string } | null;
  campuses?: { id: number; campus_name: string } | null;
  departments?: { id: number; name: string } | null;
  staff_categories?: { id: number; name: string; code: string } | null;
  segments?: { id: number; code: string; name: string; display_order: number } | null;
  employee_class_section_assignments?: {
    id: number;
    class_id: number;
    section_id: number;
    classes?: { description: string; class_code: string; segment_id: number | null };
    sections?: { description: string };
  }[];
};

/** TAFSD-777: one subject of a class/section assignment. */
export interface AssignmentSubject {
  subject_id: number;
  subjects?: { id: number; name: string; code: string | null };
}

export interface SubjectOption {
  id: number;
  name: string;
  code: string | null;
  is_active: boolean;
}

/** TAFSD-777: Subjects choices per class for the employee form. */
export interface AssignmentSubjectOptions {
  academic_year: string;
  /** Every active subject; also the choices of a class with no tree. */
  catalogue: SubjectOption[];
  classes: { class_id: number; source: "TREE" | "CATALOGUE"; subjects: SubjectOption[] }[];
}

export interface EmployeeProfile {
  id: number;
  user_id: string | null;
  cnic: string | null;
  join_date: string | null;
  employment_type: string | null;
  employment_status: EmployeeStatus;
  /** TAFSD-275: sub-status under ACTIVE. Null for LEFT / TERMINATED or unclassified. */
  employment_subtype?: EmploymentSubtype | null;
  /** Last day worked (ISO); only set for LEFT / TERMINATED employees. */
  date_of_leaving?: string | null;
  department_id: number | null;
  reporting_manager_id: number | null;
  // Extended fields
  employee_code: string | null;
  employee_code_dep: string | null;
  employee_code_number: string | null;
  full_name: string | null;
  father_name: string | null;
  mother_name: string | null;
  date_of_birth: string | null;
  address: string | null;
  personal_phone: string | null;
  secondary_phone: string | null;
  personal_email: string | null;
  job_title: string | null;
  staff_category_id: number | null;
  segment_id: number | null;
  job_description: string | null;
  notes: string | null;
  reporting_time: string | null;
  leaving_time: string | null;
  check_in_source: CheckInSource;
  late_relaxation_minutes: number | null;
  monthly_pay: number | null;
  last_increment_at?: string | null;
  increment_cycle_months?: number | null;
  payroll_enabled?: boolean;
  /** TAFSD-278: payroll skips that scheme for this employee. */
  eobi_exempt?: boolean;
  sessi_exempt?: boolean;
  /** TAFSD-437: payroll makes no attendance deductions for this employee. */
  always_full_pay?: boolean;
  campus_id: number | null;
  days_per_week: number | null;
  photo_url: string | null;
  father_photo_url?: string | null;
  father_cnic?: string | null;
  mother_photo_url?: string | null;
  mother_cnic?: string | null;
  spouse_name?: string | null;
  spouse_cnic?: string | null;
  spouse_photo_url?: string | null;
  account_number: string | null;
  bank_name: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relationship: string | null;
  // Relations
  users?: {
    id: string;
    username?: string;
    full_name: string;
    role: string;
    email: string;
    is_active: boolean;
    campus_id?: number | null;
    allowed_class_ids?: number[];
  } | null;
  departments?: Department | null;
  staff_categories?: StaffCategory | null;
  segments?: Segment | null;
  campuses?: { id: number; campus_name: string } | null;
  reporting_manager?: {
    id: number;
    full_name: string | null;
    employee_code?: string | null;
    users?: { full_name: string } | null;
  } | null;
  employee_class_section_assignments?: {
    id: number;
    /** TAFSD-777: the campus this class/section is taught at; normally the home campus. */
    campus_id: number;
    campuses?: { id: number; campus_name: string; campus_code: string };
    class_id: number;
    section_id: number;
    classes?: {
      description: string;
      class_code: string;
      segment_id: number | null;
      segments?: { id: number; code: string; name: string; display_order: number } | null;
    };
    sections?: { description: string };
    /** TAFSD-777: the subjects taught in this class/section. None = "All subjects". */
    subjects?: AssignmentSubject[];
  }[];
  device_user_mappings?: {
    id: number;
    device_sn: string;
    device_pin: string;
    is_active: boolean;
  }[];
  employee_previous_employers?: EmployeePreviousEmployer[];
}

export type SalaryIncrementMode = "PERCENTAGE" | "FIXED_AMOUNT";
export interface SalaryIncrementSettings { id: number; default_cycle_months: number; upcoming_window_days: number; }
export type SalaryIncrementStatusCode = "DUE" | "UPCOMING" | "OK" | "MISSING_ANCHOR";
export interface SalaryIncrementDueRow { /** Start date of an increment already waiting for this employee. */ scheduled_from?: string | null; employee_id: number; name: string | null; employee_code: string | null; monthly_pay: number | null; join_date: string | null; last_increment_at: string | null; campus: string | null; department: string | null; segment: string | null; staff_category?: string | null; employment_type?: string | null; cycle_months: number; next_due_date: string | null; months_remaining: number | null; status: SalaryIncrementStatusCode; }
export interface SalaryIncrementEmployeeStatus { cycle_months: number; anchor_date: string | null; next_due_date: string | null; months_remaining: number | null; days_remaining: number | null; status: SalaryIncrementStatusCode; }
export interface SalaryIncrementPayload { employee_ids: number[]; mode: SalaryIncrementMode; percentage?: number; fixed_amount?: number; effective_from: string; notes?: string; }
export interface SalaryIncrementPreview extends SalaryIncrementDueRow { employee_name?: string | null; previous_pay?: number; new_pay?: number; annual_pay_before?: number; annual_pay_after?: number; increment_amount?: number; error?: string; }
export interface SalaryIncrementHistory { /** Still waiting for its start date. */ scheduled?: boolean; id: number; mode: SalaryIncrementMode; percentage: string | null; fixed_amount: string | null; previous_pay: string; new_pay: string; cycle_months_used?: number; effective_from: string; applied_at: string; applied_by: string | null; notes: string | null; bulk_batch_id?: string | null; }
export interface SalaryIncrementAnalyticsRecord { id: number; employee_id: number; employee_name: string | null; employee_code: string | null; campus: string | null; department: string | null; mode: SalaryIncrementMode; percentage: number | null; fixed_amount: number | null; previous_pay: number; new_pay: number; increment_amount: number; increment_percent: number | null; annual_impact: number; effective_from: string | null; applied_at: string; applied_by: string | null; notes: string | null; bulk_batch_id: string | null; }
export interface ScheduledSalaryIncrement { id: number; employee_id: number; employee_name: string | null; employee_code: string | null; employment_status: string; campus: string | null; department: string | null; mode: SalaryIncrementMode; percentage: number | null; fixed_amount: number | null; previous_pay: number; new_pay: number; effective_from: string; scheduled_by: string | null; notes: string | null; }
export interface SalaryIncrementAnalytics { summary: { total_increments: number; due_count: number; monthly_payroll_increase: number; annual_payroll_impact: number; average_increment_amount: number; average_increment_percent: number; }; records: SalaryIncrementAnalyticsRecord[]; }

export interface EmployeePreviousEmployer {
  id: number;
  employee_id: number;
  employer_name: string | null;
  location: string | null;
  job_title: string | null;
  employed_from: string | null;
  employed_to: string | null;
  reason_for_leaving: string | null;
}

export interface EmployeePreviousEmployerPayload {
  id?: number;
  employer_name: string;
  location?: string | null;
  job_title?: string | null;
  employed_from?: string | null;
  employed_to?: string | null;
  reason_for_leaving?: string | null;
}

export interface EmployeeCreatePayload {
  user_id?: string | null;
  cnic?: string | null;
  join_date?: string | null;
  employment_type?: string | null;
  employment_status?: EmployeeStatus;
  employment_subtype?: EmploymentSubtype | null;
  department_id?: number | null;
  reporting_manager_id?: number | null;
  employee_code?: string | null;
  employee_code_dep?: string | null;
  employee_code_number?: string | null;
  full_name?: string | null;
  father_name?: string | null;
  mother_name?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  personal_phone?: string | null;
  secondary_phone?: string | null;
  personal_email?: string | null;
  job_title?: string | null;
  staff_category_id?: number | null;
  segment_id?: number | null;
  job_description?: string | null;
  notes?: string | null;
  reporting_time?: string | null;
  leaving_time?: string | null;
  check_in_source?: CheckInSource;
  late_relaxation_minutes?: number;
  monthly_pay?: number | null;
  payroll_enabled?: boolean;
  eobi_exempt?: boolean;
  sessi_exempt?: boolean;
  always_full_pay?: boolean;
  campus_id?: number | null;
  days_per_week?: number;
  photo_url?: string | null;
  father_photo_url?: string | null;
  father_cnic?: string | null;
  mother_photo_url?: string | null;
  mother_cnic?: string | null;
  spouse_name?: string | null;
  spouse_cnic?: string | null;
  spouse_photo_url?: string | null;
  account_number?: string | null;
  bank_name?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  emergency_contact_relationship?: string | null;
  /**
   * TAFSD-777: `subject_ids` [] = "All subjects". Leave it out to keep what the
   * (class, section) already has.
   */
  /** TAFSD-777: campus_id omitted = the link's saved campus, or the home campus for a new one. */
  class_section_assignments?: { campus_id?: number; class_id: number; section_id: number; subject_ids?: number[] }[];
  /**
   * Create the portal login together with the profile (or attach one on edit).
   * The backend writes both in one transaction, so a rejected write no longer
   * leaves the username burned behind it.
   */
  portal_account?: {
    username: string;
    password: string;
    role?: string;
    campus_id?: number;
  };
  packIds?: string[];
  tileGrants?: { tileId: string; allow: boolean; note?: string }[];
  previous_employers?: EmployeePreviousEmployerPayload[];
  /** TAFSD-377: create only — saved with the employee, part of the ONBOARDED period. */
  work_schedule?: WorkScheduleDay[];
  day_timings?: EmployeeDayTiming[];
}

export interface EmployeeAccountUpdatePayload {
  email?: string;
  role?: string;
  campus_id?: number | null;
  is_active?: boolean;
  allowed_class_ids?: number[];
}

export interface Department {
  id: number;
  name: string;
  description: string | null;
  staff_categories?: StaffCategory[];
  _count?: { employee_profiles: number };
}

export interface PolicyRule {
  id: number;
  policy_set_id: number;
  rule_type: string;
  value_json: any;
  applies_to: string | null;
  description: string | null;
}

export interface PolicySet {
  id: number;
  campus_id: number;
  academic_year: string;
  effective_from: string;
  description: string | null;
  hr_policy_rules?: PolicyRule[];
}

/** Wording changed in the preview, for one send. */
export type ChangedNotice = { notice_title?: string; notice_body?: string };

export interface CalendarNoticePreview {
  /** The wording with its {variables}, and a sample student's values for them. */
  title: string;
  body: string;
  vars: Record<string, string>;
  disabled: boolean;
  can_edit: boolean;
  students: number;
  already_told: number;
}

export interface CalendarNotificationReport {
  attempted: number;
  notified: number;
  already_notified: number;
  skipped_no_family: number;
  failed: number;
  failures: Array<{
    student_cc: number;
    family_id?: number;
    student_name?: string | null;
    reason: string;
  }>;
}

export interface CalendarNotificationHistoryItem extends CalendarNotificationReport {
  id: number | null;
  calendar_day_id: number | null;
  campus_id: number;
  date: string;
  day_type: string;
  alert_type: string;
  description: string | null;
  summary: string | null;
  created_by: string | null;
  created_at: string | null;
  source: "saved" | "reconstructed";
}

export interface CalendarDay {
  id: number;
  campus_id: number;
  date: string;
  day_type: string; // 'WORKDAY' | 'HOLIDAY' | 'WEEKEND'
  description: string | null;
  applies_to: string;
  class_id?: number | null;
  section_id?: number | null;
  department_id?: number | null;
  staff_category_id?: number | null;
  employee_id?: number | null;
  classes?: { id: number; description: string; class_code: string } | null;
  sections?: { id: number; description: string } | null;
  departments?: { id: number; name: string } | null;
  staff_categories?: StaffCategory | null;
  employee?: { id: number; full_name: string | null; employee_code: string | null } | null;
  /** TAFSD-919: a staff holiday that is part of the summer or winter vacation. */
  is_vacation?: boolean;
  /** TAFSD-919: a staff holiday that is a public holiday, paid in full even inside a vacation. */
  is_public_holiday?: boolean;
  /** Present on create/update/delete responses only, when the follow-up attendance re-sync failed. */
  sync_warning?: string | null;
  /** Present on create/update responses only, when this entry has no effect due to a mandatory Saturday override. */
  conflict_warning?: string | null;
  /** Present on student create/update responses — family notification delivery summary. */
  notification_report?: CalendarNotificationReport | null;
  notification_warning?: string | null;
}

export interface WorkScheduleDay {
  id?: number;
  day_of_week: number;
  is_working: boolean;
}

/** TAFSD-363: one weekday's own timings ("HH:MM"); a null side uses the normal time. */
export interface EmployeeDayTiming {
  day_of_week: number;
  reporting_time: string | null;
  leaving_time: string | null;
}

export interface EmployeeDayTimings {
  employee_id: number;
  reporting_time: string | null;
  leaving_time: string | null;
  days: EmployeeDayTiming[];
}

/** The timings recorded on a progression period (TAFSD-363). */
export interface EmployeeTimingsSnapshot {
  check_in_source: string | null;
  reporting_time: string | null;
  leaving_time: string | null;
  late_relaxation_minutes: number | null;
  days_per_week: number | null;
  working_days: number[] | null;
  day_timings: EmployeeDayTiming[];
}

export interface EmployeeWorkSchedule {
  employee_id: number;
  days_per_week: number | null;
  has_custom_schedule: boolean;
  days: WorkScheduleDay[];
}

export interface HolidaySyncResult {
  students: number;
  staff: number;
  cleared_students: number;
  cleared_staff: number;
  skipped_manual: number;
}

export interface BulkCalendarCreateResult {
  campuses_total: number;
  created: number;
  skipped: number;
  failed: number;
  errors: { campus_id: number; message: string }[];
  sync_failed: number;
  notification_report?: CalendarNotificationReport | null;
  notification_warning?: string | null;
}

/** TAFSD-761: result of one student holiday save across campuses, classes and sections. */
export interface ScopedCalendarCreateResult {
  targets_total: number;
  /** Counts below are entries: targets × days. */
  days_total: number;
  created: number;
  skipped: number;
  failed: number;
  errors: { campus_id: number; class_id: number | null; section_id: number | null; message: string }[];
  /** Picked combinations the campus doesn't run; nothing was written for them. */
  not_offered: { campus_id: number; class_id: number; section_ids: number[] | null }[];
  notification_report?: CalendarNotificationReport | null;
  notification_warning?: string | null;
}

export interface EmployeeCalendarDaysResult {
  employees_total: number;
  dates_total: number;
  created: number;
  skipped: number;
  failed: number;
  applied: Array<{
    employee_id: number;
    employee_name?: string | null;
    date: string;
    day_type: "HOLIDAY" | "WORKDAY";
    description?: string | null;
  }>;
  skipped_details: Array<{
    employee_id: number;
    employee_name?: string | null;
    date: string;
    reason: string;
    existing_day_type?: string | null;
    existing_description?: string | null;
  }>;
  errors: { employee_id: number; date: string; message: string }[];
  conflicts: { employee_id: number; date: string; message: string }[];
  sync_failed: { campus_id: number; date: string }[];
}

export interface ClassAttendanceMode {
  id: number;
  class_id: number;
  mode: string; // 'BIOMETRIC_DAILY' | 'ROLL_CALL_SESSION'
  classes?: {
    description: string;
    class_code: string;
  };
}

export type PayrollRunStatus = 'DRAFT' | 'FINALIZED';
export type DayClassification = 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'EXCUSED' | 'SICK_LEAVE' | 'CASUAL_LEAVE' | 'ANNUAL_LEAVE' | 'UNPAID_LEAVE' | 'UNRESOLVED' | 'DAY_OFF';

/** TAFSD-471/472: deduction types that can be switched off on a payroll run. */
export type DeductionKind = 'ABSENCE' | 'HALF_DAY' | 'LATE' | 'EARLY_LEAVE' | 'BREAK' | 'VACATION';

export interface DeductionWaivers {
  types: DeductionKind[];
  days: Record<string, DeductionKind[]>;
  reasons: Record<string, string>;
}

export interface DayBreakdownEntry {
  date: string;
  /** TAFSD-472: deductions switched off on this day, on this payroll run only. */
  waived_deductions?: DeductionKind[];
  waiver_reason?: string;
  /** TAFSD-919: a vacation day paid at this share of a normal day (under 10 months of service). */
  vacation_pay_percent?: number;
  is_working_day: boolean;
  day_type: string | null;
  day_description: string | null;
  classification: DayClassification;
  check_in_at: string | null;
  check_out_at: string | null;
  break_minutes: number;
  late_minutes: number;
  /** TAFSD-434: minutes checked out before the leaving time. Absent on runs generated before. */
  early_leave_minutes?: number;
  source: 'MANUAL' | 'BIOMETRIC' | 'SYSTEM' | 'LEAVE' | null;
  segments?: { type: string; start: string; end: string; isMissingOut?: boolean; reason?: string | null }[];
  /** Raw device punches, kept even when a manual override replaces them. Absent on runs generated before this field existed. */
  punches?: DayPunch[];
  /** Name of whoever last overrode the day, and when. */
  overridden_by?: string | null;
  overridden_at?: string | null;
  /** TAFSD-500: on the cycle's first day, when it's an off day — the nearest working day before the cycle (previous cycle). */
  prev_working_day?: OutsideWorkingDay | null;
  /** TAFSD-500: on the cycle's last day, when it's an off day — the nearest working day after the cycle (next cycle). */
  next_working_day?: OutsideWorkingDay | null;
}

/** TAFSD-500: a working day just outside the payroll cycle, which the sandwich rule judged against. */
export interface OutsideWorkingDay {
  date: string;
  classification: DayClassification;
  is_working_day: true;
  check_in_at: string | null;
  check_out_at: string | null;
  punches: DayPunch[];
}

export interface DayPunch {
  at: string;
  device_sn: string;
  device_name: string;
  campus_code: string | null;
}

/**
 * Fields shared by a full payroll-run employee line and the lighter,
 * payroll-run-independent attendance matrix line (see getAttendanceMatrix
 * below). PayrollLineDetailModal and PayrollMatrixView are built against
 * this base so both contexts can reuse them without pulling in $ figures.
 */
/** Multi-select filters are comma-separated id lists (see serializeIds). */
export interface AttendanceMatrixParams {
  campus_id?: string;
  department_id?: string;
  segment_id?: string;
  staff_category_id?: string;
  /** Keyword search: every word must match name, code, CNIC or role. */
  search?: string;
  period_start: string;
  period_end: string;
  page?: number;
  limit?: number;
}

export interface AttendanceLineBase {
  employee_id: number;
  /** Only present on attendance-matrix lines, which can span multiple campuses. */
  campus_id?: number;
  campus_name?: string;
  /** No monthly_pay set — payroll doesn't apply to them, but still worth flagging. */
  has_salary: boolean;
  /** No active device_user_mappings row — can never record biometric attendance. */
  is_mapped: boolean;
  /** Mapped to a device, but zero scans in the period. */
  has_punches: boolean;
  present_days: number;
  late_days: number;
  half_days: number;
  absent_days: number;
  excused_days: number;
  unpaid_leave_days?: number;
  unresolved_days: number;
  total_break_minutes: number;
  total_late_minutes: number;
  /** TAFSD-434. Absent on lines from before the column existed. */
  total_early_leave_minutes?: number;
  daily_breakdown: DayBreakdownEntry[];
  employee_profiles?: {
    id: number;
    full_name: string | null;
    employee_code: string | null;
    job_title: string | null;
    photo_url: string | null;
  };
  /** Attendance-matrix lines only. LEFT / TERMINATED appear when they left during the cycle. */
  employment_status?: string;
  /** Who joined / left inside the cycle, and which days count. Payroll-run lines carry it since TAFSD-476. */
  tenure?: CycleTenure;
}

/** Tenure inside one cycle (dates YYYY-MM-DD, windows inclusive). Days outside every window are off the roll. */
export interface CycleTenure {
  windows: { start: string; end: string }[];
  in_tenure_days: number;
  period_days: number;
  joined_on: string | null;
  left_on: string | null;
  rejoined: boolean;
}

export type OvertimeRateType = 'PER_MINUTE' | 'PER_HOUR' | 'PER_DAY';

export interface PayrollSettlement {
  id: number;
  payroll_run_line_id: number;
  overtime_rate_type: OvertimeRateType | null;
  overtime_rate_amount: number | null;
  overtime_minutes: number;
  overtime_reward_amount: number;
  /** Internal bookkeeping only — never rendered on the payslip. Still returned here for admin visibility. */
  cash_bonus_amount: number;
  net_paid: number;
  payslip_pdf_url: string | null;
  settled_at: string;
  settled_by: string;
  settlement_notes: string | null;
}

export type PayrollFlagType = 'SANDWICH' | 'CONSECUTIVE_LATE';
export type PayrollFlagStatus = 'PENDING' | 'APPLIED' | 'EXEMPTED';

export interface PayrollFlag {
  id: number;
  payroll_run_id: number;
  employee_id: number;
  flag_type: PayrollFlagType;
  anchor_date: string;
  dates: string[];
  deduction_days: number;
  deduction_amount: number;
  status: PayrollFlagStatus;
  decided_by: string | null;
  decided_at: string | null;
}

export interface PayrollRunLine extends AttendanceLineBase {
  id: number;
  payroll_run_id: number;
  scheduled_working_days: number;
  total_calendar_days: number;
  total_overtime_minutes: number;
  overtime_days: number;
  scheduled_minutes_per_day: number;
  monthly_pay: number;
  daily_rate: number;
  per_minute_rate: number;
  absence_deduction: number;
  half_day_deduction: number;
  late_deduction: number;
  /** TAFSD-434: checking out before the leaving time, per minute. */
  early_leave_deduction?: number;
  break_deduction: number;
  sandwich_deduction: number;
  /** TAFSD-919: the share of vacation days not paid while under 10 months of service. */
  vacation_deduction?: number;
  vacation_days?: number;
  /** The share those days were paid at (10-90); null when none, or when they differ. */
  vacation_pay_percent?: number | null;
  /** Pay for the cycle's days off staff: before joining, after leaving, or between leaving and rejoining. */
  after_leaving_deduction?: number;
  /** "Pay full salary": attendance-based deductions are waived for this line. */
  full_pay_override?: boolean;
  /** TAFSD-437: the profile's "always full pay" when this line was computed. */
  always_full_pay?: boolean;
  consecutive_late_deduction: number;
  /** What was actually taken this cycle, including anything carried in (TAFSD-500). */
  eobi_deduction?: number;
  income_tax_deduction?: number;
  /** TAFSD-500: EOBI / income tax owed from last cycle, taken in this one. */
  eobi_carried_in?: number;
  income_tax_carried_in?: number;
  /** TAFSD-500: not taken this cycle (no pay left after attendance cuts); the next cycle takes it. */
  eobi_carried_out?: number;
  income_tax_carried_out?: number;
  security_deposit_deduction?: number;
  loan_deduction?: number;
  /** Employer-side cost, internal bookkeeping only — never shown to the employee. */
  eobi_employer_cost?: number;
  /** Employer-side cost, internal bookkeeping only — never shown to the employee. */
  sessi_employer_cost?: number;
  /** TAFSD-278: the employee's exemptions when this line was computed. */
  eobi_exempt?: boolean;
  sessi_exempt?: boolean;
  /** TAFSD-383: switched off for this line in this cycle only (profile unchanged). */
  eobi_waived?: boolean;
  sessi_waived?: boolean;
  income_tax_waived?: boolean;
  /** TAFSD-471/472: attendance deductions switched off on this run, by type or by day. */
  deduction_waivers?: DeductionWaivers;
  total_deductions: number;
  net_pay: number;
  disbursed_at?: string | null;
  disbursed_by?: string | null;
  disbursement_notes?: string | null;
  finalized_at?: string | null;
  finalized_by?: string | null;
  /** Derived server-side: PENDING (open to regenerate) -> FINALIZED (locked) -> SETTLED (paid). */
  line_status: PayrollLineStatus;
  payroll_settlements?: PayrollSettlement | null;
  payroll_flags?: PayrollFlag[];
  /** TAFSD-726: paid or recovered on top of net pay, in this payroll. */
  adjustments?: PayrollAdjustment[];
  /** TAFSD-814: the salary was paid in transactions. Null when paid in one go. */
  salary_payments?: SalaryPaymentsSummary | null;
}

/** TAFSD-814: a line paid in transactions: how many, paid so far, due, and the balance owed. */
export interface SalaryPaymentsSummary {
  count: number;
  total_paid: number;
  due: number;
  balance: number;
  /** A balance is still owed. */
  partly_paid: boolean;
  /** TAFSD-830: each transaction, oldest first. Missing from an older API. */
  payments?: { id: number; paid_on: string; amount: number; method_label: string }[];
}

export type PayrollAdjustmentKind = 'NPD_RETURN' | 'OVERTIME' | 'DEDUCTION_CORRECTION' | 'OTHER';
export type PayrollAdjustmentStatus = 'PENDING' | 'APPLIED' | 'PAID' | 'CANCELLED';

/** TAFSD-726: + pays the employee, - recovers. APPLIED = on a run, still to pay; PENDING = waiting for a later payroll. */
export interface PayrollAdjustment {
  id: number;
  employee_id: number;
  payroll_run_id: number | null;
  created_on_run_id: number | null;
  apply_period_start: string;
  /** "Nov 2026": the payroll it's paid in. */
  apply_month: string;
  amount: number;
  kind: PayrollAdjustmentKind;
  kind_label: string;
  reason: string;
  status: PayrollAdjustmentStatus;
  paid_at: string | null;
  paid_with_line: boolean;
  /** TAFSD-742: set when it was paid outside payroll. */
  paid_via: PaidOutsideVia | null;
  paid_reference: string | null;
  /** "by IBFT on 2026-11-05, ref TX-1" */
  paid_outside_text: string | null;
  carried_from_id: number | null;
  /** TAFSD-727: pays back NPD; its amount is set by Change NPD. */
  linked_to_npd: boolean;
  /** TAFSD-745: worked out by Recalculate from attendance; its amount and type can't be edited. */
  is_correction?: boolean;
  created_at: string;
}

export type NpdExcessChoice = 'KEEP' | 'RETURN_THIS_RUN' | 'RETURN_NEXT_RUN';

/** TAFSD-742: money already sent to the employee outside payroll. */
export type PaidOutsideVia = 'IBFT' | 'CASH' | 'CHEQUE';
export interface PaidOutside {
  /** YYYY-MM-DD, the day it was sent. */
  paid_on: string;
  paid_via: PaidOutsideVia;
  reference?: string;
}

/** TAFSD-727: what a new NPD monthly amount would do. */
/** TAFSD-745: the attendance deductions a correction recalculates. */
export interface LineCorrectionComponents {
  absence_deduction: number;
  half_day_deduction: number;
  late_deduction: number;
  early_leave_deduction: number;
  break_deduction: number;
  /** TAFSD-919. */
  vacation_deduction: number;
}

/** TAFSD-745: a finalized line worked out again from today's attendance and the let-offs tried. Nothing is saved. */
export interface LineCorrectionPreview {
  run_id: number;
  employee_id: number;
  line_paid: boolean;
  finalized: { components: LineCorrectionComponents; total: number };
  /** As finalized, or as the latest correction left it: what the difference is measured from. */
  current: { components: LineCorrectionComponents; total: number; waivers: DeductionWaivers; correction_id: number | null };
  proposed: { components: LineCorrectionComponents; total: number; waivers: DeductionWaivers };
  /** + pays the employee more, - recovers. */
  difference: number;
  summary: string;
  corrections: number;
  /** The line's attendance as it is today, to show day by day. */
  attendance: LineCorrectionComponents & {
    daily_breakdown: DayBreakdownEntry[];
    scheduled_working_days: number;
    present_days: number;
    late_days: number;
    half_days: number;
    absent_days: number;
    excused_days: number;
    unpaid_leave_days: number;
    unresolved_days: number;
    total_break_minutes: number;
    total_late_minutes: number;
    total_early_leave_minutes: number;
  };
}

export interface NpdChangePreview {
  plan_id: number;
  total_amount: number;
  current_monthly: number;
  new_monthly: number;
  run_id: number | null;
  cycle_label: string | null;
  line_state: 'DRAFT' | 'FINALIZED' | 'PAID' | null;
  collected: { cycle: string; amount: number; at_new_rate: number }[];
  collected_total: number;
  should_have_collected: number;
  over_collected: number;
  /** TAFSD-743: the cycle (YYYY-MM-DD, a 26th) the remaining schedule's first month is for. */
  first_cycle_start: string;
  keep: { remaining: number; months: number; schedule: number[] };
  give_back: { remaining: number; months: number; schedule: number[] };
}

export type PayrollLineStatus = 'PENDING' | 'FINALIZED' | 'SETTLED';

export interface AttendanceMatrix {
  /** null when spanning every campus the caller can see (no campus_id filter applied). */
  campus_id: number | null;
  period_start: string;
  period_end: string;
  lines: AttendanceLineBase[];
  total: number;
  page: number;
  limit: number;
}

export type PayrollStatutoryRuleType = 'EOBI' | 'SESSI' | 'INCOME_TAX';

export interface IncomeTaxSlab {
  min: number;
  max: number | null;
  fixed_amount: number;
  rate_percent: number;
}

export interface PayrollStatutoryRule {
  id: number;
  rule_type: PayrollStatutoryRuleType;
  effective_from: string;
  value_json: any;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type SecurityDepositStatus =
  | 'ACTIVE'
  | 'COMPLETED'
  | 'REFUNDED'
  | 'FORFEITED'
  | 'PARTIALLY_FORFEITED';

export type SecurityDepositTransactionType = 'DEDUCTION' | 'REFUND' | 'FORFEIT' | 'RETURN';

export interface SecurityDepositTransaction {
  id: number;
  type: SecurityDepositTransactionType;
  payroll_run_line_id: number | null;
  due_amount: number;
  amount: number;
  running_balance: number;
  reason: string | null;
  created_by: string;
  created_at: string;
  period_start: string | null;
  period_end: string | null;
  /** TAFSD-459: an installment taken outside payroll and recorded by hand. */
  recorded_manually?: boolean;
  /** TAFSD-589: the latest entry on the current plan, recorded outside payroll; Undo is offered. */
  can_undo?: boolean;
}

export interface SecurityDepositPlan {
  id: number;
  employee_id: number;
  total_amount: number;
  installment_count: number;
  installment_amount: number;
  /** Remaining months as payroll will really collect them (carry folded into the first). */
  installment_schedule: number[];
  start_period_start: string;
  /** First payroll cycle (26th) that has not been collected yet — the schedule's first slot. */
  next_collection_period_start: string;
  /** What the next finalized payroll will take, carry included. 0 when skipped or not collecting. */
  next_due_amount: number;
  recovered_amount: number;
  refunded_amount: number;
  forfeited_amount: number;
  carried_forward_amount: number;
  held_amount: number;
  remaining_to_collect: number;
  status: SecurityDepositStatus;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  transactions: SecurityDepositTransaction[];
}

export interface EmployeeSecurityDepositResponse {
  current: SecurityDepositPlan | null;
  history: SecurityDepositPlan[];
  default_start_period_start: string;
  /** Only on create: things worth knowing that did not block the plan. */
  warnings?: string[];
}

export interface SecurityDepositListItem {
  id: number;
  employee_id: number;
  full_name: string | null;
  employee_code: string | null;
  campus_name: string | null;
  total_amount: number;
  recovered_amount: number;
  held_amount: number;
  remaining_to_collect: number;
  carried_forward_amount: number;
  installment_amount: number;
  installment_count: number;
  installment_schedule: number[];
  start_period_start: string;
  next_collection_period_start: string;
  next_due_amount: number;
  status: SecurityDepositStatus;
}

export type LoanStatus =
  | 'ACTIVE'
  | 'COMPLETED'
  | 'FORECLOSED'
  | 'WRITTEN_OFF'
  | 'OUTSTANDING';

export type LoanTransactionType = 'OPENING_BALANCE' | 'DEDUCTION' | 'LUMP_SUM_REPAYMENT' | 'WRITE_OFF';

export interface LoanTransaction {
  id: number;
  type: LoanTransactionType;
  payroll_run_line_id: number | null;
  due_amount: number;
  amount: number;
  balance_after: number;
  reason: string | null;
  created_by: string;
  created_at: string;
  period_start: string | null;
  period_end: string | null;
  /** TAFSD-589: an installment taken outside payroll and recorded by hand. */
  recorded_manually?: boolean;
  /** TAFSD-589: the latest entry on the current loan, recorded outside payroll; Undo is offered. */
  can_undo?: boolean;
}

export interface EmployeeLoan {
  id: number;
  employee_id: number;
  total_amount: number;
  amount_repaid_opening: number;
  installment_count: number;
  installment_amount: number;
  installment_schedule: number[];
  disbursement_date: string;
  start_period_start: string;
  /** Exact cycle the head of installment_schedule applies to. */
  next_collection_period_start: string;
  /** What the next installment takes, carry included. 0 when skipped or not collecting. */
  next_due_amount?: number;
  recovered_amount: number;
  lump_sum_repaid_amount: number;
  written_off_amount: number;
  carried_forward_amount: number;
  outstanding_balance: number;
  status: LoanStatus;
  notes: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  transactions: LoanTransaction[];
}

export interface EmployeeLoanResponse {
  current: EmployeeLoan | null;
  history: EmployeeLoan[];
  default_start_period_start: string;
}

export interface LoanListItem {
  id: number;
  employee_id: number;
  full_name: string | null;
  employee_code: string | null;
  campus_name: string | null;
  total_amount: number;
  amount_repaid_opening: number;
  recovered_amount: number;
  lump_sum_repaid_amount: number;
  written_off_amount: number;
  outstanding_balance: number;
  carried_forward_amount: number;
  installment_amount: number;
  installment_count: number;
  installment_schedule: number[];
  disbursement_date: string;
  start_period_start: string;
  /** Exact cycle the head of installment_schedule applies to. */
  next_collection_period_start: string;
  /** What the next installment takes, carry included. 0 when skipped or not collecting. */
  next_due_amount?: number;
  status: LoanStatus;
}

/** TAFSD-589: body of a "Mark collected" for one employee's next due installment. */
export interface MarkInstallmentCollectedPayload {
  /** Defaults to the installment due. Less than due carries the shortfall to the next cycle. */
  amount?: number;
  /** The cycle (its 26th) the user is looking at; refused if the next due cycle is a different one. */
  period_start?: string;
  notes: string;
}

export interface BulkMarkCollectedResult {
  period_start: string;
  marked: number;
  failed: number;
  total_amount: number;
  results: { employee_id: number; ok: boolean; amount?: number; due_amount?: number; error?: string }[];
}

export interface PayrollRun {
  id: number;
  campus_id: number;
  period_start: string;
  period_end: string;
  status: PayrollRunStatus;
  generated_by: string | null;
  generated_at: string;
  finalized_at: string | null;
  /** TAFSD-478: when the run was released to the staff app. Null: staff can't see it. */
  released_to_staff_at?: string | null;
  released_by?: string | null;
  notes: string | null;
  is_test: boolean;
  /** TAFSD-271: REGULAR = campus-wide 26th -> 25th cycle; CUSTOM = picked employees over any dates. */
  kind?: PayrollRunKind;
  /** TAFSD-641: '' is the campus run; a name (e.g. "Pre Primary") is a separate run for picked employees. */
  group_name?: string;
  campuses?: { id: number; campus_name: string };
  payroll_run_lines?: PayrollRunLine[];
  payroll_run_exclusions?: PayrollRunExclusion[];
  _count?: { payroll_run_lines: number };
  totals?: { net_pay: number | null; total_deductions: number | null; unresolved_days: number | null };
  /** TAFSD-720: list only. Lines on the run, how many are finalized, and how many are paid (disbursed). */
  progress?: { lines: number; finalized: number; paid: number; adjustments_due?: number; partly_paid?: number };
  /** TAFSD-726: entered on this run, paid in a later payroll. */
  carried_adjustments?: PayrollAdjustment[];
  /** Only present on the response from finalizePayrollRun ("Finalize All"). */
  finalize_summary?: { finalized: number; skipped: { employee_id: number; reason: string }[] };
  /** Only present on the response from unfinalizePayrollRun ("Un-finalize All", TAFSD-394). */
  unfinalize_summary?: { unfinalized: number; skipped: { employee_id: number; reason: string }[] };
}

export interface PayrollRunExclusion {
  id: number;
  payroll_run_id: number;
  employee_id: number;
  reason: string | null;
  excluded_by: string;
  excluded_at: string;
  employee_profiles?: {
    id: number;
    full_name: string | null;
    employee_code: string | null;
    job_title: string | null;
    photo_url: string | null;
  };
}

export type PayrollRunKind = "REGULAR" | "CUSTOM";

export interface GenerateCustomPayrollRunPayload {
  employee_ids: number[];
  /** YYYY-MM-DD, inclusive. */
  period_start: string;
  period_end: string;
  notes?: string;
}

export interface GenerateCustomPayrollRunResult {
  period_start: string;
  period_end: string;
  /** One run per campus the picked employees belong to. */
  runs: { run_id: number; campus_id: number; touched: number; finalized: number; excluded: number }[];
}

export interface GeneratePayrollRunPayload {
  campus_id: number;
  year: number;
  month: number;
  notes?: string;
  /** Presence of this makes the run a TEST run scoped to just these employees. */
  employee_ids?: number[];
  /** TAFSD-458: a real run that generates / recomputes only these employees. */
  only_employee_ids?: number[];
  /** TAFSD-641: with only_employee_ids, generate them as their own run with this name. */
  group_name?: string;
}

/** TAFSD-641: the Payroll page's filters. Every one is multi-select; empty means all. */
export type PayrollRunType = "CAMPUS" | "SEPARATE" | "CUSTOM" | "TEST";
export interface PayrollRunFilters {
  campus_id?: number[];
  status?: PayrollRunStatus[];
  type?: PayrollRunType[];
  /** Payroll months as YYYY-MM (the month a run ends in). */
  cycle?: string[];
  /**
   * Staff filters: a run matches when at least one employee on it fits every
   * one picked. UNCLASSIFIED subtype is an ACTIVE employee with none set.
   */
  segment_id?: number[];
  department_id?: number[];
  staff_category_id?: number[];
  subtype?: Array<EmploymentSubtype | "UNCLASSIFIED">;
}

/** TAFSD-738: an employee found on a run by GET /v1/hr/payroll/runs/:id/search-simple. */
export interface PayrollRunEmployeeHit {
  employee_id: number;
  full_name: string | null;
  employee_code: string | null;
}

/** TAFSD-641: a run found by GET /v1/hr/payroll/runs/search-simple. */
export interface PayrollRunSearchHit {
  id: number;
  period_start: string;
  period_end: string;
  status: PayrollRunStatus;
  kind: PayrollRunKind;
  is_test: boolean;
  group_name: string;
  campuses: { id: number; campus_name: string };
}

/** TAFSD-458: a picked employee a generate left out, and why. */
export interface PayrollSkippedEmployee {
  employee_id: number;
  full_name: string | null;
  employee_code: string | null;
  reason: string;
}

export interface OvertimeRewardPayload {
  rate_type: OvertimeRateType;
  rate_amount: number;
}

export interface SettlePayrollLinePayload {
  disbursed_at?: string;
  notes?: string;
  overtime?: OvertimeRewardPayload;
  cash_bonus_amount?: number;
  /** TAFSD-829: only part of the salary is paid now. Left out, it is paid in one go. Super admin only. */
  first_payment?: { amount: number; method: SalaryPaymentMethod; reference?: string };
  /** TAFSD-722: required when correcting a settlement that was already recorded. */
  edit_reason?: string;
}

/** TAFSD-722: one entry in a payroll line's payment history (from the audit log). */
export interface PayrollLineHistoryEntry {
  id: number;
  action: "DISBURSED" | "SETTLED" | "SETTLEMENT_ADDED" | "SETTLEMENT_EDITED" | "PAYMENT_UNDONE" | "SALARY_PAYMENT_RECORDED" | "SALARY_PAYMENT_REMOVED";
  changed_by: string;
  changed_at: string;
  note: string | null;
}

/** TAFSD-814: how a transaction of a salary paid in parts was paid. */
export type SalaryPaymentMethod = "CASH" | "BANK_TRANSFER" | "CHEQUE" | "ONLINE" | "OTHER";

export const SALARY_PAYMENT_METHODS: { value: SalaryPaymentMethod; label: string }[] = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "ONLINE", label: "Online" },
  { value: "OTHER", label: "Other" },
];

/** TAFSD-814: one transaction of a salary paid in parts. */
export interface SalaryPayment {
  id: number;
  paid_on: string;
  amount: number;
  method: SalaryPaymentMethod;
  method_label: string;
  reference: string | null;
  notes: string | null;
  recorded_by: string | null;
  created_at: string;
}

/** TAFSD-814: what a paid line is due, what its transactions add up to, and each one. */
export interface SalaryPayments {
  line_paid: boolean;
  due: number;
  total_paid: number;
  balance: number;
  payments: SalaryPayment[];
}

export interface RecordSalaryPaymentPayload {
  paid_on: string;
  amount: number;
  method: SalaryPaymentMethod;
  reference?: string;
  notes?: string;
}

interface ApiEnvelope<T> {
  data: T;
  status: number;
  message: string;
}

export interface EmployeeProgressionPeriod {
  id: number;
  employee_id: number;
  campus_id: number | null;
  segment_id: number | null;
  department_id: number | null;
  staff_category_id: number | null;
  reporting_manager_id: number | null;
  job_title: string | null;
  employment_type: string | null;
  employment_status: string;
  monthly_pay: string | null;
  payroll_enabled: boolean;
  class_sections: { class_id: number; section_id: number | null }[] | null;
  change_type: string;
  changed_by: string | null;
  notes: string | null;
  valid_from: string;
  valid_to: string | null;
  campuses: { campus_name: string } | null;
  segments: { name: string; code: string } | null;
  departments: { name: string } | null;
  staff_categories: { name: string; code: string } | null;
  reporting_manager?: { id: number; full_name: string | null } | null;
  /** Null on periods recorded before timings were tracked. */
  timings?: EmployeeTimingsSnapshot | null;
  /** TAFSD-369: when the change was saved (valid_from is when it takes effect). */
  recorded_at?: string;
}

/** TAFSD-369: a timings change that takes effect on a future date. */
export interface ScheduledTimingChange {
  id: number;
  effective_from: string;
  timings: EmployeeTimingsSnapshot;
  changed_by: string | null;
  recorded_at: string;
  summary: string;
}

/** TAFSD-372: a monthly pay change that takes effect on a future date. */
export interface ScheduledPayChange {
  id: number;
  effective_from: string;
  monthly_pay: string | null;
  changed_by: string | null;
  recorded_at: string;
  summary: string;
}

export interface TimingsChangeResult {
  status: "APPLIED" | "SCHEDULED" | "UNCHANGED";
  effective_from: string;
  warnings: string[];
}

// ── Reporting hierarchy (TAFSD-327, SUPER_ADMIN only) ─────────────────────────
export interface HierarchyEmployee {
  id: number;
  full_name: string | null;
  employee_code: string | null;
  job_title: string | null;
  campus_id: number | null;
  department_id: number | null;
  staff_category_id: number | null;
  photo_url: string | null;
}

/** One "employee reports to manager" line. A person's lines come oldest first. */
export interface ReportingLine {
  employee_id: number;
  manager_id: number;
}

export interface ReportingHierarchy {
  /** False until the employee_reporting_lines migration is applied. */
  migrated: boolean;
  /** True when reporting hierarchy is actively enforced on actions. */
  enforced: boolean;
  employees: HierarchyEmployee[];
  lines: ReportingLine[];
  campuses: { id: number; campus_name: string; campus_code: string | null }[];
  departments: { id: number; name: string }[];
}

export interface HierarchyReportMismatch {
  managerId: number;
  managerName: string;
  managerRole?: string | null;
  reportId: number;
  reportName: string;
  reportCampus?: { id: number; name: string } | null;
  reportSegment?: { id: number; name: string } | null;
  reportDepartment?: { id: number; name: string } | null;
  mismatchedDimensions: ('campus' | 'segment' | 'department')[];
  reason: string;
}

export interface DeskMemberMismatch {
  queueId: number;
  queueName: string;
  deskCampus?: { id: number; name: string } | null;
  memberUserId: string;
  memberEmployeeId?: number | null;
  memberName: string;
  reason: string;
}

export interface ScopeMismatchReport {
  managerReportMismatches: HierarchyReportMismatch[];
  deskMemberMismatches: DeskMemberMismatch[];
  totalMismatches: number;
}

export const hrService = {
  // ── Employees API ──────────────────────────────────────────────────────────
  /**
   * Lean list for pickers and rosters on pages that are NOT the Employee
   * Directory (Departments, Payroll test run, calendar, schedules, timetable
   * slot editor, teaching groups). Identity and org fields only — no CNIC, pay
   * or phone — so a user delegated just one of those tiles can load it.
   */
  async listEmployeePicker(): Promise<EmployeePickerRow[]> {
    const { data } = await api.get<ApiEnvelope<EmployeePickerRow[]>>('/v1/hr/employees/picker');
    return data.data;
  },
  async listEmployees(): Promise<EmployeeProfile[]> {
    const { data } = await api.get<ApiEnvelope<EmployeeProfile[]>>('/v1/hr/employees');
    return data.data;
  },
  /**
   * Lean list for the directory grid — only card + filter fields. The detail
   * panel re-fetches the full record via getEmployee when a card is opened.
   */
  async listEmployeesSummary(): Promise<EmployeeProfile[]> {
    const { data } = await api.get<ApiEnvelope<EmployeeProfile[]>>('/v1/hr/employees', {
      params: { view: 'summary' },
    });
    return data.data;
  },
  async exportEmployeesExcel(params?: { columns?: string[]; ids?: number[] }): Promise<void> {
    const queryParams: Record<string, string> = {};
    if (params?.columns?.length) queryParams.columns = params.columns.join(',');
    if (params?.ids?.length) queryParams.ids = params.ids.join(',');

    const res = await api.get('/v1/hr/employees/export', {
      params: queryParams,
      responseType: 'blob',
    });
    const filename = `employee-directory-${todayPk()}.xlsx`;
    downloadBlob(res.data, filename);
  },
  async exportMasterEmployeesExcel(): Promise<void> {
    const res = await api.get('/v1/hr/employees/export-master-excel', { responseType: 'blob' });
    const filename = `TAFS_Master_Employee_Database_${todayPk()}.xlsx`;
    downloadBlob(res.data, filename);
  },
  /** TAFSD-777: the Subjects choices for these classes (their subject tree for the year, else the catalogue). */
  async getAssignmentSubjectOptions(classIds: number[]): Promise<AssignmentSubjectOptions> {
    const { data } = await api.get<ApiEnvelope<AssignmentSubjectOptions>>('/v1/hr/employees/assignment-subject-options', {
      params: { class_ids: classIds.join(',') },
    });
    return data.data;
  },
  async getEmployee(id: number): Promise<EmployeeProfile> {
    const { data } = await api.get<ApiEnvelope<EmployeeProfile>>(`/v1/hr/employees/${id}`);
    return data.data;
  },
  async listEmployeeProgression(id: number): Promise<EmployeeProgressionPeriod[]> {
    const { data } = await api.get<ApiEnvelope<EmployeeProgressionPeriod[]>>(`/v1/hr/employees/${id}/progression`);
    return data.data;
  },
  async getSalaryIncrementSettings(): Promise<SalaryIncrementSettings> { const { data } = await api.get<ApiEnvelope<SalaryIncrementSettings>>('/v1/hr/salary-increments/settings'); return data.data; },
  async updateSalaryIncrementSettings(payload: Pick<SalaryIncrementSettings, 'default_cycle_months' | 'upcoming_window_days'>): Promise<SalaryIncrementSettings> { const { data } = await api.patch<ApiEnvelope<SalaryIncrementSettings>>('/v1/hr/salary-increments/settings', payload); return data.data; },
  async listSalaryIncrementDue(params?: { status?: 'due' | 'upcoming' | 'all'; campus_ids?: number[]; department_ids?: number[]; segment_ids?: number[]; staff_category_ids?: number[]; employment_types?: string[]; search?: string }): Promise<SalaryIncrementDueRow[]> {
    const csv = (v?: (string | number)[]) => (v && v.length ? v.join(',') : undefined);
    const query = {
      status: params?.status,
      campus_ids: csv(params?.campus_ids),
      department_ids: csv(params?.department_ids),
      segment_ids: csv(params?.segment_ids),
      staff_category_ids: csv(params?.staff_category_ids),
      employment_types: csv(params?.employment_types),
      search: params?.search || undefined,
    };
    const { data } = await api.get<ApiEnvelope<SalaryIncrementDueRow[]>>('/v1/hr/salary-increments/due', { params: query });
    return data.data;
  },
  async previewSalaryIncrement(payload: SalaryIncrementPayload): Promise<SalaryIncrementPreview[]> { const { data } = await api.post<ApiEnvelope<SalaryIncrementPreview[]>>('/v1/hr/salary-increments/preview', payload); return data.data; },
  async applySalaryIncrement(payload: SalaryIncrementPayload): Promise<{ scheduled?: boolean; bulk_batch_id: string | null; successes: SalaryIncrementPreview[]; failures: { employee_id: number; error: string }[] }> { const { data } = await api.post<ApiEnvelope<{ scheduled?: boolean; bulk_batch_id: string | null; successes: SalaryIncrementPreview[]; failures: { employee_id: number; error: string }[] }>>('/v1/hr/salary-increments/apply', payload); return data.data; },
  async listScheduledIncrements(): Promise<ScheduledSalaryIncrement[]> { const { data } = await api.get<ApiEnvelope<ScheduledSalaryIncrement[]>>('/v1/hr/salary-increments/scheduled'); return data.data; },
  async updateScheduledIncrement(id: number, payload: Omit<SalaryIncrementPayload, 'employee_ids'>): Promise<void> { await api.patch(`/v1/hr/salary-increments/scheduled/${id}`, payload); },
  async cancelScheduledIncrement(id: number): Promise<void> { await api.delete(`/v1/hr/salary-increments/scheduled/${id}`); },
  async getSalaryIncrementStatus(id: number): Promise<SalaryIncrementEmployeeStatus> { const { data } = await api.get<ApiEnvelope<SalaryIncrementEmployeeStatus>>(`/v1/hr/employees/${id}/salary-increment-status`); return data.data; },
  async listSalaryIncrements(id: number): Promise<SalaryIncrementHistory[]> { const { data } = await api.get<ApiEnvelope<SalaryIncrementHistory[]>>(`/v1/hr/employees/${id}/salary-increments`); return data.data; },
  async updateEmployeeIncrementCycle(id: number, increment_cycle_months: number | null): Promise<EmployeeProfile> { const { data } = await api.patch<ApiEnvelope<EmployeeProfile>>(`/v1/hr/employees/${id}/increment-cycle`, { increment_cycle_months }); return data.data; },
  async getSalaryIncrementAnalytics(): Promise<SalaryIncrementAnalytics> { const { data } = await api.get<ApiEnvelope<SalaryIncrementAnalytics>>('/v1/hr/salary-increments/analytics'); return data.data; },
  async createEmployee(payload: EmployeeCreatePayload): Promise<EmployeeProfile> {
    const { data } = await api.post<ApiEnvelope<EmployeeProfile>>('/v1/hr/employees', payload);
    return data.data;
  },
  async updateEmployee(id: number, payload: Partial<EmployeeCreatePayload>): Promise<EmployeeProfile> {
    const { data } = await api.patch<ApiEnvelope<EmployeeProfile>>(`/v1/hr/employees/${id}`, payload);
    return data.data;
  },
  async updateEmployeeStatus(
    id: number,
    status: EmployeeStatus,
    notes?: string | null,
    dateOfLeaving?: string | null,
    joinDate?: string | null,
  ): Promise<EmployeeProfile> {
    const { data } = await api.patch<ApiEnvelope<EmployeeProfile>>(`/v1/hr/employees/${id}/status`, {
      status,
      ...(notes != null && notes !== "" ? { notes } : {}),
      ...(dateOfLeaving ? { date_of_leaving: dateOfLeaving } : {}),
      ...(joinDate ? { join_date: joinDate } : {}),
    });
    return data.data;
  },
  async updateEmployeeLeavingDate(id: number, dateOfLeaving: string): Promise<EmployeeProfile> {
    const { data } = await api.patch<ApiEnvelope<EmployeeProfile>>(`/v1/hr/employees/${id}/leaving-date`, {
      date_of_leaving: dateOfLeaving,
    });
    return data.data;
  },
  async upsertPreviousEmployer(
    employeeId: number,
    payload: EmployeePreviousEmployerPayload,
  ): Promise<EmployeePreviousEmployer> {
    const { data } = await api.post<ApiEnvelope<EmployeePreviousEmployer>>(
      `/v1/hr/employees/${employeeId}/previous-employers`,
      payload,
    );
    return data.data;
  },
  async deletePreviousEmployer(id: number): Promise<void> {
    await api.delete(`/v1/hr/employees/previous-employers/${id}`);
  },
  async updateEmployeeAccount(id: number, payload: EmployeeAccountUpdatePayload) {
    const { data } = await api.patch<ApiEnvelope<EmployeeProfile['users']>>(`/v1/hr/employees/${id}/account`, payload);
    return data.data;
  },
  async resetEmployeePassword(id: number, password: string): Promise<void> {
    await api.post(`/v1/hr/employees/${id}/account/reset-password`, { password });
  },
  async revealEmployeePassword(id: number): Promise<{ username: string; password: string }> {
    const { data } = await api.get<ApiEnvelope<{ username: string; password: string }>>(`/v1/hr/employees/${id}/account/reveal-password`);
    return data.data;
  },
  async changeEmployeeUsername(id: number, username: string): Promise<{ id: string; username: string }> {
    const { data } = await api.patch<ApiEnvelope<{ id: string; username: string }>>(`/v1/hr/employees/${id}/account/username`, { username });
    return data.data;
  },
  async deleteEmployee(id: number, opts?: { purge?: boolean }): Promise<EmployeeProfile | void> {
    const { data } = await api.delete<ApiEnvelope<EmployeeProfile | void>>(`/v1/hr/employees/${id}`, {
      params: opts?.purge ? { purge: "true" } : undefined,
    });
    return data.data;
  },
  async getUnlinkedUsers(): Promise<any[]> {
    const { data } = await api.get<ApiEnvelope<any[]>>('/v1/hr/employees/unlinked-users');
    return data.data;
  },
  async getNextEmployeeCode(dep?: string): Promise<{ dep: string | null; number: string; code: string }> {
    const { data } = await api.get<ApiEnvelope<{ dep: string | null; number: string; code: string }>>(
      '/v1/hr/employees/next-code',
      { params: dep ? { dep } : undefined },
    );
    return data.data;
  },
  async searchSimple(q: string): Promise<{ id: number; full_name: string | null; employee_code: string | null }[]> {
    const { data } = await api.get<ApiEnvelope<{ id: number; full_name: string | null; employee_code: string | null }[]>>(
      '/v1/hr/employees/search-simple',
      { params: { q } },
    );
    return data.data;
  },

  // ── Reporting hierarchy API (SUPER_ADMIN only) ─────────────────────────────
  async getReportingHierarchy(): Promise<ReportingHierarchy> {
    const { data } = await api.get<ApiEnvelope<ReportingHierarchy>>('/v1/hr/reporting-hierarchy');
    return data.data;
  },
  async setReportingManagers(
    employeeId: number,
    managerIds: number[],
  ): Promise<{ employee_id: number; lines: ReportingLine[] }> {
    const { data } = await api.put<ApiEnvelope<{ employee_id: number; lines: ReportingLine[] }>>(
      `/v1/hr/reporting-hierarchy/${employeeId}/managers`,
      { manager_ids: managerIds },
    );
    return data.data;
  },
  async setReportingEnforcement(enforced: boolean): Promise<{ enforced: boolean }> {
    const { data } = await api.put<ApiEnvelope<{ enforced: boolean }>>(
      '/v1/hr/reporting-hierarchy/enforcement',
      { enforced },
    );
    return data.data;
  },
  async getHierarchyMismatches(): Promise<ScopeMismatchReport> {
    const { data } = await api.get<ApiEnvelope<ScopeMismatchReport>>('/v1/hr/reporting-hierarchy/mismatches');
    return data.data;
  },

  // ── Departments API ────────────────────────────────────────────────────────
  async listDepartments(): Promise<Department[]> {
    const { data } = await api.get<ApiEnvelope<Department[]>>('/v1/hr/departments');
    return data.data;
  },

  // ── Segments API ───────────────────────────────────────────────────────────
  async listSegments(campusId?: number | null): Promise<Segment[]> {
    const params: Record<string, string> = {};
    if (campusId) params.campus_id = String(campusId);
    const { data } = await api.get<ApiEnvelope<Segment[]>>('/v1/hr/segments', { params });
    return data.data;
  },
  async listCampusSegments(): Promise<CampusSegmentMapEntry[]> {
    const { data } = await api.get<ApiEnvelope<CampusSegmentMapEntry[]>>('/v1/hr/segments/campus-map');
    return data.data;
  },
  async setCampusSegments(campusId: number, segmentIds: number[]): Promise<CampusSegmentMapEntry[]> {
    const { data } = await api.put<ApiEnvelope<CampusSegmentMapEntry[]>>(
      `/v1/hr/segments/campus-map/${campusId}`,
      { segment_ids: segmentIds },
    );
    return data.data;
  },
  async listAvailableClasses(): Promise<AvailableClass[]> {
    const { data } = await api.get<ApiEnvelope<AvailableClass[]>>('/v1/hr/segments/classes-available');
    return data.data;
  },
  async createSegment(payload: {
    name: string;
    code: string;
    display_order?: number;
    class_ids?: number[];
  }): Promise<Segment> {
    const { data } = await api.post<ApiEnvelope<Segment>>('/v1/hr/segments', payload);
    return data.data;
  },
  async updateSegment(
    id: number,
    payload: {
      name?: string;
      code?: string;
      display_order?: number;
      class_ids?: number[];
    },
  ): Promise<Segment> {
    const { data } = await api.patch<ApiEnvelope<Segment>>(`/v1/hr/segments/${id}`, payload);
    return data.data;
  },
  async deleteSegment(id: number): Promise<void> {
    await api.delete(`/v1/hr/segments/${id}`);
  },
  async createDepartment(payload: { name: string; description?: string }): Promise<Department> {
    const { data } = await api.post<ApiEnvelope<Department>>('/v1/hr/departments', payload);
    return data.data;
  },
  async updateDepartment(id: number, payload: { name?: string; description?: string }): Promise<Department> {
    const { data } = await api.patch<ApiEnvelope<Department>>(`/v1/hr/departments/${id}`, payload);
    return data.data;
  },
  async deleteDepartment(id: number): Promise<void> {
    await api.delete(`/v1/hr/departments/${id}`);
  },

  // ── Staff Categories (subcategories) API ───────────────────────────────────
  async createStaffCategory(
    deptId: number,
    payload: { code: string; name: string; description?: string },
  ): Promise<StaffCategory> {
    const { data } = await api.post<ApiEnvelope<StaffCategory>>(
      `/v1/hr/departments/${deptId}/staff-categories`,
      payload,
    );
    return data.data;
  },
  async updateStaffCategory(
    deptId: number,
    id: number,
    payload: { code?: string; name?: string; description?: string },
  ): Promise<StaffCategory> {
    const { data } = await api.patch<ApiEnvelope<StaffCategory>>(
      `/v1/hr/departments/${deptId}/staff-categories/${id}`,
      payload,
    );
    return data.data;
  },
  async deleteStaffCategory(deptId: number, id: number): Promise<void> {
    await api.delete(`/v1/hr/departments/${deptId}/staff-categories/${id}`);
  },

  // ── Policies API ───────────────────────────────────────────────────────────
  async listPolicies(campusId: number): Promise<PolicySet[]> {
    const { data } = await api.get<ApiEnvelope<PolicySet[]>>(`/v1/hr/policies?campusId=${campusId}`);
    return data.data;
  },
  async createPolicySet(payload: { campus_id: number; academic_year: string; effective_from: string; description?: string }): Promise<PolicySet> {
    const { data } = await api.post<ApiEnvelope<PolicySet>>('/v1/hr/policies', payload);
    return data.data;
  },
  async updatePolicySet(id: number, payload: Partial<PolicySet>): Promise<PolicySet> {
    const { data } = await api.patch<ApiEnvelope<PolicySet>>(`/v1/hr/policies/${id}`, payload);
    return data.data;
  },
  async deletePolicySet(id: number): Promise<void> {
    await api.delete(`/v1/hr/policies/${id}`);
  },
  async createPolicyRule(setId: number, payload: { rule_type: string; value_json: any; applies_to?: string; description?: string }): Promise<PolicyRule> {
    const { data } = await api.post<ApiEnvelope<PolicyRule>>(`/v1/hr/policies/${setId}/rules`, payload);
    return data.data;
  },
  async updatePolicyRule(setId: number, id: number, payload: Partial<PolicyRule>): Promise<PolicyRule> {
    const { data } = await api.patch<ApiEnvelope<PolicyRule>>(`/v1/hr/policies/${setId}/rules/${id}`, payload);
    return data.data;
  },
  async deletePolicyRule(setId: number, id: number): Promise<void> {
    await api.delete(`/v1/hr/policies/${setId}/rules/${id}`);
  },

  // ── Payroll Statutory Rules API (EOBI / SESSI / Income Tax) ────────────────
  async listPayrollStatutoryRules(ruleType?: PayrollStatutoryRuleType): Promise<PayrollStatutoryRule[]> {
    const params = ruleType ? `?ruleType=${ruleType}` : '';
    const { data } = await api.get<ApiEnvelope<PayrollStatutoryRule[]>>(`/v1/hr/payroll/statutory-rules${params}`);
    return data.data;
  },
  async createPayrollStatutoryRule(payload: {
    rule_type: PayrollStatutoryRuleType;
    effective_from: string;
    value_json: any;
    description?: string;
    is_active?: boolean;
  }): Promise<PayrollStatutoryRule> {
    const { data } = await api.post<ApiEnvelope<PayrollStatutoryRule>>('/v1/hr/payroll/statutory-rules', payload);
    return data.data;
  },
  async updatePayrollStatutoryRule(
    id: number,
    payload: Partial<{
      effective_from: string;
      value_json: any;
      description: string;
      is_active: boolean;
    }>,
  ): Promise<PayrollStatutoryRule> {
    const { data } = await api.patch<ApiEnvelope<PayrollStatutoryRule>>(`/v1/hr/payroll/statutory-rules/${id}`, payload);
    return data.data;
  },
  async deletePayrollStatutoryRule(id: number): Promise<void> {
    await api.delete(`/v1/hr/payroll/statutory-rules/${id}`);
  },

  async listCalendarDays(campusId?: number, appliesTo?: string, employeeId?: number): Promise<CalendarDay[]> {
    const params = new URLSearchParams();
    if (campusId != null) params.set('campusId', String(campusId));
    if (appliesTo) params.set('appliesTo', appliesTo);
    if (employeeId != null) params.set('employeeId', String(employeeId));
    const { data } = await api.get<ApiEnvelope<CalendarDay[]>>(`/v1/hr/calendar?${params.toString()}`);
    return data.data;
  },
  async listCalendarNotificationReports(
    campusId: number,
    limit = 50,
  ): Promise<CalendarNotificationHistoryItem[]> {
    const params = new URLSearchParams({
      campusId: String(campusId),
      limit: String(limit),
    });
    const { data } = await api.get<ApiEnvelope<CalendarNotificationHistoryItem[]>>(
      `/v1/hr/calendar/notification-reports?${params.toString()}`,
    );
    return data.data;
  },
  async createCalendarDay(payload: {
    campus_id: number;
    date: string;
    day_type: string;
    description?: string;
    applies_to: string;
    class_id?: number;
    section_id?: number;
    department_id?: number;
    staff_category_id?: number;
    employee_id?: number;
  }): Promise<CalendarDay> {
    const { data } = await api.post<ApiEnvelope<CalendarDay>>('/v1/hr/calendar', payload);
    return data.data;
  },
  async createBulkCalendarDays(payload: {
    date: string;
    day_type: string;
    description?: string;
    applies_to: string;
  }): Promise<BulkCalendarCreateResult> {
    const { data } = await api.post<ApiEnvelope<BulkCalendarCreateResult>>('/v1/hr/calendar/bulk', payload);
    return data.data;
  },
  /** TAFSD-854: the message a student save would send to families; null when it sends none. */
  async previewCalendarNotice(payload: {
    campus_ids: number[];
    class_ids?: number[];
    section_ids?: number[];
    date: string;
    end_date?: string;
    day_type: string;
    description?: string;
  }): Promise<CalendarNoticePreview | null> {
    const { data } = await api.post<ApiEnvelope<CalendarNoticePreview | null>>('/v1/hr/calendar/notice-preview', payload);
    return data.data;
  },
  /** TAFSD-761: empty class_ids = whole campus; empty section_ids = whole class. */
  async createScopedCalendarDays(payload: {
    campus_ids: number[];
    class_ids?: number[];
    section_ids?: number[];
    date: string;
    /** TAFSD-832: last day of a holiday, included. Left out = one day. */
    end_date?: string;
    day_type: "HOLIDAY" | "WORKDAY";
    description?: string;
  } & ChangedNotice): Promise<ScopedCalendarCreateResult> {
    const { data } = await api.post<ApiEnvelope<ScopedCalendarCreateResult>>('/v1/hr/calendar/bulk-scoped', payload);
    return data.data;
  },
  async staffCalendarTargets() {
    const { data } = await api.get<ApiEnvelope<{ staff: HolidayEmployee[]; restricted: boolean }>>('/v1/hr/calendar/staff-targets');
    return data.data;
  },
  async createStaffCalendarDays(payload: {
    campus_ids: number[]; department_ids: number[]; staff_category_ids: number[]; employee_ids: number[];
    individual: boolean; day_type: "HOLIDAY" | "WORKDAY"; date: string; end_date: string; description: string;
    /** TAFSD-919: part of the summer or winter vacation. */
    is_vacation?: boolean;
    /** TAFSD-919: a public holiday, paid in full even inside a vacation. */
    is_public_holiday?: boolean;
  }) {
    // vacation_joined: holidays already saved for these staff that became part of the vacation.
    // public_holiday_joined: days already saved for these staff that became public holidays.
    const { data } = await api.post<ApiEnvelope<{ created: number; skipped: number; vacation_joined?: number; public_holiday_joined?: number }>>('/v1/hr/calendar/bulk-staff', payload);
    return data.data;
  },
  async createEmployeeCalendarDays(payload: {
    employee_ids: number[];
    dates: string[];
    day_type: "HOLIDAY" | "WORKDAY";
    description?: string;
  }): Promise<EmployeeCalendarDaysResult> {
    const { data } = await api.post<ApiEnvelope<EmployeeCalendarDaysResult>>(
      '/v1/hr/calendar/bulk-employees',
      payload,
    );
    return data.data;
  },
  async updateCalendarDay(id: number, payload: Partial<CalendarDay> & ChangedNotice): Promise<CalendarDay> {
    const { data } = await api.patch<ApiEnvelope<CalendarDay>>(`/v1/hr/calendar/${id}`, payload);
    return data.data;
  },
  async deleteCalendarDay(id: number): Promise<{ sync_warning?: string | null }> {
    const { data } = await api.delete<ApiEnvelope<{ sync_warning?: string | null }>>(`/v1/hr/calendar/${id}`);
    return data.data;
  },

  async syncCalendarAttendance(
    campusId: number | null,
    date: string,
    options?: { force?: boolean; allCampuses?: boolean },
  ): Promise<HolidaySyncResult> {
    const { data } = await api.post<ApiEnvelope<HolidaySyncResult>>('/v1/hr/calendar/sync-attendance', {
      ...(options?.allCampuses ? { all_campuses: true } : { campus_id: campusId }),
      date,
      ...(options?.force ? { force: true } : {}),
    });
    return data.data;
  },

  async getEmployeeWorkSchedule(employeeId: number): Promise<EmployeeWorkSchedule> {
    const { data } = await api.get<ApiEnvelope<EmployeeWorkSchedule>>(`/v1/hr/employees/${employeeId}/work-schedule`);
    return data.data;
  },
  async updateEmployeeWorkSchedule(employeeId: number, days: WorkScheduleDay[]): Promise<EmployeeWorkSchedule> {
    const { data } = await api.patch<ApiEnvelope<EmployeeWorkSchedule>>(`/v1/hr/employees/${employeeId}/work-schedule`, { days });
    return data.data;
  },
  async clearEmployeeWorkSchedule(employeeId: number): Promise<EmployeeWorkSchedule> {
    const { data } = await api.delete<ApiEnvelope<EmployeeWorkSchedule>>(`/v1/hr/employees/${employeeId}/work-schedule`);
    return data.data;
  },

  /**
   * TAFSD-369: change timings / working days with effect from a date. Today or
   * earlier applies now (re-judging those days); a later date is scheduled.
   */
  async changeEmployeeTimings(
    employeeId: number,
    body: {
      effective_from: string;
      check_in_source?: "FIXED" | "TIMETABLE";
      reporting_time?: string | null;
      leaving_time?: string | null;
      late_relaxation_minutes?: number | null;
      working_days?: number[] | null;
      day_timings?: EmployeeDayTiming[];
      /** TAFSD-439: apply even when the timings changed again later. */
      override_later_changes?: boolean;
    },
  ): Promise<TimingsChangeResult> {
    const { data } = await api.put<ApiEnvelope<TimingsChangeResult>>(`/v1/hr/employees/${employeeId}/timings`, body);
    return data.data;
  },

  /** TAFSD-372: monthly pay effective from a date; a later date is scheduled. */
  async changeEmployeePay(employeeId: number, body: { monthly_pay: number | null; effective_from: string }): Promise<TimingsChangeResult> {
    const { data } = await api.put<ApiEnvelope<TimingsChangeResult>>(`/v1/hr/employees/${employeeId}/pay`, body);
    return data.data;
  },

  async listScheduledPay(employeeId: number): Promise<ScheduledPayChange[]> {
    const { data } = await api.get<ApiEnvelope<ScheduledPayChange[]>>(`/v1/hr/employees/${employeeId}/pay/scheduled`);
    return data.data;
  },

  async cancelScheduledPay(employeeId: number, id: number): Promise<void> {
    await api.delete(`/v1/hr/employees/${employeeId}/pay/scheduled/${id}`);
  },

  async listScheduledTimings(employeeId: number): Promise<ScheduledTimingChange[]> {
    const { data } = await api.get<ApiEnvelope<ScheduledTimingChange[]>>(`/v1/hr/employees/${employeeId}/timings/scheduled`);
    return data.data;
  },

  async cancelScheduledTiming(employeeId: number, id: number): Promise<void> {
    await api.delete(`/v1/hr/employees/${employeeId}/timings/scheduled/${id}`);
  },

  /** Current timings of every employee in scope, for the bulk Day timings window (needs schedule_pay.view). */
  async listEmployeeDayTimings(): Promise<(EmployeeDayTimings & { check_in_source: "FIXED" | "TIMETABLE" })[]> {
    const { data } = await api.get<ApiEnvelope<(EmployeeDayTimings & { check_in_source: "FIXED" | "TIMETABLE" })[]>>(`/v1/hr/employees/day-timings`);
    return data.data;
  },

  async getEmployeeDayTimings(employeeId: number): Promise<EmployeeDayTimings> {
    const { data } = await api.get<ApiEnvelope<EmployeeDayTimings>>(`/v1/hr/employees/${employeeId}/day-timings`);
    return data.data;
  },

  /** One weekday's timings for many employees; both times null puts that day back to normal. */
  async bulkSetDayTiming(body: {
    employee_ids: number[];
    day_of_week: number;
    reporting_time: string | null;
    leaving_time: string | null;
    effective_from?: string;
    /** TAFSD-439: apply even when the timings changed again later. */
    override_later_changes?: boolean;
  }): Promise<{ updated: number; scheduled: number; failed: { employee_id: number; error: string }[]; warnings: string[] }> {
    const { data } = await api.post<ApiEnvelope<{ updated: number; scheduled: number; failed: { employee_id: number; error: string }[]; warnings: string[] }>>(`/v1/hr/employees/day-timings/bulk`, body);
    return data.data;
  },

  /** Replaces all of the employee's per-weekday timings; an empty list clears them. */
  async updateEmployeeDayTimings(employeeId: number, days: EmployeeDayTiming[]): Promise<EmployeeDayTimings> {
    const { data } = await api.put<ApiEnvelope<EmployeeDayTimings>>(`/v1/hr/employees/${employeeId}/day-timings`, { days });
    return data.data;
  },

  // ── Class Attendance Modes API ─────────────────────────────────────────────
  async listClassAttendanceModes(): Promise<ClassAttendanceMode[]> {
    const { data } = await api.get<ApiEnvelope<ClassAttendanceMode[]>>('/v1/hr/class-attendance-modes');
    return data.data;
  },
  async setClassAttendanceMode(payload: { class_id: number; mode: string }): Promise<ClassAttendanceMode> {
    const { data } = await api.post<ApiEnvelope<ClassAttendanceMode>>('/v1/hr/class-attendance-modes', payload);
    return data.data;
  },

  // ── Payroll API ────────────────────────────────────────────────────────────
  async listPayrollRuns(filters: PayrollRunFilters = {}): Promise<PayrollRun[]> {
    const { data } = await api.get<ApiEnvelope<PayrollRun[]>>('/v1/hr/payroll/runs', {
      params: {
        campus_id: serializeIds(filters.campus_id ?? []),
        status: serializeIds(filters.status ?? []),
        type: serializeIds(filters.type ?? []),
        cycle: serializeIds(filters.cycle ?? []),
        segment_id: serializeIds(filters.segment_id ?? []),
        department_id: serializeIds(filters.department_id ?? []),
        staff_category_id: serializeIds(filters.staff_category_id ?? []),
        subtype: serializeIds(filters.subtype ?? []),
      },
    });
    return data.data;
  },
  /**
   * TAFSD-738: employees on ONE run, by name, code, CNIC or device PIN.
   * The run page narrows its lines to these. An empty q returns [].
   */
  async searchPayrollRunEmployees(runId: number, q: string): Promise<PayrollRunEmployeeHit[]> {
    const { data } = await api.get<ApiEnvelope<PayrollRunEmployeeHit[]>>(
      `/v1/hr/payroll/runs/${runId}/search-simple`,
      { params: { q } },
    );
    return data.data;
  },
  /** TAFSD-641: runs by number, name, campus, or an employee on the run. An empty q returns []. */
  async searchPayrollRuns(
    q: string,
    narrow: Pick<PayrollRunFilters, 'campus_id' | 'segment_id' | 'department_id' | 'staff_category_id' | 'subtype'> = {},
  ): Promise<PayrollRunSearchHit[]> {
    const { data } = await api.get<ApiEnvelope<PayrollRunSearchHit[]>>('/v1/hr/payroll/runs/search-simple', {
      params: {
        q,
        campus_id: serializeIds(narrow.campus_id ?? []),
        segment_id: serializeIds(narrow.segment_id ?? []),
        department_id: serializeIds(narrow.department_id ?? []),
        staff_category_id: serializeIds(narrow.staff_category_id ?? []),
        subtype: serializeIds(narrow.subtype ?? []),
      },
    });
    return data.data;
  },
  /** With only_employee_ids, the run also carries touched_count and skipped_employees. */
  async generatePayrollRun(
    payload: GeneratePayrollRunPayload,
  ): Promise<PayrollRun & { touched_count?: number; skipped_employees?: PayrollSkippedEmployee[] }> {
    const { data } = await api.post<ApiEnvelope<PayrollRun & { touched_count?: number; skipped_employees?: PayrollSkippedEmployee[] }>>('/v1/hr/payroll/runs', payload);
    return data.data;
  },
  async generateCustomPayrollRun(payload: GenerateCustomPayrollRunPayload): Promise<GenerateCustomPayrollRunResult> {
    const { data } = await api.post<ApiEnvelope<GenerateCustomPayrollRunResult>>('/v1/hr/payroll/runs/custom', payload);
    return data.data;
  },
  async getPayrollRun(id: number): Promise<PayrollRun> {
    const { data } = await api.get<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}`);
    return data.data;
  },
  async getAttendanceMatrix(params: AttendanceMatrixParams): Promise<AttendanceMatrix> {
    const { data } = await api.get<ApiEnvelope<AttendanceMatrix>>('/v1/hr/payroll/attendance-matrix', { params });
    return data.data;
  },
  async exportAttendanceMatrix(params: AttendanceMatrixParams): Promise<void> {
    const { data } = await api.get('/v1/hr/payroll/attendance-matrix/export', { params, responseType: 'blob' });
    downloadBlob(data, `attendance-${params.period_start}-to-${params.period_end}.xlsx`);
  },
  async finalizePayrollRun(id: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}/finalize`);
    return data.data;
  },
  async unfinalizePayrollRun(id: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}/unfinalize`);
    return data.data;
  },
  /** TAFSD-478: show a finalized run in the staff app, or hide it again. */
  async releasePayrollRun(id: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}/release`);
    return data.data;
  },
  async unreleasePayrollRun(id: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}/unrelease`);
    return data.data;
  },
  /** TAFSD-719: name, rename or un-name a run. '' makes it the campus's unnamed run again. */
  async renamePayrollRun(id: number, groupName: string): Promise<PayrollRun> {
    const { data } = await api.patch<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${id}`, { group_name: groupName });
    return data.data;
  },
  async deletePayrollRun(id: number): Promise<void> {
    await api.delete(`/v1/hr/payroll/runs/${id}`);
  },
  async regeneratePayrollLine(runId: number, employeeId: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/regenerate`,
    );
    return data.data;
  },
  async unfinalizePayrollLine(runId: number, employeeId: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/unfinalize`,
    );
    return data.data;
  },
  async finalizePayrollLine(runId: number, employeeId: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/finalize`,
    );
    return data.data;
  },
  async excludePayrollLine(runId: number, employeeId: number, reason?: string): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/exclude`,
      reason ? { reason } : {},
    );
    return data.data;
  },
  async setPayrollLineFullPay(runId: number, employeeId: number, enabled: boolean): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/full-pay`,
      { enabled },
    );
    return data.data;
  },
  /** TAFSD-383: true = not charged for this employee in this cycle. Omitted keys keep their value. */
  async setPayrollLineStatutoryWaivers(
    runId: number,
    employeeId: number,
    waivers: { eobi?: boolean; sessi?: boolean; income_tax?: boolean },
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/statutory-waivers`,
      waivers,
    );
    return data.data;
  },
  /**
   * TAFSD-471/472: switch attendance deductions off on this run. `types` replaces
   * the whole-cycle set; `date` + `day_kinds` replaces that day's (empty = back on).
   */
  async setPayrollLineDeductionWaivers(
    runId: number,
    employeeId: number,
    body: { types?: DeductionKind[]; date?: string; day_kinds?: DeductionKind[]; reason?: string },
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/deduction-waivers`,
      body,
    );
    return data.data;
  },
  /** TAFSD-436: waive or re-apply for many open lines at once; no employee_ids = every open line. */
  async setPayrollRunStatutoryWaivers(
    runId: number,
    body: { employee_ids?: number[]; eobi?: boolean; sessi?: boolean; income_tax?: boolean },
  ): Promise<PayrollRun & { bulk_result?: { updated: number; skipped: number } }> {
    const { data } = await api.post<ApiEnvelope<PayrollRun & { bulk_result?: { updated: number; skipped: number } }>>(
      `/v1/hr/payroll/runs/${runId}/statutory-waivers`,
      body,
    );
    return data.data;
  },
  async includePayrollLine(runId: number, employeeId: number): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/include`,
    );
    return data.data;
  },
  async disbursePayrollLine(
    runId: number,
    employeeId: number,
    payload?: { disbursed_at?: string; notes?: string },
  ): Promise<PayrollRunLine> {
    const { data } = await api.post<ApiEnvelope<PayrollRunLine>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/disburse`,
      payload ?? {},
    );
    return data.data;
  },
  async disbursePayrollRunAll(
    runId: number,
    payload?: { disbursed_at?: string; notes?: string },
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/disburse-all`,
      payload ?? {},
    );
    return data.data;
  },
  async settlePayrollLine(
    runId: number,
    employeeId: number,
    payload: SettlePayrollLinePayload,
  ): Promise<PayrollRunLine> {
    const { data } = await api.post<ApiEnvelope<PayrollRunLine>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/settle`,
      payload,
    );
    return data.data;
  },
  // ── TAFSD-726: adjustments ──
  async addPayrollAdjustment(
    runId: number,
    employeeId: number,
    payload: {
      amount: number;
      kind: PayrollAdjustmentKind;
      reason: string;
      apply_in: 'THIS_RUN' | 'NEXT_RUN';
      paid_outside?: PaidOutside;
    },
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${runId}/lines/${employeeId}/adjustments`, payload);
    return data.data;
  },
  async updatePayrollAdjustment(
    runId: number,
    employeeId: number,
    adjustmentId: number,
    payload: { amount?: number; kind?: PayrollAdjustmentKind; reason?: string; edit_reason: string },
  ): Promise<PayrollRun> {
    const { data } = await api.patch<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/adjustments/${adjustmentId}`,
      payload,
    );
    return data.data;
  },
  async cancelPayrollAdjustment(runId: number, employeeId: number, adjustmentId: number, reason: string): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/adjustments/${adjustmentId}/cancel`,
      { reason },
    );
    return data.data;
  },
  async markPayrollAdjustmentPaid(
    runId: number,
    employeeId: number,
    adjustmentId: number,
    paidOutside?: PaidOutside,
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/adjustments/${adjustmentId}/paid`,
      paidOutside ? { paid_outside: paidOutside } : {},
    );
    return data.data;
  },
  async undoPayrollAdjustmentPaid(runId: number, employeeId: number, adjustmentId: number, reason: string): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/adjustments/${adjustmentId}/undo-paid`,
      { reason },
    );
    return data.data;
  },
  async getPendingPayrollAdjustments(employeeId: number): Promise<PayrollAdjustment[]> {
    const { data } = await api.get<ApiEnvelope<PayrollAdjustment[]>>(`/v1/hr/payroll/runs/adjustments/pending/${employeeId}`);
    return data.data;
  },
  // ── TAFSD-727: change NPD ──
  /** Without new_monthly: the plan as it stands. */
  async previewNpdChange(employeeId: number, params: { run_id?: number; new_monthly?: number }): Promise<NpdChangePreview> {
    const { data } = await api.get<ApiEnvelope<NpdChangePreview>>(`/v1/hr/payroll/runs/npd-change/${employeeId}/preview`, { params });
    return data.data;
  },
  /** TAFSD-745: work a finalized line out again with these let-offs (omitted = the ones in effect). */
  async previewLineCorrection(runId: number, employeeId: number, waivers?: DeductionWaivers): Promise<LineCorrectionPreview> {
    const { data } = await api.post<ApiEnvelope<LineCorrectionPreview>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/correction/preview`,
      waivers ? { waivers } : {},
    );
    return data.data;
  },
  /** TAFSD-745: record the difference as an adjustment. expected_amount is the difference shown. */
  async recordLineCorrection(
    runId: number,
    employeeId: number,
    payload: {
      waivers: DeductionWaivers;
      expected_amount: number;
      reason: string;
      apply_in: 'THIS_RUN' | 'NEXT_RUN';
      paid_outside?: PaidOutside;
    },
  ): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(`/v1/hr/payroll/runs/${runId}/lines/${employeeId}/correction`, payload);
    return data.data;
  },
  /** Returns the run it was changed from, refreshed; null when the employee has no payroll yet. */
  async changeNpd(
    employeeId: number,
    payload: {
      run_id?: number;
      new_monthly: number;
      excess: NpdExcessChoice;
      reason: string;
      /** TAFSD-742: give back less than all of the extra; the rest stays in the deposit. */
      return_amount?: number;
      paid_outside?: PaidOutside;
      /** TAFSD-743: the remaining months set by hand, from first_cycle_start (0 = skip). */
      schedule?: number[];
    },
  ): Promise<PayrollRun | null> {
    const { data } = await api.post<ApiEnvelope<PayrollRun | null>>(`/v1/hr/payroll/runs/npd-change/${employeeId}`, payload);
    return data.data;
  },
  /** TAFSD-722: super admin only; the line goes back to "to pay". */
  async undoPayrollPayment(runId: number, employeeId: number, reason: string): Promise<PayrollRun> {
    const { data } = await api.post<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/undo-payment`,
      { reason },
    );
    return data.data;
  },
  async getPayrollLineHistory(runId: number, employeeId: number): Promise<PayrollLineHistoryEntry[]> {
    const { data } = await api.get<ApiEnvelope<PayrollLineHistoryEntry[]>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/history`,
    );
    return data.data;
  },
  /** TAFSD-814: the transactions a paid salary was taken in. */
  async getSalaryPayments(runId: number, employeeId: number): Promise<SalaryPayments> {
    const { data } = await api.get<ApiEnvelope<SalaryPayments>>(`/v1/hr/payroll/runs/${runId}/lines/${employeeId}/payments`);
    return data.data;
  },
  /** TAFSD-814: super admin only; the payslip is regenerated to list it. */
  async recordSalaryPayment(runId: number, employeeId: number, payload: RecordSalaryPaymentPayload): Promise<SalaryPayments> {
    const { data } = await api.post<ApiEnvelope<SalaryPayments>>(`/v1/hr/payroll/runs/${runId}/lines/${employeeId}/payments`, payload);
    return data.data;
  },
  /** TAFSD-814: super admin only; the payslip is reissued as Revised. */
  async removeSalaryPayment(runId: number, employeeId: number, paymentId: number, reason: string): Promise<SalaryPayments> {
    const { data } = await api.post<ApiEnvelope<SalaryPayments>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/payments/${paymentId}/remove`,
      { reason },
    );
    return data.data;
  },
  async getPayslip(runId: number, employeeId: number): Promise<{ pdf_url: string }> {
    const { data } = await api.get<ApiEnvelope<{ pdf_url: string }>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/payslip`,
    );
    return data.data;
  },
  async decidePayrollFlag(
    runId: number,
    employeeId: number,
    flagId: number,
    status: 'APPLIED' | 'EXEMPTED',
  ): Promise<PayrollRun> {
    const { data } = await api.patch<ApiEnvelope<PayrollRun>>(
      `/v1/hr/payroll/runs/${runId}/lines/${employeeId}/flags/${flagId}`,
      { status },
    );
    return data.data;
  },
  async getEmployeeSecurityDeposit(employeeId: number): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.get<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit`,
    );
    return data.data;
  },
  async listEmployeeSecurityDeposits(status?: SecurityDepositStatus): Promise<SecurityDepositListItem[]> {
    const { data } = await api.get<ApiEnvelope<SecurityDepositListItem[]>>(
      '/v1/hr/security-deposits',
      { params: status ? { status } : undefined },
    );
    return data.data;
  },
  async createEmployeeSecurityDeposit(
    employeeId: number,
    payload: {
      total_amount: number;
      installment_count: number;
      start_period_start?: string;
      /** One amount per consecutive cycle from start_period_start; 0 skips that cycle. */
      installment_amounts?: number[];
      notes?: string;
    },
  ): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit`,
      payload,
    );
    return data.data;
  },
  async refundEmployeeSecurityDeposit(
    employeeId: number,
    payload: { amount: number; notes?: string; stop_collection?: boolean },
  ): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit/refund`,
      payload,
    );
    return data.data;
  },
  async forfeitEmployeeSecurityDeposit(
    employeeId: number,
    payload: { amount: number; reason: string; stop_collection?: boolean },
  ): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit/forfeit`,
      payload,
    );
    return data.data;
  },
  /** Stops collecting the rest of an unfinished plan (target drops to what was recovered). */
  async closeEmployeeSecurityDeposit(employeeId: number, notes?: string): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit/close`,
      notes ? { notes } : {},
    );
    return data.data;
  },
  async cancelEmployeeSecurityDeposit(employeeId: number): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit/cancel`,
    );
    return data.data;
  },
  async updateEmployeeSecurityDepositSchedule(
    employeeId: number,
    installment_amounts: number[],
  ): Promise<EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/security-deposit/schedule`,
      { installment_amounts },
    );
    return data.data;
  },
  async getEmployeeLoan(employeeId: number): Promise<EmployeeLoanResponse> {
    const { data } = await api.get<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan`,
    );
    return data.data;
  },
  async listEmployeeLoans(status?: 'ACTIVE' | 'OUTSTANDING'): Promise<LoanListItem[]> {
    const { data } = await api.get<ApiEnvelope<LoanListItem[]>>(
      '/v1/hr/employee-loans',
      { params: status ? { status } : undefined },
    );
    return data.data;
  },
  async createEmployeeLoan(
    employeeId: number,
    payload: {
      total_amount: number;
      installment_count: number;
      amount_repaid_opening?: number;
      disbursement_date?: string;
      start_period_start?: string;
      /** One amount per consecutive cycle from start_period_start; 0 skips that cycle. */
      installment_amounts?: number[];
      notes?: string;
    },
  ): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan`,
      payload,
    );
    return data.data;
  },
  async repayLoanLumpSum(
    employeeId: number,
    payload: { amount: number; notes?: string },
  ): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan/lump-sum`,
      payload,
    );
    return data.data;
  },
  async writeOffLoan(
    employeeId: number,
    payload: { amount: number; reason: string },
  ): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan/write-off`,
      payload,
    );
    return data.data;
  },
  async cancelEmployeeLoan(employeeId: number): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan/cancel`,
    );
    return data.data;
  },
  async markLoanOutstanding(employeeId: number): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan/mark-outstanding`,
    );
    return data.data;
  },
  /** TAFSD-589: installments collected outside payroll (loan: kind 'loan', NPD: kind 'security-deposit'). */
  async markInstallmentCollected(
    kind: 'loan' | 'security-deposit',
    employeeId: number,
    payload: MarkInstallmentCollectedPayload,
  ): Promise<EmployeeLoanResponse & EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse & EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/${kind}/mark-collected`,
      payload,
    );
    return data.data;
  },
  async undoInstallmentCollected(
    kind: 'loan' | 'security-deposit',
    employeeId: number,
    transactionId: number,
  ): Promise<EmployeeLoanResponse & EmployeeSecurityDepositResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse & EmployeeSecurityDepositResponse>>(
      `/v1/hr/employees/${employeeId}/${kind}/collections/${transactionId}/undo`,
    );
    return data.data;
  },
  async markInstallmentsCollectedBulk(
    kind: 'employee-loans' | 'security-deposits',
    payload: { period_start: string; notes: string; items: { employee_id: number; amount?: number }[] },
  ): Promise<BulkMarkCollectedResult> {
    const { data } = await api.post<ApiEnvelope<BulkMarkCollectedResult>>(`/v1/hr/${kind}/mark-collected`, payload);
    return data.data;
  },
  async updateEmployeeLoanSchedule(
    employeeId: number,
    installment_amounts: number[],
  ): Promise<EmployeeLoanResponse> {
    const { data } = await api.post<ApiEnvelope<EmployeeLoanResponse>>(
      `/v1/hr/employees/${employeeId}/loan/schedule`,
      { installment_amounts },
    );
    return data.data;
  },
  async uploadEmployeePhotoSlot(
    employeeId: number,
    file: File,
    slot: 'profile' | 'father' | 'mother' | 'spouse' = 'profile',
  ): Promise<{ url: string }> {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await api.post<ApiEnvelope<{ url: string }>>(
      `/v1/media/employee/${employeeId}/photo?slot=${slot}`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    );
    return data.data;
  },
};
