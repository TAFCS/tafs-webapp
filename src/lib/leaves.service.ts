import api from "@/lib/api";
import type { StaffAttendanceStatus } from "@/lib/attendance.service";

export type LeaveRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

/**
 * TAFSD-462 / TAFSD-889: the types whose pay the approver chooses when
 * approving: sick leave, and "Leave" (code UNPAID, which was always unpaid).
 * Mirrors paidChoice in the backend's leave-type-rules.ts.
 */
export const approverChoosesPaid = (code: string | undefined) => code === "SICK" || code === "UNPAID";

/** What choosing Paid means for this type: sick leave stays sick leave; paid Leave is marked Excused. */
export const paidChoiceHint = (code: string | undefined) =>
  code === "SICK" ? "Counts as sick leave" : "Not deducted in payroll";

export interface LeaveRequest {
  id: number;
  employee_id: number;
  leave_type_id: number;
  start_date: string;
  end_date: string;
  reason: string | null;
  attachment_url: string | null;
  attachment_type: string | null;
  status: LeaveRequestStatus;
  /** TAFSD-462: set on approval. Sick leave and Leave: the approver's choice; other types: the type's is_paid. */
  is_paid: boolean | null;
  reviewed_by: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  leave_types: { id: number; code: string; name: string; is_paid: boolean };
  employee_profiles: {
    id: number;
    full_name: string | null;
    employee_code: string | null;
    campus_id: number | null;
    campuses?: { id: number; campus_name: string } | null;
  };
  reviewer?: { id: string; full_name: string | null } | null;
  /** TAFSD-624: set when HR entered the leave for the employee; null when the employee applied. */
  entered_by?: string | null;
  enterer?: { id: string; full_name: string | null } | null;
  /**
   * TAFSD-621: for a pending request, the leave-type rules it breaks (casual
   * leave: permanent staff only, one day, once per 26th–25th pay cycle). The backend
   * refuses to approve it while any are listed. Absent on older API builds.
   */
  rule_issues?: string[];
  /**
   * TAFSD-895: for a pending request, the working days in its dates that HR
   * already set by hand. Approving asks HR whether to change them to the leave
   * or keep them. Absent on older API builds.
   */
  hand_set_days?: HandSetDay[];
}

/** TAFSD-895: a working day HR set by hand, and what they set it to. A leave changes it only if HR chooses to. */
export interface HandSetDay {
  date: string;
  /** Null when an older API build sent only the date. */
  status: StaffAttendanceStatus | null;
}

const DAY_STATUS_LABEL: Record<StaffAttendanceStatus, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ABSENT: "Absent",
  HALF_DAY: "Half Day",
  EXCUSED: "Excused",
  SICK_LEAVE: "Sick Leave",
  CASUAL_LEAVE: "Casual Leave",
  ANNUAL_LEAVE: "Annual Leave",
  UNPAID_LEAVE: "Unpaid Leave",
};

/** TAFSD-895: what HR does with the days set by hand when going ahead. */
export type HandSetChoice = "change" | "keep";

/**
 * TAFSD-895: what a leave's days become in attendance, as the backend writes
 * them (leaveCodeToStatus): "Sick Leave", "Excused"… Null until the pay is
 * chosen for a type that needs it.
 */
export function leaveDayLabel(code: string | null | undefined, isPaid: boolean | null | undefined): string | null {
  if (approverChoosesPaid(code ?? undefined) && (isPaid === null || isPaid === undefined)) return null;
  const status: StaffAttendanceStatus =
    code === "SICK"
      ? isPaid === false ? "UNPAID_LEAVE" : "SICK_LEAVE"
      : code === "CASUAL"
        ? "CASUAL_LEAVE"
        : code === "ANNUAL"
          ? "ANNUAL_LEAVE"
          : code === "UNPAID"
            ? isPaid === true ? "EXCUSED" : "UNPAID_LEAVE"
            : "EXCUSED";
  return DAY_STATUS_LABEL[status];
}

/** "Fri, Dec 5: Absent" */
export function handSetDayLabel(day: HandSetDay): string {
  const when = new Date(`${day.date}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  });
  return day.status ? `${when}: ${DAY_STATUS_LABEL[day.status] ?? day.status}` : when;
}

/**
 * TAFSD-895: what still stops HR going ahead past days set by hand, or null.
 * Going ahead takes a choice (change them to the leave, or keep them) and
 * then a reason. `askReason` is false only against an older backend, which
 * has nowhere to save the reason.
 */
export function handSetHold(
  days: HandSetDay[],
  choice: HandSetChoice | null,
  reason: string,
  askReason = true,
): string | null {
  if (!days.length) return null;
  if (!choice) return "Choose whether to change the days set by hand or keep them";
  if (askReason && !reason.trim()) {
    return choice === "change" ? "Write why you're changing the days set by hand" : "Write why you're keeping the days set by hand";
  }
  return null;
}

/** The hand-set days a Mark leave check found, with their status where the API sends it. */
export function handSetDaysOf(check: MarkLeaveCheck): HandSetDay[] {
  return check.hand_set_days ?? check.manual_days.map((date) => ({ date, status: null }));
}

interface ApiEnvelope<T> {
  data: T;
}

export interface ListLeaveRequestsParams {
  campusId?: string;
  leaveTypeCode?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
}

/** TAFSD-624: a leave type HR can mark, with the rules the form follows. */
export interface MarkableLeaveType {
  id: number;
  code: string;
  name: string;
  is_paid: boolean;
  /** Sick leave and Leave: HR chooses Paid or Unpaid. */
  paid_choice: boolean;
  single_day: boolean;
  max_per_pay_cycle: number | null;
  permanent_only: boolean;
}

export interface MarkLeaveBody {
  employeeId: number;
  leaveTypeCode: string;
  startDate: string;
  endDate: string;
  reason: string;
  isPaid?: boolean;
  /** Enter it even though it breaks a leave-type rule (after the warning). */
  overrideRules?: boolean;
  /** TAFSD-895: why HR goes ahead past days set by hand. Saved in the audit log. */
  handSetReason?: string;
  /** TAFSD-895: true changes the days set by hand to this leave; otherwise they stay as set. */
  overrideHandSet?: boolean;
}

/** TAFSD-624: what marking a leave would do. Nothing is saved. */
export interface MarkLeaveCheck {
  employee: { id: number; full_name: string | null; employee_code: string | null };
  leave_type: { code: string; name: string };
  start_date: string;
  end_date: string;
  is_paid: boolean | null;
  /** Working days that will be marked as leave. */
  working_days: string[];
  /** Working days HR already set by hand; the leave changes them only if HR chooses to. */
  manual_days: string[];
  /** TAFSD-895: the same days with what HR set them to. Absent on older API builds. */
  hand_set_days?: HandSetDay[];
  /** Refused outright. */
  blocking: string[];
  /** Leave-type rules it breaks; HR may enter it anyway. */
  rule_issues: string[];
}

export type MarkLeaveResult = LeaveRequest & { attendance_days: number; overridden_rules: string[] };

export const leavesService = {
  /** TAFSD-624 */
  async markTypes(): Promise<MarkableLeaveType[]> {
    const { data } = await api.get<ApiEnvelope<MarkableLeaveType[]>>("/v1/hr/leaves/mark/types");
    return data.data;
  },

  /** TAFSD-624 */
  async checkMark(body: MarkLeaveBody): Promise<MarkLeaveCheck> {
    const { data } = await api.post<ApiEnvelope<MarkLeaveCheck>>("/v1/hr/leaves/mark/check", body);
    return data.data;
  },

  /** TAFSD-624: saved already approved; attendance is written as on approval. */
  async mark(body: MarkLeaveBody): Promise<MarkLeaveResult> {
    const { data } = await api.post<ApiEnvelope<MarkLeaveResult>>("/v1/hr/leaves/mark", body);
    return data.data;
  },

  async list(params: ListLeaveRequestsParams = {}): Promise<LeaveRequest[]> {
    const { data } = await api.get<ApiEnvelope<LeaveRequest[]>>("/v1/hr/leaves", {
      params: {
        campusId: params.campusId,
        leaveTypeCode: params.leaveTypeCode,
        status: params.status,
        fromDate: params.fromDate,
        toDate: params.toDate,
      },
    });
    return data.data;
  },

  async getById(id: number): Promise<LeaveRequest> {
    const { data } = await api.get<ApiEnvelope<LeaveRequest>>(`/v1/hr/leaves/${id}`);
    return data.data;
  },

  async review(
    id: number,
    body: {
      status: "APPROVED" | "REJECTED";
      reviewReason?: string;
      isPaid?: boolean;
      handSetReason?: string;
      overrideHandSet?: boolean;
    },
  ): Promise<LeaveRequest> {
    const { data } = await api.patch<ApiEnvelope<LeaveRequest>>(`/v1/hr/leaves/${id}/review`, {
      status: body.status,
      reviewReason: body.reviewReason,
      isPaid: body.isPaid,
      handSetReason: body.handSetReason,
      overrideHandSet: body.overrideHandSet,
    });
    return data.data;
  },

  async revoke(id: number, reviewReason: string): Promise<LeaveRequest> {
    const { data } = await api.patch<ApiEnvelope<LeaveRequest>>(`/v1/hr/leaves/${id}/revoke`, {
      reviewReason,
    });
    return data.data;
  },
};

export interface SaturdaySchedule {
  id: number;
  employee_id: number;
  date: string;
  marked_by: string;
  marked_at: string;
  employee_profiles: {
    id: number;
    full_name: string | null;
    campus_id: number | null;
    segment_id?: number | null;
    segments?: { id: number; code: string; name: string; display_order: number } | null;
    employee_class_section_assignments?: {
      section_id: number;
      class_id: number;
      sections?: { description: string };
      classes?: {
        description: string;
        class_code: string;
        segment_id: number | null;
        segments?: { id: number; code: string; name: string; display_order: number } | null;
      };
    }[];
  };
  users: { id: string; full_name: string | null };
}

export interface ListSaturdaySchedulesParams {
  month: string;
  campusId?: string;
  sectionId?: number;
  employeeId?: number;
}

export interface CreateSaturdaySchedulesResult {
  created: SaturdaySchedule[];
  /** Employees skipped because they're already at the 5-per-month cap. */
  skipped_cap: { employee_id: number; full_name: string | null }[];
  /** Employees who already have a HOLIDAY calendar override for this date —
   *  the mandatory Saturday now takes priority and the holiday will be ignored for them. */
  holiday_conflicts: { employee_id: number; full_name: string | null }[];
}

export const saturdaySchedulesService = {
  async list(params: ListSaturdaySchedulesParams): Promise<SaturdaySchedule[]> {
    const { data } = await api.get<ApiEnvelope<SaturdaySchedule[]>>("/v1/hr/saturday-schedules", {
      params,
    });
    return data.data;
  },

  async create(employeeIds: number[], dates: string[]): Promise<CreateSaturdaySchedulesResult> {
    const { data } = await api.post<ApiEnvelope<CreateSaturdaySchedulesResult>>("/v1/hr/saturday-schedules", {
      employeeIds,
      dates,
    });
    return data.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/v1/hr/saturday-schedules/${id}`);
  },

  /** TAFSD-445: Saturdays this employee's campus + segment works that they aren't marked for (this cycle and next). */
  async suggestions(employeeId: number): Promise<SaturdaySuggestions> {
    const { data } = await api.get<ApiEnvelope<SaturdaySuggestions>>(`/v1/hr/saturday-schedules/suggestions/${employeeId}`);
    return data.data;
  },

  /** TAFSD-445: employees with no working Saturday in a cycle where most of their segment has some. */
  async gaps(month: string, campusId?: string): Promise<SaturdayGap[]> {
    const { data } = await api.get<ApiEnvelope<SaturdayGap[]>>("/v1/hr/saturday-schedules/gaps", {
      params: { month, ...(campusId ? { campusId } : {}) },
    });
    return data.data;
  },
};

export interface SaturdaySuggestions {
  employee_id: number;
  /** YYYY-MM-DD, ascending. */
  dates: string[];
  group: { campus: string | null; segment: string | null; size: number } | null;
}

export interface SaturdayGap {
  employee_id: number;
  full_name: string | null;
  employee_code: string | null;
  campus: string | null;
  segment: string | null;
  join_date: string | null;
  dates: string[];
}

export interface ShiftOverride {
  id: number;
  employee_id: number;
  date: string;
  override_start_time: string | null;
  override_end_time: string | null;
  reason: string | null;
  created_by: string;
  created_at: string;
  employee_profiles: {
    id: number;
    full_name: string | null;
    campus_id: number | null;
  };
}

export interface ListShiftOverridesParams {
  employee_id?: number;
  date_from?: string;
  date_to?: string;
}

export interface CreateShiftOverridesParams {
  employee_ids: number[];
  dates: string[];
  override_start_time?: string;
  override_end_time?: string;
  reason?: string;
}

export const shiftOverridesService = {
  async list(params: ListShiftOverridesParams): Promise<ShiftOverride[]> {
    const { data } = await api.get<ApiEnvelope<ShiftOverride[]>>("/v1/hr/shift-overrides", {
      params,
    });
    return data.data;
  },

  async bulkCreate(params: CreateShiftOverridesParams): Promise<ShiftOverride[]> {
    const { data } = await api.post<ApiEnvelope<ShiftOverride[]>>("/v1/hr/shift-overrides", params);
    return data.data;
  },

  async remove(id: number): Promise<void> {
    await api.delete(`/v1/hr/shift-overrides/${id}`);
  },
};
