// What the portfolio shows. It is a generic TAFSync showcase, not anyone's
// personal page: edit SITE to change the header, footer and tab title; add a
// case by adding a folder under app/portfolio and a row here.

export const SITE = {
    name: "TAFSync",
    tagline: "All-in-one school portal",
    // Add links here to show them in the header.
    links: [] as Array<{ label: string; href: string }>,
};

export type CaseGroup = "Finance" | "Students" | "System";

export type Case = {
    slug: string;
    title: string;
    group: CaseGroup;
    /** The page's path in the real ERP, and in the mini ERP under /portfolio/erp. */
    route: string;
    /** The ERP module the page lives in (its rail item). */
    module: "finance" | "student" | "system";
    summary: string;
};

export const CASES: Case[] = [
    {
        slug: "student-fees",
        title: "Student fees",
        group: "Finance",
        route: "/studentwise-fees",
        module: "finance",
        summary: "A per-student fee ledger for the year: tuition, scholarships and installments, with settled months locked.",
    },
    {
        slug: "fee-challan",
        title: "Single voucher issuance",
        group: "Finance",
        route: "/fee-challan",
        module: "finance",
        summary: "Set a voucher up once and issue one per fee date. Arrears roll in automatically, and a voucher can be held before parents see it.",
    },
    {
        slug: "vouchers",
        title: "Vouchers",
        group: "Finance",
        route: "/vouchers",
        module: "finance",
        summary: "Every issued voucher in one list, with partial payments split into a paid and a balance voucher.",
    },
    {
        slug: "student-directory",
        title: "Student directory",
        group: "Students",
        route: "/identity/students",
        module: "student",
        summary: "Search every student, filter for incomplete records, and open a profile that keeps their full history.",
    },
    {
        slug: "people-access",
        title: "People & Access",
        group: "System",
        route: "/system/users",
        module: "system",
        summary: "One place to create a person and grant pages, sub-permissions and data scope, never more than you hold yourself.",
    },
    {
        slug: "activity-logs",
        title: "Activity logs",
        group: "System",
        route: "/system/logs",
        module: "system",
        summary: "An audit trail of who changed what, grouped by area, with a field-level before and after.",
    },
];

/** Where a page lives in the full-screen mini ERP. */
export const erpHref = (route: string) => `/portfolio/erp${route}`;

export function caseBySlug(slug: string) {
    const i = CASES.findIndex((c) => c.slug === slug);
    return { c: CASES[i], index: i, prev: CASES[i - 1] ?? null, next: CASES[i + 1] ?? null };
}
