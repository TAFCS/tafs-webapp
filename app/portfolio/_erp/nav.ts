// The ERP's navigation, mirrored from src/lib/nav-config.ts: the same
// modules, tiles, names and descriptions. A few tiles are live in this mini
// ERP; the rest are shown so the size of the real system is visible, and say
// they are not part of the demo.
import {
    ArrowLeftRight,
    Award,
    Banknote,
    BookOpen,
    Bot,
    Briefcase,
    Building2,
    CalendarCheck,
    CalendarClock,
    CalendarDays,
    ClipboardList,
    ClipboardPlus,
    Clock,
    Contact,
    CreditCard,
    Database,
    FilePlus2,
    FileText,
    Fingerprint,
    Flag,
    FolderOpen,
    HandCoins,
    History,
    Landmark,
    Layers,
    LayoutGrid,
    ListTree,
    MessageSquare,
    Bell,
    Megaphone,
    Network,
    NotebookPen,
    Printer,
    ScrollText,
    Settings,
    ShieldCheck,
    Shuffle,
    SlidersHorizontal,
    Tags,
    Trophy,
    TrendingUp,
    UserCheck,
    UserCircle,
    UserCog,
    UserPlus,
    Users,
    UserX,
    Wallet,
    type LucideIcon,
} from "lucide-react";

export const ERP_BASE = "/portfolio/erp";

/** The pages that run in this mini ERP, by their real path. */
export const LIVE_PATHS = new Set([
    "/studentwise-fees",
    "/fee-challan",
    "/vouchers",
    "/identity/students",
    "/system/users",
    "/system/logs",
]);

export const erpLink = (path: string) => `${ERP_BASE}${path}`;

export type NavItem = { name: string; description: string; href: string; icon: LucideIcon; group?: string };

export type NavModule = {
    id: string;
    name: string;
    rail: string;
    description: string;
    icon: LucideIcon;
    items: NavItem[];
};

export const MODULES: NavModule[] = [
    {
        id: "student",
        name: "Student & Profiling",
        rail: "Students",
        description: "Admissions, enrollment, families and the student record.",
        icon: UserCircle,
        items: [
            { name: "Quick Registration", description: "Unconfirmed admission intake", href: "/identity/quick-registration", icon: ClipboardPlus },
            { name: "Registration", description: "New student intake", href: "/identity/register", icon: UserPlus },
            { name: "Enrollments", description: "Class and section assignment", href: "/enrollments", icon: UserCheck },
            { name: "Student Directory", description: "Search all students", href: "/identity/students", icon: Users },
            { name: "Student Documents", description: "Every document on a student, with old versions kept", href: "/identity/documents", icon: FolderOpen },
            { name: "Families", description: "Guardian and contact info", href: "/families", icon: Contact },
            { name: "Transfers", description: "Inter-school movements", href: "/transfers", icon: ArrowLeftRight },
            { name: "Academic Actions", description: "Bulk promotions and actions", href: "/bulk-promote", icon: TrendingUp },
            { name: "House Balancer", description: "Random evenly balanced house redistribution", href: "/house-balancer", icon: Shuffle },
        ],
    },
    {
        id: "finance",
        name: "Finance",
        rail: "Finance",
        description: "Fee schedules, vouchers, deposits and reports.",
        icon: Banknote,
        items: [
            { group: "Academic Fees", name: "Financial Reports", description: "Fee heads (accrual), deposits (cash), a student x month fee matrix, and the defaulters list", href: "/financial-reports", icon: FileText },
            { group: "Academic Fees", name: "Class Fee Schedule", description: "Per-class fee configuration", href: "/classwise-fees-schedule", icon: CalendarDays },
            { group: "Academic Fees", name: "Student Overrides", description: "Individual fee adjustments", href: "/studentwise-fees", icon: UserCog },
            { group: "Academic Fees", name: "Single Voucher Issuance", description: "Print individual fee slips", href: "/fee-challan", icon: Printer },
            { group: "Academic Fees", name: "Bulk Voucher Issuance", description: "Generate multiple vouchers", href: "/bulk-voucher", icon: FilePlus2 },
            { group: "Academic Fees", name: "Voucher Runs", description: "Monthly issuance: hold vouchers for students with unpaid dues and issue them when they pay", href: "/voucher-runs", icon: CalendarClock },
            { group: "Academic Fees", name: "Vouchers", description: "All issued vouchers", href: "/vouchers", icon: CreditCard },
            { group: "Academic Fees", name: "Pending Release", description: "Held vouchers awaiting parent visibility", href: "/pending-release", icon: Clock },
            { group: "Academic Fees", name: "Payment History", description: "Payment transaction log", href: "/payment-history", icon: History },
            { group: "Academic Fees", name: "Receive Deposit", description: "Record cash and cheque deposits", href: "/vouchers/deposit", icon: HandCoins },
            { group: "Academic Fees", name: "Family Credit", description: "Credit families hold from overpayments: balances, history, add, deduct, refund and move", href: "/family-credit", icon: Wallet },
            { group: "Academic Fees", name: "Post-dated Cheques", description: "Cheque tracking and alerts", href: "/postdated-cheques", icon: Clock },
            { group: "Extracurricular Fees", name: "EC Fees", description: "Extracurricular heads, schedules, vouchers, deposits and reports", href: "/extracurricular", icon: Trophy },
        ],
    },
    {
        id: "communication",
        name: "Communications",
        rail: "Comms",
        description: "Announcements, support tickets and notification text.",
        icon: MessageSquare,
        items: [
            { name: "Notice Board", description: "Broadcast announcements", href: "/notice-board", icon: Bell },
            { name: "Support Tickets", description: "Issue tracking and resolution", href: "/support-tickets", icon: MessageSquare },
            { name: "Notification Templates", description: "Edit push notification text", href: "/admin/notification-templates", icon: Bell },
        ],
    },
    {
        id: "hr",
        name: "HR & Payroll",
        rail: "Staff",
        description: "Employees, departments, payroll and loans.",
        icon: Briefcase,
        items: [
            { name: "Employee Directory", description: "Staff profiles and records", href: "/hr/employees", icon: Users },
            { name: "Departments", description: "Departments and staff categories", href: "/hr/departments", icon: Layers },
            { name: "Payroll", description: "Salary processing", href: "/hr/payroll", icon: Wallet },
            { name: "Payroll Rules", description: "EOBI, SESSI & income tax rates", href: "/hr/payroll/rules", icon: Landmark },
            { name: "Security Deposits", description: "Caution money plans across employees", href: "/hr/security-deposits", icon: HandCoins },
            { name: "Employee Loans", description: "Salary advance loans across employees", href: "/hr/employee-loans", icon: Banknote },
            { name: "Employee Notices", description: "Broadcast announcements to staff by role", href: "/hr/notices", icon: Megaphone },
        ],
    },
    {
        id: "attendance",
        name: "Attendance",
        rail: "Attendance",
        description: "Staff and student attendance, timetables and devices.",
        icon: CalendarCheck,
        items: [
            { group: "Employees", name: "Employee Attendance by Cycle", description: "Employee lines and punch matrix over a date range", href: "/hr/attendance-dashboard/cycle", icon: LayoutGrid },
            { group: "Employees", name: "Attendance Objections", description: "Review employee attendance disputes", href: "/hr/objections", icon: ClipboardList },
            { group: "Employees", name: "Leave Requests", description: "Review employee leave applications", href: "/hr/leaves", icon: CalendarClock },
            { group: "Students", name: "Student Attendance", description: "Per-class attendance records", href: "/hr/student-attendance-dashboard", icon: UserCheck },
            { group: "Students", name: "Not Enrolled Check-ins", description: "Students who left but still scan in on a biometric device", href: "/attendance/non-enrolled-check-ins", icon: UserX },
            { group: "Scheduling", name: "Timetables", description: "Weekly schedules and O/A-Level makeup reschedules", href: "/hr/timetables", icon: CalendarDays },
            { group: "Scheduling", name: "Teaching Groups", description: "Subject classes and student subject enrollment", href: "/hr/teaching-groups", icon: BookOpen },
            { group: "Configuration", name: "ZK Device Logs", description: "Biometric device data", href: "/attendance/zk-device-logs", icon: Fingerprint },
        ],
    },
    {
        id: "school-setup",
        name: "School Setup",
        rail: "Setup",
        description: "Campuses, classes, subjects, exams and fee types.",
        icon: Building2,
        items: [
            { name: "Campuses", description: "Branch locations and details", href: "/campuses", icon: Building2 },
            { name: "Classes", description: "Grade and year configuration", href: "/classes", icon: BookOpen },
            { name: "Sections", description: "Class subdivisions", href: "/sections", icon: LayoutGrid },
            { name: "Houses", description: "House names and color assignments", href: "/houses", icon: Flag },
            { name: "Subjects", description: "Subject catalogue, class subject trees per year and student electives", href: "/subjects", icon: ListTree },
            { name: "Exams", description: "Exam runs per class on the subject trees", href: "/exams", icon: NotebookPen },
            { name: "Special Categories", description: "Fee Endowment, Complementary and other student categories", href: "/special-categories", icon: Award },
            { name: "Section Allocation Rules", description: "Capacity and gender limits per campus/class/section", href: "/campuses/allocation-rules", icon: SlidersHorizontal },
            { name: "Fee Types", description: "Fee head definitions", href: "/fee-types", icon: Tags },
            { name: "Banks", description: "Banking relationships", href: "/banks", icon: Landmark },
        ],
    },
    {
        id: "system",
        name: "System",
        rail: "System",
        description: "People, access, audit trail and reporting lines.",
        icon: Settings,
        items: [
            { name: "People & Access", description: "Create people, job assignment and tile access", href: "/system/users", icon: UserCog },
            { name: "Access Packs", description: "Reusable tile bundles layered on top of roles", href: "/system/permissions", icon: ShieldCheck },
            { name: "Activity Logs", description: "Full audit log across all modules", href: "/system/logs", icon: ScrollText },
            { name: "Database Backups", description: "Data backup management", href: "/admin/backups", icon: Database },
            { name: "Reporting Hierarchy", description: "Set who reports to whom", href: "/system/reporting-hierarchy", icon: Network },
            { name: "AI Assistant (MCP)", description: "Connect an AI assistant with your own access, through personal tokens", href: "/system/ai-assistant", icon: Bot },
        ],
    },
];

export const moduleById = (id: string | null | undefined) => MODULES.find((m) => m.id === id) ?? null;

/** The module a real path belongs to, for highlighting the rail. */
export function moduleForPath(path: string): NavModule | null {
    return MODULES.find((m) => m.items.some((i) => i.href === path)) ?? null;
}

/** The tile a real path opens, for the header and page titles. */
export function itemForPath(path: string): NavItem | null {
    for (const m of MODULES) {
        const it = m.items.find((i) => i.href === path);
        if (it) return it;
    }
    return null;
}
