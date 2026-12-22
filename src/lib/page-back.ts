// Where the shell's Back button goes (TAFSD-823).

/** Pages that sign you in or only redirect: never somewhere to go back to. */
const isPassThrough = (path: string) => path === "/" || path === "/auth" || path.startsWith("/auth/");

/** True when the browser's previous entry is a page of this app worth returning to. */
export function isPageToReturnTo(previousUrl: string | null | undefined, origin: string): boolean {
    if (!previousUrl) return false;
    try {
        const url = new URL(previousUrl);
        return url.origin === origin && !isPassThrough(url.pathname);
    } catch {
        return false;
    }
}

/**
 * Where Back leads when there is no previous page (a link opened in a new
 * tab): the nearest page above this one in the menu, else its module's tiles
 * page, else Home. `moduleOfHref` is every menu and folder href with
 * its module id.
 */
export function pageAbove(pathname: string, moduleOfHref: Record<string, string>): string {
    const above = Object.keys(moduleOfHref)
        .filter((href) => pathname.startsWith(href + "/"))
        .sort((a, b) => b.length - a.length)[0];
    if (above) return above;
    const moduleId = moduleOfHref[pathname];
    return moduleId ? `/dashboard?module=${moduleId}` : "/home";
}

/** The sidebar's own pages, Home and each module's tiles: they have no Back. */
export const isMainTab = (pathname: string) => pathname === "/home" || pathname === "/dashboard";

/** Headings of pages that no menu entry names. PageHeader pages carry their own. */
const SUBPAGE_NAMES: [RegExp, string][] = [
    [/^\/admin\/audit-logs$/, "Audit logs"],
    [/^\/campuses\/class-setup$/, "Campus–Class Setup"],
    [/^\/campuses\/section-setup$/, "Campus–Section Setup"],
    [/^\/changer$/, "Changer"],
    [/^\/chat$/, "Chat"],
    [/^\/enrollments\/admission-order\/[^/]+$/, "Admission Order"],
    [/^\/exam-documents\/issued$/, "Issued documents"],
    [/^\/exam-documents\/new$/, "New exam schedule"],
    [/^\/exam-documents\/[^/]+$/, "Exam schedule"],
    [/^\/exams\/classes\/[^/]+$/, "Class exams"],
    [/^\/exams\/import$/, "Import from SOE schedules"],
    [/^\/exams\/runs\/[^/]+$/, "Exam"],
    [/^\/exams\/runs\/[^/]+\/timetable$/, "Exam timetable"],
    [/^\/fee-types\/bundle-names$/, "Bundle Fee Names"],
    [/^\/hr\/attendance-dashboard\/(?!cycle$)[^/]+$/, "Attendance timeline"],
    [/^\/hr\/employees\/[^/]+\/edit$/, "Edit Employee"],
    [/^\/hr\/payroll\/custom$/, "Custom Payroll"],
    [/^\/hr\/payroll\/(?!rules$)[^/]+$/, "Payroll run"],
    [/^\/hr\/policies$/, "HR & Attendance Policies"],
    [/^\/hr\/student-attendance-dashboard\/(?!cycle$)[^/]+$/, "Attendance timeline"],
    [/^\/identity\/admission$/, "Admission Form"],
    [/^\/identity\/admission\/admission-order$/, "Admission Order"],
    [/^\/identity\/register\/admission-form$/, "Admission Form"],
    [/^\/identity\/register\/registration-form$/, "Registration Form"],
    [/^\/identity\/students\/photos$/, "Bulk photo upload"],
    [/^\/notice-board\/review$/, "Review Notices"],
    [/^\/subjects\/trees\/[^/]+$/, "Class subjects"],
    [/^\/support-tickets\/flow$/, "Ticket Flow"],
    [/^\/support-tickets\/routing$/, "Ticket Routing"],
    [/^\/transfers\/transfer-order\/[^/]+$/, "Transfer Order"],
    [/^\/transitions$/, "Academic Transitions"],
    [/^\/voucher-runs\/[^/]+$/, "Voucher run"],
];

/**
 * The heading the slim bar shows beside Back: the menu's name for the page,
 * else the list above, else the nearest menu page above it. `nameOfHref` is
 * every menu and folder href with its name.
 */
export function pageHeading(pathname: string, nameOfHref: Record<string, string>): string {
    const own = nameOfHref[pathname] ?? SUBPAGE_NAMES.find(([path]) => path.test(pathname))?.[1];
    if (own) return own;
    const above = Object.keys(nameOfHref)
        .filter((href) => pathname.startsWith(href + "/"))
        .sort((a, b) => b.length - a.length)[0];
    return above ? nameOfHref[above] : "";
}
