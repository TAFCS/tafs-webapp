import {
    LogOut, Award, Camera, ChartNoAxesCombined, GraduationCap, BookOpenCheck,
    Users, UserPlus, ArrowLeftRight, UserCircle, Banknote, BadgePercent,
    Settings, Landmark, UserCog, ShieldCheck, LandPlot, BookOpen,
    LayoutGrid, TrendingUp, UserCheck, Contact, Tags, CalendarDays,
    FilePlus2, HandCoins, Printer, FileText, History, Layers,
    MessageSquare, Database, Briefcase, Clock, CalendarCheck,
    CalendarClock, ClipboardList, Bell,
    Fingerprint, CreditCard, Wallet, Building2, Megaphone, ScrollText, ClipboardPlus,
    Shuffle, SlidersHorizontal, Network, Flag, FolderOpen, Bot, BookMarked, ListTree, FileCode2, UserX, Trophy, ListOrdered, NotebookPen, ClipboardPen,
} from "lucide-react";
import { SUPPORT_TICKETS_VIEW_PERMISSION, canViewSupportTickets } from "@/features/support-tickets/supportTicketAccess";
import type { LucideIcon } from "lucide-react";
import { EXAMS_TILE, SUBJECTS_TILE, examAccess, holdsAction } from "./exam-access";
import { studentReportTabs } from "./student-report-tabs";
import type { StaffUser } from "@/store/slices/authSlice";

export interface NavItem {
    id?: string;
    name: string;
    description: string;
    href: string;
    icon: LucideIcon;
    permission?: string;
    permissions?: string[];
    /**
     * Optional section heading on the module page. Items are grouped in the
     * order their group first appears in `items`, so keep same-group entries
     * contiguous. Modules that set no groups render as one flat "Pages" grid.
     */
    group?: string;
    /** Shown to SUPER_ADMIN only, whatever the user's tiles say. */
    superAdminOnly?: boolean;
}

/**
 * A folder tile: on a module page, every item in `group` collapses into this one
 * tile, which opens `href`, a page listing those items. Not a tile in the access
 * catalog: it shows when the user can see at least one item inside it.
 */
export interface NavFolder {
    group: string;
    module: string;
    name: string;
    description: string;
    href: string;
    icon: LucideIcon;
}

export const EC_FOLDER_GROUP = "Extracurricular Fees";

export const NAV_FOLDERS: NavFolder[] = [
    {
        group: EC_FOLDER_GROUP,
        module: "finance",
        name: "EC Fees",
        description: "Extracurricular fee types, class fee schedule, student overrides, vouchers, deposits and reports",
        href: "/extracurricular",
        icon: Trophy,
    },
];

/**
 * A module's items as its page and menus show them: each folder group replaced,
 * where its first item stood, by one tile for the folder. Pass items already
 * filtered for the user, so a folder with nothing visible inside never shows.
 */
export function collapseFolders(moduleId: string, items: NavItem[]): NavItem[] {
    const out: NavItem[] = [];
    const placed = new Set<string>();
    for (const item of items) {
        const folder = NAV_FOLDERS.find((f) => f.module === moduleId && f.group === item.group);
        if (!folder) {
            out.push(item);
            continue;
        }
        if (placed.has(folder.group)) continue;
        placed.add(folder.group);
        out.push({ name: folder.name, description: folder.description, href: folder.href, icon: folder.icon, group: folder.group });
    }
    return out;
}

/** The items inside a folder, from modules already filtered for the user. */
export function folderItems(folder: NavFolder, modules: NavModule[]): NavItem[] {
    return modules.find((m) => m.id === folder.module)?.items.filter((i) => i.group === folder.group) ?? [];
}

/**
 * The name to show for a tile in a list that mixes groups (the grant pickers):
 * its label, plus its group when another tile in the module has the same label,
 * so the academic and EC "Vouchers" can be told apart.
 */
export function tileLabelInModule(tile: Pick<AccessCatalogTile, "id" | "label" | "group">, moduleTiles: Pick<AccessCatalogTile, "id" | "label">[]): string {
    const label = ecTileLabel(tile.label, tile.group);
    const clash = moduleTiles.some((t) => t.id !== tile.id && t.label === label);
    return clash && tile.group ? `${label} · ${tile.group}` : label;
}

export interface NavModule {
    id: string;
    name: string;
    description: string;
    icon: LucideIcon;
    color: string;
    bg: string;
    border: string;
    permissions: string[];
    items: NavItem[];
}

/** A sub-permission inside a tile, addressed globally as `tileId#actionId`. */
export interface AccessCatalogAction {
    id: string;
    /** `tileId#actionId` — what the session's effectiveActions contains. */
    key: string;
    label: string;
    description: string | null;
    /** Conferred automatically when the tile itself is granted. */
    default: boolean;
    /** Action ids in the same tile this one also confers, transitively. */
    implies: string[];
    sort_order: number;
}

export interface AccessCatalogTile {
    id: string;
    module: string;
    label: string;
    description: string;
    href: string;
    group: string | null;
    /** Omitted by backends older than the Staff App tiles; treat as "web". */
    surface?: "web" | "staff_app";
    sort_order: number;
    capabilities: string[];
    /** Empty for tiles that have not opted into sub-permissions. */
    actions?: AccessCatalogAction[];
    /** Only SUPER_ADMIN holds it; it can't be granted, so pickers leave it out. */
    super_admin_only?: boolean;
}

export interface AccessCatalog {
    modules: { id: string; tiles: AccessCatalogTile[] }[];
}

/** Icons cannot come from the API JSON — keyed by tile id from the backend manifest. */
export const TILE_ICONS: Record<string, LucideIcon> = {
    "student.quick_registration": ClipboardPlus,
    "student.registration": UserPlus,
    "student.enrollments": UserCheck,
    "student.directory": Users,
    "student.families": Contact,
    "student.parent_change_requests": ShieldCheck,
    "student.transfers": ArrowLeftRight,
    "student.academic_actions": TrendingUp,
    "student.section_allocation": SlidersHorizontal,
    "student.house_balancer": Shuffle,
    "student.exam_documents": ScrollText,
    "student.admission_tests": ClipboardPen,
    "finance.financial_reports": FileText,
    "finance.class_fee_schedule": CalendarDays,
    "finance.student_overrides": UserCog,
    "finance.single_voucher": Printer,
    "finance.bulk_voucher": FilePlus2,
    "finance.vouchers": CreditCard,
    "finance.pending_release": Clock,
    "finance.payment_history": History,
    "finance.receive_deposit": HandCoins,
    "finance.family_credit": Wallet,
    "finance.postdated_cheques": Clock,
    "extracurricular.fee_heads": Tags,
    "extracurricular.class_schedule": CalendarDays,
    "extracurricular.student_charges": UserCog,
    "extracurricular.single_voucher": Printer,
    "extracurricular.bulk_voucher": FilePlus2,
    "extracurricular.vouchers": CreditCard,
    "extracurricular.receive_deposit": HandCoins,
    "extracurricular.payment_history": History,
    "extracurricular.reports": FileText,
    "extracurricular.ubl_order": ListOrdered,
    "communication.notice_board": Bell,
    "communication.support_tickets": MessageSquare,
    "communication.notification_templates": Bell,
    "hr.employee_directory": Users,
    "hr.register_employee": UserPlus,
    "hr.departments": Layers,
    "hr.payroll": Wallet,
    "hr.payroll_rules": Landmark,
    "hr.security_deposits": HandCoins,
    "hr.employee_loans": Banknote,
    "hr.salary_increments": BadgePercent,
    "hr.employee_notices": Megaphone,
    "attendance.employee_attendance_cycle": LayoutGrid,
    "attendance.objections": ClipboardList,
    "attendance.leave_requests": CalendarClock,
    "attendance.early_leave": LogOut,
    "attendance.student_attendance": UserCheck,
    "attendance.student_attendance_cycle": LayoutGrid,
    "attendance.non_enrolled_check_ins": UserX,
    "attendance.alevel_roll_call": ClipboardList,
    "attendance.timetables": CalendarDays,
    "attendance.teaching_groups": BookOpen,
    "attendance.saturday_schedules": CalendarDays,
    "attendance.shift_overrides": CalendarClock,
    "attendance.academic_calendar": CalendarDays,
    "attendance.settings": Settings,
    "attendance.class_modes": Clock,
    "attendance.zk_device_logs": Fingerprint,
    "school-setup.campuses": LandPlot,
    "school-setup.classes": BookOpen,
    "school-setup.sections": LayoutGrid,
    "school-setup.houses": Flag,
    "school-setup.segments": Layers,
    "school-setup.subjects": ListTree,
    "school-setup.exams": NotebookPen,
    "school-setup.special_categories": Award,
    "school-setup.section_allocation": SlidersHorizontal,
    "school-setup.house_balancer": Shuffle,
    "school-setup.fee_types": Tags,
    "school-setup.discount_presets": HandCoins,
    "school-setup.banks": Landmark,
    "system.people_access": UserCog,
    "system.access_packs": ShieldCheck,
    "system.activity_logs": ScrollText,
    "system.backups": Database,
    "system.developer_settings": Settings,
    "system.reporting_hierarchy": Network,
    "system.ai_assistant": Bot,
    "system.mcp_docs": BookMarked,
    "system.api_docs": FileCode2,
    "system.user_guide": BookOpen,
};

const studentReports: NavItem = {
    id: "student.reports", name: "Student Reports", href: "/student-reports", icon: ChartNoAxesCombined,
    description: "Strength, admissions, withdrawals, special categories, attendance and documents",
};

const bulkPhotos: NavItem = {
    id: "student.bulk_photos", name: "Bulk Photos", href: "/identity/students/photos", icon: Camera,
    description: "Upload many student photos at once, named by C.C. #",
};

// Navigation shortcuts inherit their existing tile and action. They are never
// separately grantable, so moving a page cannot silently grant new rights.
const shortcutOwners: Record<string, { tile: string; action: string }> = {
    "academics.student_subjects": { tile: SUBJECTS_TILE, action: "view" },
    "academics.teacher_subjects": { tile: SUBJECTS_TILE, action: "view" },
    "academics.marks": { tile: EXAMS_TILE, action: "marks.check" },
    "academics.results": { tile: EXAMS_TILE, action: "results.view" },
    "student.bulk_photos": { tile: "student.directory", action: "photos.bulk" },
};

const academics: NavModule = {
    id: "academics", name: "Academics", icon: GraduationCap,
    description: "Subjects, teaching assignments, exams, marks and results.",
    color: "text-brand", bg: "bg-brand-tint", border: "border-line",
    permissions: ["academic.subjects.view", "academic.exams.view", "hr.timetable.view", "hr.timetable.manage"],
    items: [
        { id: EXAMS_TILE, group: "Assessment", name: "Exams", description: "Class exams, papers and timetables", href: "/exams", icon: NotebookPen, permission: "academic.exams.view" },
        { id: "academics.marks", group: "Assessment", name: "Marks", description: "Enter marks, check scores and manage exam teams", href: "/exams/marks", icon: ClipboardPen },
        { id: "academics.results", group: "Assessment", name: "Results", description: "Final marks by student and paper", href: "/exams/results", icon: BookOpenCheck },
        { id: SUBJECTS_TILE, group: "Subjects and teaching", name: "Subjects", description: "Catalogue and class subject trees", href: "/subjects", icon: ListTree, permission: "academic.subjects.view" },
        { id: "academics.student_subjects", group: "Subjects and teaching", name: "Student Subjects", description: "Electives and enrolment by student", href: "/subjects/students", icon: Users },
        { id: "academics.teacher_subjects", group: "Subjects and teaching", name: "Teacher Subjects", description: "Who teaches each subject and section", href: "/subjects/teachers", icon: UserCheck },
        { id: "attendance.teaching_groups", group: "Subjects and teaching", name: "Teaching Groups", description: "Subject groups and their students", href: "/hr/teaching-groups", icon: BookOpen, permissions: ["hr.timetable.view", "hr.timetable.manage"] },
    ],
};

export const NAV_MODULES: NavModule[] = [
    {
        id: "student",
        name: "Student & Profiling",
        description: "Registrations, enrollments, family records and academic actions.",
        icon: UserCircle,
        color: "text-blue-600 dark:text-blue-400",
        bg: "bg-blue-50 dark:bg-blue-950/40",
        border: "border-blue-100 dark:border-blue-900/50",
        permissions: [
            "students.registration.view", "students.enrollment.view",
            "students.directory.view", "students.families.view",
            "academic.transfers.view", "academic.bulk_promote.execute",
            "students.exam_documents.view", "students.admission_tests.view",
        ],
        items: [
            { id: "student.quick_registration", name: "Quick Registration", description: "Unconfirmed admission intake", href: "/identity/quick-registration", icon: ClipboardPlus, permission: "students.registration.view" },
            { id: "student.registration", name: "Registration", description: "New student intake", href: "/identity/register", icon: UserPlus, permission: "students.registration.view" },
            { id: "student.enrollments", name: "Enrollments", description: "Class and section assignment", href: "/enrollments", icon: UserCheck, permission: "students.enrollment.view" },
            { id: "student.directory", name: "Student Directory", description: "Search all students", href: "/identity/students", icon: Users, permission: "students.directory.view" },
            studentReports,
            bulkPhotos,
            { id: "student.documents", name: "Student Documents", description: "Every document on a student, with old versions kept", href: "/identity/documents", icon: FolderOpen, permission: "students.directory.view" },
            { id: "student.families", name: "Families", description: "Guardian and contact info", href: "/families", icon: Contact, permission: "students.families.view" },
            { id: "student.parent_change_requests", name: "Parent Change Requests", description: "Profile update approvals", href: "/parent-change-requests", icon: ShieldCheck, permission: "students.families.view" },
            { id: "student.transfers", name: "Transfers", description: "Inter-school movements", href: "/transfers", icon: ArrowLeftRight, permission: "academic.transfers.view" },
            { id: "student.academic_actions", name: "Academic Actions", description: "Bulk promotions and actions", href: "/bulk-promote", icon: TrendingUp, permission: "academic.bulk_promote.execute" },
            { id: "student.section_allocation", name: "Section Allocation Rules", description: "Capacity and gender limits per campus/class/section", href: "/campuses/allocation-rules", icon: SlidersHorizontal, permission: "academic.campuses.view" },
            { id: "student.admission_tests", name: "Admission Tests", description: "Book Saturday admission tests, record results and set each class's test", href: "/admission-tests", icon: ClipboardPen, permission: "students.admission_tests.view" },
            { id: "student.exam_documents", name: "Exam Documents", description: "Exam schedules, admit cards and statements of entry for students with dues cleared", href: "/exam-documents", icon: ScrollText, permission: "students.exam_documents.view" },
            { id: "student.house_balancer", name: "House Balancer", description: "Random evenly balanced house redistribution", href: "/house-balancer", icon: Shuffle, permission: "academic.campuses.view" },
        ],
    },
    academics,
    {
        id: "finance",
        name: "Finance",
        description: "Vouchers, payments, deposits, post-dated cheques and financial reports, academic and extracurricular.",
        icon: Banknote,
        color: "text-emerald-600 dark:text-emerald-400",
        bg: "bg-emerald-50 dark:bg-emerald-950/40",
        border: "border-emerald-100 dark:border-emerald-900/50",
        permissions: [
            "fee_admin.classwise_schedule.view", "fee_admin.studentwise_schedule.view",
            "finance.vouchers.view", "finance.vouchers.release", "finance.deposits.view", "system.analytics.view",
            "finance.family_credit.view",
            "extracurricular.fee_heads.view", "extracurricular.class_schedule.view", "extracurricular.student_charges.view",
            "extracurricular.single_voucher.view", "extracurricular.bulk_voucher.view", "extracurricular.vouchers.view",
            "extracurricular.receive_deposit.view", "extracurricular.payment_history.view", "extracurricular.reports.view",
            "extracurricular.ubl_order.view",
        ],
        items: [
            { id: "finance.financial_reports", group: "Academic Fees", name: "Financial Reports", description: "Fee heads (accrual), deposits (cash), a student x month fee matrix, and the defaulters list, with filters and exports", href: "/financial-reports", icon: FileText, permission: "system.analytics.view" },
            { id: "finance.class_fee_schedule", group: "Academic Fees", name: "Class Fee Schedule", description: "Per-class fee configuration", href: "/classwise-fees-schedule", icon: CalendarDays, permission: "fee_admin.classwise_schedule.view" },
            { id: "finance.student_overrides", group: "Academic Fees", name: "Student Overrides", description: "Individual fee adjustments", href: "/studentwise-fees", icon: UserCog, permission: "fee_admin.studentwise_schedule.view" },
            { id: "finance.single_voucher", group: "Academic Fees", name: "Single Voucher Issuance", description: "Print individual fee slips", href: "/fee-challan", icon: Printer, permission: "finance.vouchers.view" },
            { id: "finance.bulk_voucher", group: "Academic Fees", name: "Bulk Voucher Issuance", description: "Generate multiple vouchers", href: "/bulk-voucher", icon: FilePlus2, permission: "finance.vouchers.generate_bulk" },
            { id: "finance.voucher_runs", group: "Academic Fees", name: "Voucher Runs", description: "Monthly issuance: hold vouchers for students with unpaid dues and issue them when they pay", href: "/voucher-runs", icon: CalendarClock, permission: "finance.voucher_runs.view" },
            { id: "finance.vouchers", group: "Academic Fees", name: "Vouchers", description: "All issued vouchers", href: "/vouchers", icon: CreditCard, permission: "finance.vouchers.view" },
            { id: "finance.pending_release", group: "Academic Fees", name: "Pending Release", description: "Held vouchers awaiting parent visibility", href: "/pending-release", icon: Clock, permission: "finance.vouchers.release" },
            { id: "finance.payment_history", group: "Academic Fees", name: "Payment History", description: "Payment transaction log", href: "/payment-history", icon: History, permission: "finance.vouchers.view" },
            { id: "finance.receive_deposit", group: "Academic Fees", name: "Receive Deposit", description: "Record cash and cheque deposits", href: "/vouchers/deposit", icon: HandCoins, permission: "finance.deposits.record" },
            { id: "finance.family_credit", group: "Academic Fees", name: "Family Credit", description: "Credit families hold from overpayments: balances, history, add, deduct, refund and move", href: "/family-credit", icon: Wallet, permission: "finance.family_credit.view" },
            { id: "finance.postdated_cheques", group: "Academic Fees", name: "Post-dated Cheques", description: "Cheque tracking and alerts", href: "/postdated-cheques", icon: Clock, permission: "finance.postdated_cheques.view" },
            // TAFSD-689: Extracurricular Fees lives inside Finance, not as its own tab,
            // behind one folder tile (NAV_FOLDERS). Names mirror their academic twins.
            { id: "extracurricular.fee_heads", group: EC_FOLDER_GROUP, name: "EC Fee Types", description: "Extracurricular heads: name, monthly or one-time, and the months they fall in", href: "/extracurricular/fee-heads", icon: Tags, permission: "extracurricular.fee_heads.view" },
            { id: "extracurricular.class_schedule", group: EC_FOLDER_GROUP, name: "EC Class Fee Schedule", description: "Each extracurricular head's amount per class and academic year", href: "/extracurricular/class-schedule", icon: CalendarDays, permission: "extracurricular.class_schedule.view" },
            { id: "extracurricular.student_charges", group: EC_FOLDER_GROUP, name: "EC Student Overrides", description: "What each student is charged for extracurricular heads, one by one or in bulk", href: "/extracurricular/student-charges", icon: UserCog, permission: "extracurricular.student_charges.view" },
            { id: "extracurricular.single_voucher", group: EC_FOLDER_GROUP, name: "EC Single Voucher Issuance", description: "Issue one extracurricular voucher from a student's unissued charges", href: "/extracurricular/single-voucher", icon: Printer, permission: "extracurricular.single_voucher.view" },
            { id: "extracurricular.bulk_voucher", group: EC_FOLDER_GROUP, name: "EC Bulk Voucher Issuance", description: "Issue extracurricular vouchers to many students at once and print them as one PDF", href: "/extracurricular/bulk-voucher", icon: FilePlus2, permission: "extracurricular.bulk_voucher.view" },
            { id: "extracurricular.vouchers", group: EC_FOLDER_GROUP, name: "EC Vouchers", description: "Every extracurricular voucher: state, challans, reissue, waive, delete and export", href: "/extracurricular/vouchers", icon: CreditCard, permission: "extracurricular.vouchers.view" },
            { id: "extracurricular.receive_deposit", group: EC_FOLDER_GROUP, name: "EC Receive Deposit", description: "Record full or partial payments against extracurricular vouchers", href: "/extracurricular/receive-deposit", icon: HandCoins, permission: "extracurricular.receive_deposit.view" },
            { id: "extracurricular.payment_history", group: EC_FOLDER_GROUP, name: "EC Payment History", description: "A student's extracurricular vouchers and payments; reverse the latest payment", href: "/extracurricular/payment-history", icon: History, permission: "extracurricular.payment_history.view" },
            { id: "extracurricular.reports", group: EC_FOLDER_GROUP, name: "EC Financial Reports", description: "Extracurricular summary by head, outstanding and lapsed balances, and payments, with exports", href: "/extracurricular/reports", icon: FileText, permission: "extracurricular.reports.view" },
            // TAFSD-697: super admins only (superAdminOnly in the manifest too).
            { id: "extracurricular.ubl_order", group: EC_FOLDER_GROUP, name: "EC UBL Payment Order", description: "The order UBL collects a student's open extracurricular vouchers in, once school fees are clear", href: "/extracurricular/ubl-order", icon: ListOrdered, permission: "extracurricular.ubl_order.view", superAdminOnly: true },
        ],
    },
    {
        id: "communication",
        name: "Communications",
        description: "Announcements, notice boards and support tickets.",
        icon: MessageSquare,
        color: "text-violet-600 dark:text-violet-400",
        bg: "bg-violet-50 dark:bg-violet-950/40",
        border: "border-violet-100 dark:border-violet-900/50",
        permissions: ["communication.send_announcements", SUPPORT_TICKETS_VIEW_PERMISSION, "system.permissions.manage"],
        items: [
            { id: "communication.notice_board", name: "Notice Board", description: "Broadcast announcements", href: "/notice-board", icon: Bell, permission: "communication.send_announcements" },
            { id: "communication.support_tickets", name: "Support Tickets", description: "Issue tracking and resolution", href: "/support-tickets", icon: MessageSquare, permission: SUPPORT_TICKETS_VIEW_PERMISSION },
            { id: "communication.notification_templates", name: "Notification Templates", description: "Edit push notification text", href: "/admin/notification-templates", icon: Bell, permission: "system.permissions.manage" },
        ],
    },
    {
        id: "hr",
        name: "HR & Payroll",
        description: "Employee records, departments and salary processing.",
        icon: Briefcase,
        color: "text-amber-600 dark:text-amber-400",
        bg: "bg-amber-50 dark:bg-amber-950/40",
        border: "border-amber-100 dark:border-amber-900/50",
        permissions: ["hr.employees.view", "hr.payroll.view", "communication.send_employee_announcements"],
        items: [
            { id: "hr.employee_directory", name: "Employee Directory", description: "Staff profiles and records", href: "/hr/employees", icon: Users, permission: "hr.employees.view" },
            { id: "hr.register_employee", name: "Register a Employee", description: "Create new employee profile", href: "/hr/employees/new", icon: UserPlus, permission: "hr.employees.view" },
            { id: "hr.departments", name: "Departments", description: "Departments and staff categories", href: "/hr/departments", icon: Layers, permission: "hr.employees.view" },
            { id: "hr.payroll", name: "Payroll", description: "Salary processing", href: "/hr/payroll", icon: Wallet, permission: "hr.payroll.view" },
            { id: "hr.payroll_rules", name: "Payroll Rules", description: "EOBI, SESSI & income tax rates", href: "/hr/payroll/rules", icon: Landmark, permission: "hr.payroll.view" },
            { id: "hr.security_deposits", name: "Security Deposits", description: "Caution money plans across employees", href: "/hr/security-deposits", icon: HandCoins, permission: "hr.employees.view" },
            { id: "hr.employee_loans", name: "Employee Loans", description: "Salary advance loans across employees", href: "/hr/employee-loans", icon: Banknote, permission: "hr.employees.view" },
            { id: "hr.salary_increments", name: "Salary Increments", description: "Review, preview and apply staff salary increases", href: "/hr/salary-increments", icon: BadgePercent, permission: "hr.employees.view" },
            { id: "hr.employee_notices", name: "Employee Notices", description: "Broadcast announcements to staff by role", href: "/hr/notices", icon: Megaphone, permission: "communication.send_employee_announcements" },
        ],
    },
    {
        id: "attendance",
        name: "Attendance",
        description: "Staff and student attendance, leave, schedules, roll calls and device logs.",
        icon: CalendarCheck,
        color: "text-rose-600 dark:text-rose-400",
        bg: "bg-rose-50 dark:bg-rose-950/40",
        border: "border-rose-100 dark:border-rose-900/50",
        permissions: [
            "attendance.staff.mark", "hr.policies.manage", "hr.objections.review", "hr.leave.approve",
            "attendance.student.rollcall.mark", "attendance.student.rollcall.view",
            "hr.timetable.view", "hr.timetable.manage", "system.permissions.manage",
            "hr.payroll.view", "attendance.non_enrolled_check_ins.view",
        ],
        items: [
            { id: "attendance.employee_attendance_cycle", group: "Employees", name: "Employee Attendance by Cycle", description: "Employee lines and punch matrix over a date range", href: "/hr/attendance-dashboard/cycle", icon: LayoutGrid, permission: "hr.payroll.view" },
            { id: "attendance.objections", group: "Employees", name: "Attendance Objections", description: "Review employee attendance disputes", href: "/hr/objections", icon: ClipboardList, permission: "hr.objections.review" },
            { id: "attendance.leave_requests", group: "Employees", name: "Leave Requests", description: "Review employee leave applications", href: "/hr/leaves", icon: CalendarClock, permission: "hr.leave.approve" },
            { id: "attendance.early_leave", group: "Students", name: "Early Leave", description: "Confirm student pickups and review early departures", href: "/hr/early-leave", icon: LogOut, permissions: ["attendance.early_leave.view"] },
            { id: "attendance.student_attendance", group: "Students", name: "Student Attendance", description: "Per-class attendance records", href: "/hr/student-attendance-dashboard", icon: UserCheck, permissions: ["attendance.student.rollcall.mark", "attendance.student.rollcall.view"] },
            { id: "attendance.student_attendance_cycle", group: "Students", name: "Student Attendance by Cycle", description: "Student lines and punch matrix over a date range", href: "/hr/student-attendance-dashboard/cycle", icon: LayoutGrid, permissions: ["attendance.student.rollcall.mark", "attendance.student.rollcall.view"] },
            { id: "attendance.non_enrolled_check_ins", group: "Students", name: "Not Enrolled Check-ins", description: "Students who left, were expelled or graduated but still scan in on a biometric device", href: "/attendance/non-enrolled-check-ins", icon: UserX, permission: "attendance.non_enrolled_check_ins.view" },
            { id: "attendance.alevel_roll_call", group: "Students", name: "A-Level Roll Call", description: "A-level section marking", href: "/hr/roll-call", icon: ClipboardList, permissions: ["attendance.student.rollcall.mark", "attendance.student.rollcall.view"] },
            { id: "attendance.timetables", group: "Scheduling", name: "Timetables", description: "Weekly schedules and O/A-Level makeup reschedules", href: "/hr/timetables", icon: CalendarDays, permissions: ["hr.timetable.view", "hr.timetable.manage"] },
            { id: "attendance.saturday_schedules", group: "Scheduling", name: "Saturday Schedules", description: "Mandatory teacher Saturdays", href: "/hr/saturday-schedules", icon: CalendarDays, permission: "hr.policies.manage" },
            { id: "attendance.shift_overrides", group: "Scheduling", name: "Shift Overrides", description: "Override check-in/out time for a campus or segment on specific days", href: "/hr/shift-overrides", icon: CalendarClock, permission: "hr.policies.manage" },
            { id: "attendance.academic_calendar", group: "Scheduling", name: "Academic Calendar", description: "School year and events", href: "/hr/calendar", icon: CalendarDays, permission: "hr.policies.manage" },
            { id: "attendance.settings", group: "Configuration", name: "Attendance Settings", description: "Rules and thresholds", href: "/hr/attendance-settings", icon: Settings, permission: "hr.policies.manage" },
            { id: "attendance.class_modes", group: "Configuration", name: "Class Modes", description: "Online / offline configuration", href: "/hr/class-modes", icon: Clock, permission: "hr.policies.manage" },
            { id: "attendance.zk_device_logs", group: "Configuration", name: "ZK Device Logs", description: "Biometric device data", href: "/attendance/zk-device-logs", icon: Fingerprint, permission: "system.permissions.manage" },
        ],
    },
    {
        id: "school-setup",
        name: "School Setup",
        description: "Define the institution — campuses, classes, sections, fee types and banks.",
        icon: Building2,
        color: "text-indigo-600 dark:text-indigo-400",
        bg: "bg-indigo-50 dark:bg-indigo-950/40",
        border: "border-indigo-100 dark:border-indigo-900/50",
        permissions: [
            "academic.campuses.view", "academic.classes.view", "academic.sections.view",
            "fee_admin.fee_types.view", "finance.banks.view",
        ],
        items: [
            { id: "school-setup.campuses", name: "Campuses", description: "Branch locations and details", href: "/campuses", icon: LandPlot, permission: "academic.campuses.view" },
            { id: "school-setup.classes", name: "Classes", description: "Grade and year configuration", href: "/classes", icon: BookOpen, permission: "academic.classes.view" },
            { id: "school-setup.sections", name: "Sections", description: "Class subdivisions", href: "/sections", icon: LayoutGrid, permission: "academic.sections.view" },
            { id: "school-setup.houses", name: "Houses", description: "House names and color assignments", href: "/houses", icon: Flag, permission: "academic.campuses.view" },
            { id: "school-setup.segments", name: "Segments", description: "Wings that group classes and staff", href: "/segments", icon: Layers, permission: "academic.classes.view" },
            { id: "school-setup.special_categories", name: "Special Categories", description: "Fee Endowment, Complementary and other student categories", href: "/special-categories", icon: Award, permission: "academic.classes.view" },
            { id: "school-setup.section_allocation", name: "Section Allocation Rules", description: "Capacity and gender limits per campus/class/section", href: "/campuses/allocation-rules", icon: SlidersHorizontal, permission: "academic.campuses.view" },
            { id: "school-setup.house_balancer", name: "House Balancer", description: "Random evenly balanced house redistribution", href: "/house-balancer", icon: Shuffle, permission: "academic.campuses.view" },
            { id: "school-setup.fee_types", name: "Fee Types", description: "Fee head definitions", href: "/fee-types", icon: Tags, permission: "fee_admin.fee_types.view" },
            { id: "school-setup.discount_presets", name: "Discount Presets", description: "Standard discount templates", href: "/discount-presets", icon: HandCoins, permission: "fee_admin.fee_types.view" },
            { id: "school-setup.banks", name: "Banks", description: "Banking relationships", href: "/banks", icon: Landmark, permission: "finance.banks.view" },
        ],
    },
    {
        id: "system",
        name: "System",
        description: "User accounts, permission roles, backups and developer tools.",
        icon: Settings,
        color: "text-zinc-600 dark:text-zinc-400",
        bg: "bg-zinc-50 dark:bg-zinc-900/60",
        border: "border-zinc-100 dark:border-zinc-800/60",
        permissions: ["system.users.view", "system.permissions.manage", "system.backups.view", "system.ai_assistant.use", "system.mcp_docs.view", "system.api_docs.view", "system.guide.view"],
        items: [
            { id: "system.people_access", name: "People & Access", description: "Create people, job assignment and tile access", href: "/system/users", icon: UserCog, permission: "system.users.view" },
            { id: "system.access_packs", name: "Access Packs", description: "Reusable tile bundles layered on top of roles", href: "/system/permissions", icon: ShieldCheck, permission: "system.permissions.manage" },
            { id: "system.activity_logs", name: "Activity Logs", description: "Full audit log across all modules", href: "/system/logs", icon: ScrollText, permission: "system.users.view" },
            { id: "system.backups", name: "Database Backups", description: "Data backup management", href: "/admin/backups", icon: Database, permission: "system.backups.view" },
            { id: "system.reporting_hierarchy", name: "Reporting Hierarchy", description: "Set who reports to whom", href: "/system/reporting-hierarchy", icon: Network, permission: "system.permissions.manage", superAdminOnly: true },
            { id: "system.ai_assistant", name: "AI Assistant (MCP)", description: "Connect an AI assistant with your own access, through personal tokens", href: "/system/ai-assistant", icon: Bot, permission: "system.ai_assistant.use" },
            { id: "system.mcp_docs", name: "MCP Docs", description: "How to connect Claude or ChatGPT to TAFSync and what each assistant tool reads", href: "/system/mcp-docs", icon: BookMarked, permission: "system.mcp_docs.view" },
            { id: "system.api_docs", name: "API Docs", description: "How the attendance machines and UBL connect to TAFSync", href: "/system/api-docs", icon: FileCode2, permission: "system.api_docs.view" },
            { id: "system.user_guide", name: "Guide", description: "The TAFSync user manual: browse it and download any section as an A4 PDF", href: "/system/guide", icon: BookOpen, permission: "system.guide.view" },
            { id: "system.developer_settings", name: "Developer Settings", description: "Technical configuration", href: "/admin/developer", icon: Settings, permission: "system.permissions.manage" },
        ],
    },
];

/**
 * TAFSD-689: an EC tile reads "EC Fee Types", "EC Vouchers", ... wherever it is
 * shown. The backend's labels carry the prefix; this keeps it even when the
 * catalog comes from a backend that predates it, and never doubles it.
 */
export function ecTileLabel(label: string, group: string | null | undefined): string {
    return group === EC_FOLDER_GROUP && !/^EC\s/.test(label) ? `EC ${label}` : label;
}

export function catalogTileToNavItem(tile: AccessCatalogTile): NavItem {
    return {
        id: tile.id,
        name: ecTileLabel(tile.label, tile.group),
        description: tile.description,
        href: tile.href,
        icon: TILE_ICONS[tile.id] ?? LayoutGrid,
        group: tile.group ?? undefined,
        permission: tile.capabilities[0],
        permissions: tile.capabilities.length > 1 ? tile.capabilities : undefined,
        superAdminOnly: tile.super_admin_only || undefined,
    };
}

function withAcademics(catalog: AccessCatalog) {
    // Keep the original grant IDs and support both the old catalog and new grouping.
    const moved = new Set([SUBJECTS_TILE, EXAMS_TILE, "attendance.teaching_groups"]);
    const academicTiles = catalog.modules.flatMap(m => m.tiles)
        .filter(t => moved.has(t.id))
        .map(t => ({
            ...t, module: academics.id, group: null,
            actions: t.id === EXAMS_TILE ? t.actions?.filter(a => a.id !== "marks.assign") : t.actions,
        }));
    const modules = catalog.modules.map(m => ({ ...m, tiles: m.tiles.filter(t => !moved.has(t.id)) }));
    const existing = modules.find(m => m.id === academics.id);
    if (existing) existing.tiles.push(...academicTiles);
    else if (academicTiles.length) modules.push({ id: academics.id, tiles: academicTiles });
    return modules;
}

/**
 * The catalog as the grant pickers (People & Access, Access Packs) should show
 * it: without super-admin-only tiles, which the backend refuses to grant.
 */
export function grantableCatalogModules(catalog: AccessCatalog | null | undefined): AccessCatalog["modules"] {
    return (catalog ? withAcademics(catalog) : []).map((m) => ({ ...m, tiles: m.tiles.filter((t) => !t.super_admin_only) }));
}

/** Overlay live catalog tiles onto module metadata. Falls back to checked-in items. */
export function mergeNavModules(catalog: AccessCatalog | null | undefined): NavModule[] {
    if (!catalog?.modules?.length) return NAV_MODULES;
    const tilesByModule = new Map(withAcademics(catalog).map((m) => [m.id, m.tiles]));
    return NAV_MODULES.map((mod) => {
        const tiles = tilesByModule.get(mod.id);
        if (mod.id === academics.id) {
            const present = new Set(tiles?.map(t => t.id));
            return { ...mod, items: mod.items.filter(item => present.has(shortcutOwners[item.id!]?.tile ?? item.id!)) };
        }
        const items = (tiles ?? []).map(catalogTileToNavItem);
        // The catalog contains grants. Like a folder, the reports tile groups
        // those grants for navigation only, never for the grant pickers. Bulk
        // Photos is one action of the directory's grant, so it is added here too.
        if (mod.id === "student" && !items.some((i) => i.id === studentReports.id)) {
            items.splice(items.findIndex((i) => i.id === "student.directory") + 1, 0, studentReports, bulkPhotos);
        }
        return { ...mod, items };
    });
}

export function isTileVisible(
    user: Pick<StaffUser, "role" | "permissions" | "effectiveTileIds" | "effectiveActions" | "examAssignments" | "scope"> | null | undefined,
    item: NavItem,
    tileIdSet?: Set<string>,
): boolean {
    if (!user) return false;
    if (item.id === "academics.marks") return examAccess(user, false).canOpen("/exams/marks");
    const owner = item.id && shortcutOwners[item.id];
    if (owner) return holdsAction(user, owner.tile, "view") && holdsAction(user, owner.tile, owner.action);
    if (item.id === EXAMS_TILE) return holdsAction(user, EXAMS_TILE, "view");
    if (item.id === studentReports.id) return studentReportTabs(user).length > 0;
    // Developer Settings stays super-admin-only. ZK Device Logs used to be here too,
    // which hid it from anyone a super admin delegated the tile to; it now follows
    // the tile like every other (a super admin still always sees it).
    if (item.href === "/admin/developer" || item.superAdminOnly) {
        return user.role === "SUPER_ADMIN";
    }
    // SUPER_ADMIN bypasses both layers, everywhere (see the scope/tile-permission
    // handoff) — checked before effectiveTileIds so a stale or incomplete tile
    // list (e.g. a token issued before a tile went live) can never hide a tile
    // from a super admin. Every other layer in this system checks role first;
    // this one didn't, which is what caused a real SUPER_ADMIN account to lose
    // Student Directory after it shipped.
    if (user.role === "SUPER_ADMIN") return true;
    if (user.effectiveTileIds) {
        if (!item.id) return false;
        return (tileIdSet ?? new Set(user.effectiveTileIds)).has(item.id);
    }
    if (item.href === "/hr/saturday-schedules" || item.href === "/hr/shift-overrides") {
        return user.role === "CAMPUS_ADMIN";
    }
    if (item.permission === SUPPORT_TICKETS_VIEW_PERMISSION || item.permissions?.includes(SUPPORT_TICKETS_VIEW_PERMISSION)) {
        return canViewSupportTickets(user);
    }
    if (item.permissions) return item.permissions.some((p) => user.permissions?.includes(p));
    if (item.permission) return user.permissions?.includes(item.permission) ?? false;
    return false;
}

export function visibleModulesForUser(
    user: Pick<StaffUser, "role" | "permissions" | "effectiveTileIds" | "effectiveActions" | "examAssignments" | "scope"> | null | undefined,
    modules: NavModule[] = NAV_MODULES,
): NavModule[] {
    if (!user) return [];
    const tileIdSet = user.effectiveTileIds ? new Set(user.effectiveTileIds) : undefined;
    return modules
        .map((mod) => ({ ...mod, items: mod.items.filter((item) => isTileVisible(user, item, tileIdSet)) }))
        .filter((mod) => mod.items.length > 0);
}

/**
 * Tile ids that own `pathname`: the tiles whose href is the longest
 * segment-aligned prefix of it, so `/hr/employees/42` belongs to the Employee
 * Directory and `/hr/employees/new` to Register Employee. More than one id
 * when tiles share an href (Section Allocation, House Balancer). Empty for
 * pages no tile owns (/home, /dashboard, /profile).
 */
export function tileIdsForPath(pathname: string, modules: NavModule[]): string[] {
    let best = -1;
    let ids: string[] = [];
    for (const mod of modules) {
        for (const item of mod.items) {
            if (!item.id) continue;
            const owns = pathname === item.href || pathname.startsWith(`${item.href}/`);
            if (!owns || item.href.length < best) continue;
            if (item.href.length > best) {
                best = item.href.length;
                ids = [];
            }
            ids.push(item.id);
        }
    }
    return ids;
}

/**
 * Route guard for the dashboard (TAFSD-287). Crossing a tile out hides it from
 * the menu; this stops the page opening when its URL is typed directly.
 */
export function canOpenPath(
    user: Pick<StaffUser, "role" | "permissions" | "effectiveTileIds" | "effectiveActions" | "examAssignments" | "scope"> | null | undefined,
    pathname: string,
    modules: NavModule[],
): boolean {
    if (!user) return false;
    if (user.role === "SUPER_ADMIN") return true;
    if (pathname.replace(/\/+$/, "") === "/exams/assignments") return examAccess(user, false).canManageAssignments;
    const owners = tileIdsForPath(pathname, modules);
    if (owners.length === 0) return true;
    const tileIdSet = user.effectiveTileIds ? new Set(user.effectiveTileIds) : undefined;
    return modules.some((mod) =>
        mod.items.some((item) => item.id && owners.includes(item.id) && isTileVisible(user, item, tileIdSet)),
    );
}

export function hrefToName(modules: NavModule[]): Record<string, string> {
    const map: Record<string, string> = {};
    modules.forEach((m) => m.items.forEach((item) => { map[item.href] ??= item.name; }));
    NAV_FOLDERS.forEach((f) => { map[f.href] = f.name; });
    return map;
}

export function hrefToModuleId(modules: NavModule[]): Record<string, string> {
    const map: Record<string, string> = {};
    modules.forEach((m) => m.items.forEach((item) => { map[item.href] = m.id; }));
    NAV_FOLDERS.forEach((f) => { map[f.href] = f.module; });
    return map;
}
