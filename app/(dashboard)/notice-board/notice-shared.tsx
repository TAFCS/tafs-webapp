// Shared by the Notice Board feed and its superadmin review page.

export const STATUS_OPTIONS: { id: string; label: string }[] = [
    { id: "QUICK_ADMISSION", label: "Quick Admission" },
    { id: "ENROLLED", label: "Enrolled" },
    { id: "SOFT_ADMISSION", label: "Soft Admission" },
    { id: "EXPELLED", label: "Expelled" },
    { id: "GRADUATED", label: "Graduated" },
    { id: "LEFT", label: "Left" },
];

/** PENDING until a superadmin approves; only APPROVED posts reach families. */
export type NoticePostStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface Post {
    id: number;
    title: string | null;
    body: string;
    campus_ids: number[];
    class_ids: number[];
    section_ids: number[];
    student_ccs: number[];
    student_statuses: string[];
    academic_years: string[];
    targeted_students?: { cc: number; full_name: string; gr_number: string; household_name?: string }[];
    media_urls: string[];
    media_types: string[];
    is_pinned: boolean;
    notification_only: boolean;
    posted_at: string;
    expires_at: string | null;
    /** TAFSD-880: when a waiting notice goes out; empty once it has. */
    scheduled_for?: string | null;
    deleted_at: string | null;
    status?: NoticePostStatus;
    reviewed_at?: string | null;
    review_reason?: string | null;
    reviewer?: { full_name: string } | null;
    /** Poster's user id. */
    posted_by?: string;
    users: { full_name: string };
    _count: { post_reads: number };
    total_reached?: number;
    /** False when the post reached the viewer's students but its audience goes beyond their scope: view only. */
    viewer_can_manage?: boolean;
    /** TAFSD-879: set on a holiday or break from the calendar, shown as one card for all its days and sections. */
    holiday?: HolidayInfo;
}

export interface HolidayInfo {
    /** First and last day, YYYY-MM-DD. */
    from: string;
    to: string;
    places: { campus_id: number; class_id: number | null; section_id: number | null }[];
    /** False when it covers more than one calendar entry: those are removed on the Calendar page. */
    can_delete: boolean;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "21 Dec to 1 Jan", or "9 Nov" for one day. */
export function holidayShortDates({ from, to }: HolidayInfo): string {
    const show = (day: string) =>
        new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    return from === to ? show(from) : `${show(from)} to ${show(to)}`;
}

/** "3 campuses · 61 sections" for a holiday sent to several places; null when there is only one. */
export function holidayPlacesLabel({ places }: HolidayInfo): string | null {
    if (places.length < 2) return null;
    const campuses = new Set(places.map((p) => p.campus_id)).size;
    const sections = places.filter((p) => p.section_id != null).length;
    const classes = places.filter((p) => p.section_id == null && p.class_id != null).length;
    return [
        plural(campuses, "campus", "campuses"),
        ...(classes ? [plural(classes, "class", "classes")] : []),
        ...(sections ? [plural(sections, "section", "sections")] : []),
    ].join(" · ");
}

/** Which classes and sections a holiday covers, campus by campus. */
export function HolidayPlaces({ holiday, campuses, names }: { holiday: HolidayInfo; campuses: CampusLike[]; names: NameMaps }) {
    if (holiday.places.length < 2) return null;
    const byCampus = new Map<number, string[]>();
    for (const p of holiday.places) {
        const label = [
            p.class_id != null ? names.classNameMap.get(p.class_id) : null,
            p.section_id != null ? names.sectionNameMap.get(p.section_id) : null,
        ].filter(Boolean).join(" · ") || "Whole campus";
        byCampus.set(p.campus_id, [...(byCampus.get(p.campus_id) ?? []), label]);
    }
    return (
        <div>
            <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Campuses and sections</p>
            <div className="flex flex-col gap-3 max-h-72 overflow-y-auto">
                {[...byCampus].map(([id, labels]) => (
                    <div key={id}>
                        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                            {campuses.find((c) => c.id === id)?.campus_name ?? "Campus"}
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                            {labels.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(", ")}
                        </p>
                    </div>
                ))}
            </div>
        </div>
    );
}

/** TAFSD-416: one step in a notice's life (GET admin/notice-board/:id/history). */
export type NoticeEvent = {
    id: number;
    action: string;
    by: string;
    at: string;
    /** Why it was rejected. */
    reason?: string | null;
    /** Full wording before and after an edit. */
    before?: { title: string | null; body: string } | null;
    after?: { title: string | null; body: string } | null;
    note?: string | null;
};

/** The bits of a GET /v1/campuses row the audience labels read. */
export type CampusLike = {
    id: number;
    campus_name?: string;
    offered_classes?: { id?: number; description: string; sections?: { id?: number; description: string }[] }[];
};

export type NameMaps = { classNameMap: Map<number, string>; sectionNameMap: Map<number, string> };

/** Class/section name lookup from the campuses payload. */
export function buildNameMaps(campuses: CampusLike[]): NameMaps {
    const classNameMap = new Map<number, string>();
    const sectionNameMap = new Map<number, string>();
    for (const c of campuses) {
        for (const oc of (c.offered_classes ?? [])) {
            if (oc.id) classNameMap.set(oc.id, oc.description);
            for (const s of (oc.sections ?? [])) {
                if (s.id) sectionNameMap.set(s.id, s.description);
            }
        }
    }
    return { classNameMap, sectionNameMap };
}

export function audienceBadges(post: Post, campuses: CampusLike[], { classNameMap, sectionNameMap }: NameMaps): { label: string; color: string }[] {
    const badges: { label: string; color: string }[] = [];
    // The places are listed under the notice; 61 section badges would bury it.
    const places = post.holiday && holidayPlacesLabel(post.holiday);
    if (places) return [{ label: places, color: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300" }];
    if (post.student_ccs?.length) {
        badges.push({ label: `Targeted: ${post.student_ccs.length} student${post.student_ccs.length > 1 ? "s" : ""}`, color: "bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300" });
    }
    if (!post.campus_ids.length && !post.class_ids.length && !post.section_ids.length && !post.student_statuses?.length && !post.academic_years?.length) {
        if (!post.student_ccs?.length) {
            badges.push({ label: "School-wide", color: "bg-zinc-200 dark:bg-zinc-700 text-zinc-500" });
        }
        return badges;
    }
    if (post.campus_ids.length) {
        for (const id of post.campus_ids) {
            const name = campuses.find(c => c.id === id)?.campus_name;
            if (name) badges.push({ label: name, color: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300" });
        }
    }
    if (post.class_ids.length) {
        for (const id of post.class_ids) {
            const name = classNameMap.get(id);
            if (name) badges.push({ label: name, color: "bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300" });
        }
    }
    if (post.section_ids.length) {
        for (const id of post.section_ids) {
            const name = sectionNameMap.get(id);
            if (name) badges.push({ label: name, color: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300" });
        }
    }
    if (post.student_statuses?.length) {
        for (const s of post.student_statuses) {
            const name = STATUS_OPTIONS.find(o => o.id === s)?.label;
            if (name) badges.push({ label: name, color: "bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300" });
        }
    }
    if (post.academic_years?.length) {
        for (const y of post.academic_years) {
            badges.push({ label: y, color: "bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300" });
        }
    }
    return badges;
}

/** Written, but its time hasn't come: no family sees it yet. */
export const isWaiting = (p: Post) => !!p.scheduled_for && p.status !== "REJECTED";

/** "29 Dec 2026, 8:00 am" */
const noticeTime = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

/** "29 Dec, 8:00 am", for the list. */
export const noticeShortTime = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });

/** "Goes out 29 Dec 2026, 8:00 am", with what it still waits for. */
export function goesOutLabel(p: Post): string {
    if (!p.scheduled_for) return "";
    const past = new Date(p.scheduled_for).getTime() <= Date.now();
    if (p.status === "REJECTED") return `Was set to go out ${noticeTime(p.scheduled_for)}`;
    if (p.status === "PENDING") return past ? "Goes out as soon as it is approved" : `Goes out ${noticeTime(p.scheduled_for)}, once approved`;
    return past ? "Going out within a minute" : `Goes out ${noticeTime(p.scheduled_for)}`;
}

/** "Awaiting approval" / "Rejected" chip. Renders nothing for a live post. */
export function ReviewStatusBadge({ status, size = "sm" }: { status?: NoticePostStatus; size?: "xs" | "sm" }) {
    if (status !== "PENDING" && status !== "REJECTED") return null;
    const cls = size === "xs" ? "text-[9px] rounded px-1 py-px" : "text-xs rounded-full px-2.5 py-0.5";
    return status === "PENDING" ? (
        <span className={`${cls} font-bold flex-shrink-0 text-amber-700 bg-amber-100 dark:bg-amber-900/40 dark:text-amber-300`}>
            {size === "xs" ? "AWAITING APPROVAL" : "Awaiting approval"}
        </span>
    ) : (
        <span className={`${cls} font-bold flex-shrink-0 text-rose-700 bg-rose-100 dark:bg-rose-900/40 dark:text-rose-300`}>
            {size === "xs" ? "REJECTED" : "Rejected"}
        </span>
    );
}
