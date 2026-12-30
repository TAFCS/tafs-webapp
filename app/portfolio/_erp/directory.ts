// The Student Directory's records. Every person, number and date here is made
// up: ID numbers start with 00000, which no real one does.
import { STUDENTS, TODAY, campusById, classById } from "./fixtures";

export type DirectoryStatus = "ENROLLED" | "SOFT_ADMISSION" | "QUICK_ADMISSION" | "EXPELLED" | "GRADUATED" | "LEFT";

export const DIRECTORY_STATUSES: Array<{ id: DirectoryStatus; label: string; tone: "ok" | "warn" | "bad" | "info" | "muted" }> = [
    { id: "QUICK_ADMISSION", label: "Quick admission", tone: "warn" },
    { id: "ENROLLED", label: "Enrolled", tone: "ok" },
    { id: "SOFT_ADMISSION", label: "Soft admission", tone: "info" },
    { id: "EXPELLED", label: "Expelled", tone: "bad" },
    { id: "GRADUATED", label: "Graduated", tone: "muted" },
    { id: "LEFT", label: "Left", tone: "warn" },
];
export const statusOf = (id: DirectoryStatus) => DIRECTORY_STATUSES.find((s) => s.id === id)!;

export type House = { id: number; name: string; color: string };
export const HOUSES: House[] = [
    { id: 1, name: "Falcon House", color: "#2f6db0" },
    { id: 2, name: "Cedar House", color: "#2f8f5b" },
    { id: 3, name: "Amber House", color: "#e08a1e" },
    { id: 4, name: "Coral House", color: "#c8453b" },
];
export const houseById = (id: number | null) => HOUSES.find((h) => h.id === id) ?? null;

export const DISCIPLINES = ["Biology", "Computer", "Pre-Engineering", "Pre-Medical", "Commerce"];

/** One stretch of a student's time at school: where they were, and how they got there. */
export type Period = {
    id: string;
    from: string;
    to: string | null;
    type: "ENROLLED" | "PROMOTED" | "SOFT_ADMISSION" | "LEFT" | "EXPELLED" | "GRADUATED" | "REINSTATED" | "READMITTED";
    class_id: number | null;
    section: string | null;
    house_id: number | null;
    campus_id: number;
    gr: string | null;
    by: string;
    note?: string;
};

export type RecordLog = { id: string; at: string; by: string; title: string; changes: Array<{ field: string; from: string; to: string }>; note?: string };
export type StudentDocument = { name: string; owner: "Student" | "Guardian"; required: boolean; file: string | null; version: number; filed: string | null };

export type DirectoryStudent = {
    cc: number;
    gr: string | null;
    name: string;
    gender: "Male" | "Female";
    cnic: string | null;
    campus_id: number;
    class_id: number | null;
    section: string | null;
    house_id: number | null;
    status: DirectoryStatus;
    discipline: string | null;
    guardian: { name: string; relationship: string; cnic: string; phone: string; occupation: string } | null;
    family_id: number | null;
    dob: string;
    admitted: string;
    email: string;
    hasPhoto: boolean;
    uniformPhotoPending: boolean;
    biometricPin: string | null;
    appSignup: boolean;
    quickAdmission: boolean;
    graduated: { class_id: number; at: string; year: string } | null;
    publicityConsent: boolean;
    categories: string[];
    previousSchool: string | null;
    periods: Period[];
    logs: RecordLog[];
    documents: StudentDocument[];
};

type Seed = {
    cc: number;
    gr: string | null;
    name: string;
    guardian: string | null;
    phone: string;
    campus_id: number;
    class_id: number | null;
    section: string | null;
    status: DirectoryStatus;
    categories?: string[];
};

const FEMALE = new Set(["Zainab", "Ayesha", "Fatima", "Maryam", "Hira", "Sara", "Aleena", "Mahnoor", "Laiba", "Noor", "Eman", "Hafsa", "Anaya", "Rida", "Amna", "Kinza", "Iqra"]);
const BY = ["Front Desk", "Admissions Office", "Academic Office"];

const seed = (cc: number, gr: string | null, name: string, guardian: string | null, campus_id: number, class_id: number | null, section: string | null, status: DirectoryStatus): Seed => ({
    cc,
    gr,
    name,
    guardian,
    phone: `0300-0${String(cc).padStart(6, "0")}`,
    campus_id,
    class_id,
    section,
    status,
});

const EXTRA: Seed[] = [
    seed(22004, "10691", "Laiba Anwar", "Anwar Saeed", 1, 5, "B", "ENROLLED"),
    seed(22011, "10698", "Bilal Yousaf", "Yousaf Ali", 1, 7, "A", "ENROLLED"),
    seed(22019, "10702", "Noor Fatima", "Rashid Mahmood", 2, 6, "B", "ENROLLED"),
    seed(22027, "10709", "Shahzaib Aftab", "Aftab Hussain", 2, 13, "A", "ENROLLED"),
    seed(22036, "10715", "Eman Waheed", "Waheed Akram", 1, 12, "B", "ENROLLED"),
    seed(22041, "10722", "Zain Rauf", null, 1, 8, "C", "ENROLLED"),
    seed(22058, "10730", "Hafsa Nadeem", "Nadeem Arif", 2, 14, "B", "ENROLLED"),
    seed(22063, "10737", "Taha Mirza", "Mirza Salman", 1, 14, "A", "ENROLLED"),
    seed(22070, "10741", "Anaya Shahid", "Shahid Latif", 2, 5, "A", "ENROLLED"),
    seed(22084, "10750", "Saad Riaz", "Riaz Ahmad", 1, 6, "C", "ENROLLED"),
    seed(22091, "10756", "Rida Zafar", "Zafar Iqbal", 2, 8, "A", "ENROLLED"),
    seed(22099, "10763", "Abdullah Rehan", "Rehan Aziz", 1, 13, "B", "ENROLLED"),
    seed(22107, "10770", "Amna Sajid", "Sajid Nawaz", 1, 7, "C", "ENROLLED"),
    seed(22116, "10778", "Haris Munir", "Munir Ahmed", 2, 12, "C", "ENROLLED"),
    seed(22230, null, "Kinza Habib", "Habib Ullah", 1, 5, null, "SOFT_ADMISSION"),
    seed(22238, null, "Omar Siraj", "Siraj Din", 2, 7, null, "SOFT_ADMISSION"),
    seed(22241, null, "Iqra Majeed", "Majeed Khalid", 1, 12, null, "SOFT_ADMISSION"),
    seed(22302, null, "Ayaan Sohail", "Sohail Anjum", 1, null, null, "QUICK_ADMISSION"),
    seed(22305, null, "Hoorain Asif", "Asif Jameel", 2, null, null, "QUICK_ADMISSION"),
    seed(20877, "09644", "Moiz Haider", "Haider Abbas", 1, null, null, "GRADUATED"),
    seed(20903, "09671", "Sana Ejaz", "Ejaz Ul Haq", 2, null, null, "GRADUATED"),
    seed(21388, "10144", "Waleed Asghar", "Asghar Ali", 1, 7, "B", "LEFT"),
    seed(21467, "10209", "Talha Bashir", "Bashir Ahmad", 2, 8, "C", "EXPELLED"),
];

const OCCUPATIONS = ["Engineer", "Teacher", "Shopkeeper", "Doctor", "Accountant", "Banker"];
const cnicOf = (cc: number, person: number) => `00000-${String(cc * 10 + person).padStart(7, "0")}-${(cc + person) % 10}`;
const pad = (n: number) => String(n).padStart(2, "0");

function build(s: Seed, i: number): DirectoryStudent {
    const cls = classById(s.class_id);
    const female = FEMALE.has(s.name.split(" ")[0]) || s.name === "Sana Ejaz" || s.name === "Hoorain Asif";
    const placed = s.status !== "QUICK_ADMISSION" && s.status !== "SOFT_ADMISSION";
    const house_id = placed && i % 13 !== 6 ? (i % HOUSES.length) + 1 : null;
    const admitted = placed ? `${2022 + (i % 3)}-08-${pad(3 + (i % 20))}` : `2026-12-${pad(2 + (i % 14))}`;
    const by = BY[i % BY.length];
    const year = Number(admitted.slice(0, 4));
    const classIndex = (id: number, back: number) => {
        const ids = [5, 6, 7, 8, 12, 13, 14];
        return ids[Math.max(0, ids.indexOf(id) - back)];
    };
    const left = s.status === "LEFT" || s.status === "EXPELLED" || s.status === "GRADUATED";
    const lastClass = s.status === "GRADUATED" ? 14 : s.class_id;
    const at = { campus_id: s.campus_id, section: s.section ?? (s.status === "GRADUATED" ? "A" : null), house_id, gr: s.gr, by };
    const periods: Period[] = [];
    if (placed && lastClass != null) {
        const from = classIndex(lastClass, 1);
        const moved = `${Math.max(year + 1, 2025)}-08-01`;
        periods.push({ ...at, id: `${s.cc}-p0`, from: admitted, to: from === lastClass ? null : moved, type: "ENROLLED", class_id: from });
        if (from !== lastClass) periods.push({ ...at, id: `${s.cc}-p1`, from: moved, to: null, type: "PROMOTED", class_id: lastClass });
        if (left) {
            const end = s.status === "GRADUATED" ? "2026-05-30" : `2026-10-${pad(5 + (i % 20))}`;
            periods[periods.length - 1].to = end;
            periods.push({
                ...at,
                id: `${s.cc}-p2`,
                from: end,
                to: null,
                type: s.status as Period["type"],
                class_id: lastClass,
                note: s.status === "LEFT" ? "Family moving to another city." : s.status === "EXPELLED" ? "Decision of the discipline committee." : undefined,
            });
        }
    } else if (s.status === "SOFT_ADMISSION") {
        periods.push({ ...at, id: `${s.cc}-p0`, from: admitted, to: null, type: "SOFT_ADMISSION", class_id: s.class_id });
    }
    const uniformPhotoPending = s.cc > 22000 && placed && i % 4 === 1;
    const hasPhoto = !(uniformPhotoPending && i % 8 === 1) && s.status !== "QUICK_ADMISSION";
    const guardian = s.guardian
        ? {
              name: s.guardian,
              relationship: i % 7 === 5 ? "Uncle" : "Father",
              cnic: cnicOf(s.cc, 1),
              phone: s.phone,
              occupation: OCCUPATIONS[i % OCCUPATIONS.length],
          }
        : null;
    const doc = (name: string, owner: StudentDocument["owner"], required: boolean, on: boolean, version = 1): StudentDocument => ({
        name,
        owner,
        required,
        file: on ? `${name.toLowerCase().replace(/[^a-z]+/g, "-")}.pdf` : null,
        version,
        filed: on ? admitted : null,
    });

    return {
        cc: s.cc,
        gr: s.gr,
        name: s.name,
        gender: female ? "Female" : "Male",
        cnic: s.status === "QUICK_ADMISSION" ? null : cnicOf(s.cc, 0),
        campus_id: s.campus_id,
        class_id: s.class_id,
        section: s.section,
        house_id,
        status: s.status,
        discipline: cls?.segment === "O Level" ? [null, "Biology", "Computer", "Commerce"][i % 4] : null,
        guardian,
        family_id: guardian ? 400 + (s.cc === 21735 ? 0 : i) : null,
        dob: `${cls?.segment === "O Level" || s.status === "GRADUATED" ? 2010 : cls?.segment === "Middle" ? 2013 : 2016}-${pad((i % 12) + 1)}-${pad((i % 27) + 1)}`,
        admitted,
        email: `${s.name.toLowerCase().replace(/ /g, ".")}@example.com`,
        hasPhoto,
        uniformPhotoPending,
        biometricPin: placed && !left && i % 6 !== 4 ? String(s.cc) : null,
        appSignup: guardian != null && i % 5 !== 3,
        quickAdmission: s.status === "QUICK_ADMISSION" || i % 11 === 7,
        graduated: s.status === "GRADUATED" ? { class_id: 14, at: "2026-05-30", year: "2025-2026" } : null,
        publicityConsent: i % 3 !== 0,
        categories: s.categories ?? [],
        previousSchool: i % 3 === 1 ? "Greenfield Primary School" : null,
        periods,
        logs: [
            ...(i % 2 === 0 && placed
                ? [{ id: `${s.cc}-l1`, at: "2026-11-12", by: "Front Desk", title: "Updated primary phone", changes: [{ field: "Primary phone", from: "None", to: s.phone }] }]
                : []),
            { id: `${s.cc}-l0`, at: admitted, by, title: "Created student", changes: [] },
        ],
        documents: [
            doc("B-Form", "Student", true, s.status !== "QUICK_ADMISSION"),
            doc("Birth certificate", "Student", true, i % 5 !== 2 && s.status !== "QUICK_ADMISSION"),
            doc("School leaving certificate", "Student", false, i % 3 === 1),
            doc("CNIC front", "Guardian", true, guardian != null && i % 4 !== 3, i % 6 === 0 ? 2 : 1),
        ],
    };
}

export const DIRECTORY: DirectoryStudent[] = [...STUDENTS.map((s): Seed => ({ ...s })), ...EXTRA].map(build);

// ─── Filters ─────────────────────────────────────────────────────────────────

export type DirectoryFilters = {
    campuses: number[];
    classes: number[];
    sections: string[];
    disciplines: string[];
    statuses: DirectoryStatus[];
    graduatedFrom: number[];
    graduationYears: string[];
    audits: string[];
    photos: string[];
    quickAdmission: boolean;
    uniformPhoto: boolean;
};

/** The page opens on enrolled students, as the real one does. */
export const START_FILTERS: DirectoryFilters = {
    campuses: [],
    classes: [],
    sections: [],
    disciplines: [],
    statuses: ["ENROLLED"],
    graduatedFrom: [],
    graduationYears: [],
    audits: [],
    photos: [],
    quickAdmission: false,
    uniformPhoto: false,
};

const AUDIT_TESTS: Record<string, (s: DirectoryStudent) => boolean> = {
    missing_guardian: (s) => !s.guardian,
    no_family: (s) => s.family_id == null,
    no_app_signup: (s) => !s.appSignup,
    no_house: (s) => s.house_id == null,
    no_biometric: (s) => !s.biometricPin,
    has_biometric: (s) => !!s.biometricPin,
    abnormal: (s) => !s.guardian || s.family_id == null || s.house_id == null,
};
export const AUDITS = [
    { id: "missing_guardian", label: "Missing guardians" },
    { id: "no_family", label: "Missing families" },
    { id: "no_app_signup", label: "No parent app signup" },
    { id: "no_house", label: "Missing house" },
    { id: "no_biometric", label: "Not mapped (no active PIN)" },
    { id: "has_biometric", label: "Mapped (active PIN)" },
    { id: "abnormal", label: "Abnormal (all)" },
];

/** Why a student matched the search: null for the name, false for no match. */
export function matchOf(s: DirectoryStudent, query: string): string | null | false {
    const t = query.trim().toLowerCase();
    if (!t || s.name.toLowerCase().includes(t)) return null;
    const digits = t.replace(/\D/g, "");
    if (String(s.cc).startsWith(t)) return "C.C. #";
    if (s.gr?.startsWith(t)) return "G.R. #";
    if (digits.length >= 4 && s.guardian?.phone.replace(/\D/g, "").includes(digits)) return "phone";
    if (digits.length >= 6 && [s.cnic, s.guardian?.cnic].some((c) => c?.replace(/\D/g, "").includes(digits))) return "CNIC";
    if (s.guardian?.name.toLowerCase().includes(t)) return `guardian ${s.guardian.name}`;
    return false;
}

const has = <T,>(list: T[], v: T | null | undefined) => list.length === 0 || (v != null && list.includes(v));

export function passesFilters(s: DirectoryStudent, f: DirectoryFilters) {
    return (
        has(f.campuses, s.campus_id) &&
        has(f.classes, s.class_id) &&
        has(f.sections, s.section) &&
        has(f.disciplines, s.discipline ?? "none") &&
        has(f.statuses, s.status) &&
        has(f.graduatedFrom, s.graduated?.class_id) &&
        has(f.graduationYears, s.graduated?.year) &&
        (f.audits.length === 0 || f.audits.some((a) => AUDIT_TESTS[a]?.(s))) &&
        has(f.photos, s.hasPhoto ? "yes" : "no") &&
        (!f.quickAdmission || s.quickAdmission) &&
        (!f.uniformPhoto || s.uniformPhotoPending)
    );
}

// ─── Status changes ──────────────────────────────────────────────────────────

export type Placement = { gr: string; class_id: number | null; section: string | null; house_id: number | null };

const LOG_TITLE: Partial<Record<Period["type"], string>> = { READMITTED: "Readmitted, enrolled again", REINSTATED: "Reinstated, enrolled again" };

/** Move a student to a new status. The old period closes today and a new one opens, so the history is never overwritten. */
export function changeStatus(s: DirectoryStudent, status: DirectoryStatus, type: Period["type"], reason: string, placement?: Placement): DirectoryStudent {
    const next = { gr: s.gr, class_id: s.class_id, section: s.section, house_id: s.house_id, ...placement };
    const by = "Guest Reviewer";
    const n = s.periods.length;
    const changes = [{ field: "Status", from: statusOf(s.status).label, to: statusOf(status).label }];
    const add = (field: string, from: string | null | undefined, to: string | null | undefined) => {
        if ((from ?? "") !== (to ?? "")) changes.push({ field, from: from ?? "None", to: to ?? "None" });
    };
    add("G.R. #", s.gr, next.gr);
    add("Class", classById(s.class_id)?.description, classById(next.class_id)?.description);
    add("Section", s.section, next.section);
    add("House", houseById(s.house_id)?.name, houseById(next.house_id)?.name);
    return {
        ...s,
        ...next,
        status,
        graduated: status === "GRADUATED" ? { class_id: s.class_id ?? 14, at: TODAY, year: "2026-2027" } : null,
        class_id: status === "GRADUATED" ? null : (next.class_id ?? s.graduated?.class_id ?? null),
        periods: [
            ...s.periods.map((p) => (p.to ? p : { ...p, to: TODAY })),
            { id: `${s.cc}-p${n}`, from: TODAY, to: null, type, class_id: next.class_id ?? s.graduated?.class_id ?? null, section: next.section, house_id: next.house_id, campus_id: s.campus_id, gr: next.gr, by, note: reason || undefined },
        ],
        logs: [{ id: `${s.cc}-c${n}`, at: TODAY, by, title: LOG_TITLE[type] ?? `Status changed to ${statusOf(status).label}`, changes, note: reason || undefined }, ...s.logs],
    };
}

/** What the placement form suggests: the next free G.R., the emptiest section, and the smallest house. */
export function suggestPlacement(all: DirectoryStudent[], class_id: number | null, campus_id: number): Placement {
    const inClass = all.filter((s) => s.status === "ENROLLED" && s.class_id === class_id && s.campus_id === campus_id);
    const fewest = <T,>(options: T[], count: (o: T) => number) => [...options].sort((a, b) => count(a) - count(b))[0];
    const section = fewest(["A", "B", "C"], (x) => inClass.filter((s) => s.section === x).length);
    const house = fewest(HOUSES, (h) => all.filter((s) => s.status === "ENROLLED" && s.house_id === h.id).length);
    const gr = String(Math.max(...all.map((s) => Number(s.gr ?? 0))) + 1);
    return { gr, class_id, section, house_id: house.id };
}

export const placeOf = (s: DirectoryStudent) => ({ campus: campusById(s.campus_id)?.name ?? null, cls: classById(s.class_id)?.description ?? null });
