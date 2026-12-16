"use client";

import { useEffect, useState } from "react";
import {
  Clock,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  Building,
  Save,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Calendar,
  Settings2,
  User,
  Users2,
  Bell,
  X,
} from "lucide-react";
import { campusesService, Campus, CampusClassInfo } from "@/lib/campuses.service";
import {
  attendanceService,
  BulkScheduleResult,
  ClassCheckInSchedule,
  ClassTimingNotificationPreview,
  ScheduleDayPayload,
} from "@/lib/attendance.service";
import { hrService, PolicySet, PolicyRule, Department, EmployeeProfile, Segment } from "@/lib/hr.service";
import { useAttendanceSettingsAccess } from "@/hooks/use-attendance-settings-access";
import { getCurrentAcademicYear } from "@/lib/fee-utils";
import { todayPk } from "@/lib/report-url-params";
import { ChipMultiSelect } from "@/components/inputs/ChipMultiSelect";

/**
 * A Prisma `@db.Time` column arrives as an ISO instant pinned to 1970-01-01, so
 * the wall clock is in its UTC fields — reading it any other way shifts the
 * time by the browser's offset.
 */
function hhmm(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${String(parsed.getUTCHours()).padStart(2, "0")}:${String(parsed.getUTCMinutes()).padStart(2, "0")}`;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * The days that differ from the ordinary one, for a given column — so Friday's
 * earlier finish is visible in the table without opening the row.
 */
function overrideNote(
  schedule: ClassCheckInSchedule,
  field: "expected_check_in" | "end_time" | "intermediate_time",
) {
  const differing = (schedule.class_check_in_schedule_days ?? []).filter(
    (d) => hhmm(d[field]) !== hhmm(schedule[field]),
  );
  if (differing.length === 0) return null;
  return (
    <span className="block text-[11px] font-normal text-amber-600 dark:text-amber-500 mt-0.5">
      {differing.map((d) => `${DAY_SHORT[d.day_of_week]} ${hhmm(d[field]) ?? "—"}`).join(", ")}
    </span>
  );
}

/** The API's message for a failed request, or the fallback. */
function apiMessage(err: unknown, fallback: string): string {
  const message = (err as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
  if (Array.isArray(message)) return message.join(", ");
  return message || fallback;
}

export default function AttendanceSettingsPage() {
  const access = useAttendanceSettingsAccess();
  // TAFSD-760: bulk actions need the same right as editing one schedule.
  const canBulk = access.can("schedules.manage");
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [classes, setClasses] = useState<CampusClassInfo[]>([]);
  const [selectedCampusId, setSelectedCampusId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"students" | "staff" | "recompute">("students");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Student Schedules Tab State
  const [schedules, setSchedules] = useState<ClassCheckInSchedule[]>([]);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingScheduleId, setEditingScheduleId] = useState<number | null>(null);
  const [scheduleForm, setScheduleForm] = useState({
    class_id: "",
    expected_check_in: "08:00",
    end_time: "",
    intermediate_time: "",
    effective_from: todayPk(),
    // TAFSD-385: optional last day of temporary timings ("" = open-ended).
    effective_to: "",
    notify_parents: false,
  });
  /**
   * Weekday overrides being edited. A row replaces the base for that day
   * wholesale — the backend does not merge field by field.
   */
  const [scheduleDays, setScheduleDays] = useState<ScheduleDayPayload[]>([]);
  // TAFSD-760: Add can create the same timings for several classes at once.
  const [scheduleClassIds, setScheduleClassIds] = useState<number[]>([]);
  // TAFSD-760: rows ticked for a bulk action, and the "Set timings" dialog.
  const [selectedScheduleIds, setSelectedScheduleIds] = useState<number[]>([]);
  const [showBulkTiming, setShowBulkTiming] = useState(false);
  const [bulkForm, setBulkForm] = useState({
    expected_check_in: "",
    end_time: "",
    intermediate_time: "",
    effective_from: "",
    effective_to: "",
    notify_parents: false,
  });
  const [bulkBusy, setBulkBusy] = useState(false);
  // A reload or a campus switch drops ticks for rows no longer on screen.
  useEffect(() => {
    const onScreen = new Set(schedules.map((x) => x.id));
    setSelectedScheduleIds((prev) => (prev.every((id) => onScreen.has(id)) ? prev : prev.filter((id) => onScreen.has(id))));
  }, [schedules]);
  // The exact text parents would receive, fetched whenever the notify toggle
  // is on and the inputs change — nobody should fire a push blind.
  const [notifyPreview, setNotifyPreview] = useState<ClassTimingNotificationPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Staff Defaults Tab State
  const [activePolicySet, setActivePolicySet] = useState<PolicySet | null>(null);
  const [policyRules, setPolicyRules] = useState<{
    studentTimeId?: number;
    studentTimeVal: string;
    staffTimeId?: number;
    staffTimeVal: string;
    staffGraceId?: number;
    staffGraceVal: number;
  }>({
    studentTimeVal: "08:00",
    staffTimeVal: "08:30",
    staffGraceVal: 15,
  });

  // Recompute State
  const [recomputeForm, setRecomputeForm] = useState({
    date_from: todayPk(),
    date_to: todayPk(),
    class_id: "",
    target: "ALL" as "ALL" | "STAFF" | "STUDENTS",
    department_id: "",
    staff_category_id: "",
    segment_id: "",
  });
  const [departments, setDepartments] = useState<Department[]>([]);
  const [recomputeSegments, setRecomputeSegments] = useState<Segment[]>([]);
  const recomputeCategories =
    departments.find((d) => String(d.id) === recomputeForm.department_id)?.staff_categories ?? [];

  // Department / staff-category options for the Recompute tab's staff filters.
  useEffect(() => {
    if (activeTab !== "recompute" || departments.length > 0) return;
    hrService.listDepartments().then(setDepartments).catch(console.error);
  }, [activeTab, departments.length]);

  // Segment options follow the picked campus so admins only see segments
  // that run on the campus they are about to recompute.
  useEffect(() => {
    if (activeTab !== "recompute" || selectedCampusId == null) return;
    hrService.listSegments(selectedCampusId).then(setRecomputeSegments).catch(console.error);
    setRecomputeForm((prev) => ({ ...prev, segment_id: "" }));
  }, [activeTab, selectedCampusId]);

  // Single-employee quick search on the Recompute tab.
  const [recomputeEmployees, setRecomputeEmployees] = useState<EmployeeProfile[]>([]);
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [recomputeEmployee, setRecomputeEmployee] = useState<EmployeeProfile | null>(null);
  useEffect(() => {
    if (activeTab !== "recompute" || recomputeEmployees.length > 0) return;
    hrService.listEmployeesSummary().then(setRecomputeEmployees).catch(console.error);
  }, [activeTab, recomputeEmployees.length]);
  const employeeMatches = (() => {
    const q = employeeQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return recomputeEmployees
      .filter(
        (e) =>
          e.campus_id != null &&
          ((e.full_name ?? "").toLowerCase().includes(q) || (e.employee_code ?? "").toLowerCase().includes(q)),
      )
      .slice(0, 8);
  })();

  // Fetch Campuses & Classes
  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        const [campusList, classList] = await Promise.all([
          campusesService.list(),
          campusesService.listAllClasses(),
        ]);
        setCampuses(campusList);
        setClasses(classList);
        if (campusList.length > 0) {
          setSelectedCampusId(campusList[0].id);
        }
      } catch (err) {
        console.error(err);
        setError("Failed to load settings configuration.");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  // Fetch data depending on campus & tab
  useEffect(() => {
    if (selectedCampusId === null) return;
    setError(null);
    setSuccess(null);

    if (activeTab === "students") {
      fetchStudentSchedules(selectedCampusId);
    } else if (activeTab === "staff") {
      fetchCampusDefaults(selectedCampusId);
    }
  }, [selectedCampusId, activeTab]);

  // Keep the preview in step with the form while the toggle is on. Debounced
  // because it fires on every keystroke in a time input.
  useEffect(() => {
    const previewClassId = editingScheduleId !== null ? Number(scheduleForm.class_id) : scheduleClassIds[0];
    if (!scheduleForm.notify_parents || !previewClassId || selectedCampusId === null) {
      setNotifyPreview(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const handle = setTimeout(async () => {
      try {
        const preview = await attendanceService.previewClassTimingNotification({
          campus_id: selectedCampusId,
          class_id: previewClassId,
          expected_check_in: scheduleForm.expected_check_in,
          end_time: scheduleForm.end_time || null,
          effective_from: scheduleForm.effective_from,
          effective_to: scheduleForm.effective_to || null,
        });
        if (!cancelled) setNotifyPreview(preview);
      } catch {
        // A preview is a convenience — failing to build one must not block the save.
        if (!cancelled) setNotifyPreview(null);
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [
    scheduleForm.notify_parents,
    scheduleForm.class_id,
    scheduleClassIds,
    editingScheduleId,
    scheduleForm.expected_check_in,
    scheduleForm.end_time,
    scheduleForm.effective_from,
    scheduleForm.effective_to,
    selectedCampusId,
  ]);

  const fetchStudentSchedules = async (campusId: number) => {
    setLoading(true);
    try {
      const data = await attendanceService.getClassCheckInSchedules(campusId);
      setSchedules(data);
    } catch (err) {
      console.error(err);
      setError("Failed to fetch class check-in schedules.");
    } finally {
      setLoading(false);
    }
  };

  const fetchCampusDefaults = async (campusId: number) => {
    setLoading(true);
    try {
      const policySets = await hrService.listPolicies(campusId);
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);

      const activeSets = policySets
        .filter((s) => new Date(s.effective_from) <= today)
        .sort((a, b) => new Date(b.effective_from).getTime() - new Date(a.effective_from).getTime());

      const hasStudentTimeRule = (set: PolicySet) =>
        (set.hr_policy_rules || []).some(
          (r) =>
            r.rule_type === "EXPECTED_CHECK_IN_TIME_STUDENT" ||
            r.rule_type === "EXPECTED_CHECK_IN_TIME",
        );

      const activeSet =
        activeSets.find(hasStudentTimeRule) ?? activeSets[0] ?? policySets[0] ?? null;

      if (activeSet) {
        setActivePolicySet(activeSet);

        const rules = activeSet.hr_policy_rules || [];
        const studentTimeRule = rules.find((r) => r.rule_type === "EXPECTED_CHECK_IN_TIME_STUDENT");
        const staffTimeRule = rules.find((r) => r.rule_type === "EXPECTED_CHECK_IN_TIME_STAFF");
        const staffGraceRule = rules.find((r) => r.rule_type === "LATE_GRACE_PERIOD_MINS_STAFF");

        const parseTimeRuleVal = (rule: PolicyRule | undefined) => {
          if (!rule?.value_json) return "";
          return rule.value_json.time || "";
        };

        const parseGraceRuleVal = (rule: PolicyRule | undefined) => {
          if (!rule?.value_json) return 0;
          const m = rule.value_json.minutes;
          if (typeof m === "number") return m;
          if (typeof m === "string") {
            const n = parseInt(m, 10);
            return Number.isNaN(n) ? 0 : n;
          }
          return 0;
        };

        setPolicyRules({
          studentTimeId: studentTimeRule?.id,
          studentTimeVal: parseTimeRuleVal(studentTimeRule) || "08:00",
          staffTimeId: staffTimeRule?.id,
          staffTimeVal: parseTimeRuleVal(staffTimeRule) || "08:30",
          staffGraceId: staffGraceRule?.id,
          staffGraceVal: parseGraceRuleVal(staffGraceRule) ?? 15,
        });
      } else {
        setActivePolicySet(null);
      }
    } catch (err) {
      console.error(err);
      setError("Failed to fetch campus policies.");
    } finally {
      setLoading(false);
    }
  };

  // Schedule Actions
  const handleOpenAddSchedule = () => {
    setEditingScheduleId(null);
    setScheduleClassIds([]);
    setScheduleForm({
      class_id: classes[0]?.id ? String(classes[0].id) : "",
      expected_check_in: "08:00",
      end_time: "",
      intermediate_time: "",
        effective_from: todayPk(),
      effective_to: "",
      notify_parents: false,
    });
    setScheduleDays([]);
    setNotifyPreview(null);
    setShowScheduleModal(true);
  };

  const handleOpenEditSchedule = (schedule: ClassCheckInSchedule) => {
    setEditingScheduleId(schedule.id);
    
    // Parse Date UTC to simple local YYYY-MM-DD
    const dateStr = new Date(schedule.effective_from).toISOString().split("T")[0];
    
    setScheduleForm({
      class_id: String(schedule.class_id),
      expected_check_in: hhmm(schedule.expected_check_in) ?? "08:00",
      end_time: hhmm(schedule.end_time) ?? "",
      intermediate_time: hhmm(schedule.intermediate_time) ?? "",
        effective_from: dateStr,
      effective_to: schedule.effective_to ? new Date(schedule.effective_to).toISOString().split("T")[0] : "",
      // Never pre-ticked on an edit: announcing is a deliberate act each time.
      notify_parents: false,
    });
    setScheduleDays(
      (schedule.class_check_in_schedule_days ?? []).map((d) => ({
        day_of_week: d.day_of_week,
        expected_check_in: hhmm(d.expected_check_in) ?? "",
        end_time: hhmm(d.end_time),
        intermediate_time: hhmm(d.intermediate_time),
      })),
    );
    setNotifyPreview(null);
    setShowScheduleModal(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCampusId === null) return;
    if (editingScheduleId === null && scheduleClassIds.length === 0) {
      setError("Pick at least one class.");
      return;
    }
    // TAFSD-760: several classes go through one bulk save.
    if (editingScheduleId === null && scheduleClassIds.length > 1) {
      setSaving(true);
      setError(null);
      setSuccess(null);
      try {
        const result = await attendanceService.bulkCreateClassCheckInSchedules({
          campus_id: selectedCampusId,
          class_ids: scheduleClassIds,
          expected_check_in: scheduleForm.expected_check_in,
          end_time: scheduleForm.end_time || null,
          intermediate_time: scheduleForm.intermediate_time || null,
          effective_from: scheduleForm.effective_from,
          effective_to: scheduleForm.effective_to || null,
          days: scheduleDays.map((d) => ({
            day_of_week: d.day_of_week,
            expected_check_in: d.expected_check_in,
            end_time: d.end_time || null,
            intermediate_time: d.intermediate_time || null,
          })),
          notify_parents: scheduleForm.notify_parents,
        });
        reportBulk(result, "created", scheduleForm.notify_parents);
        setShowScheduleModal(false);
        fetchStudentSchedules(selectedCampusId);
        recomputeToday(selectedCampusId);
      } catch (err) {
        setError(apiMessage(err, "Failed to save schedules."));
      } finally {
        setSaving(false);
      }
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);

    const classId = editingScheduleId !== null ? Number(scheduleForm.class_id) : scheduleClassIds[0];
    const payload = {
      class_id: classId,
      campus_id: selectedCampusId,
      expected_check_in: scheduleForm.expected_check_in,
      // An empty input clears the column rather than leaving a stale time.
      end_time: scheduleForm.end_time || null,
      intermediate_time: scheduleForm.intermediate_time || null,
      effective_from: scheduleForm.effective_from,
      // Empty clears it, so the timings are open-ended again.
      effective_to: scheduleForm.effective_to || null,
      // Always sent, so clearing every override actually clears them.
      days: scheduleDays.map((d) => ({
        day_of_week: d.day_of_week,
        expected_check_in: d.expected_check_in,
        end_time: d.end_time || null,
        intermediate_time: d.intermediate_time || null,
      })),
      notify_parents: scheduleForm.notify_parents,
    };

    try {
      const saved = editingScheduleId
        ? await attendanceService.updateClassCheckInSchedule(editingScheduleId, {
            expected_check_in: payload.expected_check_in,
            end_time: payload.end_time,
            intermediate_time: payload.intermediate_time,
            effective_from: payload.effective_from,
            effective_to: payload.effective_to,
            days: payload.days,
            notify_parents: payload.notify_parents,
          })
        : await attendanceService.createClassCheckInSchedule(payload);

      const base = editingScheduleId
        ? "Class schedule updated successfully."
        : "Class schedule created successfully.";
      const report = saved.notification_report;
      // The save succeeded either way; a notification that only partly landed
      // is a warning next to the success, not a failure of the save.
      if (saved.notification_warning && report && report.failed === 0) {
        setSuccess(`${base} ${saved.notification_warning}`);
      } else if (saved.notification_warning) {
        setSuccess(base);
        setError(saved.notification_warning);
      } else if (payload.notify_parents) {
        setSuccess(`${base} Parents notified.`);
      } else {
        setSuccess(`${base} Parents were not notified.`);
      }
      setShowScheduleModal(false);
      fetchStudentSchedules(selectedCampusId);

      const today = todayPk();
      try {
        await attendanceService.recomputeLateStatus({
          campus_id: selectedCampusId,
          date_from: today,
          date_to: today,
          class_id: classId,
        });
      } catch {
        // non-fatal
      }
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to save schedule.");
    } finally {
      setSaving(false);
    }
  };

  // ─── TAFSD-760: bulk actions on ticked schedules ───────────────────────
  const recomputeToday = (campusId: number) => {
    const today = todayPk();
    attendanceService
      .recomputeLateStatus({ campus_id: campusId, date_from: today, date_to: today, target: "STUDENTS" })
      .catch(() => { /* non-fatal, as after a single save */ });
  };

  const reportBulk = (result: BulkScheduleResult, verb: string, notified: boolean) => {
    const parts = [`${result.done} of ${result.total} class schedule${result.total === 1 ? "" : "s"} ${verb}.`];
    if (result.skipped > 0) parts.push(`${result.skipped} already had a schedule from that date.`);
    if (notified && result.notification) {
      parts.push(`Parents notified: ${result.notification.families_notified} famil${result.notification.families_notified === 1 ? "y" : "ies"}.`);
    }
    setSuccess(parts.join(" "));
    const problems = [
      ...result.errors.map((e) => {
        const cls = classes.find((c) => c.id === e.class_id)?.description;
        return cls ? `${cls}: ${e.message}` : e.message;
      }),
      ...(result.notification_warning ? [result.notification_warning] : []),
    ];
    setError(problems.length ? problems.join(" · ") : null);
  };

  const toggleScheduleSelected = (id: number) =>
    setSelectedScheduleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const openBulkTiming = () => {
    setBulkForm({ expected_check_in: "", end_time: "", intermediate_time: "", effective_from: "", effective_to: "", notify_parents: false });
    setShowBulkTiming(true);
  };

  const handleBulkTiming = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCampusId === null || selectedScheduleIds.length === 0) return;
    // A blank box keeps each row's own value.
    const change = Object.fromEntries(
      (["expected_check_in", "end_time", "intermediate_time", "effective_from", "effective_to"] as const)
        .filter((k) => bulkForm[k] !== "")
        .map((k) => [k, bulkForm[k]]),
    );
    if (Object.keys(change).length === 0 && !bulkForm.notify_parents) {
      setError("Fill in at least one timing to change.");
      return;
    }
    setBulkBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await attendanceService.bulkUpdateClassCheckInSchedules({
        ids: selectedScheduleIds,
        ...change,
        notify_parents: bulkForm.notify_parents,
      });
      reportBulk(result, "updated", bulkForm.notify_parents);
      setShowBulkTiming(false);
      setSelectedScheduleIds([]);
      fetchStudentSchedules(selectedCampusId);
      recomputeToday(selectedCampusId);
    } catch (err) {
      setError(apiMessage(err, "Failed to update the schedules."));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkNotify = async () => {
    if (selectedCampusId === null || selectedScheduleIds.length === 0) return;
    const n = selectedScheduleIds.length;
    if (!confirm(`Send the current timings to the parents of ${n} class${n === 1 ? "" : "es"}?`)) return;
    setBulkBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await attendanceService.bulkNotifyClassCheckInSchedules(selectedScheduleIds);
      reportBulk(result, "announced", true);
      setSelectedScheduleIds([]);
      fetchStudentSchedules(selectedCampusId);
    } catch (err) {
      setError(apiMessage(err, "Failed to notify parents."));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedCampusId === null || selectedScheduleIds.length === 0) return;
    const n = selectedScheduleIds.length;
    if (!confirm(`Delete ${n} class schedule${n === 1 ? "" : "s"}? Those classes fall back to the campus-wide settings.`)) return;
    setBulkBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await attendanceService.bulkDeleteClassCheckInSchedules(selectedScheduleIds);
      reportBulk(result, "deleted", false);
      setSelectedScheduleIds([]);
      fetchStudentSchedules(selectedCampusId);
    } catch (err) {
      setError(apiMessage(err, "Failed to delete the schedules."));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteSchedule = async (id: number) => {
    if (!confirm("Are you sure you want to delete this schedule?")) return;
    setError(null);
    setSuccess(null);
    try {
      await attendanceService.deleteClassCheckInSchedule(id);
      setSuccess("Class schedule deleted successfully.");
      if (selectedCampusId !== null) fetchStudentSchedules(selectedCampusId);
    } catch (err) {
      console.error(err);
      setError("Failed to delete class schedule.");
    }
  };

  // Staff/Campus Defaults Actions
  const handleSaveDefaults = async () => {
    if (!activePolicySet || selectedCampusId === null) return;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const setId = activePolicySet.id;

      // 1. Student Expected Time
      const timeStudPayload = { rule_type: "EXPECTED_CHECK_IN_TIME_STUDENT", value_json: { time: policyRules.studentTimeVal }, applies_to: "STUDENT" };
      if (policyRules.studentTimeId) {
        await hrService.updatePolicyRule(setId, policyRules.studentTimeId, timeStudPayload);
      } else {
        await hrService.createPolicyRule(setId, timeStudPayload);
      }

      // Students have no grace period — LATE_GRACE_PERIOD_MINS_STUDENT is not
      // written any more, and the resolver no longer reads it.

      // 2. Staff Expected Time
      const timeStaffPayload = { rule_type: "EXPECTED_CHECK_IN_TIME_STAFF", value_json: { time: policyRules.staffTimeVal }, applies_to: "STAFF" };
      if (policyRules.staffTimeId) {
        await hrService.updatePolicyRule(setId, policyRules.staffTimeId, timeStaffPayload);
      } else {
        await hrService.createPolicyRule(setId, timeStaffPayload);
      }

      // 4. Staff Grace Minutes
      const graceStaffPayload = { rule_type: "LATE_GRACE_PERIOD_MINS_STAFF", value_json: { minutes: Number(policyRules.staffGraceVal) }, applies_to: "STAFF" };
      if (policyRules.staffGraceId) {
        await hrService.updatePolicyRule(setId, policyRules.staffGraceId, graceStaffPayload);
      } else {
        await hrService.createPolicyRule(setId, graceStaffPayload);
      }

      setSuccess("Campus defaults saved successfully.");
      fetchCampusDefaults(selectedCampusId);

      // Re-apply late status for today so existing check-ins reflect new rules
      const today = todayPk();
      try {
        await attendanceService.recomputeLateStatus({
          campus_id: selectedCampusId,
          date_from: today,
          date_to: today,
        });
        setSuccess("Campus defaults saved and today's attendance re-evaluated.");
      } catch {
        setSuccess(
          "Campus defaults saved. Use the Recompute tab if today's statuses still look wrong.",
        );
      }
    } catch (err: any) {
      console.error(err);
      setError(err.response?.data?.message || "Failed to save campus defaults.");
    } finally {
      setSaving(false);
    }
  };

  const handleCreatePolicySetInline = async () => {
    if (selectedCampusId === null) return;
    setSaving(true);
    setError(null);
    try {
      await hrService.createPolicySet({
        campus_id: selectedCampusId,
        academic_year: getCurrentAcademicYear(),
        effective_from: todayPk(),
        description: "Auto-generated default policy set for late settings",
      });
      setSuccess("Created policy set successfully. You can now configure settings.");
      fetchCampusDefaults(selectedCampusId);
    } catch (err) {
      console.error(err);
      setError("Failed to create policy set.");
    } finally {
      setSaving(false);
    }
  };

  // Recompute Action
  const handleRecompute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCampusId === null) return;
    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await attendanceService.recomputeLateStatus({
        campus_id: selectedCampusId,
        date_from: recomputeForm.date_from,
        date_to: recomputeForm.date_to,
        target: recomputeForm.target,
        class_id:
          recomputeForm.target !== "STAFF" && recomputeForm.class_id ? Number(recomputeForm.class_id) : undefined,
        employee_id: recomputeForm.target === "STAFF" && recomputeEmployee ? recomputeEmployee.id : undefined,
        department_id:
          recomputeForm.target === "STAFF" && !recomputeEmployee && recomputeForm.department_id
            ? Number(recomputeForm.department_id)
            : undefined,
        staff_category_id:
          recomputeForm.target === "STAFF" && !recomputeEmployee && recomputeForm.staff_category_id
            ? Number(recomputeForm.staff_category_id)
            : undefined,
        segment_id:
          recomputeForm.target === "STAFF" && !recomputeEmployee && recomputeForm.segment_id
            ? Number(recomputeForm.segment_id)
            : undefined,
      });

      setSuccess(
        `Late status recomputation complete! Students recomputed: ${res.studentsRecomputed}. Staff recomputed: ${res.staffRecomputed}.` +
          (res.staleDayOffCleared ? ` Outdated day-off entries cleared: ${res.staleDayOffCleared}.` : "")
      );
    } catch (err: any) {
      console.error(err);
      setError(
        err.response?.data?.message ||
          "The server did not reply in time. A large recompute keeps running in the background — wait a few minutes before trying again, or narrow it (staff only, a department, fewer days)."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div className="p-2.5 bg-primary/10 rounded-2xl">
            <Clock className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-3xl font-black tracking-tight text-zinc-900 dark:text-white font-outfit">Attendance settings</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">Manage expected check-in schedules, grace periods and recompute statuses</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          {/* Campus Selector */}
          <div className="flex items-center space-x-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-1.5 shadow-sm">
            <Building className="h-4 w-4 text-zinc-400" />
            <select
              className="bg-transparent border-none text-sm font-semibold outline-none focus:ring-0 text-zinc-800 dark:text-zinc-200"
              value={selectedCampusId || ""}
              onChange={(e) => setSelectedCampusId(parseInt(e.target.value, 10))}
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.campus_name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-zinc-200 dark:border-zinc-800">
        <button
          onClick={() => setActiveTab("students")}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
            activeTab === "students"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <Users2 className="h-4 w-4" />
          Student Schedules
        </button>
        <button
          onClick={() => setActiveTab("staff")}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
            activeTab === "staff"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <Settings2 className="h-4 w-4" />
          Campus Defaults
        </button>
        <button
          onClick={() => setActiveTab("recompute")}
          className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
            activeTab === "recompute"
              ? "border-primary text-primary"
              : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          }`}
        >
          <RefreshCw className="h-4 w-4" />
          Recompute Status
        </button>
      </div>

      {/* Notifications */}
      {error && (
        <div className="flex items-center gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400 animate-in fade-in">
          <AlertCircle className="h-5 w-5 text-rose-500 flex-shrink-0" />
          <p className="flex-1 font-semibold">{error}</p>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400 animate-in fade-in">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0" />
          <p className="flex-1 font-semibold">{success}</p>
        </div>
      )}

      {/* Loading state */}
      {loading && !showScheduleModal && (
        <div className="bg-white dark:bg-zinc-900/30 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-12 flex flex-col items-center justify-center space-y-4">
          <Loader2 className="h-8 w-8 text-primary animate-spin" />
          <p className="text-zinc-500 dark:text-zinc-400 text-sm">Loading attendance settings...</p>
        </div>
      )}

      {/* Tab Contents */}
      {!loading && (
        <>
          {/* TAB: Student Schedules */}
          {activeTab === "students" && (
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-bold text-zinc-900 dark:text-white">Class-Specific check-in times</h2>
                <button
                  onClick={handleOpenAddSchedule}
                  disabled={!access.can("schedules.manage")}
                  className="inline-flex items-center justify-center h-10 px-4 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-white font-semibold rounded-xl text-xs active:scale-95 transition-all"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add Class Schedule
                </button>
              </div>

              {schedules.length === 0 ? (
                <div className="bg-white dark:bg-zinc-900/30 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-12 text-center max-w-xl mx-auto">
                  <Clock className="h-12 w-12 text-zinc-400 mx-auto mb-4" />
                  <h3 className="text-lg font-bold text-zinc-900 dark:text-white">No custom class schedules</h3>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1 mb-6">
                    All classes fallback to campus-wide settings. Create a custom schedule to override for specific classes.
                  </p>
                  <button
                    onClick={handleOpenAddSchedule}
                  disabled={!access.can("schedules.manage")}
                    className="inline-flex items-center px-4 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary/95 transition-all"
                  >
                    Add Class Schedule
                  </button>
                </div>
              ) : (
                <>
                {canBulk && selectedScheduleIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3">
                    <span className="text-sm font-semibold text-zinc-900 dark:text-white mr-2">
                      {selectedScheduleIds.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={openBulkTiming}
                      disabled={bulkBusy}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-semibold disabled:opacity-50"
                    >
                      <Clock className="h-3.5 w-3.5" /> Set timings
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkNotify}
                      disabled={bulkBusy}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold disabled:opacity-50"
                    >
                      <Bell className="h-3.5 w-3.5" /> Notify parents
                    </button>
                    <button
                      type="button"
                      onClick={handleBulkDelete}
                      disabled={bulkBusy}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-rose-200 text-rose-700 dark:border-rose-900 dark:text-rose-400 text-xs font-semibold disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                    {bulkBusy && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
                    <button
                      type="button"
                      onClick={() => setSelectedScheduleIds([])}
                      className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-zinc-500 hover:text-zinc-800"
                    >
                      <X className="h-3.5 w-3.5" /> Clear selection
                    </button>
                  </div>
                )}
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                        {canBulk && (
                          <th className="pl-6 py-4 w-8">
                            <input
                              type="checkbox"
                              aria-label="Select every class schedule"
                              className="h-4 w-4 rounded accent-primary"
                              checked={selectedScheduleIds.length === schedules.length}
                              ref={(el) => {
                                if (el) el.indeterminate = selectedScheduleIds.length > 0 && selectedScheduleIds.length < schedules.length;
                              }}
                              onChange={(e) => setSelectedScheduleIds(e.target.checked ? schedules.map((x) => x.id) : [])}
                            />
                          </th>
                        )}
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Campus</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Class</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Start</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">End</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider" title="Internal only — never shown to parents">Cut-off</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Effective From</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">Parents</th>
                        <th className="px-6 py-4 text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {schedules.map((s) => {
                        return (
                          <tr
                            key={s.id}
                            className={`transition-colors ${selectedScheduleIds.includes(s.id) ? "bg-primary/5" : "hover:bg-zinc-50 dark:hover:bg-zinc-900/20"}`}
                          >
                            {canBulk && (
                              <td className="pl-6 py-4 w-8">
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${s.classes?.description ?? `class ${s.class_id}`}`}
                                  className="h-4 w-4 rounded accent-primary"
                                  checked={selectedScheduleIds.includes(s.id)}
                                  onChange={() => toggleScheduleSelected(s.id)}
                                />
                              </td>
                            )}
                            <td className="px-6 py-4">
                              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                                {campuses.find((c) => c.id === s.campus_id)?.campus_name ??
                                  `Campus ID ${s.campus_id}`}
                              </span>
                            </td>
                            <td className="px-6 py-4">
                              <span className="font-bold text-zinc-900 dark:text-white">
                                {s.classes?.description ?? `Class ID ${s.class_id}`}
                              </span>
                              <span className="text-xs text-zinc-500 dark:text-zinc-400 block mt-0.5">
                                {s.classes?.class_code}
                              </span>
                            </td>
                            <td className="px-6 py-4 font-mono font-bold text-zinc-700 dark:text-zinc-300">
                              {hhmm(s.expected_check_in) ?? "—"}
                              {overrideNote(s, "expected_check_in")}
                            </td>
                            <td className="px-6 py-4 font-mono font-bold text-zinc-700 dark:text-zinc-300">
                              {hhmm(s.end_time) ?? <span className="text-zinc-400 font-normal">Not set</span>}
                              {overrideNote(s, "end_time")}
                            </td>
                            <td className="px-6 py-4 font-mono text-zinc-500 dark:text-zinc-400">
                              {overrideNote(s, "intermediate_time")}
                              {hhmm(s.intermediate_time) ?? (
                                <span
                                  className="text-amber-600 dark:text-amber-500 font-normal"
                                  title="Without a cut-off this class still pairs punches by strict alternation — a double punch in the morning reads as a clock-out."
                                >
                                  Not set
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-sm text-zinc-500 dark:text-zinc-400">
                              {new Date(s.effective_from).toLocaleDateString("en-US", { timeZone: "UTC" })}
                              {s.effective_to && (
                                <span
                                  className="block text-xs font-semibold text-amber-700 dark:text-amber-400"
                                  title="Temporary timings: the previous timings come back the day after"
                                >
                                  until {new Date(s.effective_to).toLocaleDateString("en-US", { timeZone: "UTC" })}
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-sm">
                              {s.last_notified_at && !s.parents_out_of_date ? (
                                <span
                                  className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                                  title={`Notified ${new Date(s.last_notified_at).toLocaleString()}`}
                                >
                                  Notified
                                </span>
                              ) : (
                                <span
                                  className="px-2.5 py-1 text-xs font-semibold rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-500"
                                  title={
                                    s.last_notified_at
                                      ? `Parents were last told ${s.last_notified_start ?? "—"}–${s.last_notified_end ?? "—"}, which no longer matches.`
                                      : "Parents have never been told these timings."
                                  }
                                >
                                  {s.last_notified_at ? "Out of date" : "Not announced"}
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 text-right space-x-2">
                              <button
                                onClick={() => handleOpenEditSchedule(s)}
                                disabled={!access.can("schedules.manage")}
                                className="p-2 text-zinc-400 hover:text-primary hover:bg-primary/5 rounded-xl transition-all"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteSchedule(s.id)}
                                disabled={!access.can("schedules.manage")}
                                className="p-2 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-xl transition-all"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                </>
              )}
            </div>
          )}

          {/* TAB: Campus Defaults */}
          {activeTab === "staff" && (
            <div className="max-w-xl">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-1">Campus Fallbacks</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-6">
                Define the default expected times and late relaxed limits used when no class schedule or employee profile overrides apply.
              </p>

              {!activePolicySet ? (
                <div className="bg-white dark:bg-zinc-900/30 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-8 text-center">
                  <AlertCircle className="h-10 w-10 text-amber-500 mx-auto mb-3 animate-pulse" />
                  <h3 className="text-base font-bold text-zinc-900 dark:text-white">No policy set configured</h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 mb-6">
                    A campus policy set is required to configure late defaults. Create one to continue.
                  </p>
                  <button
                    onClick={handleCreatePolicySetInline}
                    disabled={!access.can("sets.manage")}
                    className="inline-flex items-center px-4 py-2 bg-primary text-white rounded-xl text-sm font-semibold hover:bg-primary/95 transition-all"
                  >
                    Create Policy Set
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 space-y-6 shadow-sm">
                  <div className="flex justify-between items-center pb-4 border-b border-zinc-100 dark:border-zinc-800">
                    <span className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-widest">
                      Active Policy Set
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-400">
                      Year {activePolicySet.academic_year}
                    </span>
                  </div>

                  {/* Student Fallback fields */}
                  <div className="space-y-4">
                    <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <Users2 className="h-4 w-4 text-primary" /> Student Fallbacks
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Expected Check-In</label>
                        <input
                          type="time"
                          required
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={policyRules.studentTimeVal}
                          onChange={(e) => setPolicyRules({ ...policyRules, studentTimeVal: e.target.value })}
                        />
                        {/* No grace field: students have no tolerance window. */}
                      </div>
                    </div>
                  </div>

                  {/* Staff Fallback fields */}
                  <div className="space-y-4 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                    <h3 className="text-sm font-bold text-zinc-800 dark:text-zinc-200 flex items-center gap-1.5">
                      <User className="h-4 w-4 text-primary" /> Staff Fallbacks
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Expected Check-In</label>
                        <input
                          type="time"
                          required
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={policyRules.staffTimeVal}
                          onChange={(e) => setPolicyRules({ ...policyRules, staffTimeVal: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Grace minutes</label>
                        <input
                          type="number"
                          required
                          min={0}
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={policyRules.staffGraceVal}
                          onChange={(e) => setPolicyRules({ ...policyRules, staffGraceVal: Number(e.target.value) })}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex justify-end">
                    <button
                      onClick={handleSaveDefaults}
                      disabled={saving || !access.can("rules.manage")}
                      className="inline-flex items-center gap-2 px-6 h-11 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-white font-bold rounded-xl text-sm"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Save Defaults
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB: Recompute Status */}
          {activeTab === "recompute" && (
            <div className="max-w-xl">
              <h2 className="text-lg font-bold text-zinc-900 dark:text-white mb-1">Recompute late statuses</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-6">
                Recalculate the attendance status (`PRESENT` or `LATE`) for biometric check-in entries in the selected date range. Run this after changing an employee's working days or the calendar for past dates: days that were auto-marked as a day off but are now working days are rebuilt from the punches. Manual and leave entries are never changed.
              </p>

              <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
                <form onSubmit={handleRecompute} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" /> Date From
                      </label>
                      <input
                        type="date"
                        required
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                        value={recomputeForm.date_from}
                        onChange={(e) => setRecomputeForm({ ...recomputeForm, date_from: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" /> Date To
                      </label>
                      <input
                        type="date"
                        required
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                        value={recomputeForm.date_to}
                        onChange={(e) => setRecomputeForm({ ...recomputeForm, date_to: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Campus</label>
                      <select
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                        value={selectedCampusId || ""}
                        onChange={(e) => {
                          setSelectedCampusId(Number(e.target.value));
                          setRecomputeForm({ ...recomputeForm, class_id: "" });
                          if (recomputeEmployee && recomputeEmployee.campus_id !== Number(e.target.value)) {
                            setRecomputeEmployee(null);
                          }
                        }}
                      >
                        {campuses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.campus_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Recompute for</label>
                      <select
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                        value={recomputeForm.target}
                        onChange={(e) =>
                          setRecomputeForm({ ...recomputeForm, target: e.target.value as "ALL" | "STAFF" | "STUDENTS" })
                        }
                      >
                        <option value="ALL">Students &amp; staff</option>
                        <option value="STAFF">Staff only (fastest)</option>
                        <option value="STUDENTS">Students only</option>
                      </select>
                    </div>
                  </div>

                  {recomputeForm.target === "STAFF" && (
                    <div className="space-y-1.5 relative">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Single employee (Optional)</label>
                      {recomputeEmployee ? (
                        <div className="flex items-center justify-between h-11 px-3 bg-primary/5 border border-primary/30 rounded-xl text-sm">
                          <span className="truncate">
                            <span className="font-semibold">{recomputeEmployee.full_name}</span>
                            <span className="text-zinc-500">
                              {" "}· {recomputeEmployee.employee_code} · {recomputeEmployee.campuses?.campus_name}
                            </span>
                          </span>
                          <button
                            type="button"
                            className="text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 ml-3 shrink-0"
                            onClick={() => setRecomputeEmployee(null)}
                          >
                            Clear
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="text"
                            placeholder="Search by name or employee code…"
                            className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                            value={employeeQuery}
                            onChange={(e) => setEmployeeQuery(e.target.value)}
                          />
                          {employeeMatches.length > 0 && (
                            <ul className="absolute z-10 left-0 right-0 mt-1 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-lg overflow-hidden">
                              {employeeMatches.map((emp) => (
                                <li key={emp.id}>
                                  <button
                                    type="button"
                                    className="w-full text-left px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900"
                                    onClick={() => {
                                      setRecomputeEmployee(emp);
                                      setEmployeeQuery("");
                                      // The run is per campus — follow the employee's own.
                                      if (emp.campus_id != null) setSelectedCampusId(emp.campus_id);
                                    }}
                                  >
                                    <span className="font-medium">{emp.full_name}</span>
                                    <span className="text-xs text-zinc-500">
                                      {" "}· {emp.employee_code} · {emp.campuses?.campus_name}
                                    </span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {recomputeForm.target === "STAFF" && recomputeEmployee ? null : recomputeForm.target === "STAFF" ? (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Department (Optional)</label>
                        <select
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={recomputeForm.department_id}
                          onChange={(e) =>
                            setRecomputeForm({ ...recomputeForm, department_id: e.target.value, staff_category_id: "" })
                          }
                        >
                          <option value="">All departments</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Staff category (Optional)</label>
                        <select
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={recomputeForm.staff_category_id}
                          disabled={!recomputeForm.department_id}
                          onChange={(e) => setRecomputeForm({ ...recomputeForm, staff_category_id: e.target.value })}
                        >
                          <option value="">
                            {recomputeForm.department_id ? "All categories" : "Pick a department first"}
                          </option>
                          {recomputeCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1.5 col-span-2">
                        <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Segment (Optional)</label>
                        <select
                          className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                          value={recomputeForm.segment_id}
                          onChange={(e) => setRecomputeForm({ ...recomputeForm, segment_id: e.target.value })}
                        >
                          <option value="">All segments</option>
                          {recomputeSegments.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Class (Optional)</label>
                      <select
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                        value={recomputeForm.class_id}
                        onChange={(e) => setRecomputeForm({ ...recomputeForm, class_id: e.target.value })}
                      >
                        <option value="">
                          {recomputeForm.target === "ALL" ? "All classes (students & staff)" : "All classes"}
                        </option>
                        {classes.map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            {cls.description} ({cls.class_code})
                          </option>
                        ))}
                      </select>
                      {recomputeForm.target === "ALL" && recomputeForm.class_id && (
                        <p className="text-[11px] text-zinc-500">Picking a class recomputes that class&apos;s students only.</p>
                      )}
                    </div>
                  )}

                  <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800 flex justify-end">
                    <button
                      type="submit"
                      disabled={saving || !access.can("recompute")}
                      className="inline-flex items-center gap-2 px-6 h-11 bg-primary hover:bg-primary/95 text-white font-bold rounded-xl text-sm transition-all"
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      Recompute
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}

      {/* Schedule Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">
            <form onSubmit={handleSaveSchedule}>
              <div className="p-6 border-b border-zinc-100 dark:border-zinc-800">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                  {editingScheduleId ? "Edit Class Schedule" : "Add Class Check-In Time"}
                </h3>
              </div>
              <div className="p-6 space-y-4">
                {editingScheduleId === null ? (
                  <ChipMultiSelect
                    label="Classes"
                    options={classes.map((cls) => ({ id: cls.id, label: cls.description, hint: cls.class_code }))}
                    selected={scheduleClassIds}
                    onChange={setScheduleClassIds}
                    emptyLabel="Pick one or more classes; each gets its own schedule with these timings."
                  />
                ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Class</label>
                  <select
                    required
                    disabled={editingScheduleId !== null}
                    className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm disabled:cursor-not-allowed disabled:bg-zinc-100 dark:disabled:bg-zinc-900"
                    value={scheduleForm.class_id}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, class_id: e.target.value })}
                  >
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.description} ({cls.class_code})
                      </option>
                    ))}
                  </select>
                </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Day starts</label>
                    <input
                      type="time"
                      required
                      className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                      value={scheduleForm.expected_check_in}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, expected_check_in: e.target.value })}
                    />
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Shown to parents.</p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Day ends</label>
                    <input
                      type="time"
                      className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                      value={scheduleForm.end_time}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, end_time: e.target.value })}
                    />
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Shown to parents.</p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 p-3">
                  <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Cut-off time · internal</label>
                  <input
                    type="time"
                    className="w-full h-11 px-3 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                    value={scheduleForm.intermediate_time}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, intermediate_time: e.target.value })}
                  />
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Never shown to parents. Before this time every punch counts as a check-in, so a
                    double punch at the gate no longer reads as the child leaving. The first punch
                    after it is a check-out, even if they never punched in.
                    {!scheduleForm.intermediate_time && (
                      <span className="block mt-1 text-amber-600 dark:text-amber-500">
                        Leave blank to keep the old behaviour: punches simply alternate in, out, in, out.
                      </span>
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">From</label>
                    <input
                      type="date"
                      required
                      className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                      value={scheduleForm.effective_from}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, effective_from: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">To (optional)</label>
                    <input
                      type="date"
                      min={scheduleForm.effective_from}
                      className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary"
                      value={scheduleForm.effective_to}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, effective_to: e.target.value })}
                    />
                  </div>
                  <p className="col-span-2 text-xs text-zinc-500">
                    {scheduleForm.effective_to
                      ? "Temporary timings (e.g. exam week). From the day after the To date, the previous timings apply again on their own."
                      : "Leave To empty for a permanent change."}
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                      Day overrides
                    </label>
                    <select
                      className="h-8 px-2 text-xs bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-lg outline-none"
                      value=""
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const dow = Number(e.target.value);
                        setScheduleDays([
                          ...scheduleDays,
                          {
                            // Seeded from the ordinary day so only what differs
                            // has to be typed.
                            day_of_week: dow,
                            expected_check_in: scheduleForm.expected_check_in,
                            end_time: scheduleForm.end_time || null,
                            intermediate_time: scheduleForm.intermediate_time || null,
                          },
                        ]);
                      }}
                    >
                      <option value="">+ Add a day…</option>
                      {DAY_NAMES.map((name, dow) =>
                        scheduleDays.some((d) => d.day_of_week === dow) ? null : (
                          <option key={dow} value={dow}>
                            {name}
                          </option>
                        ),
                      )}
                    </select>
                  </div>

                  {scheduleDays.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Every day uses the times above. Add a day to give it its own — Friday
                      usually finishes an hour earlier.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {[...scheduleDays]
                        .sort((a, b) => a.day_of_week - b.day_of_week)
                        .map((day) => {
                          const patch = (next: Partial<ScheduleDayPayload>) =>
                            setScheduleDays(
                              scheduleDays.map((d) =>
                                d.day_of_week === day.day_of_week ? { ...d, ...next } : d,
                              ),
                            );
                          return (
                            <div
                              key={day.day_of_week}
                              className="rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-2.5"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                                  {DAY_NAMES[day.day_of_week]}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setScheduleDays(
                                      scheduleDays.filter((d) => d.day_of_week !== day.day_of_week),
                                    )
                                  }
                                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                                >
                                  Remove
                                </button>
                              </div>
                              <div className="grid grid-cols-3 gap-2">
                                <div>
                                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                                    Starts
                                  </label>
                                  <input
                                    type="time"
                                    required
                                    className="w-full h-9 px-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg outline-none text-xs"
                                    value={day.expected_check_in}
                                    onChange={(e) => patch({ expected_check_in: e.target.value })}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                                    Ends
                                  </label>
                                  <input
                                    type="time"
                                    className="w-full h-9 px-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg outline-none text-xs"
                                    value={day.end_time ?? ""}
                                    onChange={(e) => patch({ end_time: e.target.value || null })}
                                  />
                                </div>
                                <div>
                                  <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                                    Cut-off
                                  </label>
                                  <input
                                    type="time"
                                    className="w-full h-9 px-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg outline-none text-xs"
                                    value={day.intermediate_time ?? ""}
                                    onChange={(e) =>
                                      patch({ intermediate_time: e.target.value || null })
                                    }
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        A day listed here replaces the times above entirely for that day — it does
                        not inherit the ones you leave blank.
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 space-y-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 rounded border-zinc-300 dark:border-zinc-700 accent-primary"
                      checked={scheduleForm.notify_parents}
                      onChange={(e) =>
                        setScheduleForm({ ...scheduleForm, notify_parents: e.target.checked })
                      }
                    />
                    <span>
                      <span className="block text-sm font-semibold text-zinc-900 dark:text-white">
                        Notify parents of {editingScheduleId === null && scheduleClassIds.length > 1 ? "these classes" : "this class"}
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                        Sends the start and end times to every enrolled student&apos;s family at this
                        campus. The cut-off time is not included.
                      </span>
                    </span>
                  </label>

                  {scheduleForm.notify_parents && (
                    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3">
                      {previewLoading ? (
                        <div className="flex items-center gap-2 text-xs text-zinc-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Building preview…
                        </div>
                      ) : notifyPreview ? (
                        <>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                            Parents will receive
                            {editingScheduleId === null && scheduleClassIds.length > 1 &&
                              ` (shown for ${classes.find((c) => c.id === scheduleClassIds[0])?.description ?? "the first class"}; each class gets its own)`}
                          </p>
                          <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                            {notifyPreview.title}
                          </p>
                          <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-0.5">
                            {notifyPreview.body}
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-2">
                            {notifyPreview.recipients} famil{notifyPreview.recipients === 1 ? "y" : "ies"} will be notified.
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          Preview unavailable — the notification will still be sent on save.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || !access.can("schedules.manage")}
                  className="px-6 h-11 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-white font-semibold rounded-xl text-sm"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {showBulkTiming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
            <form onSubmit={handleBulkTiming}>
              <div className="p-6 border-b border-zinc-100 dark:border-zinc-800">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                  Set timings for {selectedScheduleIds.length} class{selectedScheduleIds.length === 1 ? "" : "es"}
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  Fill in only what should change. A blank box keeps each class&apos;s own value. Weekday overrides are not touched.
                </p>
              </div>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  {([
                    ["expected_check_in", "Day starts", "time"],
                    ["end_time", "Day ends", "time"],
                    ["intermediate_time", "Cut-off time · internal", "time"],
                    ["effective_from", "Effective from", "date"],
                    ["effective_to", "Effective until (temporary)", "date"],
                  ] as const).map(([key, label, type]) => (
                    <div key={key} className={`space-y-1.5 ${key === "intermediate_time" ? "col-span-2" : ""}`}>
                      <label htmlFor={`bulk-${key}`} className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
                        {label}
                      </label>
                      <input
                        id={`bulk-${key}`}
                        type={type}
                        value={bulkForm[key]}
                        onChange={(e) => setBulkForm((f) => ({ ...f, [key]: e.target.value }))}
                        className="w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-sm"
                      />
                      <p className="text-[11px] text-zinc-500">{bulkForm[key] ? "Will change" : "Blank: keep each class's own"}</p>
                    </div>
                  ))}
                </div>
                <label className="flex items-start gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 rounded accent-primary"
                    checked={bulkForm.notify_parents}
                    onChange={(e) => setBulkForm((f) => ({ ...f, notify_parents: e.target.checked }))}
                  />
                  <span>
                    <span className="block text-sm font-semibold text-zinc-900 dark:text-white">Notify parents of these classes</span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      Each class&apos;s families get its start and end times after the change. The cut-off is not included.
                    </span>
                  </span>
                </label>
              </div>
              <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end space-x-3">
                <button
                  type="button"
                  onClick={() => setShowBulkTiming(false)}
                  className="px-5 h-11 rounded-xl text-zinc-600 dark:text-zinc-400 font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkBusy || !canBulk}
                  className="px-6 h-11 bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 dark:text-zinc-900 text-white font-semibold rounded-xl text-sm"
                >
                  {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
