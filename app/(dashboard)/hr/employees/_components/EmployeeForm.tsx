"use client";

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Loader2, AlertCircle, CheckCircle2, User, Briefcase, Clock, BookOpen, Lock,
  X, Camera, ChevronDown, PhoneCall, Heart, Key, Copy, Eye, EyeOff, RefreshCw,
  ShieldAlert,
} from "lucide-react";
import {
  hrService, EmployeeCreatePayload, Department, StaffCategory, Segment,
  CHECK_IN_SOURCE_OPTIONS, CheckInSource, optionalText, optionalId,
  EMPLOYEE_STATUS_OPTIONS, EmployeeStatus, EmployeePreviousEmployerPayload,
  EMPLOYMENT_SUBTYPE_OPTIONS, EmploymentSubtype,
} from "@/lib/hr.service";
import { segmentsForCampus } from "@/lib/segments";
import { useAuthState } from "@/context/AuthContext";
import { useEmployeeAccess } from "./use-employee-access";
import {
  WorkingDaysPicker, WeekSchedule, defaultWeekSchedule, countWorkingDays, scheduleFromApi, saveWeekSchedule,
  isDefaultPattern, buildScheduleDays,
} from "./WorkingDaysPicker";
import { DayTimingsEditor, DayTimingsForm, dayTimingsToApi, dayTimingsError } from "./DayTimingsEditor";
import { useRegisterEmployeeAccess } from "@/hooks/use-register-employee-access";
import { campusesService, Campus, OfferedClass, SectionInfo } from "@/lib/campuses.service";
import api from "@/lib/api";
import {
  assignmentsToRows,
  rowsToAssignments,
  EmployeeClassAssignmentsEditor,
  type ClassSectionRow,
} from "./EmployeeClassAssignmentsEditor";
import { EmployeeCodeFields } from "./EmployeeCodeFields";
import { shiftTimeOrderError } from "@/lib/shift-times";
import {
  employeeCodePartsFromProfile,
  isLegacyEmployeeCode,
  resolveEmployeeCampusPrefix,
} from "@/lib/employee-code";
import toast from "react-hot-toast";
import { saturdaySchedulesService, SaturdaySuggestions } from "@/lib/leaves.service";
import { useSaturdaySchedulesAccess } from "@/hooks/use-saturday-schedules-access";
import { RegistrationSaturdaysStep } from "./RegistrationSaturdaysStep";
import { useSecurityDepositsAccess } from "@/hooks/use-security-deposits-access";
import {
  MonthAmounts,
  PayrollMonthPicker,
  checkMonthAmounts,
  monthPlanCreatePayload,
  splitAcrossMonths,
} from "../../_components/RecoveryScheduleEditor";
import { CycleKey, currentCycleKey, cycleKeyFromPeriodStart, cycleToMonthValue, shiftCycle } from "../../_components/payroll-cycle";
import { todayPk } from "@/lib/report-url-params";

const PORTAL_PASSWORD_MIN = 6;
const FRIDAY = 5;

// NPD (the security deposit) is one month's salary, collected at 25% a month
// over 4 months or 10% a month over 10. Quick picks on the month picker.
const NPD_RATES = [
  { months: 4, label: "25% a month · 4 months" },
  { months: 10, label: "10% a month · 10 months" },
];

/** Start (the 26th) of the 26th–25th payroll cycle containing a YYYY-MM-DD date. */
function cycleStartOf(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, d >= 26 ? m - 1 : m - 2, 26));
}

/**
 * The cycle a new joiner's NPD starts in: the one they join in. The backend's
 * own default (the cycle that just ended, until its payroll is finalized) is
 * used when there is no joining date or it is older than that.
 */
function npdStartFor(joinDate: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(joinDate)) return undefined;
  const today = todayPk();
  const start = cycleStartOf(joinDate);
  const previous = cycleStartOf(today);
  previous.setUTCMonth(previous.getUTCMonth() - 1);
  return start >= previous ? start.toISOString().slice(0, 10) : undefined;
}

/** The first payroll month the NPD picker offers: the joining cycle, else the current one. */
function npdFirstMonth(joinDate: string): CycleKey {
  const start = npdStartFor(joinDate);
  return start ? cycleKeyFromPeriodStart(start) : currentCycleKey();
}

/** name1.name2.name3 token parts from a full name — never the legacy "name@tafs.com" form. */
function usernamePartsFromFullName(fullName: string): string[] {
  return fullName
    .trim()
    .split(/\s+/)
    .map((p) => p.toLowerCase().replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
}

async function checkUsernameAvailable(username: string): Promise<boolean> {
  const { data } = await api.get<{ data: { available: boolean } }>("/v1/users/check-username", {
    params: { username },
  });
  return data.data.available;
}

const PASSWORD_CHAR_SETS = {
  lower: "abcdefghjkmnpqrstuvwxyz",
  upper: "ABCDEFGHJKMNPQRSTUVWXYZ",
  digits: "23456789",
  symbols: "!@#$%&*",
};

/** Cryptographically random password (browser Web Crypto), one of each character class guaranteed. */
function generateSecurePassword(length = 10): string {
  const randomIndex = (max: number) => {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] % max;
  };
  const pick = (set: string) => set[randomIndex(set.length)];
  const all = PASSWORD_CHAR_SETS.lower + PASSWORD_CHAR_SETS.upper + PASSWORD_CHAR_SETS.digits + PASSWORD_CHAR_SETS.symbols;

  const required = [
    pick(PASSWORD_CHAR_SETS.lower),
    pick(PASSWORD_CHAR_SETS.upper),
    pick(PASSWORD_CHAR_SETS.digits),
    pick(PASSWORD_CHAR_SETS.symbols),
  ];
  const rest = Array.from({ length: Math.max(length - required.length, 0) }, () => pick(all));
  const chars = [...required, ...rest];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

type ManagerOption = { id: number; full_name: string | null; employee_code: string | null };

function formatManagerLabel(m: ManagerOption): string {
  const name = m.full_name?.trim() || "Unnamed";
  return m.employee_code ? `${name} (${m.employee_code})` : name;
}

// ── Category Code to Dep Mapping ──────────────────────────────────────────────
const CATEGORY_CODE_DEP_MAP: Record<string, string> = {
  SENIOR_LEADERSHIP: "01",
  TEACHER: "02",
  ASSISTANT_TEACHER: "02",
  SCOUT_LEADER: "02",
  ACADEMIC_COORDINATOR: "03",
  ACADEMIC_ADMINISTRATOR: "03",
  ADMINISTRATIVE_STAFF: "03",
  FINANCE_STAFF: "03",
  IT_STAFF: "03",
  CREATIVE_STAFF: "03",
  SUPPORT_STAFF: "04",
  SPORTS_COACH: "02",
};

function resolveDepForCategory(category?: StaffCategory | null): string {
  if (!category) return "02";
  if (category.employee_code_dep?.trim()) {
    return category.employee_code_dep.trim().padStart(2, "0");
  }
  if (CATEGORY_CODE_DEP_MAP[category.code]) {
    return CATEGORY_CODE_DEP_MAP[category.code];
  }
  const digits = category.code.replace(/\D/g, "");
  if (digits) return digits.padStart(2, "0");
  return "04";
}

// ── CNIC auto-formatter ──────────────────────────────────────────────────────
function formatCnic(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

// ── Form data shape ───────────────────────────────────────────────────────────
interface FormData {
  // Personal
  full_name: string;
  father_name: string;
  father_cnic: string;
  mother_name: string;
  mother_cnic: string;
  cnic: string;
  date_of_birth: string;
  address: string;
  personal_phone: string;
  secondary_phone: string;
  personal_email: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  emergency_contact_relationship: string;
  // Family & Spouse
  photo_url: string;
  father_photo_url: string;
  mother_photo_url: string;
  spouse_name: string;
  spouse_cnic: string;
  spouse_photo_url: string;
  // Employment
  employee_code: string;
  employee_code_dep: string;
  employee_code_number: string;
  department_id: string;
  staff_category_id: string;
  segment_id: string;
  job_title: string;
  job_description: string;
  join_date: string;
  employment_type: string;
  employment_status: EmployeeStatus;
  employment_subtype: EmploymentSubtype | "";
  reporting_manager_id: string;
  campus_id: string;
  notes: string;
  // Schedule & Pay
  reporting_time: string;
  leaving_time: string;
  check_in_source: CheckInSource;
  late_relaxation_minutes: string;
  monthly_pay: string;
  account_number: string;
  bank_name: string;
  // Account
  user_id: string;
}

const EMPTY_FORM: FormData = {
  full_name: "", father_name: "", father_cnic: "", mother_name: "", mother_cnic: "", cnic: "",
  date_of_birth: "", address: "", personal_phone: "", secondary_phone: "", personal_email: "",
  emergency_contact_name: "", emergency_contact_phone: "", emergency_contact_relationship: "",
  photo_url: "", father_photo_url: "", mother_photo_url: "",
  spouse_name: "", spouse_cnic: "", spouse_photo_url: "",
  employee_code: "", employee_code_dep: "", employee_code_number: "", department_id: "", staff_category_id: "",
  segment_id: "",
  job_title: "", job_description: "", join_date: "", employment_type: "Full-time",
  employment_status: "ACTIVE",
  employment_subtype: "",
  reporting_manager_id: "", campus_id: "", notes: "",
  reporting_time: "", leaving_time: "", check_in_source: "FIXED", late_relaxation_minutes: "",
  monthly_pay: "", account_number: "", bank_name: "", user_id: "",
};

// ── Image Picker Component ────────────────────────────────────────────────────
function ImagePicker({
  label,
  value,
  file,
  onChange,
}: {
  label: string;
  value: string | null;
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const previewUrl = objectUrl || value;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    if (!selectedFile.type.startsWith("image/")) {
      alert("Please select an image file (JPG/PNG).");
      return;
    }
    onChange(selectedFile);
  };

  return (
    <div className="flex flex-col items-center justify-center p-4 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl bg-zinc-50/50 dark:bg-zinc-900/30 text-center hover:border-zinc-300 dark:hover:border-zinc-700 transition-colors">
      {previewUrl ? (
        <div className="relative group mb-2">
          <img
            src={previewUrl.replace(/([^:])\/\//g, "$1/")}
            alt={label}
            className="w-24 h-24 rounded-2xl object-cover border border-zinc-200 dark:border-zinc-700 shadow-sm"
          />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute -top-2 -right-2 p-1 rounded-full bg-rose-500 text-white shadow-md hover:bg-rose-600 transition-transform active:scale-95"
            title="Remove Photo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          className="w-20 h-20 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex flex-col items-center justify-center cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors mb-2"
        >
          <Camera className="h-6 w-6 text-zinc-400 mb-1" />
          <span className="text-[10px] font-bold text-zinc-500">Upload</span>
        </div>
      )}
      <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{label}</span>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-1.5 text-[11px] font-semibold text-primary hover:underline"
      >
        {previewUrl ? "Change Photo" : "Choose File"}
      </button>
    </div>
  );
}

// ── Section Header Component ──────────────────────────────────────────────────
function SectionHeader({ icon: Icon, title, subtitle }: { icon: any; title: string; subtitle: string }) {
  return (
    <div className="flex items-center gap-3 pb-4 border-b border-zinc-100 dark:border-zinc-800 mb-6">
      <div className="p-2 bg-primary/10 rounded-xl">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div>
        <h2 className="text-base font-bold text-zinc-900 dark:text-white">{title}</h2>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
      </div>
    </div>
  );
}

// ── Label Component ───────────────────────────────────────────────────────────
function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="text-xs font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">
      {children}{required && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
  );
}

const inputCls = "w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary transition-colors";
const textareaCls = "w-full p-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm resize-none focus:border-primary transition-colors";
const selectCls = "w-full h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl outline-none focus:ring-2 focus:ring-primary/20 text-sm focus:border-primary transition-colors appearance-none";

// ── Reporting manager (read-only) ─────────────────────────────────────────────
// TAFSD-327: reporting lines are set by a super admin on the Reporting
// Hierarchy page, which can give someone more than one manager. The backend
// refuses a change from this form, so it only shows the primary manager.
function ReportingManagerReadOnly({ label }: { label: string }) {
  return (
    <div className="space-y-1.5 sm:col-span-2">
      <FieldLabel>Reporting Manager</FieldLabel>
      <div className="flex items-center gap-2 h-11 px-3 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
        <User className="h-4 w-4 text-zinc-400 shrink-0" />
        <span className={`flex-1 text-sm truncate ${label ? "text-zinc-800 dark:text-zinc-200" : "text-zinc-400"}`}>
          {label || "Not set"}
        </span>
      </div>
      <p className="text-[11px] text-zinc-400">Set by a super admin in System → Reporting Hierarchy.</p>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
interface EmployeeFormProps {
  employeeId?: number; // undefined = create mode
}

export function EmployeeForm({ employeeId }: EmployeeFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuthState();
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const access = useEmployeeAccess();
  const registerAccess = useRegisterEmployeeAccess();
  const isEdit = !!employeeId;

  const [formData, setFormData] = useState<FormData>(EMPTY_FORM);
  const [classSectionRows, setClassSectionRows] = useState<ClassSectionRow[]>([]);
  const [previousEmployers, setPreviousEmployers] = useState<EmployeePreviousEmployerPayload[]>([]);
  const [hasSpouse, setHasSpouse] = useState(false);
  const [createPortalAccount, setCreatePortalAccount] = useState(true);

  // Local pending files for upload upon creation
  const [photoFiles, setPhotoFiles] = useState<{
    profile: File | null;
    father: File | null;
    mother: File | null;
    spouse: File | null;
  }>({
    profile: null,
    father: null,
    mother: null,
    spouse: null,
  });

  // Lookups
  const [departments, setDepartments] = useState<Department[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [allClasses, setAllClasses] = useState<OfferedClass[]>([]);
  const [allSections, setAllSections] = useState<SectionInfo[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  // Whether custom weekday rows exist server-side; decides if a save needs to clear them.
  const [hadCustomSchedule, setHadCustomSchedule] = useState(false);
  const [weekSchedule, setWeekSchedule] = useState<WeekSchedule>(() => defaultWeekSchedule(5));
  // TAFSD-377: per-weekday timings, registration only (an existing employee edits them in Schedule & Pay).
  const [dayTimings, setDayTimings] = useState<DayTimingsForm>({});
  // TAFSD-494 (30): Friday is usually shorter, so registration asks about it
  // outright instead of leaving it to the per-day editor. "different" gives
  // Friday its own row in dayTimings.
  const [fridayAnswer, setFridayAnswer] = useState<"" | "same" | "different">("");
  const fridayDiffers = fridayAnswer === "different" || dayTimings[FRIDAY] !== undefined;
  const answerFriday = (answer: "same" | "different") => {
    setFridayAnswer(answer);
    setDayTimings((prev) => {
      const next = { ...prev };
      if (answer === "same") delete next[FRIDAY];
      else next[FRIDAY] = prev[FRIDAY] ?? { reporting_time: "", leaving_time: "" };
      return next;
    });
  };

  // Portal account (create + link on registration / when not yet linked)
  const [portalUsername, setPortalUsername] = useState("");
  const [portalPassword, setPortalPassword] = useState("");
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const usernameCheckSeq = useRef(0);
  const [showPortalPassword, setShowPortalPassword] = useState(false);
  const [passwordCopied, setPasswordCopied] = useState(false);
  const [managerLabel, setManagerLabel] = useState("");
  // Shown after a successful create — admin must confirm they copied the password before leaving the page.
  const [createdAccount, setCreatedAccount] = useState<{ username: string; password: string } | null>(null);
  const [createdAccountAck, setCreatedAccountAck] = useState(false);
  const [createdAccountCopied, setCreatedAccountCopied] = useState(false);
  // TAFSD-445 (30): no-pay-deduction switch and working Saturdays, set while registering.
  const [alwaysFullPay, setAlwaysFullPay] = useState(false);
  const saturdayAccess = useSaturdaySchedulesAccess();
  const [saturdayStep, setSaturdayStep] = useState<{ employeeId: number; suggestions: SaturdaySuggestions; then: () => void } | null>(null);
  // TAFSD-494 (30): NPD (security deposit) started with the new employee.
  const depositAccess = useSecurityDepositsAccess();
  const canStartNpd = access.can("security_deposit.edit") || depositAccess.can("create");
  const [npdOn, setNpdOn] = useState(false);
  const [npdAmount, setNpdAmount] = useState(""); // blank follows the monthly pay
  // Same month-by-month picker as the Security Deposit tab's "Start a plan".
  const [npdMonths, setNpdMonths] = useState<MonthAmounts>({});
  const [npdNotes, setNpdNotes] = useState("NPD set at registration");
  const npdTotal = Number(npdAmount.trim() === "" ? formData.monthly_pay : npdAmount);
  const npdMinMonth = npdFirstMonth(formData.join_date);
  const npdPickRate = (count: number) =>
    setNpdMonths(
      splitAcrossMonths(
        npdTotal > 0 ? npdTotal : 0,
        Array.from({ length: count }, (_, i) => cycleToMonthValue(shiftCycle(npdMinMonth, i))),
      ),
    );
  const npdPickedCount = Object.keys(npdMonths).length;
  const wantsNpd = !isEdit && canStartNpd && npdOn;

  const needsPortalAccount = !formData.user_id;
  // Check-out has to be after check-in. Shown inline as the user types, and enforced again on submit.
  const shiftOrderError = shiftTimeOrderError(formData.reporting_time, formData.leaving_time);

  // Gate condition: On create mode, Department and Subcategory must be chosen before rest of form unlocks
  const isUnlocked = isEdit || (Boolean(formData.department_id) && Boolean(formData.staff_category_id));

  // Determine whether employee is academic/teacher related
  const isAcademicStaff = useMemo(() => {
    if (!formData.department_id && !formData.staff_category_id) return false;
    const dept = departments.find(d => String(d.id) === formData.department_id);
    let cat: StaffCategory | undefined;
    if (dept && dept.staff_categories) {
      cat = dept.staff_categories.find(c => String(c.id) === formData.staff_category_id);
    }
    if (!cat) {
      for (const d of departments) {
        const found = d.staff_categories?.find(c => String(c.id) === formData.staff_category_id);
        if (found) { cat = found; break; }
      }
    }

    const catCode = cat?.code?.toUpperCase() || "";
    const catName = cat?.name?.toUpperCase() || "";
    const depCode = cat?.employee_code_dep || (cat ? resolveDepForCategory(cat) : "");
    const deptName = dept?.name?.toUpperCase() || "";

    const isTeacherCategory = depCode === "02" ||
      catCode.includes("TEACHER") ||
      catCode.includes("COORDINATOR") ||
      catCode.includes("ACADEMIC") ||
      catName.includes("TEACHER") ||
      catName.includes("ACADEMIC") ||
      catName.includes("COORDINATOR") ||
      catName.includes("FACULTY");

    const isAcademicDept = deptName.includes("ACADEMIC") ||
      deptName.includes("TEACHING") ||
      deptName.includes("FACULTY") ||
      deptName.includes("EDUCATION") ||
      deptName.includes("SCHOOL");

    return isTeacherCategory || isAcademicDept;
  }, [formData.department_id, formData.staff_category_id, departments]);

  const selectedCampus = useMemo(() => {
    if (!formData.campus_id) return null;
    const cid = parseInt(formData.campus_id, 10);
    return campuses.find((c) => c.id === cid) ?? null;
  }, [formData.campus_id, campuses]);

  // Segments the chosen campus actually runs. Kaneez Fatima and North
  // Nazimabad run Pre-Primary and Junior Cambridge only; Gulistan-e-Johar runs
  // all of them. Offering the rest here is how people file staff into segments
  // their campus does not have.
  const availableSegments = useMemo(
    () => segmentsForCampus(segments, selectedCampus?.id ?? null),
    [segments, selectedCampus],
  );

  // A saved segment the chosen campus does not run — legacy data, or a campus
  // whose segment list was narrowed after the fact.
  const orphanSegment = useMemo(() => {
    if (!formData.segment_id) return null;
    if (availableSegments.some(s => String(s.id) === formData.segment_id)) return null;
    return segments.find(s => String(s.id) === formData.segment_id) ?? null;
  }, [formData.segment_id, availableSegments, segments]);

  const campusPrefix = useMemo(() => {
    if (!formData.campus_id) return null;
    const cid = parseInt(formData.campus_id, 10);
    return resolveEmployeeCampusPrefix(cid, selectedCampus?.campus_prefix);
  }, [formData.campus_id, selectedCampus]);

  // ── Load reference data ───────────────────────────────────────────────────
  const loadLookups = useCallback(async () => {
    const [deptData, segmentData, campusData, classData, sectionData] = await Promise.all([
      hrService.listDepartments(),
      hrService.listSegments(),
      campusesService.list(),
      campusesService.listAllClasses(),
      campusesService.listAllSections(),
    ]);
    setDepartments(deptData);
    setSegments(segmentData);
    setCampuses(campusData);
    setAllClasses(classData as unknown as OfferedClass[]);
    setAllSections(sectionData);
  }, []);

  // ── Load employee for edit mode ───────────────────────────────────────────
  const loadEmployee = useCallback(async (id: number) => {
    const emp = await hrService.getEmployee(id);
    setClassSectionRows(assignmentsToRows(emp.employee_class_section_assignments, emp.campus_id ?? null));

    if (emp.spouse_name || emp.spouse_cnic || emp.spouse_photo_url) {
      setHasSpouse(true);
    }

    const parseTime = (val: string | null) => {
      if (!val) return "";
      const match = val.match(/T?(\d{2}:\d{2})/);
      return match ? match[1] : "";
    };

    const codeParts = employeeCodePartsFromProfile(emp);
    setFormData({
      full_name: emp.full_name ?? "",
      father_name: emp.father_name ?? "",
      father_cnic: emp.father_cnic ?? "",
      mother_name: emp.mother_name ?? "",
      mother_cnic: emp.mother_cnic ?? "",
      cnic: emp.cnic ?? "",
      date_of_birth: emp.date_of_birth ? new Date(emp.date_of_birth).toISOString().split("T")[0] : "",
      address: emp.address ?? "",
      personal_phone: emp.personal_phone ?? "",
      secondary_phone: emp.secondary_phone ?? "",
      personal_email: emp.personal_email ?? "",
      emergency_contact_name: emp.emergency_contact_name ?? "",
      emergency_contact_phone: emp.emergency_contact_phone ?? "",
      emergency_contact_relationship: emp.emergency_contact_relationship ?? "",
      photo_url: emp.photo_url ?? "",
      father_photo_url: emp.father_photo_url ?? "",
      mother_photo_url: emp.mother_photo_url ?? "",
      spouse_name: emp.spouse_name ?? "",
      spouse_cnic: emp.spouse_cnic ?? "",
      spouse_photo_url: emp.spouse_photo_url ?? "",
      employee_code: emp.employee_code ?? "",
      employee_code_dep: codeParts?.dep ?? "",
      employee_code_number: codeParts?.number ?? "",
      department_id: emp.department_id ? String(emp.department_id) : "",
      staff_category_id: emp.staff_category_id ? String(emp.staff_category_id) : "",
      segment_id: emp.segment_id ? String(emp.segment_id) : "",
      job_title: emp.job_title ?? "",
      job_description: emp.job_description ?? "",
      join_date: emp.join_date ? new Date(emp.join_date).toISOString().split("T")[0] : "",
      employment_type: emp.employment_type ?? "Full-time",
      employment_status: emp.employment_status ?? "ACTIVE",
      employment_subtype: emp.employment_subtype ?? "",
      reporting_manager_id: emp.reporting_manager_id ? String(emp.reporting_manager_id) : "",
      campus_id: emp.campus_id ? String(emp.campus_id) : "",
      notes: emp.notes ?? "",
      reporting_time: parseTime(emp.reporting_time),
      leaving_time: parseTime(emp.leaving_time),
      check_in_source: emp.check_in_source === "TIMETABLE" ? "TIMETABLE" : "FIXED",
      late_relaxation_minutes: emp.late_relaxation_minutes != null ? String(emp.late_relaxation_minutes) : "",
      monthly_pay: emp.monthly_pay != null ? String(emp.monthly_pay) : "",
      account_number: emp.account_number ?? "",
      bank_name: emp.bank_name ?? "",
      user_id: emp.user_id ?? "",
    });

    if (emp.reporting_manager_id && emp.reporting_manager) {
      setManagerLabel(
        formatManagerLabel({
          id: emp.reporting_manager.id,
          full_name: emp.reporting_manager.full_name ?? emp.reporting_manager.users?.full_name ?? null,
          employee_code: emp.reporting_manager.employee_code ?? null,
        }),
      );
    } else {
      setManagerLabel("");
    }

    try {
      const ws = await hrService.getEmployeeWorkSchedule(id);
      setHadCustomSchedule(ws.has_custom_schedule);
      setWeekSchedule(scheduleFromApi(ws, emp.days_per_week));
    } catch {
      setWeekSchedule(defaultWeekSchedule(emp.days_per_week ?? 5));
    }
  }, []);

  const suggestNextCodeForDep = useCallback(async (dep: string) => {
    const cleanDep = dep.replace(/\D/g, "").slice(0, 2);
    if (!cleanDep || cleanDep.length < 2 || isEdit) return;
    try {
      const { number, code } = await hrService.getNextEmployeeCode(cleanDep);
      setFormData(prev => ({
        ...prev,
        employee_code_dep: cleanDep,
        employee_code_number: number,
        employee_code: code,
      }));
    } catch {
      // keep manual entry
    }
  }, [isEdit]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      try {
        await loadLookups();
        if (isEdit && employeeId) {
          await loadEmployee(employeeId);
        }
      } catch (err: any) {
        console.error(err);
        setError("Failed to load form data.");
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [isEdit, employeeId, loadLookups, loadEmployee]);

  // Suggest a "name1.name2.name3" portal username from the full name until the admin manually edits it.
  // Checked live against the backend: base name -> base with father's name inserted as a
  // disambiguating middle token -> base with a trailing number (firstname.lastname2, ...3, ...).
  useEffect(() => {
    if (!needsPortalAccount || usernameTouched) return;
    if (!formData.full_name.trim()) {
      setPortalUsername("");
      setUsernameStatus("idle");
      return;
    }

    const seq = ++usernameCheckSeq.current;
    setUsernameStatus("checking");

    const timer = setTimeout(async () => {
      const nameParts = usernamePartsFromFullName(formData.full_name);
      const base = nameParts.length > 0 ? nameParts.join(".") : "user";

      const candidates: string[] = [base];
      if (nameParts.length === 2) {
        const fatherToken = usernamePartsFromFullName(formData.father_name)[0];
        if (fatherToken && fatherToken !== nameParts[0] && fatherToken !== nameParts[1]) {
          candidates.push(`${nameParts[0]}.${fatherToken}.${nameParts[1]}`);
        }
      }

      let resolved: string | null = null;
      try {
        for (const candidate of candidates) {
          if (seq !== usernameCheckSeq.current) return;
          if (await checkUsernameAvailable(candidate)) { resolved = candidate; break; }
        }
        if (!resolved) {
          for (let n = 2; n <= 50; n++) {
            if (seq !== usernameCheckSeq.current) return;
            const candidate = `${base}${n}`;
            if (await checkUsernameAvailable(candidate)) { resolved = candidate; break; }
          }
        }
      } catch {
        // Network hiccup — fall back to the plain base guess rather than blocking registration.
      }

      if (seq !== usernameCheckSeq.current) return;
      setPortalUsername(resolved ?? base);
      setUsernameStatus(resolved ? "available" : "idle");
    }, 400);

    return () => clearTimeout(timer);
  }, [formData.full_name, formData.father_name, needsPortalAccount, usernameTouched]);

  // Live-check availability while the admin manually edits the username
  useEffect(() => {
    if (!needsPortalAccount || !usernameTouched) return;
    const trimmed = portalUsername.trim();
    if (!trimmed) {
      setUsernameStatus("idle");
      return;
    }

    const seq = ++usernameCheckSeq.current;
    setUsernameStatus("checking");

    const timer = setTimeout(async () => {
      try {
        const available = await checkUsernameAvailable(trimmed);
        if (seq !== usernameCheckSeq.current) return;
        setUsernameStatus(available ? "available" : "taken");
      } catch {
        if (seq !== usernameCheckSeq.current) return;
        setUsernameStatus("idle");
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [portalUsername, usernameTouched, needsPortalAccount]);

  // Auto-generate the portal password once, as soon as the account section becomes relevant
  useEffect(() => {
    if (!needsPortalAccount || portalPassword) return;
    setPortalPassword(generateSecurePassword());
  }, [needsPortalAccount, portalPassword]);

  const regeneratePortalPassword = () => {
    setPortalPassword(generateSecurePassword());
    setPasswordCopied(false);
  };

  const copyPortalPassword = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setPasswordCopied(true);
      setTimeout(() => setPasswordCopied(false), 2000);
    } catch {
      // Clipboard API unavailable — admin can still select the visible text manually.
    }
  };

  const handleDepartmentSelect = async (deptId: string) => {
    setFormData(prev => ({
      ...prev,
      department_id: deptId,
      staff_category_id: "",
      employee_code_dep: "",
      employee_code_number: "",
    }));
  };

  const handleCategorySelect = async (catId: string) => {
    const selectedDept = departments.find(d => String(d.id) === formData.department_id);
    const selectedCat = selectedDept?.staff_categories?.find(c => String(c.id) === catId);
    const depCode = resolveDepForCategory(selectedCat);

    setFormData(prev => ({
      ...prev,
      staff_category_id: catId,
    }));
    await suggestNextCodeForDep(depCode);
  };

  // ── Validation ────────────────────────────────────────────────────────────
  const validate = () => {
    if (!formData.department_id) return "Department selection is required.";
    if (!formData.staff_category_id) return "Category selection is required.";
    if (!formData.full_name.trim()) return "Full name is required.";
    if (formData.cnic.trim() && formData.cnic.replace(/\D/g, "").length !== 13) {
      return "Employee CNIC must be 13 digits (XXXXX-XXXXXXX-X).";
    }
    if (formData.father_cnic.trim() && formData.father_cnic.replace(/\D/g, "").length !== 13) {
      return "Father's CNIC must be 13 digits (XXXXX-XXXXXXX-X).";
    }
    if (formData.mother_cnic.trim() && formData.mother_cnic.replace(/\D/g, "").length !== 13) {
      return "Mother's CNIC must be 13 digits (XXXXX-XXXXXXX-X).";
    }
    if (hasSpouse && formData.spouse_cnic.trim() && formData.spouse_cnic.replace(/\D/g, "").length !== 13) {
      return "Spouse's CNIC must be 13 digits (XXXXX-XXXXXXX-X).";
    }
    if (formData.personal_email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.personal_email.trim())) {
      return "Please enter a valid email address (e.g. name@example.com).";
    }

    const validatePhone = (phone: string, label: string) => {
      const digits = phone.replace(/\D/g, "");
      if (!digits) return null;
      if (digits.length < 10 || digits.length > 13) {
        return `${label} must be between 10 and 13 digits (e.g. 03XX-XXXXXXX).`;
      }
      return null;
    };

    const personalPhoneErr = validatePhone(formData.personal_phone, "Personal phone number");
    if (personalPhoneErr) return personalPhoneErr;
    const secondaryPhoneErr = validatePhone(formData.secondary_phone, "Secondary phone number");
    if (secondaryPhoneErr) return secondaryPhoneErr;
    const emergencyPhoneErr = validatePhone(formData.emergency_contact_phone, "Emergency contact phone number");
    if (emergencyPhoneErr) return emergencyPhoneErr;

    const hasSplitCode = formData.employee_code_dep.trim() && formData.employee_code_number.trim();
    const hasLegacyCode = Boolean(formData.employee_code.trim()) && isLegacyEmployeeCode(formData.employee_code);
    if (!hasSplitCode && !hasLegacyCode) return "Employee code is required (dept + number).";
    if (formData.job_title.trim().length > 100) {
      return "Job title must be at most 100 characters.";
    }
    if (!formData.monthly_pay) return "Monthly pay is required.";
    if (countWorkingDays(weekSchedule) === 0) return "Pick at least one working day.";
    if (wantsNpd) {
      if (!Number.isFinite(npdTotal) || npdTotal <= 0) return "Enter the NPD amount, or untick NPD.";
      const npdCheck = checkMonthAmounts(npdMonths, npdTotal);
      if (!npdCheck.ok || !monthPlanCreatePayload(npdMonths)) return `NPD: ${npdCheck.problem ?? "pick the months to collect in."}`;
    }
    if (formData.check_in_source === "FIXED") {
      if (!formData.reporting_time.trim()) return "Expected check-in time is required when payroll uses fixed times.";
      if (!formData.leaving_time.trim()) return "Expected check-out time is required when payroll uses fixed times.";
      // Payroll and late marking read this pair directly, so a reversed one is an error, not a warning.
      const orderErr = shiftTimeOrderError(formData.reporting_time, formData.leaving_time);
      if (orderErr) return orderErr;
      if (!isEdit) {
        if (weekSchedule[FRIDAY]) {
          if (!fridayAnswer && dayTimings[FRIDAY] === undefined) return "Say whether Friday's timings are the same as other days.";
          const fri = dayTimings[FRIDAY];
          if (fridayDiffers && (!fri?.reporting_time || !fri?.leaving_time)) return "Enter Friday's check-in and check-out times.";
        }
        const dayErr = dayTimingsError(dayTimings, weekSchedule, formData);
        if (dayErr) return dayErr;
      }
    }
    if (needsPortalAccount && createPortalAccount) {
      if (!portalUsername.trim()) return "Portal username is required.";
      if (/@tafs\.com$/i.test(portalUsername.trim())) {
        return 'Portal username may not use the "@tafs.com" format — use a "name1.name2.name3" style username.';
      }
      if (usernameStatus === "checking") return "Still checking username availability — please wait a moment.";
      if (usernameStatus === "taken") return "That username is already taken — choose a different one.";
      if (portalPassword.length < PORTAL_PASSWORD_MIN) {
        return `Portal password must be at least ${PORTAL_PASSWORD_MIN} characters.`;
      }
    }
    return null;
  };

  // ── Build payload ─────────────────────────────────────────────────────────
  const buildPayload = (): EmployeeCreatePayload => {
    const assignments = rowsToAssignments(classSectionRows, formData.campus_id ? parseInt(formData.campus_id, 10) : null);
    return {
      full_name: optionalText(formData.full_name),
      father_name: optionalText(formData.father_name),
      father_cnic: optionalText(formData.father_cnic),
      mother_name: optionalText(formData.mother_name),
      mother_cnic: optionalText(formData.mother_cnic),
      cnic: optionalText(formData.cnic),
      date_of_birth: optionalText(formData.date_of_birth),
      address: optionalText(formData.address),
      personal_phone: optionalText(formData.personal_phone),
      secondary_phone: optionalText(formData.secondary_phone),
      personal_email: optionalText(formData.personal_email),
      emergency_contact_name: optionalText(formData.emergency_contact_name),
      emergency_contact_phone: optionalText(formData.emergency_contact_phone),
      emergency_contact_relationship: optionalText(formData.emergency_contact_relationship),
      photo_url: optionalText(formData.photo_url),
      father_photo_url: optionalText(formData.father_photo_url),
      mother_photo_url: optionalText(formData.mother_photo_url),
      spouse_name: hasSpouse ? optionalText(formData.spouse_name) : null,
      spouse_cnic: hasSpouse ? optionalText(formData.spouse_cnic) : null,
      spouse_photo_url: hasSpouse ? optionalText(formData.spouse_photo_url) : null,
      employee_code: optionalText(formData.employee_code),
      employee_code_dep: optionalText(formData.employee_code_dep ? formData.employee_code_dep.padStart(2, "0") : ""),
      employee_code_number: optionalText(formData.employee_code_number),
      department_id: formData.department_id ? parseInt(formData.department_id, 10) : undefined,
      staff_category_id: optionalId(formData.staff_category_id),
      segment_id: optionalId(formData.segment_id),
      job_title: optionalText(formData.job_title),
      job_description: optionalText(formData.job_description),
      join_date: optionalText(formData.join_date),
      employment_type: optionalText(formData.employment_type),
      ...(isSuperAdmin && !isEdit ? { employment_status: formData.employment_status } : {}),
      // TAFSD-275: subtype is editable in both create and edit.
      employment_subtype: formData.employment_status === "ACTIVE"
        ? (formData.employment_subtype === "" ? null : formData.employment_subtype)
        : null,
      campus_id: formData.campus_id ? parseInt(formData.campus_id, 10) : undefined,
      notes: optionalText(formData.notes),
      reporting_time: optionalText(formData.reporting_time),
      leaving_time: optionalText(formData.leaving_time),
      check_in_source: formData.check_in_source,
      late_relaxation_minutes: formData.late_relaxation_minutes ? parseInt(formData.late_relaxation_minutes, 10) : undefined,
      days_per_week: countWorkingDays(weekSchedule),
      monthly_pay: formData.monthly_pay ? parseFloat(formData.monthly_pay) : undefined,
      account_number: optionalText(formData.account_number),
      bank_name: optionalText(formData.bank_name),
      user_id: optionalText(formData.user_id) ?? undefined,
      class_section_assignments: isAcademicStaff && assignments.length > 0 ? assignments : [],
      ...(!isEdit
        ? {
          previous_employers: previousEmployers
            .filter((e) => e.employer_name?.trim())
            .map((e) => ({
              employer_name: e.employer_name.trim(),
              location: e.location?.trim() || null,
              job_title: e.job_title?.trim() || null,
              employed_from: e.employed_from?.trim() || null,
              employed_to: e.employed_to?.trim() || null,
              reason_for_leaving: e.reason_for_leaving?.trim() || null,
            })),
          // TAFSD-377: saved with the employee, so their first progression entry carries them.
          work_schedule: isDefaultPattern(weekSchedule) ? undefined : buildScheduleDays(weekSchedule),
          always_full_pay: alwaysFullPay,
          day_timings: formData.check_in_source === "FIXED" ? dayTimingsToApi(dayTimings, weekSchedule) : undefined,
        }
        : {}),
    };
  };

  // A new employee: offer their segment's working Saturdays, then carry on.
  // Skipped without Saturday access or when there is nothing to suggest.
  const offerSaturdays = async (employeeId: number, then: () => void) => {
    if (!saturdayAccess.can("manage")) return then();
    try {
      const suggestions = await saturdaySchedulesService.suggestions(employeeId);
      if (suggestions.dates.length === 0) return then();
      setSaturdayStep({ employeeId, suggestions, then });
    } catch {
      then();
    }
  };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    let createdUsername: string | null = null;
    try {
      const payload = buildPayload();
      let activeEmpId: number;
      let linkedUserId: string | null = null;

      if (needsPortalAccount && createPortalAccount) {
        payload.portal_account = {
          username: portalUsername.trim(),
          password: portalPassword,
          role: isAcademicStaff ? "TEACHER" : "EMPLOYEE",
          campus_id: formData.campus_id ? parseInt(formData.campus_id, 10) : undefined,
        };
        createdUsername = portalUsername.trim();
      }

      if (isEdit && employeeId) {
        const updated = await hrService.updateEmployee(employeeId, payload);
        activeEmpId = employeeId;
        linkedUserId = updated.user_id;
      } else {
        const created = await hrService.createEmployee(payload);
        activeEmpId = created.id;
        linkedUserId = created.user_id;
      }

      // ── Post-create/update steps (Schedule & Photo uploads) ──────────────────
      // A new employee's working days went in with the create call (TAFSD-377).
      let scheduleError = false;
      if (isEdit) {
        try {
          setHadCustomSchedule(await saveWeekSchedule(activeEmpId, weekSchedule, hadCustomSchedule));
        } catch (schedErr) {
          console.error("Failed to update work schedule:", schedErr);
          scheduleError = true;
        }
      } else {
        setHadCustomSchedule(!isDefaultPattern(weekSchedule));
      }

      // TAFSD-494: the employee exists now, so their NPD plan can start. A failure
      // here doesn't undo the registration; it is reported like a failed upload.
      let npdError: string | null = null;
      if (wantsNpd) {
        try {
          const plan = await hrService.createEmployeeSecurityDeposit(activeEmpId, {
            total_amount: Math.round(npdTotal * 100) / 100,
            ...monthPlanCreatePayload(npdMonths)!,
            notes: npdNotes.trim() || undefined,
          });
          plan.warnings?.forEach((w) => toast(w, { icon: "⚠️", duration: 9000 }));
        } catch (npdErr: unknown) {
          console.error("Failed to start NPD:", npdErr);
          const m = (npdErr as { response?: { data?: { message?: string | string[] } } })?.response?.data?.message;
          npdError = (Array.isArray(m) ? m.join(", ") : m) || "unknown error";
        }
      }

      // Upload selected photo files directly (spouse gated by hasSpouse)
      const failedUploads: string[] = [];
      const slots: { slot: 'profile' | 'father' | 'mother' | 'spouse'; label: string }[] = [
        { slot: 'profile', label: 'Employee photo' },
        { slot: 'father', label: "Father's photo" },
        { slot: 'mother', label: "Mother's photo" },
        ...(hasSpouse ? [{ slot: 'spouse' as const, label: "Spouse's photo" }] : []),
      ];

      for (const { slot, label } of slots) {
        const fileToUpload = photoFiles[slot];
        if (fileToUpload) {
          try {
            await hrService.uploadEmployeePhotoSlot(activeEmpId, fileToUpload, slot);
          } catch (uploadErr) {
            console.error(`Failed to upload ${slot} photo:`, uploadErr);
            failedUploads.push(label);
          }
        }
      }

      // Partial failure handling: employee already exists in DB
      const postIssues: string[] = [];
      if (scheduleError) postIssues.push("custom work schedule could not be saved");
      if (failedUploads.length > 0) postIssues.push(`failed to upload: ${failedUploads.join(", ")}`);
      if (npdError) postIssues.push(`the NPD could not be started (${npdError}); start it from the employee's Security Deposit tab`);

      if (postIssues.length > 0) {
        const issueMsg = `Employee profile ${isEdit ? "updated" : "created"} (ID #${activeEmpId}), but ${postIssues.join("; ")}.`;
        if (isEdit) {
          setError(issueMsg);
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          // Prevent blind create retry which causes 409 Conflict.
          if (createdUsername) {
            setError(issueMsg);
            const account = { username: createdUsername, password: portalPassword };
            await offerSaturdays(activeEmpId, () => setCreatedAccount(account));
          } else {
            toast.error(issueMsg, { duration: 6000 });
            await offerSaturdays(activeEmpId, () => router.push(`/hr/employees/${activeEmpId}/edit`));
            return;
          }
        }
      } else {
        if (isEdit) {
          setSuccess(
            createdUsername
              ? `Employee updated and portal account "${createdUsername}" linked.`
              : "Employee profile updated successfully.",
          );
          if (createdUsername) {
            setFormData((p) => ({ ...p, user_id: linkedUserId ?? p.user_id }));
            setPortalPassword("");
          }
        } else if (createdUsername) {
          // Force the admin to copy the password before leaving — it can't be shown in plaintext again.
          const account = { username: createdUsername, password: portalPassword };
          await offerSaturdays(activeEmpId, () => setCreatedAccount(account));
        } else {
          await offerSaturdays(activeEmpId, () => router.push(`/hr/employees?created=1`));
        }
      }
    } catch (err: any) {
      console.error(err);
      const base = err.response?.data?.message || "Failed to save employee profile.";
      const msg = Array.isArray(base) ? base.join(", ") : base;
      setError(msg);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto flex flex-col items-center justify-center py-32 space-y-4">
        <Loader2 className="h-10 w-10 text-primary animate-spin" />
        <p className="text-zinc-500 dark:text-zinc-400 text-sm">Loading employee form…</p>
      </div>
    );
  }

  // The API refuses this too (@RequireAction on POST / and PATCH /:id); this
  // just avoids handing someone a long form that cannot be submitted.
  const formAction = isEdit ? "any edit" : "create";
  const mayUseForm = isEdit
    ? access.canAny(
      "profile.edit", "employment.edit", "schedule_pay.edit",
      "classes.edit", "portal.edit", "biometric.edit",
    )
    : access.can("create") || registerAccess.can("create");

  // The API refuses every change to your own employee record unless you are a
  // super admin (TAFSD-365), so do not hand over a form that cannot be saved.
  const editingOwnRecord =
    isEdit && user?.role !== "SUPER_ADMIN" && !!formData.user_id && formData.user_id === user?.id;
  if (editingOwnRecord) {
    return (
      <div className="max-w-5xl mx-auto flex flex-col items-center justify-center py-32 space-y-3 text-center">
        <ShieldAlert className="h-10 w-10 text-zinc-300" />
        <p className="text-zinc-600 dark:text-zinc-300 text-sm font-bold">
          You cannot edit your own employee record.
        </p>
        <p className="text-zinc-400 text-xs">Ask a super admin to make the change.</p>
      </div>
    );
  }

  if (!mayUseForm) {
    return (
      <div className="max-w-5xl mx-auto flex flex-col items-center justify-center py-32 space-y-3 text-center">
        <ShieldAlert className="h-10 w-10 text-zinc-300" />
        <p className="text-zinc-600 dark:text-zinc-300 text-sm font-bold">
          You do not have permission to {isEdit ? "edit" : "register"} an employee.
        </p>
        <p className="text-zinc-400 text-xs">
          Ask an administrator for the {formAction} sub-permission on the Employee Directory.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-white">
            {isEdit ? "Edit Employee" : "Register an Employee"}
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            {isEdit ? "Update the employee's profile and assignments." : "Choose Department and Category first to begin employee registration."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => router.push("/hr/employees")}
          className="inline-flex items-center h-10 px-4 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-all"
        >
          ← Back to List
        </button>
      </div>

      {/* ── Notifications ── */}
      {error && (
        <div className="flex items-start gap-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-2xl p-4 text-sm dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-400">
          <AlertCircle className="h-5 w-5 text-rose-500 flex-shrink-0 mt-0.5" />
          <p className="flex-1">{error}</p>
          <button onClick={() => setError(null)}><X className="h-4 w-4 opacity-50 hover:opacity-100" /></button>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-2xl p-4 text-sm dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5 text-emerald-500 flex-shrink-0 mt-0.5" />
          <p className="flex-1">{success}</p>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* ════════════════════════════════════════════════════════
            STEP 1 — GATE: DEPARTMENT & SUBCATEGORY SELECTION (ALWAYS FIRST)
        ═══════════════════════════════════════════════════════════ */}
        <div className="bg-white dark:bg-zinc-900/30 border border-primary/30 dark:border-primary/20 rounded-3xl p-6 shadow-sm ring-1 ring-primary/10">
          <SectionHeader icon={Briefcase} title="1. Select Department & Category" subtitle="Choose placement first to calculate the auto-incrementing employee code" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Department */}
            <div className="space-y-1.5">
              <FieldLabel required>Department</FieldLabel>
              <div className="relative">
                <select
                  className={`${selectCls} ${!formData.department_id ? 'ring-2 ring-primary/40 font-semibold' : ''}`}
                  value={formData.department_id}
                  onChange={e => handleDepartmentSelect(e.target.value)}
                >
                  <option value="">-- Choose Department --</option>
                  {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
              </div>
            </div>

            {/* Subcategory / Staff Category */}
            <div className="space-y-1.5">
              <FieldLabel required>Category</FieldLabel>
              <div className="relative">
                <select
                  className={`${selectCls} ${formData.department_id && !formData.staff_category_id ? 'ring-2 ring-primary/40 font-semibold' : ''}`}
                  value={formData.staff_category_id}
                  onChange={e => handleCategorySelect(e.target.value)}
                  disabled={!formData.department_id}
                >
                  <option value="">
                    {formData.department_id ? "-- Choose Category --" : "-- Select department first --"}
                  </option>
                  {(departments.find(d => String(d.id) === formData.department_id)?.staff_categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
              </div>
            </div>

            {/* Employee Code (Derived department code + next numeric suffix) */}
            {isUnlocked && (
              <EmployeeCodeFields
                required
                inputCls={inputCls}
                campusId={formData.campus_id ? parseInt(formData.campus_id, 10) : null}
                campusPrefix={campusPrefix}
                value={{
                  employee_code: formData.employee_code,
                  employee_code_dep: formData.employee_code_dep,
                  employee_code_number: formData.employee_code_number,
                }}
                onChange={(codeValue) =>
                  setFormData(p => ({
                    ...p,
                    employee_code: codeValue.employee_code,
                    employee_code_dep: codeValue.employee_code_dep,
                    employee_code_number: codeValue.employee_code_number,
                  }))
                }
                onDepChange={suggestNextCodeForDep}
              />
            )}

            {/* Campus */}
            {isUnlocked && (
              <div className="space-y-1.5">
                <FieldLabel>Campus</FieldLabel>
                <div className="relative">
                  <select
                    className={selectCls}
                    value={formData.campus_id}
                    onChange={e => {
                      const nextCampusId = e.target.value;
                      const offered = segmentsForCampus(
                        segments,
                        nextCampusId ? parseInt(nextCampusId, 10) : null,
                      );
                      setFormData(p => ({
                        ...p,
                        campus_id: nextCampusId,
                        // Drop a segment the new campus does not run rather than
                        // carrying it into a save the API would reject.
                        segment_id: offered.some(sg => String(sg.id) === p.segment_id)
                          ? p.segment_id
                          : "",
                      }));
                    }}
                  >
                    <option value="">-- Choose Campus --</option>
                    {campuses.map(c => <option key={c.id} value={c.id}>{c.campus_name}</option>)}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                </div>
              </div>
            )}

            {/* Role (Job Title) */}
            {isUnlocked && (
              <div className="space-y-1.5">
                <FieldLabel>Designation</FieldLabel>
                <input
                  type="text"
                  maxLength={100}
                  placeholder="e.g. URDU TEACHER, CLASS TEACHER"
                  className={inputCls}
                  value={formData.job_title}
                  onChange={e => setFormData(p => ({ ...p, job_title: e.target.value.toUpperCase().slice(0, 100) }))}
                />
                {formData.job_title.length >= 90 && (
                  <p className="text-[10px] text-zinc-400">{formData.job_title.length}/100 characters</p>
                )}
              </div>
            )}

            {/* Job Description */}
            {isUnlocked && (
              <div className="space-y-1.5 sm:col-span-2">
                <FieldLabel>Job Description</FieldLabel>
                <textarea
                  placeholder="e.g. RESPONSIBLE FOR TEACHING URDU TO GRADES 6-8 AND SUPERVISING CLASS ACTIVITIES"
                  className={`${inputCls} min-h-[80px] resize-y`}
                  value={formData.job_description}
                  onChange={e => setFormData(p => ({ ...p, job_description: e.target.value.toUpperCase() }))}
                />
              </div>
            )}

            {/* Segment (optional) */}
            {isUnlocked && (
              <div className="space-y-1.5">
                <FieldLabel>Segment</FieldLabel>
                <div className="relative">
                  <select
                    className={selectCls}
                    value={formData.segment_id}
                    disabled={!formData.campus_id}
                    onChange={e => setFormData(p => ({ ...p, segment_id: e.target.value }))}
                  >
                    <option value="">-- No Segment --</option>
                    {availableSegments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    {orphanSegment && (
                      // An existing record already on a segment this campus does
                      // not run. Shown so the field never renders blank over a
                      // value that is really still set.
                      <option value={orphanSegment.id}>
                        {orphanSegment.name} — not run at this campus
                      </option>
                    )}
                  </select>
                  <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400 pointer-events-none" />
                </div>
                <p className="text-[10px] text-zinc-400">
                  {!formData.campus_id
                    ? "Choose a campus first — segments differ by campus."
                    : `Segments run by ${selectedCampus?.campus_name ?? "this campus"}.`}
                </p>
              </div>
            )}

            {/* Employment Type */}
            {isUnlocked && (
              <div className="space-y-1.5">
                <FieldLabel>Employment Type</FieldLabel>
                <select
                  className={selectCls}
                  value={formData.employment_type}
                  onChange={e => setFormData(p => ({ ...p, employment_type: e.target.value }))}
                >
                  <option value="Full-time">Full-time</option>
                  <option value="Part-time">Part-time</option>
                  <option value="Contract">Contract</option>
                  <option value="Temporary">Temporary</option>
                </select>
              </div>
            )}

            {/* Employment Status — SUPER_ADMIN create only */}
            {isUnlocked && isSuperAdmin && !isEdit && (
              <div className="space-y-1.5">
                <FieldLabel>Employment Status</FieldLabel>
                <select
                  className={selectCls}
                  value={formData.employment_status}
                  onChange={e => setFormData(p => ({
                    ...p,
                    employment_status: e.target.value as EmployeeStatus,
                    // TAFSD-275: subtype only meaningful under ACTIVE.
                    employment_subtype: e.target.value === "ACTIVE" ? p.employment_subtype : "",
                  }))}
                >
                  {EMPLOYEE_STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Employment Subtype — only when status = ACTIVE (TAFSD-275). Visible in both create and edit. */}
            {isUnlocked && formData.employment_status === "ACTIVE" && (
              <div className="space-y-1.5">
                <FieldLabel>Employment Subtype</FieldLabel>
                <select
                  className={selectCls}
                  value={formData.employment_subtype}
                  onChange={e => setFormData(p => ({ ...p, employment_subtype: e.target.value as EmploymentSubtype | "" }))}
                >
                  <option value="">Unclassified</option>
                  {EMPLOYMENT_SUBTYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Date of Joining */}
            {isUnlocked && (
              <div className="space-y-1.5">
                <FieldLabel>Date of Joining</FieldLabel>
                <input
                  type="date"
                  className={inputCls}
                  value={formData.join_date}
                  onChange={e => setFormData(p => ({ ...p, join_date: e.target.value }))}
                />
              </div>
            )}

            {/* Reporting Manager (set in Reporting Hierarchy) */}
            {isUnlocked && isEdit && <ReportingManagerReadOnly label={managerLabel} />}
          </div>
        </div>

        {/* ── LOCKED BANNER when Department + Subcategory not selected ── */}
        {!isUnlocked && (
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/30 rounded-3xl p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 flex items-center justify-center mx-auto">
              <Lock className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-bold text-amber-900 dark:text-amber-300">
              Select Department and Category First
            </h3>
            <p className="text-sm text-amber-700 dark:text-amber-400 max-w-md mx-auto">
              Choose the employee&apos;s Department and Category above to generate their employee code and unlock the rest of the registration form.
            </p>
          </div>
        )}

        {/* ════════════════════════════════════════════════════════
            UNLOCKED SECTIONS BELOW
        ═══════════════════════════════════════════════════════════ */}
        {isUnlocked && (
          <>
            {/* ════════════════════════════════════════════════════════
                SECTION 2 — PERSONAL & FAMILY INFORMATION
            ═══════════════════════════════════════════════════════════ */}
            <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
              <SectionHeader icon={User} title="2. Personal & Family Information" subtitle="Basic identity, CNIC, family & contact details" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full Name */}
                <div className="space-y-1.5 sm:col-span-2">
                  <FieldLabel required>Full Name</FieldLabel>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Muhammad Ahmed Khan"
                    className={inputCls}
                    value={formData.full_name}
                    onChange={e => setFormData(p => ({ ...p, full_name: e.target.value.toUpperCase() }))}
                  />
                </div>
                {/* Father Name */}
                <div className="space-y-1.5">
                  <FieldLabel>Father's Name</FieldLabel>
                  <input
                    type="text"
                    placeholder="Father's full name"
                    className={inputCls}
                    value={formData.father_name}
                    onChange={e => setFormData(p => ({ ...p, father_name: e.target.value.toUpperCase() }))}
                  />
                </div>
                {/* Father CNIC */}
                <div className="space-y-1.5">
                  <FieldLabel>Father's CNIC</FieldLabel>
                  <input
                    type="text"
                    placeholder="XXXXX-XXXXXXX-X"
                    inputMode="numeric"
                    className={`${inputCls} font-mono`}
                    value={formData.father_cnic}
                    onChange={e => setFormData(p => ({ ...p, father_cnic: formatCnic(e.target.value) }))}
                    maxLength={15}
                  />
                </div>

                {/* Mother Name */}
                <div className="space-y-1.5">
                  <FieldLabel>Mother's Name</FieldLabel>
                  <input
                    type="text"
                    placeholder="Mother's full name"
                    className={inputCls}
                    value={formData.mother_name}
                    onChange={e => setFormData(p => ({ ...p, mother_name: e.target.value.toUpperCase() }))}
                  />
                </div>
                {/* Mother CNIC */}
                <div className="space-y-1.5">
                  <FieldLabel>Mother's CNIC</FieldLabel>
                  <input
                    type="text"
                    placeholder="XXXXX-XXXXXXX-X"
                    inputMode="numeric"
                    className={`${inputCls} font-mono`}
                    value={formData.mother_cnic}
                    onChange={e => setFormData(p => ({ ...p, mother_cnic: formatCnic(e.target.value) }))}
                    maxLength={15}
                  />
                </div>

                {/* CNIC */}
                <div className="space-y-1.5">
                  <FieldLabel>Employee CNIC</FieldLabel>
                  <input
                    type="text"
                    placeholder="XXXXX-XXXXXXX-X"
                    inputMode="numeric"
                    className={`${inputCls} font-mono`}
                    value={formData.cnic}
                    onChange={e => setFormData(p => ({ ...p, cnic: formatCnic(e.target.value) }))}
                    maxLength={15}
                  />
                </div>
                {/* DOB */}
                <div className="space-y-1.5">
                  <FieldLabel>Date of Birth</FieldLabel>
                  <input
                    type="date"
                    className={inputCls}
                    value={formData.date_of_birth}
                    onChange={e => setFormData(p => ({ ...p, date_of_birth: e.target.value }))}
                  />
                </div>
                {/* Personal Phone */}
                <div className="space-y-1.5">
                  <FieldLabel>Personal Phone</FieldLabel>
                  <input
                    type="text"
                    placeholder="03XX-XXXXXXX"
                    maxLength={13}
                    className={inputCls}
                    value={formData.personal_phone}
                    onChange={e => setFormData(p => ({ ...p, personal_phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 13) }))}
                  />
                </div>
                {/* Secondary Phone */}
                <div className="space-y-1.5">
                  <FieldLabel>Secondary Phone</FieldLabel>
                  <input
                    type="text"
                    placeholder="03XX-XXXXXXX"
                    maxLength={13}
                    className={inputCls}
                    value={formData.secondary_phone}
                    onChange={e => setFormData(p => ({ ...p, secondary_phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 13) }))}
                  />
                </div>
                {/* Personal Email */}
                <div className="space-y-1.5">
                  <FieldLabel>Personal Email</FieldLabel>
                  <input
                    type="email"
                    placeholder="personal@email.com"
                    className={inputCls}
                    value={formData.personal_email}
                    onChange={e => setFormData(p => ({ ...p, personal_email: e.target.value }))}
                  />
                </div>
                {/* Address */}
                <div className="space-y-1.5 sm:col-span-2">
                  <FieldLabel>Address</FieldLabel>
                  <textarea
                    rows={2}
                    placeholder="Full residential address"
                    className={textareaCls}
                    value={formData.address}
                    onChange={e => setFormData(p => ({ ...p, address: e.target.value.toUpperCase() }))}
                  />
                </div>

                {/* ── Optional Spouse Toggle Section ── */}
                <div className="sm:col-span-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                  <label className="flex items-center gap-2 cursor-pointer mb-3 select-none">
                    <input
                      type="checkbox"
                      checked={hasSpouse}
                      onChange={e => {
                        setHasSpouse(e.target.checked);
                        if (!e.target.checked) {
                          setFormData(p => ({ ...p, spouse_name: "", spouse_cnic: "", spouse_photo_url: "" }));
                          setPhotoFiles(p => ({ ...p, spouse: null }));
                        }
                      }}
                      className="w-4 h-4 rounded text-primary focus:ring-primary accent-primary"
                    />
                    <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 uppercase tracking-wider flex items-center gap-1.5">
                      <Heart className="h-3.5 w-3.5 text-rose-500" /> Add Spouse Details (Optional)
                    </span>
                  </label>

                  {hasSpouse && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-zinc-50/70 dark:bg-zinc-900/40 rounded-2xl border border-zinc-200 dark:border-zinc-800">
                      <div className="space-y-1.5">
                        <FieldLabel>Spouse Full Name</FieldLabel>
                        <input
                          type="text"
                          placeholder="Spouse's full name"
                          className={inputCls}
                          value={formData.spouse_name}
                          onChange={e => setFormData(p => ({ ...p, spouse_name: e.target.value.toUpperCase() }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel>Spouse CNIC</FieldLabel>
                        <input
                          type="text"
                          placeholder="XXXXX-XXXXXXX-X"
                          inputMode="numeric"
                          className={`${inputCls} font-mono`}
                          value={formData.spouse_cnic}
                          onChange={e => setFormData(p => ({ ...p, spouse_cnic: formatCnic(e.target.value) }))}
                          maxLength={15}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Emergency Contact */}
                <div className="sm:col-span-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <PhoneCall className="h-3.5 w-3.5" /> Emergency Contact
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <FieldLabel>Contact Name</FieldLabel>
                      <input type="text" className={inputCls} value={formData.emergency_contact_name}
                        onChange={e => setFormData(p => ({ ...p, emergency_contact_name: e.target.value.toUpperCase() }))} />
                    </div>
                    <div className="space-y-1.5">
                      <FieldLabel>Contact Phone</FieldLabel>
                      <input
                        type="text"
                        placeholder="03XX-XXXXXXX"
                        maxLength={13}
                        className={inputCls}
                        value={formData.emergency_contact_phone}
                        onChange={e => setFormData(p => ({ ...p, emergency_contact_phone: e.target.value.replace(/[^\d+]/g, "").slice(0, 13) }))}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <FieldLabel>Relationship</FieldLabel>
                      <input type="text" placeholder="e.g. Spouse, Parent" className={inputCls} value={formData.emergency_contact_relationship}
                        onChange={e => setFormData(p => ({ ...p, emergency_contact_relationship: e.target.value.toUpperCase() }))} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ════════════════════════════════════════════════════════
                SECTION 3 — PHOTOS & MEDIA UPLOAD
            ═══════════════════════════════════════════════════════════ */}
            <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
              <SectionHeader icon={Camera} title="3. Photos & Media Upload" subtitle="Upload pictures for employee and family members" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <ImagePicker
                  label="Employee Photo"
                  value={formData.photo_url || null}
                  file={photoFiles.profile}
                  onChange={(file) => setPhotoFiles(p => ({ ...p, profile: file }))}
                />
                <ImagePicker
                  label="Father's Photo"
                  value={formData.father_photo_url || null}
                  file={photoFiles.father}
                  onChange={(file) => setPhotoFiles(p => ({ ...p, father: file }))}
                />
                <ImagePicker
                  label="Mother's Photo"
                  value={formData.mother_photo_url || null}
                  file={photoFiles.mother}
                  onChange={(file) => setPhotoFiles(p => ({ ...p, mother: file }))}
                />
                {hasSpouse ? (
                  <ImagePicker
                    label="Spouse's Photo"
                    value={formData.spouse_photo_url || null}
                    file={photoFiles.spouse}
                    onChange={(file) => setPhotoFiles(p => ({ ...p, spouse: file }))}
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center p-4 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl bg-zinc-50/50 dark:bg-zinc-900/20 text-center text-zinc-400">
                    <Heart className="h-6 w-6 text-zinc-300 dark:text-zinc-600 mb-1" />
                    <span className="text-xs font-semibold text-zinc-500">Spouse&apos;s Photo</span>
                    <span className="text-[10px] text-zinc-400 mt-1">Check &quot;Add Spouse Details&quot; in Section 2 to enable</span>
                  </div>
                )}
              </div>
            </div>

            {/* ════════════════════════════════════════════════════════
                SECTION 4 — WORK SCHEDULE & PAY
            ═══════════════════════════════════════════════════════════ */}
            <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
              <SectionHeader icon={Clock} title="4. Work Schedule & Pay" subtitle="Attendance times, working days, and salary" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Check-in source */}
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                  <FieldLabel>Check-in source</FieldLabel>
                  <div className="relative">
                    <select
                      className={selectCls}
                      value={formData.check_in_source}
                      onChange={e => setFormData(p => ({ ...p, check_in_source: e.target.value as CheckInSource }))}
                    >
                      {CHECK_IN_SOURCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
                  </div>
                  {formData.check_in_source === "TIMETABLE" && (
                    <p className="text-xs text-zinc-500">
                      Expected check-in/out come from this teacher&apos;s earliest and latest timetable blocks that weekday.
                    </p>
                  )}
                </div>

                {/* Reporting Time */}
                <div className="space-y-1.5">
                  <FieldLabel required={formData.check_in_source === "FIXED"}>Expected Check-in Time</FieldLabel>
                  <input
                    type="time"
                    required={formData.check_in_source === "FIXED"}
                    className={inputCls}
                    value={formData.reporting_time}
                    onChange={e => setFormData(p => ({ ...p, reporting_time: e.target.value }))}
                  />
                </div>
                {/* Leaving Time */}
                <div className="space-y-1.5">
                  <FieldLabel required={formData.check_in_source === "FIXED"}>Expected Check-out Time</FieldLabel>
                  <input
                    type="time"
                    required={formData.check_in_source === "FIXED"}
                    className={inputCls}
                    value={formData.leaving_time}
                    aria-invalid={shiftOrderError ? true : undefined}
                    onChange={e => setFormData(p => ({ ...p, leaving_time: e.target.value }))}
                  />
                  {shiftOrderError && (
                    <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">{shiftOrderError}</p>
                  )}
                </div>
                {/* Late Relaxation */}
                <div className="space-y-1.5">
                  <FieldLabel>Late Relaxation (Minutes)</FieldLabel>
                  <input
                    type="number"
                    min="0"
                    placeholder="e.g. 15"
                    className={inputCls}
                    value={formData.late_relaxation_minutes}
                    onChange={e => setFormData(p => ({ ...p, late_relaxation_minutes: e.target.value }))}
                  />
                </div>
                {/* Monthly Pay */}
                <div className="space-y-1.5">
                  <FieldLabel required>Monthly Pay (PKR)</FieldLabel>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    placeholder="e.g. 50000"
                    className={inputCls}
                    value={formData.monthly_pay}
                    onChange={e => setFormData(p => ({ ...p, monthly_pay: e.target.value }))}
                  />
                </div>
                {/* Account Number */}
                <div className="space-y-1.5">
                  <FieldLabel>Bank Account Number</FieldLabel>
                  <input
                    type="text"
                    placeholder="PKXX..."
                    className={inputCls}
                    value={formData.account_number}
                    onChange={e => setFormData(p => ({ ...p, account_number: e.target.value.toUpperCase() }))}
                  />
                </div>
                {/* Bank Name */}
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                  <FieldLabel>Bank Name</FieldLabel>
                  <input
                    type="text"
                    placeholder="e.g. Meezan Bank, HBL"
                    className={inputCls}
                    value={formData.bank_name}
                    onChange={e => setFormData(p => ({ ...p, bank_name: e.target.value.toUpperCase() }))}
                  />
                </div>
                {/* TAFSD-445: no-pay-deduction switch; edited later in the employee's Schedule & Pay tab. */}
                {!isEdit && (
                  <label className="sm:col-span-2 lg:col-span-3 flex items-start gap-3 cursor-pointer rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-3">
                    <input
                      type="checkbox"
                      className="mt-0.5 rounded border-zinc-300 text-primary focus:ring-primary/30"
                      checked={alwaysFullPay}
                      onChange={(e) => setAlwaysFullPay(e.target.checked)}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">Always full pay (no pay deduction)</span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                        No deductions for absences, half days, late, early leave or breaks. Days before joining or after leaving are still unpaid, and EOBI, SESSI, income tax, loans and deposits still apply.
                      </span>
                    </span>
                  </label>
                )}
                {/* TAFSD-494 (30): NPD (security deposit), started with the employee; managed later in the Security Deposit tab. */}
                {!isEdit && canStartNpd && (
                  <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-zinc-200 dark:border-zinc-700 px-3 py-3">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5 rounded border-zinc-300 text-primary focus:ring-primary/30"
                        checked={npdOn}
                        onChange={(e) => setNpdOn(e.target.checked)}
                      />
                      <span>
                        <span className="block text-sm font-semibold text-zinc-800 dark:text-zinc-200">NPD (security deposit)</span>
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          Deducted from salary in monthly installments, starting with the payroll cycle they join in. Refund or forfeit it later from the Security Deposit tab.
                        </span>
                      </span>
                    </label>
                    {npdOn && (
                      <div className="mt-3 space-y-3 pl-0 sm:pl-7">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="space-y-1.5">
                            <FieldLabel required>Total amount (PKR)</FieldLabel>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder={formData.monthly_pay ? `${formData.monthly_pay} (one month's pay)` : "One month's pay"}
                              className={inputCls}
                              value={npdAmount}
                              onChange={(e) => setNpdAmount(e.target.value)}
                            />
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Leave blank to use the monthly pay.</p>
                          </div>
                          <div className="sm:col-span-2 space-y-1.5">
                            <FieldLabel>Usual NPD rates</FieldLabel>
                            <div className="flex flex-wrap gap-1.5">
                              {NPD_RATES.map((r) => (
                                <button
                                  key={r.months}
                                  type="button"
                                  onClick={() => npdPickRate(r.months)}
                                  className={`h-8 px-2.5 rounded-lg border text-xs font-bold ${
                                    npdPickedCount === r.months
                                      ? "border-primary bg-primary/10 text-primary"
                                      : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                                  }`}
                                >
                                  {r.label}
                                </button>
                              ))}
                            </div>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Picks that many months from the joining cycle; adjust below.</p>
                          </div>
                        </div>
                        <PayrollMonthPicker
                          total={Number.isFinite(npdTotal) && npdTotal > 0 ? npdTotal : 0}
                          value={npdMonths}
                          onChange={setNpdMonths}
                          minMonth={npdMinMonth}
                        />
                        <div className="space-y-1.5">
                          <FieldLabel>Notes</FieldLabel>
                          <textarea
                            rows={2}
                            className={textareaCls}
                            value={npdNotes}
                            onChange={(e) => setNpdNotes(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Working Days selector */}
              <div className="mt-6 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3">Working Days</p>
                <WorkingDaysPicker
                  value={weekSchedule}
                  onChange={setWeekSchedule}
                  hint={formData.check_in_source === "TIMETABLE"
                    ? "Check-in is derived from the timetable, so attendance follows the days that have timetable blocks."
                    : "Tap the days this employee is expected in. Days not selected are treated as days off."}
                />
              </div>

              {/* Timings by day — registration only (TAFSD-377); same editor as Schedule & Pay */}
              {!isEdit && (
                <div className="mt-6 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1">Timings by day</p>
                  <p className="text-xs text-zinc-500 mb-3">
                    Every working day uses the check-in and check-out time above unless you give it its own,
                    for example a shorter Friday. Attendance and payroll judge each day by that day&apos;s timings.
                  </p>
                  {weekSchedule[FRIDAY] && formData.check_in_source === "FIXED" && (
                    <div className="mb-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-2">
                      <FieldLabel required>Friday timings</FieldLabel>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        Does this employee keep the same hours on Friday
                        {formData.reporting_time && formData.leaving_time ? ` (${formData.reporting_time}–${formData.leaving_time})` : ""}?
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {([
                          ["same", "Same as other days"],
                          ["different", "Different on Friday"],
                        ] as const).map(([value, text]) => {
                          const on = value === "different" ? fridayDiffers : fridayAnswer === "same" && !fridayDiffers;
                          return (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={on}
                              onClick={() => answerFriday(value)}
                              className={`h-8 px-3 rounded-lg border text-xs font-bold ${
                                on
                                  ? "border-primary bg-primary/10 text-primary"
                                  : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 bg-white dark:bg-zinc-900"
                              }`}
                            >
                              {text}
                            </button>
                          );
                        })}
                      </div>
                      {fridayDiffers && (
                        <div className="grid grid-cols-2 gap-2 max-w-sm">
                          {(["reporting_time", "leaving_time"] as const).map((side) => (
                            <div key={side} className="space-y-1">
                              <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                                Friday {side === "reporting_time" ? "check-in" : "check-out"}
                              </span>
                              <input
                                type="time"
                                className={inputCls}
                                value={dayTimings[FRIDAY]?.[side] ?? ""}
                                onChange={(e) =>
                                  setDayTimings((prev) => ({
                                    ...prev,
                                    [FRIDAY]: { ...(prev[FRIDAY] ?? { reporting_time: "", leaving_time: "" }), [side]: e.target.value },
                                  }))
                                }
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <DayTimingsEditor
                    value={dayTimings}
                    onChange={setDayTimings}
                    week={weekSchedule}
                    normal={formData}
                    disabled={formData.check_in_source === "TIMETABLE"}
                  />
                </div>
              )}
            </div>

            {/* ════════════════════════════════════════════════════════
                SECTION 5 — PORTAL ACCOUNT
            ═══════════════════════════════════════════════════════════ */}
            {needsPortalAccount ? (
              <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <SectionHeader
                    icon={Key}
                    title="5. Portal Account"
                    subtitle="Creates a System Users login with employee self-service access"
                  />
                  {!isEdit && (
                    <label className="inline-flex items-center gap-2 cursor-pointer self-start sm:self-auto bg-zinc-50 dark:bg-zinc-800/60 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700">
                      <input
                        type="checkbox"
                        checked={createPortalAccount}
                        onChange={(e) => setCreatePortalAccount(e.target.checked)}
                        className="rounded border-zinc-300 text-primary focus:ring-primary/30"
                      />
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Create Portal Login
                      </span>
                    </label>
                  )}
                </div>

                {!createPortalAccount ? (
                  <div className="p-4 bg-zinc-50 dark:bg-zinc-900/40 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs text-zinc-500 dark:text-zinc-400">
                    Registration will complete without creating a system user login. A portal login can be created or linked later from the employee profile.
                  </div>
                ) : (
                  <>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
                      Creates a System Users login with role <strong className="text-zinc-800 dark:text-zinc-200">{isAcademicStaff ? "Teacher" : "Employee"}</strong> ({isAcademicStaff ? "lesson plans, student marks, attendance, leave" : "attendance, payroll, leave"}).
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5 sm:col-span-2">
                        <FieldLabel required>Username</FieldLabel>
                        <div className="relative">
                          <input
                            type="text"
                            required
                            autoComplete="off"
                            placeholder="e.g. muhammad.ali.khan"
                            className={`${inputCls} pr-9`}
                            value={portalUsername}
                            onChange={(e) => {
                              setUsernameTouched(true);
                              setPortalUsername(e.target.value.toLowerCase());
                            }}
                          />
                          <span className="absolute right-3 top-1/2 -translate-y-1/2">
                            {usernameStatus === "checking" && <Loader2 className="h-4 w-4 text-zinc-400 animate-spin" />}
                            {usernameStatus === "available" && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
                            {usernameStatus === "taken" && <AlertCircle className="h-4 w-4 text-rose-500" />}
                          </span>
                        </div>
                        <p className={`text-[11px] ${usernameStatus === "taken" ? "text-rose-500 font-semibold"
                            : usernameStatus === "available" ? "text-emerald-600"
                              : "text-zinc-400"
                          }`}>
                          {usernameStatus === "checking" && "Checking availability…"}
                          {usernameStatus === "taken" && "Already taken — try a different username."}
                          {usernameStatus === "available" && "Available."}
                          {usernameStatus === "idle" && "Auto-generated as name1.name2.name3 from the full name above — edit only if it collides with an existing account."}
                        </p>
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <FieldLabel required>Auto-generated password</FieldLabel>
                        <div className="flex items-center gap-2">
                          <input
                            type={showPortalPassword ? "text" : "password"}
                            required
                            readOnly
                            autoComplete="new-password"
                            className={`${inputCls} font-mono tracking-wide bg-zinc-50 dark:bg-zinc-950`}
                            value={portalPassword}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPortalPassword((v) => !v)}
                            className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            title={showPortalPassword ? "Hide password" : "Reveal password"}
                          >
                            {showPortalPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyPortalPassword(portalPassword)}
                            className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            title="Copy password"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={regeneratePortalPassword}
                            className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            title="Generate a new password"
                          >
                            <RefreshCw className="h-4 w-4" />
                          </button>
                        </div>
                        <p className={`text-[11px] ${passwordCopied ? "text-emerald-600 font-semibold" : "text-zinc-400"}`}>
                          {passwordCopied ? "Copied to clipboard." : "You'll be prompted to copy this once more after registration completes."}
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel>Role</FieldLabel>
                        <input
                          type="text"
                          disabled
                          className={`${inputCls} opacity-70 cursor-not-allowed`}
                          value={isAcademicStaff ? "Teacher (Academic)" : "Employee"}
                          readOnly
                        />
                      </div>
                      <div className="space-y-1.5">
                        <FieldLabel>Campus</FieldLabel>
                        <input
                          type="text"
                          disabled
                          className={`${inputCls} opacity-70 cursor-not-allowed`}
                          value={
                            campuses.find((c) => String(c.id) === formData.campus_id)?.campus_name
                            || (formData.campus_id ? `Campus #${formData.campus_id}` : "Same as employee (optional)")
                          }
                          readOnly
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="bg-emerald-50/80 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-3xl p-5 flex items-start gap-3">
                <div className="p-2 bg-emerald-100 dark:bg-emerald-900/40 rounded-xl shrink-0">
                  <Key className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">5. Portal Account</p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                    Already linked. Manage credentials from the employee Portal Account tab.
                  </p>
                </div>
              </div>
            )}

            {/* ════════════════════════════════════════════════════════
                SECTION 6 — CLASS & SECTION ASSIGNMENTS (Academic Staff Only)
            ═══════════════════════════════════════════════════════════ */}
            {isAcademicStaff && (
              <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
                <SectionHeader icon={BookOpen} title="6. Class & Section Assignments" subtitle="Assign academic classes and sections to this employee" />
                <EmployeeClassAssignmentsEditor
                  campusId={formData.campus_id ? parseInt(formData.campus_id, 10) : null}
                  rows={classSectionRows}
                  onRowsChange={setClassSectionRows}
                  campuses={campuses}
                  allClasses={allClasses}
                  allSections={allSections}
                />
              </div>
            )}

            {!isEdit && (
              <div className="bg-white dark:bg-zinc-900/30 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
                <SectionHeader
                  icon={Briefcase}
                  title={`${isAcademicStaff ? "7" : "6"}. Previous Employment`}
                  subtitle="Optional — employers before joining TAFS"
                />
                <div className="space-y-4">
                  {previousEmployers.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl border border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/30 relative"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviousEmployers((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-3 right-3 p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                        aria-label="Remove employer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <label className="space-y-1">
                        <FieldLabel>Employer Name</FieldLabel>
                        <input
                          className={`${inputCls} uppercase`}
                          value={row.employer_name}
                          onChange={(e) =>
                            setPreviousEmployers((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, employer_name: e.target.value.toUpperCase() } : r,
                              ),
                            )
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <FieldLabel>Location</FieldLabel>
                        <input
                          className={`${inputCls} uppercase`}
                          value={row.location || ""}
                          onChange={(e) =>
                            setPreviousEmployers((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, location: e.target.value.toUpperCase() } : r,
                              ),
                            )
                          }
                        />
                      </label>
                      <label className="space-y-1">
                        <FieldLabel>Job Title</FieldLabel>
                        <input
                          className={`${inputCls} uppercase`}
                          value={row.job_title || ""}
                          onChange={(e) =>
                            setPreviousEmployers((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, job_title: e.target.value.toUpperCase() } : r,
                              ),
                            )
                          }
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <FieldLabel>From</FieldLabel>
                          <input
                            className={inputCls}
                            placeholder="2019"
                            value={row.employed_from || ""}
                            onChange={(e) =>
                              setPreviousEmployers((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, employed_from: e.target.value } : r,
                                ),
                              )
                            }
                          />
                        </label>
                        <label className="space-y-1">
                          <FieldLabel>To</FieldLabel>
                          <input
                            className={inputCls}
                            placeholder="2022"
                            value={row.employed_to || ""}
                            onChange={(e) =>
                              setPreviousEmployers((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, employed_to: e.target.value } : r,
                                ),
                              )
                            }
                          />
                        </label>
                      </div>
                      <label className="space-y-1 sm:col-span-2">
                        <FieldLabel>Reason for Leaving</FieldLabel>
                        <input
                          className={`${inputCls} uppercase`}
                          value={row.reason_for_leaving || ""}
                          onChange={(e) =>
                            setPreviousEmployers((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, reason_for_leaving: e.target.value.toUpperCase() }
                                  : r,
                              ),
                            )
                          }
                        />
                      </label>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setPreviousEmployers((prev) => [
                        ...prev,
                        {
                          employer_name: "",
                          location: "",
                          job_title: "",
                          employed_from: "",
                          employed_to: "",
                          reason_for_leaving: "",
                        },
                      ])
                    }
                    className="h-9 px-4 rounded-xl border border-dashed border-zinc-300 text-[12px] font-bold text-zinc-600 hover:bg-zinc-50"
                  >
                    + Add previous employer
                  </button>
                </div>
              </div>
            )}

            {/* ── Form Actions ── */}
            <div className="flex items-center justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={() => router.push("/hr/employees")}
                className="h-11 px-5 rounded-xl border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-11 px-8 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                {isEdit ? "Update Employee" : "Complete Registration"}
              </button>
            </div>
          </>
        )}
      </form>

      {saturdayStep && (
        <RegistrationSaturdaysStep
          employeeId={saturdayStep.employeeId}
          employeeName={formData.full_name}
          suggestions={saturdayStep.suggestions}
          onDone={() => {
            const then = saturdayStep.then;
            setSaturdayStep(null);
            then();
          }}
        />
      )}

      {createdAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-primary/10 rounded-xl">
                <Key className="h-5 w-5 text-primary" />
              </div>
              <h3 className="text-[15px] font-extrabold text-zinc-900 dark:text-zinc-100">Copy the portal password now</h3>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-4">
              This is the only time the password is shown in full. Copy it now and hand it to the employee securely — it can still be revealed later from the employee's Portal Account tab.
            </p>
            <div className="space-y-3">
              <div>
                <FieldLabel>Username</FieldLabel>
                <div className="flex items-center gap-2">
                  <input readOnly className={`${inputCls} font-mono bg-zinc-50 dark:bg-zinc-950`} value={createdAccount.username} />
                  <button type="button" onClick={() => copyPortalPassword(createdAccount.username)}
                    className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div>
                <FieldLabel>Password</FieldLabel>
                <div className="flex items-center gap-2">
                  <input readOnly className={`${inputCls} font-mono bg-zinc-50 dark:bg-zinc-950`} value={createdAccount.password} />
                  <button
                    type="button"
                    onClick={() => {
                      copyPortalPassword(createdAccount.password);
                      setCreatedAccountCopied(true);
                    }}
                    className="h-10 w-10 shrink-0 flex items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
                {createdAccountCopied && (
                  <p className="text-[11px] text-emerald-600 font-semibold mt-1">Copied to clipboard.</p>
                )}
              </div>
            </div>
            <label className="flex items-start gap-2 mt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={createdAccountAck}
                onChange={(e) => setCreatedAccountAck(e.target.checked)}
                className="mt-0.5 rounded border-zinc-300 text-primary focus:ring-primary/30"
              />
              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                I've copied this password and will hand it to the employee securely.
              </span>
            </label>
            <button
              type="button"
              disabled={!createdAccountAck}
              onClick={() => router.push(`/hr/employees?created=1`)}
              className="mt-5 w-full h-11 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary/90 transition-all shadow-md disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Done — continue to Employee Directory
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
