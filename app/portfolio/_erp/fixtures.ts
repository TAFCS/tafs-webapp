// Every record in the mini ERP. None of it is real: names, codes, amounts and
// bank accounts are invented. The pages share these fixtures so they agree
// with each other: Hamza's November voucher is part-paid on the vouchers page,
// in his fee grid and in the challan arrears.

// ─── Calendar ────────────────────────────────────────────────────────────────

export const TODAY = "2026-12-18";
export const CURRENT_YEAR = "2026-2027";
export const ACADEMIC_YEARS = ["2024-2025", "2025-2026", "2026-2027", "2027-2028"];

export const MONTHS = [
    "August", "September", "October", "November", "December",
    "January", "February", "March", "April", "May", "June", "July",
] as const;
export type Month = (typeof MONTHS)[number];

const MONTH_NUM: Record<Month, number> = {
    August: 8, September: 9, October: 10, November: 11, December: 12,
    January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7,
};

/** Calendar year a session month falls in, e.g. January of 2026-2027 → 2027. */
export function yearOf(month: Month, session: string) {
    const start = Number(session.slice(0, 4));
    return MONTH_NUM[month] >= 8 ? start : start + 1;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
export const feeDateOf = (month: Month, session: string) => isoDate(yearOf(month, session), MONTH_NUM[month], 10);
export const monthOfDate = (iso: string): Month => MONTHS.find((m) => MONTH_NUM[m] === Number(iso.slice(5, 7)))!;

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 2026-12-18 → 18 Dec 2026. The one date format the app uses. */
export function fmtDate(iso: string | null | undefined) {
    if (!iso) return "—";
    const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
    return `${d} ${SHORT[m - 1]} ${y}`;
}
export const fmtMoney = (n: number) => Math.round(n).toLocaleString("en-US");

// ─── School setup ────────────────────────────────────────────────────────────

export type Campus = { id: number; name: string; code: string };
export const CAMPUSES: Campus[] = [
    { id: 1, name: "North Campus", code: "NC" },
    { id: 2, name: "South Campus", code: "SC" },
    { id: 3, name: "Head Office", code: "HO" },
];
export const campusById = (id: number | null | undefined) => CAMPUSES.find((c) => c.id === id) ?? null;

export type SchoolClass = { id: number; code: string; description: string; mtf: number; segment: string };
export const CLASSES: SchoolClass[] = [
    { id: 5, code: "C-4", description: "Class 4", mtf: 14500, segment: "Primary" },
    { id: 6, code: "C-5", description: "Class 5", mtf: 15500, segment: "Primary" },
    { id: 7, code: "C-6", description: "Class 6", mtf: 16800, segment: "Middle" },
    { id: 8, code: "C-7", description: "Class 7", mtf: 17500, segment: "Middle" },
    { id: 12, code: "O-1", description: "O Level I", mtf: 22000, segment: "O Level" },
    { id: 13, code: "O-2", description: "O Level II", mtf: 23500, segment: "O Level" },
    { id: 14, code: "O-3", description: "O Level III", mtf: 24500, segment: "O Level" },
];
export const classById = (id: number | null | undefined) => CLASSES.find((c) => c.id === id) ?? null;
export const SECTIONS = ["A", "B", "C"];
export const SEGMENTS = ["Primary", "Middle", "O Level"];

export type FeeType = { id: number; code: string; description: string; freq: "MONTHLY" | "ONE_TIME" };
export const FEE_TYPES: FeeType[] = [
    { id: 1, code: "MTF", description: "Monthly Tuition Fee", freq: "MONTHLY" },
    { id: 2, code: "ANN", description: "Annual Charges", freq: "ONE_TIME" },
    { id: 3, code: "EXM", description: "Exam Fee", freq: "ONE_TIME" },
    { id: 4, code: "LAB", description: "Computer Lab Fee", freq: "MONTHLY" },
    { id: 5, code: "TRN", description: "Transport Fee", freq: "MONTHLY" },
    { id: 6, code: "CAU", description: "Caution Fee", freq: "ONE_TIME" },
];
export const feeTypeById = (id: number) => FEE_TYPES.find((f) => f.id === id)!;

export type Bank = { id: number; bank_name: string; account_title: string; account_number: string };
export const BANKS: Bank[] = [
    { id: 1, bank_name: "Meezan Bank", account_title: "School Fee Collection", account_number: "0118-0104-4471-08" },
    { id: 2, bank_name: "UBL", account_title: "Fee Collection Account", account_number: "2163-0377-9902-51" },
];

// ─── Students ────────────────────────────────────────────────────────────────

export type StudentStatus = "ENROLLED" | "SOFT_ADMISSION" | "LEFT" | "GRADUATED";
export type Student = {
    cc: number;
    gr: string;
    name: string;
    guardian: string;
    phone: string;
    campus_id: number;
    class_id: number;
    section: string;
    status: StudentStatus;
    /** Special categories held on the student record, e.g. a sibling benefit. */
    categories: string[];
    /** Child number in the family, for the sibling discount notice. */
    child_no: number;
};

export const STUDENTS: Student[] = [
    { cc: 21734, gr: "10482", name: "Hamza Qureshi", guardian: "Tariq Qureshi", phone: "0321-4471082", campus_id: 1, class_id: 6, section: "A", status: "ENROLLED", categories: ["Sibling"], child_no: 2 },
    { cc: 21735, gr: "10483", name: "Zainab Qureshi", guardian: "Tariq Qureshi", phone: "0321-4471082", campus_id: 1, class_id: 8, section: "B", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21802, gr: "10519", name: "Ayesha Malik", guardian: "Imran Malik", phone: "0300-8812240", campus_id: 1, class_id: 12, section: "A", status: "ENROLLED", categories: ["Merit Scholarship"], child_no: 1 },
    { cc: 21811, gr: "10526", name: "Muhammad Ali Raza", guardian: "Kashif Raza", phone: "0333-5120967", campus_id: 2, class_id: 7, section: "A", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21840, gr: "10551", name: "Fatima Noor", guardian: "Noor Ahmed", phone: "0345-2208813", campus_id: 2, class_id: 5, section: "B", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21856, gr: "10560", name: "Usman Tariq", guardian: "Tariq Mehmood", phone: "0301-7734418", campus_id: 1, class_id: 13, section: "C", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21871, gr: "10577", name: "Maryam Siddiqui", guardian: "Adnan Siddiqui", phone: "0322-9045531", campus_id: 2, class_id: 14, section: "A", status: "ENROLLED", categories: ["Fee Endowment"], child_no: 1 },
    { cc: 21893, gr: "10590", name: "Ibrahim Khan", guardian: "Faisal Khan", phone: "0312-6650274", campus_id: 1, class_id: 7, section: "B", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21907, gr: "10602", name: "Hira Javed", guardian: "Javed Iqbal", phone: "0334-1187720", campus_id: 2, class_id: 6, section: "A", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21915, gr: "10611", name: "Ahmed Hassan", guardian: "Hassan Raza", phone: "0300-4409126", campus_id: 1, class_id: 8, section: "A", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21928, gr: "10625", name: "Sara Baig", guardian: "Mirza Baig", phone: "0321-7768390", campus_id: 1, class_id: 5, section: "A", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21940, gr: "10633", name: "Daniyal Akhtar", guardian: "Saleem Akhtar", phone: "0343-2950618", campus_id: 2, class_id: 12, section: "B", status: "LEFT", categories: [], child_no: 1 },
    { cc: 21952, gr: "10648", name: "Aleena Farooq", guardian: "Umar Farooq", phone: "0302-8137745", campus_id: 1, class_id: 13, section: "A", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21966, gr: "10659", name: "Hassan Shah", guardian: "Ali Shah", phone: "0315-4482093", campus_id: 2, class_id: 7, section: "C", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21979, gr: "10671", name: "Mahnoor Aslam", guardian: "Aslam Pervaiz", phone: "0331-6604157", campus_id: 1, class_id: 6, section: "B", status: "ENROLLED", categories: [], child_no: 1 },
    { cc: 21988, gr: "10680", name: "Rayyan Butt", guardian: "Naveed Butt", phone: "0300-1259934", campus_id: 2, class_id: 8, section: "B", status: "ENROLLED", categories: [], child_no: 1 },
];
export const studentByCc = (cc: number | null | undefined) => STUDENTS.find((s) => s.cc === cc) ?? null;

export type StudentMatch = { student: Student; matchedOn: string | null };

/**
 * The student search every finance page uses. The real app calls
 * GET /v1/students/search-simple; this matches the same identifiers:
 * name, CC, GR, phone and guardian, and says which one matched.
 */
export function searchStudents(q: string): StudentMatch[] {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const digits = t.replace(/\D/g, "");
    const out: StudentMatch[] = [];
    for (const s of STUDENTS) {
        if (s.name.toLowerCase().includes(t)) out.push({ student: s, matchedOn: null });
        else if (String(s.cc).startsWith(t)) out.push({ student: s, matchedOn: "C.C. #" });
        else if (s.gr.startsWith(t)) out.push({ student: s, matchedOn: "G.R. #" });
        else if (digits.length >= 4 && s.phone.replace(/\D/g, "").includes(digits)) out.push({ student: s, matchedOn: "Phone" });
        else if (s.guardian.toLowerCase().includes(t)) out.push({ student: s, matchedOn: `Guardian: ${s.guardian}` });
    }
    return out.slice(0, 8);
}

// ─── Fee schedule rows (Student Fees grid) ───────────────────────────────────

export type HeadStatus = "PAID" | "PARTIALLY_PAID" | "ISSUED" | "NOT_ISSUED" | "WAIVED";

export type FeeRow = {
    id: string;
    feeId: number;
    freq: "MONTHLY" | "ONE_TIME";
    month: Month;
    feeDate: string;
    amount: number;
    status: HeadStatus;
    voucherId: number | null;
    heldUnreleased?: boolean;
    bundle?: string;
    installment?: { desc: string; amount: number };
    scholarship?: number;
};

export type DiscountRow = { id: string; name: string; month: Month; feeDate: string; amount: number };

/** Head status as the grid shows it, read from the voucher that covers it. */
function headStatus(student: Student, month: Month, fee: string): { status: HeadStatus; voucherId: number | null } {
    const v = VOUCHERS.find((x) => x.cc === student.cc && x.months.includes(month));
    if (!v || v.status === "VOID") return { status: "NOT_ISSUED", voucherId: null };
    const h = v.heads.find((x) => x.fee === fee);
    if (!h) return { status: "NOT_ISSUED", voucherId: null };
    if (v.status === "WAIVED") return { status: "WAIVED", voucherId: v.id };
    if (h.deposited >= h.net) return { status: "PAID", voucherId: v.id };
    if (h.deposited > 0) return { status: "PARTIALLY_PAID", voucherId: v.id };
    return { status: "ISSUED", voucherId: v.id };
}

/** A student's fee heads for one session, as the grid loads them. Next session has none yet. */
export function feeRowsFor(student: Student, session: string): FeeRow[] {
    if (session > CURRENT_YEAR) return [];
    const cls = classById(student.class_id)!;
    const prior = session < CURRENT_YEAR;
    const mtf = prior ? Math.round(cls.mtf / 1.1 / 50) * 50 : cls.mtf;
    const scholarship = student.categories.includes("Merit Scholarship") ? 25 : undefined;
    const rows: FeeRow[] = [];
    let n = 0;
    const add = (feeId: number, month: Month, amount: number, fee: string, extra: Partial<FeeRow> = {}) => {
        const hs = prior ? { status: "PAID" as HeadStatus, voucherId: null } : headStatus(student, month, fee);
        rows.push({
            id: `${student.cc}-${session}-${n++}`,
            feeId,
            freq: feeTypeById(feeId).freq,
            month,
            feeDate: feeDateOf(month, session),
            amount,
            status: hs.status,
            voucherId: hs.voucherId,
            ...extra,
        });
    };
    for (const month of MONTHS) {
        add(1, month, mtf, "Monthly Tuition Fee", {
            scholarship,
            heldUnreleased: !prior && VOUCHERS.some((v) => v.cc === student.cc && v.held && v.months.includes(month)),
            installment:
                !prior && student.cc === 21734 && (month === "August" || month === "September" || month === "October")
                    ? { desc: "Annual Charges", amount: 6000 }
                    : undefined,
        });
        if (month === "August" && student.cc !== 21734) add(2, month, 18000, "Annual Charges");
        if (month === "November") add(3, month, 3500, "Exam Fee");
        if (cls.segment === "O Level") add(4, month, 1200, "Computer Lab Fee", { bundle: "Tech Pack" });
    }
    return rows;
}

export function discountRowsFor(student: Student, session: string): DiscountRow[] {
    if (!student.categories.includes("Sibling") || session !== CURRENT_YEAR) return [];
    return [{ id: `${student.cc}-d0`, name: "Sibling Discount (2nd child)", month: "August", feeDate: feeDateOf("August", session), amount: 1550 }];
}

// ─── Vouchers ────────────────────────────────────────────────────────────────

export type VoucherStatus = "PAID" | "UNPAID" | "PARTIALLY_PAID" | "OVERDUE" | "EXPIRED" | "WAIVED" | "VOID";

export type VoucherHead = {
    id: number;
    fee: string;
    month: Month;
    feeDate: string;
    net: number;
    deposited: number;
    arrear: boolean;
    installment?: boolean;
};

export type Voucher = {
    id: number;
    cc: number;
    campus_id: number;
    class_id: number;
    section: string;
    months: Month[];
    fee_date: string;
    issue_date: string;
    due_date: string;
    validity: string;
    original: number;
    net: number;
    status: VoucherStatus;
    bank_id: number;
    held: boolean;
    revised: boolean;
    heads: VoucherHead[];
};

const VOUCHER_MONTHS: Month[] = ["August", "September", "October", "November", "December"];

function voucherIdFor(student: Student, month: Month) {
    const si = STUDENTS.indexOf(student);
    const mi = month === "January" ? 5 : VOUCHER_MONTHS.indexOf(month);
    return 20300 + mi * 40 + si;
}

function buildVouchers(): Voucher[] {
    const out: Voucher[] = [];
    let headId = 1;
    STUDENTS.forEach((s, si) => {
        const cls = classById(s.class_id)!;
        const months: Month[] = s.cc === 21734 ? [...VOUCHER_MONTHS, "January"] : VOUCHER_MONTHS;
        months.forEach((month) => {
            if (s.status === "LEFT" && (month === "November" || month === "December")) return;
            const y = yearOf(month, CURRENT_YEAR);
            const m = month === "January" ? 1 : VOUCHER_MONTHS.indexOf(month) + 8;
            const heads: VoucherHead[] = [
                { id: headId++, fee: "Monthly Tuition Fee", month, feeDate: feeDateOf(month, CURRENT_YEAR), net: cls.mtf, deposited: 0, arrear: false, installment: false },
            ];
            if (month === "August" && s.cc !== 21734) heads.push({ id: headId++, fee: "Annual Charges", month, feeDate: feeDateOf(month, CURRENT_YEAR), net: 18000, deposited: 0, arrear: false });
            if (s.cc === 21734 && (month === "August" || month === "September" || month === "October")) {
                heads.push({ id: headId++, fee: "Annual Charges (installment)", month, feeDate: feeDateOf(month, CURRENT_YEAR), net: 6000, deposited: 0, arrear: false, installment: true });
            }
            if (month === "November") heads.push({ id: headId++, fee: "Exam Fee", month, feeDate: feeDateOf(month, CURRENT_YEAR), net: 3500, deposited: 0, arrear: false });
            if (cls.segment === "O Level") heads.push({ id: headId++, fee: "Computer Lab Fee", month, feeDate: feeDateOf(month, CURRENT_YEAR), net: 1200, deposited: 0, arrear: false });
            if (s.categories.includes("Merit Scholarship")) heads[0].net = Math.round(cls.mtf * 0.75);

            const original = heads.reduce((a, h) => a + (h.fee === "Monthly Tuition Fee" ? cls.mtf : h.net), 0);
            const net = heads.reduce((a, h) => a + h.net, 0);

            // Status by month and a per-student seed, so the list has every state.
            const seed = (s.cc + si) % 9;
            let status: VoucherStatus = "PAID";
            if (month === "November") {
                status = s.cc === 21734 || seed === 0 ? "PARTIALLY_PAID" : seed === 4 || seed === 7 ? "OVERDUE" : "PAID";
            } else if (month === "December" || month === "January") {
                status = month === "December" && (seed === 1 || seed === 3) ? "PAID" : "UNPAID";
            } else if (month === "October" && seed === 5) {
                status = "EXPIRED";
            } else if (month === "September" && seed === 6) {
                status = "WAIVED";
            }
            if (s.status === "LEFT" && month === "October") status = "VOID";

            if (status === "PAID") heads.forEach((h) => (h.deposited = h.net));
            if (status === "PARTIALLY_PAID") {
                heads[0].deposited = s.cc === 21734 ? 10000 : Math.round(heads[0].net / 2);
                heads.slice(1).forEach((h) => (h.deposited = 0));
            }

            out.push({
                id: voucherIdFor(s, month),
                cc: s.cc,
                campus_id: s.campus_id,
                class_id: s.class_id,
                section: s.section,
                months: [month],
                fee_date: feeDateOf(month, CURRENT_YEAR),
                issue_date: isoDate(m === 8 ? y : m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, 25),
                due_date: isoDate(y, m, 20),
                validity: isoDate(y, m, month === "February" ? 28 : 30),
                original,
                net,
                status,
                bank_id: si % 3 === 0 ? 2 : 1,
                held: s.cc === 21734 && month === "January",
                revised: false,
                heads,
            });
        });
    });
    return out.sort((a, b) => b.id - a.id);
}

export const VOUCHERS: Voucher[] = buildVouchers();

/** What is still owed on a voucher. */
export const balanceOf = (v: Voucher) => v.heads.reduce((a, h) => a + Math.max(0, h.net - h.deposited), 0);

// ─── Staff (People & Access) ─────────────────────────────────────────────

export type Department = { id: number; name: string };
export const DEPARTMENTS: Department[] = [
    { id: 1, name: "Administration" },
    { id: 2, name: "Academics" },
    { id: 3, name: "Finance" },
    { id: 4, name: "IT" },
    { id: 5, name: "Support Staff" },
];
export const departmentById = (id: number | null | undefined) => DEPARTMENTS.find((d) => d.id === id) ?? null;

export type Employee = {
    id: number;
    full_name: string;
    employee_code: string;
    job_title: string;
    campus_id: number;
    department_id: number;
    staff_category_id: number | null;
    photo_url: null;
    /** Campuses this person's access scope covers; empty means all. */
    scope_campus_ids: number[];
};

const E = (id: number, full_name: string, job_title: string, campus_id: number, department_id: number, scope: number[] = [campus_id]): Employee => ({
    id,
    full_name,
    employee_code: `EMP-${String(1000 + id * 7)}`,
    job_title,
    campus_id,
    department_id,
    staff_category_id: null,
    photo_url: null,
    scope_campus_ids: scope,
});

export const EMPLOYEES: Employee[] = [
    E(1, "Nadia Hussain", "Directress", 3, 1, []),
    E(2, "Kamran Aziz", "Head of Finance", 3, 3, []),
    E(3, "Rabia Anwar", "Principal", 1, 2),
    E(4, "Omar Farooq", "Principal", 2, 2),
    E(5, "Bilal Ahmed", "Accounts Officer", 1, 3),
    E(6, "Sadia Rauf", "Accounts Officer", 2, 3),
    E(7, "Farhan Qadir", "Cashier", 1, 3),
    E(8, "Saba Khalid", "Vice Principal", 1, 2),
    E(9, "Asad Mehmood", "Coordinator, Primary", 1, 2),
    E(10, "Mehwish Tariq", "Coordinator, O Level", 1, 2),
    E(11, "Zeeshan Haider", "Coordinator, Primary", 2, 2),
    E(12, "Sana Iqbal", "Coordinator, O Level", 2, 2),
    E(13, "Waqas Anjum", "Teacher, Mathematics", 1, 2),
    E(14, "Amna Shafiq", "Teacher, English", 1, 2),
    E(15, "Hina Rashid", "Class Teacher, Class 5", 1, 2),
    E(16, "Junaid Akram", "Teacher, Physics", 2, 2),
    E(17, "Kiran Yousaf", "Class Teacher, Class 4", 2, 2),
    E(18, "Saad Rehman", "Teacher, Computer Science", 1, 2),
    E(19, "Tahir Naseem", "IT Manager", 3, 4, []),
    E(20, "Ali Hamdan", "Network Administrator", 3, 4, []),
    E(21, "Shazia Perveen", "Admin Officer", 1, 1),
    E(22, "Nida Fatima", "Teacher, Biology", 1, 2),
    E(23, "Hammad Zafar", "Teacher, Urdu", 1, 2),
    E(24, "Iqra Saleem", "Teacher, Islamiat", 1, 2),
    E(25, "Usama Riaz", "Teacher, Economics", 1, 2),
    E(26, "Noman Siddiq", "Driver", 2, 5),
    E(27, "Rukhsana Bibi", "Lab Assistant", 1, 5),
    E(28, "Faisal Jamil", "Teacher, Chemistry", 2, 2),
];
export const employeeById = (id: number | null | undefined) => EMPLOYEES.find((e) => e.id === id) ?? null;

// ─── People & Access ─────────────────────────────────────────────────────────

export type StaffRole =
    | "EMPLOYEE" | "TEACHER" | "RECEPTIONIST" | "FINANCE_CLERK" | "PRINCIPAL"
    | "STAFF_EDITOR" | "GENERAL_RESPONDENT" | "CAMPUS_ADMIN" | "SUPER_ADMIN";
export const STAFF_ROLES: StaffRole[] = [
    "EMPLOYEE", "TEACHER", "RECEPTIONIST", "FINANCE_CLERK", "PRINCIPAL",
    "STAFF_EDITOR", "GENERAL_RESPONDENT", "CAMPUS_ADMIN", "SUPER_ADMIN",
];

export type Person = {
    id: number;
    full_name: string;
    username: string;
    role: StaffRole;
    is_active: boolean;
    employee_id: number | null;
    payroll: boolean;
    monthly_pay: number | null;
    join_date: string | null;
    packIds: string[];
    /** Explicit tile grants on top of role and packs. */
    grants: Record<string, boolean>;
    /** Explicit sub-permission grants, keyed `tile#action`. */
    actionGrants: Record<string, boolean>;
    scope: Record<ScopeDimension, string[]>;
};

export type ScopeDimension = "campuses" | "segments" | "classes" | "sections" | "departments" | "staffCategories";
const emptyScope = (): Record<ScopeDimension, string[]> => ({ campuses: [], segments: [], classes: [], sections: [], departments: [], staffCategories: [] });

const P = (id: number, employee_id: number | null, username: string, role: StaffRole, extra: Partial<Person> = {}): Person => {
    const e = employeeById(employee_id);
    return {
        id,
        full_name: e?.full_name ?? username,
        username,
        role,
        is_active: true,
        employee_id,
        payroll: !!e,
        monthly_pay: e ? 85000 + id * 6500 : null,
        join_date: e ? isoDate(2019 + (id % 6), 1 + (id % 12), 1 + ((id * 3) % 27)) : null,
        packIds: [],
        grants: {},
        actionGrants: {},
        scope: emptyScope(),
        ...extra,
    };
};

export const PEOPLE: Person[] = [
    P(1, 1, "nadia.hussain", "SUPER_ADMIN"),
    P(2, 2, "kamran.aziz", "CAMPUS_ADMIN", { packIds: ["accounts"] }),
    P(3, 5, "bilal.ahmed", "FINANCE_CLERK", {
        packIds: ["accounts"],
        actionGrants: { "finance.vouchers#delete": false },
        scope: { ...emptyScope(), campuses: ["1"] },
    }),
    P(4, 6, "sadia.rauf", "FINANCE_CLERK", { packIds: ["accounts"], scope: { ...emptyScope(), campuses: ["2"] } }),
    P(5, 7, "farhan.qadir", "FINANCE_CLERK", {
        grants: { "finance.single_voucher": false },
        scope: { ...emptyScope(), campuses: ["1"] },
    }),
    P(6, 3, "rabia.anwar", "PRINCIPAL", { packIds: ["campus-head"], scope: { ...emptyScope(), campuses: ["1"] } }),
    P(7, 4, "omar.farooq", "PRINCIPAL", { packIds: ["campus-head"], scope: { ...emptyScope(), campuses: ["2"] } }),
    P(8, 19, "tahir.naseem", "CAMPUS_ADMIN", { grants: { "system.activity_logs": true } }),
    P(9, 21, "shazia.perveen", "RECEPTIONIST", { scope: { ...emptyScope(), campuses: ["1"] } }),
    P(10, 13, "waqas.anjum", "TEACHER", {
        packIds: ["self-service"],
        scope: { ...emptyScope(), campuses: ["1"], segments: ["O Level"] },
    }),
    P(11, null, "frontdesk.south", "GENERAL_RESPONDENT", { is_active: false, scope: { ...emptyScope(), campuses: ["2"] } }),
    P(12, 9, "asad.mehmood", "TEACHER", { packIds: ["self-service"] }),
];

export type Pack = { id: string; name: string; description: string; tileIds: string[]; tileActions: string[]; app?: boolean };
export const PACKS: Pack[] = [
    {
        id: "accounts",
        name: "Accounts Office",
        description: "Fee schedules, single vouchers, the voucher list and payments.",
        tileIds: ["finance.student_overrides", "finance.single_voucher", "finance.vouchers", "finance.pending_release", "finance.payment_history"],
        tileActions: [
            "finance.student_overrides#schedule.edit",
            "finance.student_overrides#discount.manage",
            "finance.single_voucher#create",
            "finance.vouchers#edit",
            "finance.vouchers#delete",
            "finance.vouchers#download",
            "finance.vouchers#regenerate",
            "finance.pending_release#release",
        ],
    },
    {
        id: "campus-head",
        name: "Campus Head",
        description: "Read the fee picture and the audit trail for their campus.",
        tileIds: ["finance.vouchers", "finance.payment_history", "system.activity_logs"],
        tileActions: ["finance.vouchers#download"],
    },
    {
        id: "self-service",
        name: "Staff Self-Service",
        description: "Staff App tabs: attendance, leave and payslips.",
        tileIds: [],
        tileActions: [],
        app: true,
    },
];

export type TileAction = { id: string; label: string; description?: string; default?: boolean };
export type CatalogTile = { id: string; label: string; actions: TileAction[] };
export type CatalogModule = { id: string; tiles: CatalogTile[] };

/** Tiles and their sub-permissions, mirrored from tiles.manifest.ts in the API. */
export const CATALOG: CatalogModule[] = [
    {
        id: "finance",
        tiles: [
            {
                id: "finance.student_overrides",
                label: "Student Overrides",
                actions: [
                    { id: "view", label: "Open student fees", description: "Search a student and read their fee schedule, discounts, installments and bundles", default: true },
                    { id: "schedule.edit", label: "Edit the fee schedule", description: "Add, edit and remove fee heads in the grid and save them" },
                    { id: "discount.manage", label: "Manage discounts", description: "Add and remove custom discount rows" },
                    { id: "scholarship.manage", label: "Set scholarship", description: "Set one scholarship percentage across every MTF row for a year" },
                    { id: "bundle.manage", label: "Manage bundles", description: "Bundle heads together and dissolve bundles" },
                    { id: "installment.manage", label: "Manage installment plans", description: "Create, edit and delete installment plans" },
                    { id: "waive", label: "Waive a voucher", description: "Write off an issued voucher, and reverse a waiver" },
                    { id: "audit.view", label: "Open the finance audit log" },
                    { id: "transfer", label: "Transfer heads to another year", description: "Danger zone: rewrites heads that may already be paid" },
                    { id: "reset", label: "Reset every head for a student", description: "Danger zone: deletes the student's unissued heads" },
                ],
            },
            {
                id: "finance.single_voucher",
                label: "Single Voucher Issuance",
                actions: [
                    { id: "view", label: "Open Single Voucher Issuance", default: true },
                    { id: "create", label: "Issue a voucher" },
                ],
            },
            {
                id: "finance.vouchers",
                label: "Vouchers",
                actions: [
                    { id: "view", label: "Open vouchers", description: "See the voucher list and open a record", default: true },
                    { id: "edit", label: "Edit a voucher", description: "Issue date, due date, validity, status, late fee, bank account, section" },
                    { id: "delete", label: "Delete a voucher", description: "Single or bulk" },
                    { id: "download", label: "Download voucher PDF", description: "Single PDF, PAID receipt, and bulk ZIP / merged PDF" },
                    { id: "regenerate", label: "Regenerate voucher", description: "Reissue the latest voucher with new dates, bank, late fee or surcharge waiver" },
                ],
            },
            {
                id: "finance.pending_release",
                label: "Pending Release",
                actions: [
                    { id: "view", label: "View held vouchers", default: true },
                    { id: "release", label: "Release a voucher to parents" },
                ],
            },
            {
                id: "finance.payment_history",
                label: "Payment History",
                actions: [
                    { id: "view", label: "View payment history", default: true },
                    { id: "clear_deposit", label: "Clear a deposit" },
                ],
            },
        ],
    },
    {
        id: "system",
        tiles: [
            {
                id: "system.people_access",
                label: "People & Access",
                actions: [
                    { id: "view", label: "Open People & Access", description: "See the account list and open a record", default: true },
                    { id: "identity.edit", label: "Edit identity", description: "Name, password, role, active status (never above your own access)" },
                    { id: "job.edit", label: "Edit job assignment", description: "Legacy campus/class fields" },
                    { id: "reveal_password", label: "Reveal a stored password", description: "Only for accounts that hold no more than you" },
                    { id: "access.edit", label: "Edit access", description: "Packs, tiles and sub-permissions, only ones you hold yourself" },
                    { id: "scope.edit", label: "Edit data scope", description: "No wider than your own scope" },
                    { id: "create", label: "Create a person" },
                ],
            },
            { id: "system.access_packs", label: "Access Packs", actions: [] },
            {
                id: "system.activity_logs",
                label: "Activity Logs",
                actions: [{ id: "view", label: "Open Activity Logs", description: "Read the audit feed, trimmed to your scope", default: true }],
            },
            { id: "system.reporting_hierarchy", label: "Reporting Hierarchy", actions: [] },
        ],
    },
];

/** Tiles each base role carries before packs and grants. */
export const ROLE_TILES: Record<StaffRole, string[]> = {
    SUPER_ADMIN: CATALOG.flatMap((m) => m.tiles.map((t) => t.id)),
    CAMPUS_ADMIN: ["finance.vouchers", "finance.payment_history", "system.people_access"],
    PRINCIPAL: ["finance.payment_history"],
    FINANCE_CLERK: ["finance.vouchers", "finance.payment_history"],
    RECEPTIONIST: [],
    TEACHER: [],
    EMPLOYEE: [],
    STAFF_EDITOR: [],
    GENERAL_RESPONDENT: [],
};

// ─── Activity log ────────────────────────────────────────────────────────────

export type AuditLog = {
    id: number;
    section: string;
    entity_type: string;
    entity_id: number;
    student_id?: number;
    employee_name?: string;
    employee_code?: string;
    action: string;
    field?: string;
    old_value?: string;
    new_value?: string;
    note?: string;
    changed_by: string;
    changed_at: string;
    children?: AuditLog[];
};

let logId = 9000;
const A = (at: string, by: string, section: string, entity_type: string, entity_id: number, action: string, rest: Partial<AuditLog> = {}): AuditLog => ({
    id: logId++,
    section,
    entity_type,
    entity_id,
    action,
    changed_by: by,
    changed_at: at,
    ...rest,
});

export const AUDIT_LOGS: AuditLog[] = [
    A("2026-12-18T10:42:00", "Bilal Ahmed", "finance", "VOUCHER", 20420, "UPDATED", {
        student_id: 21734, field: "status", old_value: "UNPAID", new_value: "PARTIALLY_PAID", note: "Deposit of Rs 10,000 recorded at Meezan Bank",
    }),
    A("2026-12-18T10:15:00", "Bilal Ahmed", "finance", "STUDENT_FEE", 21734, "UPDATED", {
        student_id: 21734, note: "Fee schedule saved: 3 heads changed",
        children: [
            A("2026-12-18T10:15:00", "Bilal Ahmed", "finance", "STUDENT_FEE", 88412, "UPDATED", { student_id: 21734, field: "amount", old_value: "15,500", new_value: "16,000" }),
            A("2026-12-18T10:15:00", "Bilal Ahmed", "finance", "STUDENT_FEE", 88413, "UPDATED", { student_id: 21734, field: "amount", old_value: "15,500", new_value: "16,000" }),
            A("2026-12-18T10:15:00", "Bilal Ahmed", "finance", "STUDENT_FEE", 88420, "CREATED", { student_id: 21734, field: "fee_type", new_value: "Transport Fee · March" }),
        ],
    }),
    A("2026-12-18T09:31:00", "Sadia Rauf", "finance", "VOUCHER", 20503, "DELETED", {
        student_id: 21811, note: "Voucher deleted; 1 fee head reset to NOT_ISSUED",
    }),
    A("2026-12-18T09:12:00", "Omar Farooq", "attendance", "ATTENDANCE", 7721, "UPDATED", {
        employee_name: "Junaid Akram", employee_code: "EMP-1112", field: "status", old_value: "ABSENT", new_value: "LEAVE", note: "Approved sick leave",
    }),
    A("2026-12-17T16:40:00", "Nadia Hussain", "system", "USER_ACCESS", 3, "UPDATED", {
        field: "finance.vouchers#delete", old_value: "allowed", new_value: "denied", note: "bilal.ahmed",
    }),
    A("2026-12-17T15:22:00", "Kamran Aziz", "finance", "VOUCHER", 20500, "CREATED", {
        student_id: 21734, note: "Held until released · fee date 10 Jan 2027",
    }),
    A("2026-12-17T14:05:00", "Shazia Perveen", "student", "STUDENT", 21979, "UPDATED", {
        student_id: 21979, field: "guardian_phone", old_value: "0331-6604157", new_value: "0331-6604175",
    }),
    A("2026-12-17T12:48:00", "Rabia Anwar", "student", "STUDENT", 21940, "LEFT", {
        student_id: 21940, field: "status", old_value: "ENROLLED", new_value: "LEFT", note: "Family relocated",
    }),
    A("2026-12-17T11:30:00", "Kamran Aziz", "finance", "STUDENT_FEE", 21802, "UPDATED", {
        student_id: 21802, field: "scholarship_percentage", old_value: "20", new_value: "25", note: "Merit scholarship renewed for 2026-2027",
    }),
    A("2026-12-17T10:02:00", "Tahir Naseem", "app-config", "APP_SETTING", 4, "UPDATED", {
        field: "voucher_late_fee", old_value: "1000", new_value: "1000", note: "No change: confirmed for January run",
    }),
    A("2026-12-16T15:44:00", "Mehwish Tariq", "house-balancer", "HOUSE", 2, "REBALANCED", {
        note: "North Campus · O Level I · Section A · 14 student moves",
    }),
    A("2026-12-16T14:10:00", "Sadia Rauf", "finance", "VOUCHER", 20423, "UPDATED", {
        student_id: 21811, field: "late_fee", old_value: "1,000", new_value: "0", note: "Late fee removed on parent request",
    }),
    A("2026-12-16T11:26:00", "Omar Farooq", "hr", "EMPLOYEE", 28, "CREATED", {
        employee_name: "Faisal Jamil", employee_code: "EMP-1196", note: "New joiner, South Campus",
    }),
    A("2026-12-16T09:03:00", "Bilal Ahmed", "finance", "VOUCHER", 20461, "UPDATED", {
        student_id: 21735, field: "status", old_value: "UNPAID", new_value: "PAID", note: "UBL deposit matched",
    }),
    A("2026-12-15T16:37:00", "Kamran Aziz", "finance", "VOUCHER", 20354, "STATUS_CHANGED", {
        student_id: 21979, field: "status", old_value: "UNPAID", new_value: "WAIVED", note: "Waived: hardship case approved by the Directress",
    }),
    A("2026-12-15T13:20:00", "Nadia Hussain", "communication", "NOTICE", 311, "APPROVED", {
        note: "Winter break dates, all campuses",
    }),
    A("2026-12-15T10:45:00", "Zeeshan Haider", "student", "ENROLLMENT", 21840, "REASSIGNED", {
        student_id: 21840, field: "section", old_value: "A", new_value: "B",
    }),
    A("2026-12-15T09:18:00", "Nadia Hussain", "school-setup", "FEE_TYPE", 5, "CREATED", {
        field: "description", new_value: "Transport Fee",
    }),
    A("2026-12-14T15:55:00", "Tahir Naseem", "system", "USER", 11, "UPDATED", {
        field: "is_active", old_value: "true", new_value: "false", note: "frontdesk.south",
    }),
    A("2026-12-14T12:12:00", "Sadia Rauf", "hr", "EMPLOYEE_LOAN", 42, "CREATED", {
        employee_name: "Noman Siddiq", employee_code: "EMP-1182", field: "amount", new_value: "60,000", note: "6 monthly installments",
    }),
    A("2026-12-14T10:04:00", "Rabia Anwar", "attendance", "ATTENDANCE", 7655, "UPDATED", {
        employee_name: "Hina Rashid", employee_code: "EMP-1105", field: "check_in", old_value: "08:12", new_value: "07:58", note: "Device clock was ahead",
    }),
];

// ─── Home ────────────────────────────────────────────────────────────────────

export const DEMO_USER = { fullName: "Guest Reviewer", username: "guest", role: "SUPER_ADMIN" as StaffRole, roleLabel: "Super Administrator" };
