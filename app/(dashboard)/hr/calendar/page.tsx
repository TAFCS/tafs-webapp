"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Plus,
  Trash2,
  Loader2,
  Building,
  AlertCircle,
  CheckCircle2,
  Coffee,
  GraduationCap,
  Info,
  ShieldAlert,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { hrService, CalendarDay, CalendarNoticePreview, ChangedNotice, CalendarNotificationHistoryItem, Department, EmployeePickerRow, formatStaffCategory } from "@/lib/hr.service";
import { campusesService, Campus } from "@/lib/campuses.service";
import { useAuthState } from "@/context/AuthContext";
import { useAppSelector } from "@/store/hooks";
import type { CampusClass } from "@/store/slices/campusesSlice";
import { useAcademicCalendarAccess } from "@/hooks/use-academic-calendar-access";
import { StaffHolidayDialog } from "./_components/staff-holiday-dialog";
import { Checkbox, Tag } from "@/components/ui";
import { todayPk } from "@/lib/report-url-params";
import { NoticePreviewStep } from "./_components/notice-preview-step";
import { holidayRangeDays, holidayRangeLabel, holidayRangeProblem } from "@/lib/holiday-range";
import { ChipMultiSelect, type ChipOption } from "@/components/inputs/ChipMultiSelect";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type FormState = {
  date: string;
  /** Last day of a new student holiday (TAFSD-832); the same as `date` for one day. */
  end_date: string;
  day_type: "HOLIDAY" | "WORKDAY";
  description: string;
  class_id: string;
  section_id: string;
  department_id: string;
  staff_category_id: string;
  employee_id: string;
  /** TAFSD-919: a staff holiday that is part of the summer or winter vacation. */
  is_vacation: boolean;
  /** TAFSD-919: a staff holiday that is a public holiday, paid in full even inside a vacation. */
  is_public_holiday: boolean;
};

const emptyForm = (): FormState => ({
  date: todayPk(),
  end_date: todayPk(),
  day_type: "HOLIDAY",
  description: "",
  class_id: "",
  section_id: "",
  department_id: "",
  staff_category_id: "",
  employee_id: "",
  is_vacation: false,
  is_public_holiday: false,
});

type ModalMode = "holiday" | "weekend-open";

function joinWarnings(...parts: Array<string | null | undefined>): string | null {
  const filtered = parts.map((p) => (typeof p === "string" ? p.trim() : "")).filter(Boolean);
  return filtered.length > 0 ? filtered.join(" ") : null;
}

function applyCalendarSaveFeedback(
  setSuccess: (v: string | null) => void,
  setWarning: (v: string | null) => void,
  baseSuccess: string,
  opts: {
    sync_warning?: string | null;
    conflict_warning?: string | null;
    notification_warning?: string | null;
    notification_report?: { failed?: number } | null;
  },
) {
  const notifFailed = (opts.notification_report?.failed ?? 0) > 0;
  setSuccess(
    !notifFailed && opts.notification_warning
      ? `${baseSuccess} ${opts.notification_warning}`
      : baseSuccess,
  );
  setWarning(
    joinWarnings(
      opts.sync_warning,
      opts.conflict_warning,
      notifFailed ? opts.notification_warning : null,
    ),
  );
}

function saveErrorMessage(err: unknown): string {
  const e = err as { message?: string; response?: { data?: { message?: string | string[] } } };
  const message = e.response?.data?.message;
  return (Array.isArray(message) ? message.join(", ") : message) || e.message || "Failed to save calendar entry.";
}

function isWeekendDate(dateStr: string): boolean {
  const d = new Date(`${dateStr}T00:00:00`);
  const day = d.getDay();
  return day === 0 || day === 6;
}

function getDayTypeLabel(type: string): string {
  switch (type) {
    case "WORKDAY":
      return "Weekend Open";
    case "HOLIDAY":
      return "Holiday";
    case "WEEKEND":
      return "Day Off";
    default:
      return type;
  }
}

function getDayTypeBadge(type: string): string {
  switch (type) {
    case "WORKDAY":
      return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";
    case "HOLIDAY":
      return "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400";
    default:
      return "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400";
  }
}

export default function CalendarPage() {
  const { user } = useAuthState();
  const access = useAcademicCalendarAccess();
  // Every calendar write was super-admin-only; a super admin can now delegate
  // `manage`. Not stale-tolerant, so an old session is never offered a control
  // the API would refuse.
  const canManage = access.canManage;
  const allCampuses = useAppSelector((s: any) => s.campuses.items) as Campus[];
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<EmployeePickerRow[]>([]);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [showEmployeeDropdown, setShowEmployeeDropdown] = useState(false);
  const [selectedCampusId, setSelectedCampusId] = useState<number | null>(null);
  const [calendarDays, setCalendarDays] = useState<CalendarDay[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"STUDENT" | "STAFF">("STUDENT");
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>("holiday");
  const [editingDay, setEditingDay] = useState<CalendarDay | null>(null);
  const [formData, setFormData] = useState<FormState>(emptyForm());
  const [syncDate, setSyncDate] = useState(todayPk());
  const [syncing, setSyncing] = useState(false);
  // TAFSD-761: a new student entry can cover several campuses, classes and
  // sections at once. Empty classes = whole campus; empty sections = whole class.
  const [pickCampusIds, setPickCampusIds] = useState<number[]>([]);
  const [pickClassIds, setPickClassIds] = useState<number[]>([]);
  const [pickSectionIds, setPickSectionIds] = useState<number[]>([]);
  const [syncAllCampuses, setSyncAllCampuses] = useState(false);
  const [noticePreview, setNoticePreview] = useState<CalendarNoticePreview | null>(null);
  const [notificationHistory, setNotificationHistory] = useState<CalendarNotificationHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  useEffect(() => {
    const fetchCampuses = async () => {
      try {
        const list = allCampuses.length ? allCampuses : await campusesService.list();
        setCampuses(list);
        if (list.length > 0) setSelectedCampusId(list[0].id);
      } catch {
        setError("Failed to fetch campuses.");
      }
    };
    fetchCampuses();
  }, [allCampuses]);

  useEffect(() => {
    hrService.listDepartments().then(setDepartments).catch(() => {});
  }, []);

  useEffect(() => {
    hrService.listEmployeePicker().then(setEmployees).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedCampusId !== null) fetchCalendar(selectedCampusId, activeTab);
  }, [selectedCampusId, activeTab]);

  const selectedCampus = campuses.find((c) => c.id === selectedCampusId);
  const offeredClasses: CampusClass[] = (selectedCampus as any)?.offered_classes ?? [];
  const selectedClass = offeredClasses.find((c) => String(c.id) === formData.class_id);
  const offeredSections = selectedClass?.sections ?? [];
  const isStudentTab = activeTab === "STUDENT";

  const offeredClassesOf = (campus: Campus): CampusClass[] =>
    (campus as Campus & { offered_classes?: CampusClass[] }).offered_classes ?? [];
  // TAFSD-761 pick options: classes any picked campus runs, then sections any
  // picked campus runs in any picked class.
  const pickCampuses = campuses.filter((c) => pickCampusIds.includes(c.id));
  const pickClassOptions: ChipOption[] = (() => {
    const byId = new Map<number, ChipOption>();
    for (const campus of pickCampuses) {
      for (const cls of offeredClassesOf(campus)) {
        if (!byId.has(cls.id)) byId.set(cls.id, { id: cls.id, label: cls.description });
      }
    }
    return [...byId.values()].sort((a, b) => a.id - b.id);
  })();
  const pickSectionOptions: ChipOption[] = (() => {
    const byId = new Map<number, ChipOption>();
    for (const campus of pickCampuses) {
      for (const cls of offeredClassesOf(campus)) {
        if (!pickClassIds.includes(cls.id)) continue;
        for (const sec of cls.sections ?? []) {
          if (!byId.has(sec.id)) byId.set(sec.id, { id: sec.id, label: sec.description });
        }
      }
    }
    return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label));
  })();
  const usesScopedPick = isStudentTab && !editingDay;
  // TAFSD-832: a new student holiday can run over several days. Opening a
  // weekend and editing an entry stay one day.
  const usesDateRange = usesScopedPick && formData.day_type === "HOLIDAY";
  const rangeProblem = usesDateRange ? holidayRangeProblem(formData.date, formData.end_date) : null;

  // Narrowing campuses or classes drops picks that no longer apply.
  useEffect(() => {
    const ok = new Set(pickClassOptions.map((o) => o.id));
    setPickClassIds((prev) => (prev.every((id) => ok.has(id)) ? prev : prev.filter((id) => ok.has(id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickCampusIds, campuses]);
  useEffect(() => {
    const ok = new Set(pickSectionOptions.map((o) => o.id));
    setPickSectionIds((prev) => (prev.every((id) => ok.has(id)) ? prev : prev.filter((id) => ok.has(id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickCampusIds, pickClassIds, campuses]);

  const campusEmployees = employees.filter((e) => selectedCampusId == null || e.campus_id === selectedCampusId);
  const employeeSearchResults = (() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return [];
    return campusEmployees
      .filter((e) => {
        const name = (e.full_name ?? "").toLowerCase();
        const code = (e.employee_code ?? "").toLowerCase();
        return name.includes(q) || code.includes(q);
      })
      .slice(0, 8);
  })();
  const selectedEmployee = formData.employee_id
    ? employees.find((e) => String(e.id) === formData.employee_id)
    : null;

  const fetchCalendar = async (campusId: number, tab: "STUDENT" | "STAFF") => {
    setLoading(true);
    setError(null);
    try {
      const data = await hrService.listCalendarDays(campusId, tab);
      setCalendarDays(data);
    } catch {
      setError("Failed to fetch calendar days.");
    } finally {
      setLoading(false);
    }
  };

  const fetchNotificationHistory = async (campusId: number) => {
    setHistoryLoading(true);
    try {
      const rows = await hrService.listCalendarNotificationReports(campusId);
      setNotificationHistory(rows);
    } catch {
      setNotificationHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (selectedCampusId !== null && activeTab === "STUDENT") {
      fetchNotificationHistory(selectedCampusId);
    } else {
      setNotificationHistory([]);
      setExpandedHistoryId(null);
    }
  }, [selectedCampusId, activeTab]);

  const scopeLabel = (day: CalendarDay) => {
    if (day.section_id && day.sections) {
      return `${day.classes?.description ?? "Class"} / ${day.sections.description}`;
    }
    if (day.class_id && day.classes) return day.classes.description;
    if (day.employee_id && day.employee) {
      return day.employee.full_name ?? day.employee.employee_code ?? "Employee";
    }
    if (day.department_id && day.departments) {
      const category = formatStaffCategory(day.staff_categories);
      return category ? `${day.departments.name} / ${category}` : day.departments.name;
    }
    if (day.staff_categories) return formatStaffCategory(day.staff_categories);
    return "Whole campus";
  };

  const openModal = (mode: ModalMode) => {
    if (!canManage) return;
    setEditingDay(null);
    setModalMode(mode);
    setPickCampusIds(selectedCampusId != null ? [selectedCampusId] : []);
    setPickClassIds([]);
    setPickSectionIds([]);
    setEmployeeSearch("");
    setShowEmployeeDropdown(false);
    setFormData({
      ...emptyForm(),
      day_type: mode === "weekend-open" ? "WORKDAY" : "HOLIDAY",
      description: mode === "weekend-open" ? "School Open" : "",
    });
    setShowModal(true);
  };

  const openCreate = () => openModal("holiday");

  const openEdit = (day: CalendarDay) => {
    if (!canManage) return;
    setEditingDay(day);
    setModalMode(day.day_type === "WORKDAY" ? "weekend-open" : "holiday");
    setEmployeeSearch(day.employee?.full_name ?? day.employee?.employee_code ?? "");
    setShowEmployeeDropdown(false);
    setFormData({
      date: day.date.slice(0, 10),
      end_date: day.date.slice(0, 10),
      day_type: day.day_type === "WORKDAY" ? "WORKDAY" : "HOLIDAY",
      description: day.description ?? "",
      class_id: day.class_id ? String(day.class_id) : "",
      section_id: day.section_id ? String(day.section_id) : "",
      department_id: day.department_id ? String(day.department_id) : "",
      staff_category_id: day.staff_category_id ? String(day.staff_category_id) : "",
      employee_id: day.employee_id ? String(day.employee_id) : "",
      is_vacation: day.is_vacation === true,
      is_public_holiday: day.is_public_holiday === true,
    });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (usesScopedPick) {
      if (pickCampusIds.length === 0) {
        setError("Pick at least one campus.");
        return;
      }
    } else if (selectedCampusId === null) return;
    if (rangeProblem) {
      setError(rangeProblem);
      return;
    }

    const isWeekendOpen =
      formData.day_type === "WORKDAY" && (modalMode === "weekend-open" || isStudentTab);
    if (isWeekendOpen && !isWeekendDate(formData.date)) {
      setError("Working-day overrides for students can only be added for Saturdays or Sundays.");
      return;
    }

    // TAFSD-854: families are told as soon as a student day is saved, so show the message first.
    if (isStudentTab) {
      setSaving(true);
      setError(null);
      try {
        const preview = await hrService.previewCalendarNotice(
          editingDay
            ? {
                campus_ids: [selectedCampusId!],
                class_ids: formData.class_id ? [parseInt(formData.class_id, 10)] : [],
                section_ids: formData.section_id ? [parseInt(formData.section_id, 10)] : [],
                date: formData.date,
                day_type: formData.day_type,
                description: formData.description.trim() || undefined,
              }
            : scopedPayload(),
        );
        if (preview && !preview.disabled && preview.students > (editingDay ? preview.already_told : 0)) {
          setNoticePreview(preview);
          setSaving(false);
          return;
        }
      } catch (err) {
        setError(saveErrorMessage(err));
        setSaving(false);
        return;
      }
    }
    await saveEntry({});
  };

  const scopedPayload = () => ({
    campus_ids: pickCampusIds,
    class_ids: pickClassIds,
    section_ids: pickSectionIds,
    date: formData.date,
    ...(usesDateRange && formData.end_date !== formData.date ? { end_date: formData.end_date } : {}),
    day_type: formData.day_type,
    description: formData.description.trim() || undefined,
  });

  const saveEntry = async (notice: ChangedNotice) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    setWarning(null);
    try {
      if (editingDay) {
        const payload = {
          campus_id: selectedCampusId!,
          date: formData.date,
          day_type: formData.day_type,
          description: formData.description.trim() || undefined,
          applies_to: activeTab,
          ...(activeTab === "STUDENT"
            ? {
                class_id: formData.class_id ? parseInt(formData.class_id, 10) : undefined,
                section_id: formData.section_id ? parseInt(formData.section_id, 10) : undefined,
              }
            : {
                department_id: formData.department_id ? parseInt(formData.department_id, 10) : undefined,
                staff_category_id: formData.staff_category_id ? parseInt(formData.staff_category_id, 10) : undefined,
                employee_id: formData.employee_id ? parseInt(formData.employee_id, 10) : undefined,
                is_vacation: formData.day_type === "HOLIDAY" && formData.is_vacation,
                is_public_holiday: formData.day_type === "HOLIDAY" && formData.is_public_holiday,
              }),
        };
        const updated = await hrService.updateCalendarDay(editingDay.id, { ...payload, ...notice });
        applyCalendarSaveFeedback(setSuccess, setWarning, "Calendar entry updated. Attendance synced for that date.", updated);
      } else if (usesScopedPick) {
        const result = await hrService.createScopedCalendarDays({ ...scopedPayload(), ...notice });
        const isRange = usesDateRange && holidayRangeDays(formData.date, formData.end_date) > 1;
        const what = modalMode === "weekend-open" ? "Weekend opened" : "Holiday added";
        applyCalendarSaveFeedback(
          setSuccess,
          setWarning,
          isRange
            ? `Holiday added for ${holidayRangeLabel(formData.date, formData.end_date)}` +
                (result.targets_total > 1 ? `, for ${result.targets_total} campus/class/section picks` : "") +
                `: ${result.created} calendar ${result.created === 1 ? "entry" : "entries"} saved` +
                (result.skipped > 0 ? ` (${result.skipped} already had an entry, left unchanged)` : "") +
                (result.failed > 0 ? `; ${result.failed} failed` : "") +
                ". Attendance is updated now for days up to today, and on the day itself for later days."
            : `${what} for ${result.created} of ${result.targets_total} campus/class/section picks` +
                (result.skipped > 0 ? ` (${result.skipped} already had an entry)` : "") +
                (result.failed > 0 ? `; ${result.failed} failed` : "") +
                ". Attendance is re-synced per campus in the background.",
          {
            conflict_warning:
              result.not_offered.length > 0
                ? `${result.not_offered.length} picked class${result.not_offered.length === 1 ? "" : "es"} don't run at some picked campuses (or not in the picked sections), so nothing was added there.`
                : null,
            notification_warning: result.notification_warning,
            notification_report: result.notification_report,
          },
        );
      }
      setNoticePreview(null);
      setShowModal(false);
      if (selectedCampusId !== null) {
        fetchCalendar(selectedCampusId, activeTab);
        if (activeTab === "STUDENT") fetchNotificationHistory(selectedCampusId);
      }
    } catch (err) {
      setError(saveErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!canManage) return;
    if (!confirm("Remove this calendar entry?")) return;
    setError(null);
    setSuccess(null);
    setWarning(null);
    try {
      const result = await hrService.deleteCalendarDay(id);
      setSuccess("Calendar entry deleted. Attendance re-synced for that date.");
      setWarning(result.sync_warning || null);
      if (selectedCampusId !== null) fetchCalendar(selectedCampusId, activeTab);
    } catch {
      setError("Failed to delete calendar entry.");
    }
  };

  const handleApplyAttendance = async () => {
    if (!canManage) return;
    if (!syncAllCampuses && selectedCampusId === null) return;
    setSyncing(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await hrService.syncCalendarAttendance(
        syncAllCampuses ? null : selectedCampusId,
        syncDate,
        { allCampuses: syncAllCampuses },
      );
      setSuccess(
        `Synced attendance for ${syncDate}${syncAllCampuses ? " (all campuses)" : ""}: ${result.students} students and ${result.staff} staff marked EXCUSED` +
          (result.cleared_students > 0 || result.cleared_staff > 0
            ? `; cleared ${result.cleared_students} student and ${result.cleared_staff} staff auto holiday records`
            : "") +
          (result.skipped_manual > 0 ? ` (${result.skipped_manual} manual records skipped)` : "") +
          ".",
      );
    } catch (err: any) {
      const backendMsg = err.response?.data?.message;
      const msg = Array.isArray(backendMsg)
        ? backendMsg.join(", ")
        : backendMsg || err.message || "Failed to apply holiday attendance.";
      setError(msg);
    } finally {
      setSyncing(false);
    }
  };

  const monthGrid = useMemo(() => {
    const [y, m] = viewMonth.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const last = new Date(Date.UTC(y, m, 0));
    const startPad = (first.getUTCDay() + 6) % 7;
    const daysInMonth = last.getUTCDate();
    const dayMap = new Map(calendarDays.map((d) => [d.date.slice(0, 10), d]));
    const cells: { key: string; label: number; entry?: CalendarDay }[] = [];
    for (let i = 0; i < startPad; i++) cells.push({ key: `pad-${i}`, label: 0 });
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ key, label: d, entry: dayMap.get(key) });
    }
    return cells;
  }, [viewMonth, calendarDays]);

  // Open to a super admin and to anyone a super admin delegated the tile to;
  // writes are narrowed by `manage` above.
  if (user && !access.hasTile) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <div className="p-4 bg-red-50 text-red-500 rounded-full">
          <ShieldAlert className="h-12 w-12" />
        </div>
        <h2 className="text-xl font-black text-zinc-800">Access Denied</h2>
        <p className="text-zinc-500 max-w-xs text-center text-sm font-medium">
          You do not have access to the academic calendar. Ask a super admin to grant it in People &amp; Access.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center space-x-3">
          <div
            className={`p-2.5 rounded-2xl transition-colors duration-200 ${
              isStudentTab
                ? "bg-purple-50 text-purple-600 dark:bg-purple-950/30 dark:text-purple-400"
                : "bg-purple-50 text-purple-600 dark:bg-purple-950/30 dark:text-purple-400"
            }`}
          >
            <CalendarDays className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">Holiday Calendar</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {isStudentTab
                ? "Manage scoped holidays and weekend open days for students"
                : "Manage scoped holidays and working-day overrides for staff"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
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

      <div className="flex flex-col sm:flex-row sm:items-end justify-between border-b border-zinc-200 dark:border-zinc-800 gap-4">
        <div className="flex gap-6">
          <button
            onClick={() => setActiveTab("STUDENT")}
            className={`flex items-center gap-2 pb-3.5 text-sm font-bold transition-all relative ${
              isStudentTab
                ? "text-purple-600 dark:text-purple-400"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <GraduationCap className="h-4 w-4" />
            Student Calendar
            {isStudentTab && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("STAFF")}
            className={`flex items-center gap-2 pb-3.5 text-sm font-bold transition-all relative ${
              activeTab === "STAFF"
                ? "text-purple-600 dark:text-purple-400"
                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            }`}
          >
            <Coffee className="h-4 w-4" />
            Staff Calendar
            {activeTab === "STAFF" && (
              <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-3 pb-2">
          {isStudentTab ? (
            <>
              <button
                onClick={() => openModal("weekend-open")}
                disabled={selectedCampusId === null || !canManage}
                className="inline-flex items-center justify-center h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none shadow-sm shadow-emerald-500/10"
              >
                <GraduationCap className="h-4 w-4 mr-1.5" />
                Open Weekend
              </button>
              <button
                onClick={() => openModal("holiday")}
                disabled={selectedCampusId === null || !canManage}
                className="inline-flex items-center justify-center h-9 px-4 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-xl text-xs active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none shadow-sm shadow-purple-500/10"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Holiday
              </button>
            </>
          ) : (
            <button
              onClick={openCreate}
              disabled={selectedCampusId === null || !canManage}
              className="inline-flex items-center justify-center h-9 px-4 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-xl text-xs active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:pointer-events-none shadow-sm shadow-purple-500/10"
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Add Holiday
            </button>
          )}
        </div>
      </div>

      {isStudentTab && (
        <div className="flex items-start gap-3 bg-purple-50 border border-purple-100 text-purple-900 rounded-2xl p-4 text-sm dark:bg-purple-950/20 dark:border-purple-900/30 dark:text-purple-200">
          <Info className="h-5 w-5 text-purple-500 flex-shrink-0 mt-0.5" />
          <p className="flex-1">
            <span className="font-semibold">Saturdays and Sundays are off by default</span> for students in the
            parent app. Use <span className="font-semibold">Open Weekend</span> when school runs on a Saturday or
            Sunday (make-up day). Use <span className="font-semibold">Add Holiday</span> for named days off on any
            date. Scope entries to a class or section when the holiday does not apply campus-wide.
          </p>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm">
          <AlertCircle className="h-5 w-5 text-rose-500" />
          <p>{error}</p>
        </div>
      )}
      {success && (
        <div className="flex items-center gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm">
          <CheckCircle2 className="h-5 w-5 text-emerald-500" />
          <p>{success}</p>
        </div>
      )}
      {warning && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-100 text-amber-800 rounded-2xl p-4 text-sm dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-200">
          <AlertCircle className="h-5 w-5 text-amber-500 flex-shrink-0" />
          <p>{warning}</p>
        </div>
      )}

      <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-end gap-4">
        <div className="flex-1 space-y-1">
          <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Apply holiday attendance manually</p>
          <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
            Calendar saves auto-sync EXCUSED records. Cron also runs at midnight and ~6 AM PKT. Use this if a holiday was added late or you need to re-apply for a specific date.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={syncAllCampuses}
              onChange={(e) => setSyncAllCampuses(e.target.checked)}
              className="rounded border-amber-300 text-amber-600 focus:ring-amber-500"
            />
            All campuses
          </label>
          <div className="flex items-center gap-2">
          <input
            type="date"
            value={syncDate}
            onChange={(e) => setSyncDate(e.target.value)}
            className="h-10 px-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-zinc-900 text-sm"
          />
          <button
            type="button"
            onClick={handleApplyAttendance}
            disabled={syncing || (!syncAllCampuses && selectedCampusId === null) || !canManage}
            className="inline-flex items-center h-10 px-4 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl text-xs disabled:opacity-50"
          >
            {syncing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                Applying...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-1.5" />
                Apply to attendance
              </>
            )}
          </button>
          </div>
        </div>
      </div>

      {isStudentTab && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-zinc-900 dark:text-white">Notification history</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Delivery reports for holidays and weekend opens on this campus. Older entries show estimated counts from the notification log.
              </p>
            </div>
            <button
              type="button"
              onClick={() => selectedCampusId != null && fetchNotificationHistory(selectedCampusId)}
              disabled={historyLoading || selectedCampusId == null}
              className="inline-flex items-center h-8 px-3 text-[11px] font-bold rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              {historyLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span className="ml-1.5">Refresh</span>
            </button>
          </div>

          {historyLoading && notificationHistory.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-zinc-500 py-4">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading reports…
            </div>
          ) : notificationHistory.length === 0 ? (
            <p className="text-xs text-zinc-500 py-2">No notification reports for this campus yet.</p>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800 border border-zinc-100 dark:border-zinc-800 rounded-xl overflow-hidden">
              {notificationHistory.map((row) => {
                const rowKey = `${row.source}-${row.id ?? "x"}-${String(row.date).slice(0, 10)}-${row.alert_type}`;
                const expanded = expandedHistoryId === rowKey;
                const dateLabel = String(row.date).slice(0, 10);
                const covered = row.notified + row.already_notified;
                return (
                  <div key={rowKey} className="bg-white dark:bg-zinc-900">
                    <button
                      type="button"
                      onClick={() => setExpandedHistoryId(expanded ? null : rowKey)}
                      className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
                    >
                      <span className={`text-[9px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md ${getDayTypeBadge(row.day_type)}`}>
                        {row.alert_type === "SCHOOL_OPEN" ? "Open" : "Holiday"}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {dateLabel}
                          {row.description ? ` · ${row.description.replace(/^\[PINNED\]\s*/, "")}` : ""}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {covered}/{row.attempted} covered
                          {row.failed > 0 ? ` · ${row.failed} failed` : ""}
                          {row.skipped_no_family > 0 ? ` · ${row.skipped_no_family} no family` : ""}
                          {row.source === "reconstructed" ? " · estimated" : ""}
                        </p>
                      </div>
                      <span className="text-zinc-300 text-xs">{expanded ? "▲" : "▼"}</span>
                    </button>
                    {expanded && (
                      <div className="px-3 pb-3 space-y-2 bg-zinc-50/80 dark:bg-zinc-950/40">
                        {row.summary && (
                          <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{row.summary}</p>
                        )}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 p-2">
                            Attempted <span className="block text-sm text-zinc-900 dark:text-white normal-case tracking-normal">{row.attempted}</span>
                          </div>
                          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 p-2">
                            Notified <span className="block text-sm text-emerald-600 normal-case tracking-normal">{covered}</span>
                          </div>
                          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 p-2">
                            Already <span className="block text-sm text-zinc-900 dark:text-white normal-case tracking-normal">{row.already_notified}</span>
                          </div>
                          <div className="rounded-lg bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-800 p-2">
                            Failed <span className="block text-sm text-rose-600 normal-case tracking-normal">{row.failed}</span>
                          </div>
                        </div>
                        {row.failures?.length > 0 && (
                          <div className="rounded-lg border border-rose-100 dark:border-rose-900/40 bg-rose-50/50 dark:bg-rose-950/20 p-2 max-h-40 overflow-y-auto">
                            <p className="text-[10px] font-black uppercase tracking-widest text-rose-600 mb-1">Failures</p>
                            <ul className="space-y-1">
                              {row.failures.map((f, i) => (
                                <li key={`${f.student_cc}-${i}`} className="text-[11px] text-rose-800 dark:text-rose-200">
                                  C.C. # {f.student_cc}
                                  {f.student_name ? ` · ${f.student_name}` : ""}
                                  {f.reason ? ` — ${f.reason}` : ""}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {row.source === "reconstructed" && (
                          <p className="text-[10px] text-zinc-400">
                            Estimated from the notification log (saved before detailed reports existed). Failure lists are only available on newer saves.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-bold text-zinc-700 dark:text-zinc-200">Month view</h2>
          <input
            type="month"
            value={viewMonth}
            onChange={(e) => setViewMonth(e.target.value)}
            className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-sm"
          />
        </div>
        <div className="grid grid-cols-7 gap-1 mb-1">
          {WEEKDAYS.map((d) => (
            <div key={d} className="text-center text-[10px] font-bold text-zinc-400 uppercase">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {monthGrid.map((cell) =>
            cell.label === 0 ? (
              <div key={cell.key} className="h-10" />
            ) : (
              <div
                key={cell.key}
                title={cell.entry?.description ?? undefined}
                className={`h-10 rounded-lg flex items-center justify-center text-xs font-semibold border ${
                  cell.entry?.day_type === "HOLIDAY"
                    ? "bg-rose-50 border-rose-200 text-rose-700"
                    : cell.entry?.day_type === "WORKDAY"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-zinc-50 border-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:border-zinc-800"
                }`}
              >
                {cell.label}
              </div>
            ),
          )}
        </div>
        <div className="flex gap-4 mt-4 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-rose-100 border border-rose-200" /> Holiday
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-200" /> Working day override
          </span>
        </div>
      </div>

      {loading ? (
        <div className="p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className={`h-8 w-8 animate-spin ${isStudentTab ? "text-purple-500" : "text-purple-500"}`} />
          <p className="text-sm text-zinc-500">Loading calendar entries...</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50">
                <th className="px-6 py-4 text-xs font-bold text-zinc-500 uppercase">Date</th>
                <th className="px-6 py-4 text-xs font-bold text-zinc-500 uppercase">Type</th>
                <th className="px-6 py-4 text-xs font-bold text-zinc-500 uppercase">Name</th>
                <th className="px-6 py-4 text-xs font-bold text-zinc-500 uppercase">Scope</th>
                <th className="px-6 py-4 text-xs font-bold text-zinc-500 uppercase text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {calendarDays.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-10 text-center text-sm text-zinc-500">
                    {isStudentTab
                      ? "No overrides yet. Weekends are off by default — add a holiday or open a weekend when needed."
                      : "No calendar entries yet."}
                  </td>
                </tr>
              ) : (
                calendarDays.map((day) => (
                  <tr key={day.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/20">
                    <td className="px-6 py-4 text-sm font-semibold">
                      {new Date(day.date).toLocaleDateString("en-US", {
                        weekday: "short",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold ${getDayTypeBadge(day.day_type)}`}>
                        {getDayTypeLabel(day.day_type)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm">
                      {day.description || (day.day_type === "WORKDAY" ? "School Open" : "Holiday")}
                      {day.is_vacation && <span className="ml-2"><Tag tone="brand" title="Staff under 10 months of service are paid only part of this day">Vacation</Tag></span>}
                      {day.is_public_holiday && <span className="ml-2"><Tag tone="ok" title="Paid in full, even inside a vacation">Public holiday</Tag></span>}
                    </td>
                    <td className="px-6 py-4 text-sm text-zinc-500">{scopeLabel(day)}</td>
                    <td className="px-6 py-4 text-right space-x-1">
                      <button
                        onClick={() => openEdit(day)}
                        disabled={!canManage}
                        className="p-1.5 text-zinc-400 hover:text-purple-600 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Edit entry"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(day.id)}
                        disabled={!canManage}
                        className="p-1.5 text-zinc-400 hover:text-rose-600 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Delete entry"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showModal && !isStudentTab && !editingDay ? (
        <StaffHolidayDialog campuses={campuses} initialCampus={selectedCampusId}
          onClose={() => setShowModal(false)}
          onSaved={(campus, date, created, skipped, vacationJoined, publicJoined) => {
            setShowModal(false);
            setError(null);
            setSuccess(created || vacationJoined || publicJoined
              ? [created ? `Saved ${created} staff calendar ${created === 1 ? "entry" : "entries"}. Attendance sync is running.` : "",
                vacationJoined ? `${vacationJoined} existing ${vacationJoined === 1 ? "holiday is" : "holidays are"} now part of the vacation.` : "",
                publicJoined ? `${publicJoined} existing ${publicJoined === 1 ? "day is" : "days are"} now ${publicJoined === 1 ? "a public holiday" : "public holidays"}.` : ""].filter(Boolean).join(" ")
              : null);
            setWarning(skipped ? `Kept ${skipped} existing ${skipped === 1 ? "entry" : "entries"} unchanged.` : null);
            setViewMonth(date.slice(0, 7));
            if (campus !== selectedCampusId) setSelectedCampusId(campus);
            else fetchCalendar(campus, "STAFF");
          }}
        />
      ) : showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-3xl w-full max-w-lg shadow-2xl">
            <form onSubmit={handleSave}>
              <div className="p-6 border-b border-zinc-100 dark:border-zinc-800">
                <h3 className="text-lg font-bold text-zinc-900 dark:text-white">
                  {editingDay
                    ? "Edit Calendar Entry"
                    : modalMode === "weekend-open"
                      ? "Open Weekend (Student)"
                      : `Add ${isStudentTab ? "Student" : "Staff"} Holiday`}
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
                  {modalMode === "weekend-open"
                    ? "Mark a Saturday or Sunday as a working day for students."
                    : `Add a scoped holiday to the ${isStudentTab ? "student" : "staff"} calendar.`}
                </p>
              </div>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="calendar-date" className="text-xs font-bold text-zinc-400 uppercase">
                      {usesDateRange ? "From" : "Date"}
                    </label>
                    <input
                      id="calendar-date"
                      type="date"
                      required
                      className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                      value={formData.date}
                      onChange={(e) => {
                        const date = e.target.value;
                        // Moving the first day past the last one takes the last day along.
                        setFormData({ ...formData, date, end_date: date > formData.end_date ? date : formData.end_date });
                      }}
                    />
                    {modalMode === "weekend-open" && formData.date && !isWeekendDate(formData.date) && (
                      <p className="text-xs text-amber-600 dark:text-amber-400 font-medium mt-1">
                        Pick a Saturday or Sunday — weekdays are already working days.
                      </p>
                    )}
                  </div>
                  {usesDateRange && (
                    <div>
                      <label htmlFor="calendar-end-date" className="text-xs font-bold text-zinc-400 uppercase">To</label>
                      <input
                        id="calendar-end-date"
                        type="date"
                        required
                        min={formData.date || undefined}
                        className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                        value={formData.end_date}
                        onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                      />
                    </div>
                  )}
                  {usesDateRange && (
                    <p
                      className={`col-span-2 text-xs font-medium ${
                        rangeProblem ? "text-amber-600 dark:text-amber-400" : "text-zinc-500 dark:text-zinc-400"
                      }`}
                    >
                      {rangeProblem ??
                        (formData.end_date === formData.date
                          ? "One day. Change To for a longer holiday."
                          : `${holidayRangeLabel(formData.date, formData.end_date)}. Every day in between is marked, weekends included. Families get one alert.`)}
                    </p>
                  )}
                  <div className={usesDateRange ? "col-span-2" : undefined}>
                    <label className="text-xs font-bold text-zinc-400 uppercase">Type</label>
                    <select
                      className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm disabled:opacity-60"
                      value={formData.day_type}
                      disabled={modalMode === "weekend-open" && !editingDay}
                      onChange={(e) =>
                        setFormData({ ...formData, day_type: e.target.value as "HOLIDAY" | "WORKDAY" })
                      }
                    >
                      <option value="HOLIDAY">Holiday / Day off</option>
                      <option value="WORKDAY">Working day override (e.g. open Saturday)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-400 uppercase">
                    {modalMode === "weekend-open" ? "Note (optional)" : "Description"}
                  </label>
                  <input
                    type="text"
                    required={modalMode === "holiday"}
                    placeholder={
                      modalMode === "weekend-open"
                        ? "e.g. Make-up day, Exam day"
                        : "e.g. Eid-ul-Fitr, Summer Vacation"
                    }
                    className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  />
                </div>
                {usesScopedPick ? (
                  <div className="space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 p-3">
                    <ChipMultiSelect
                      label="Campuses"
                      options={campuses.map((c) => ({ id: c.id, label: c.campus_name }))}
                      selected={pickCampusIds}
                      onChange={setPickCampusIds}
                    />
                    <ChipMultiSelect
                      label="Classes (optional)"
                      options={pickClassOptions}
                      selected={pickClassIds}
                      onChange={setPickClassIds}
                      emptyLabel="None picked: the whole campus."
                      disabled={pickCampusIds.length === 0}
                      disabledHint="Pick a campus first."
                    />
                    <ChipMultiSelect
                      label="Sections (optional)"
                      options={pickSectionOptions}
                      selected={pickSectionIds}
                      onChange={setPickSectionIds}
                      emptyLabel="None picked: every section of the picked classes."
                      disabled={pickClassIds.length === 0}
                      disabledHint="Pick a class to narrow to sections."
                    />
                  </div>
                ) : activeTab === "STUDENT" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-zinc-400 uppercase">Class (optional)</label>
                      <select
                        className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                        value={formData.class_id}
                        onChange={(e) =>
                          setFormData({ ...formData, class_id: e.target.value, section_id: "" })
                        }
                      >
                        <option value="">All classes</option>
                        {offeredClasses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.description}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-zinc-400 uppercase">Section (optional)</label>
                      <select
                        disabled={!formData.class_id}
                        className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm disabled:opacity-50"
                        value={formData.section_id}
                        onChange={(e) => setFormData({ ...formData, section_id: e.target.value })}
                      >
                        <option value="">All sections</option>
                        {offeredSections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.description}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : activeTab === "STAFF" ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-zinc-400 uppercase">Department (optional)</label>
                        <select
                          className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                          value={formData.department_id}
                          onChange={(e) => setFormData({ ...formData, department_id: e.target.value, staff_category_id: "" })}
                        >
                          <option value="">All departments</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-zinc-400 uppercase">Category (optional)</label>
                        <select
                          className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                          value={formData.staff_category_id}
                          onChange={(e) => setFormData({ ...formData, staff_category_id: e.target.value })}
                          disabled={!formData.department_id}
                        >
                          <option value="">All categories</option>
                          {(departments.find((d) => String(d.id) === formData.department_id)?.staff_categories ?? []).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="relative">
                      <label className="text-xs font-bold text-zinc-400 uppercase">Employee (optional)</label>
                      {selectedEmployee ? (
                        <div className="flex items-center justify-between mt-1 h-10 px-3 rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-50 dark:bg-purple-950/20 text-sm">
                          <span className="font-medium text-purple-900 dark:text-purple-200 truncate">
                            {selectedEmployee.full_name ?? selectedEmployee.employee_code ?? `Employee #${selectedEmployee.id}`}
                            {selectedEmployee.employee_code ? (
                              <span className="text-purple-600/70 dark:text-purple-400/70 font-normal"> · {selectedEmployee.employee_code}</span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setFormData({ ...formData, employee_id: "" });
                              setEmployeeSearch("");
                            }}
                            className="text-purple-600 hover:text-purple-800 dark:text-purple-400 text-xs font-semibold ml-2 shrink-0"
                          >
                            Clear
                          </button>
                        </div>
                      ) : (
                        <input
                          type="text"
                          placeholder="Search by name or employee code — individual override, takes priority over department and category"
                          className="w-full h-10 px-3 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 text-sm"
                          value={employeeSearch}
                          onChange={(e) => {
                            setEmployeeSearch(e.target.value);
                            setShowEmployeeDropdown(true);
                          }}
                          onFocus={() => setShowEmployeeDropdown(true)}
                          onBlur={() => setTimeout(() => setShowEmployeeDropdown(false), 150)}
                        />
                      )}
                      {showEmployeeDropdown && !selectedEmployee && employeeSearch.trim() && (
                        <div className="absolute z-10 mt-1 w-full max-h-48 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-lg">
                          {employeeSearchResults.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-zinc-500">
                              No matching employees on this campus.
                            </p>
                          ) : (
                            employeeSearchResults.map((emp) => (
                              <button
                                key={emp.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setFormData({ ...formData, employee_id: String(emp.id) });
                                  setEmployeeSearch(emp.full_name ?? emp.employee_code ?? "");
                                  setShowEmployeeDropdown(false);
                                }}
                                className="w-full text-left px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 flex flex-col"
                              >
                                <span className="font-medium">{emp.full_name ?? `Employee #${emp.id}`}</span>
                                {emp.employee_code && (
                                  <span className="text-xs text-zinc-500">{emp.employee_code}</span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                    {formData.day_type === "HOLIDAY" && (
                      <label className="flex items-start gap-2 text-sm">
                        <span className="mt-0.5">
                          <Checkbox
                            checked={formData.is_vacation}
                            onChange={(v) => setFormData({ ...formData, is_vacation: v, is_public_holiday: v ? false : formData.is_public_holiday })}
                            label="Summer or winter vacation"
                          />
                        </span>
                        <span>
                          <span className="font-medium">Summer or winter vacation</span>
                          <br />
                          <span className="text-xs text-ink-3">Staff with under 10 months of service are paid only part of this day, unless it is one of their days off or HR marks them in to work.</span>
                        </span>
                      </label>
                    )}
                    {formData.day_type === "HOLIDAY" && (
                      <label className="flex items-start gap-2 text-sm">
                        <span className="mt-0.5">
                          <Checkbox
                            checked={formData.is_public_holiday}
                            onChange={(v) => setFormData({ ...formData, is_public_holiday: v, is_vacation: v ? false : formData.is_vacation })}
                            label="Public holiday"
                          />
                        </span>
                        <span>
                          <span className="font-medium">Public holiday</span>
                          <br />
                          <span className="text-xs text-ink-3">Eid, a national day. Paid in full for everyone, even inside a vacation.</span>
                        </span>
                      </label>
                    )}
                  </div>
                ) : null}
              </div>
              <div className="p-6 bg-zinc-50 dark:bg-zinc-900/50 border-t border-zinc-100 dark:border-zinc-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 h-10 rounded-xl text-sm font-semibold text-zinc-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    rangeProblem !== null ||
                    (modalMode === "weekend-open" && formData.date !== "" && !isWeekendDate(formData.date))
                  }
                  className="px-6 h-10 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : editingDay ? (
                    "Save Changes"
                  ) : modalMode === "weekend-open" ? (
                    "Save Open Weekend"
                  ) : (
                    "Save Holiday"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {noticePreview && (
        <NoticePreviewStep
          preview={noticePreview}
          editing={editingDay !== null}
          saving={saving}
          error={error}
          onBack={() => setNoticePreview(null)}
          onConfirm={saveEntry}
        />
      )}
    </div>
  );
}
