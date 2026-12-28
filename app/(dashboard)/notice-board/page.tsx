"use client";

import { useState, useEffect, useRef, useCallback, Suspense } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import api from "@/lib/api";
import Link from "next/link";
import { Building2, GraduationCap, Layers, SlidersHorizontal, Pin, Pencil, Paperclip, FileText, Trash2, BarChart2, Plus, Upload, X, Eye, Calendar, Loader2, Search, ChevronDown, UserPlus, ScrollText, Play, ShieldCheck, Clock, Ban } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { getAcademicYears } from "@/lib/fee-utils";
import { auditLogsService, type AuditLog } from "@/lib/audit-logs.service";
import { formatAuditActor } from "@/lib/audit-actor";
import { useNoticeBoardAccess } from "@/hooks/use-notice-board-access";
import { useAppSelector } from "@/store/hooks";
import { VideoDemoModal } from "@/components/VideoDemoModal";
import { studentsService, type SimpleStudentSearchResult } from "@/lib/students.service";
import { StudentMatchReason, STUDENT_SEARCH_PLACEHOLDER } from "@/components/students/StudentMatchReason";
import { noticeBoardService } from "@/lib/notice-board.service";
import { FilterDropdown } from "@/components/filters/FilterDropdown";
import { toggleId as toggleFilterId, serializeIds } from "@/components/filters/filter-params";
import { useAppDispatch } from "@/store/hooks";
import { fetchClasses } from "@/src/store/slices/classesSlice";
import { fetchSections } from "@/src/store/slices/sectionsSlice";
import { STATUS_OPTIONS, type Post, type NoticeEvent, buildNameMaps, audienceBadges, ReviewStatusBadge, HolidayPlaces, holidayPlacesLabel, holidayShortDates, isWaiting, goesOutLabel, noticeShortTime } from "./notice-shared";

const DEFAULT_NOTICE_BOARD_DEMO_VIDEO_URL =
    "https://tafs-assets.sgp1.cdn.digitaloceanspaces.com/demos/notice-board/notice-board-demo.mp4";

const noticeBoardDemoVideoUrl =
    process.env.NEXT_PUBLIC_NOTICE_BOARD_DEMO_VIDEO_URL?.trim() || DEFAULT_NOTICE_BOARD_DEMO_VIDEO_URL;

const ACADEMIC_YEAR_OPTIONS = getAcademicYears(1, 2);

/** Posts the list cursor pages through: real (not holiday) posts that aren't pinned or waiting for their time (all on page 1). */
const isPagedPost = (p: Post) => typeof p.id === "number" && !p.is_pinned && !isWaiting(p);

/**
 * TAFSD-580: the next page starts after the last paged post the server sent
 * (it orders by posted_at, then id). Taken from the page as served, not from
 * the list on screen, which a post just written or unpinned here would skew.
 */
const nextCursorOf = (page: Post[]) => [...page].reverse().find(isPagedPost)?.id as number | undefined;

const isExpired = (p: Post) => !!p.expires_at && new Date(p.expires_at).getTime() <= Date.now();

/** A Date as the value a datetime-local input takes, in the viewer's zone. */
function toLocalInput(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface ReadStats {
    post_id: number;
    total_reached: number;
    total_read: number;
    targeted_reads?: { cc: number; full_name: string; gr_number: string; household_name?: string; read_at: string | null }[];
}

interface Campus {
    id: number;
    campus_name: string;
    campus_classes: { classes: { id: number; description: string }; campus_sections: { sections: { id: number; description: string } }[] }[];
}

type PanelMode = "list" | "compose" | "stats";

// TAFSD-429: useSearchParams (the ?post= link from a notification) needs a Suspense boundary.
export default function NoticeBoardPage() {
    return (
        <Suspense fallback={null}>
            <NoticeBoardContent />
        </Suspense>
    );
}

function NoticeBoardContent() {
    const access = useNoticeBoardAccess();
    const userId = useAppSelector((s) => s.auth.user?.id);
    // TAFSD-404: the poster may edit / delete their own notice until it is approved,
    // or (TAFSD-880) until a scheduled one goes out.
    const isOwnUnapproved = (p: Post) =>
        !!userId && p.posted_by === userId && p.status !== undefined && (p.status !== "APPROVED" || !!p.scheduled_for);
    // A holiday's name and dates belong to the calendar; only its pin changes here.
    const canEditContent = (p: Post) => !p.holiday && (
        (access.can("edit") && p.viewer_can_manage !== false) || (access.can("create") && isOwnUnapproved(p)));
    const canDeletePost = (p: Post) => p.holiday?.can_delete !== false && (
        (access.can("delete") && p.viewer_can_manage !== false) || (access.can("create") && isOwnUnapproved(p)));
    // TAFSD-553: one grant per student status; a superadmin holds them all.
    const allowedStatusOptions = STATUS_OPTIONS.filter(
        (o) => access.isSuperAdmin || access.can(`target.${o.id.toLowerCase()}`),
    );
    const [editDraft, setEditDraft] = useState<{ title: string; body: string; media: NoticeMedia[] } | null>(null);
    const [savingEdit, setSavingEdit] = useState(false);
    const [editUploading, setEditUploading] = useState(false);
    const editFileRef = useRef<HTMLInputElement>(null);
    const startEdit = (p: Post) =>
        setEditDraft({ title: p.title ?? "", body: p.body, media: postMedia(p) });
    const [posts, setPosts] = useState<Post[]>([]);
    const [loading, setLoading] = useState(true);
    // TAFSD-497: server-side search. `boardQuery` is what's typed, `activeQuery`
    // what the list was last loaded with (after a short pause in typing).
    const [boardQuery, setBoardQuery] = useState("");
    const [activeQuery, setActiveQuery] = useState("");
    const listAbortRef = useRef<AbortController | null>(null);
    const activeQueryRef = useRef("");
    activeQueryRef.current = activeQuery;
    // TAFSD-507: "My sent" and the campus / class / section filters, kept in the URL.
    const router = useRouter();
    const pathname = usePathname();
    const initialParams = useSearchParams();
    const idsFrom = (v: string | null) => (v ? v.split(",").map(Number).filter(Number.isInteger) : []);
    const [sentOnly, setSentOnly] = useState(initialParams.get("view") === "sent");
    const [campusFilter, setCampusFilter] = useState<number[]>(() => idsFrom(initialParams.get("campus_id")));
    const [classFilter, setClassFilter] = useState<number[]>(() => idsFrom(initialParams.get("class_id")));
    const [sectionFilter, setSectionFilter] = useState<number[]>(() => idsFrom(initialParams.get("section_id")));
    const [filtersOpen, setFiltersOpen] = useState(() => !!(initialParams.get("campus_id") || initialParams.get("class_id") || initialParams.get("section_id")));
    const placementCount = campusFilter.length + classFilter.length + sectionFilter.length;
    const listFilters = { mine: sentOnly, campusIds: campusFilter, classIds: classFilter, sectionIds: sectionFilter };
    const listFiltersRef = useRef(listFilters);
    listFiltersRef.current = listFilters;
    const filterKey = JSON.stringify(listFilters);
    const dispatch = useAppDispatch();
    const { items: classItems } = useAppSelector((st) => st.classes);
    const { items: sectionItems } = useAppSelector((st) => st.sections);
    const [hasMore, setHasMore] = useState(false);
    const nextCursorRef = useRef<number | undefined>(undefined);
    const [loadingMore, setLoadingMore] = useState(false);
    const [panelMode, setPanelMode] = useState<PanelMode>("list");
    const [selectedPost, setSelectedPost] = useState<Post | null>(null);
    const [readStats, setReadStats] = useState<ReadStats | null>(null);
    const [activityLogs, setActivityLogs] = useState<NoticeEvent[]>([]);
    const [campuses, setCampuses] = useState<any[]>([]);

    // Compose state
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [selectedCampusIds, setSelectedCampusIds] = useState<number[]>([]);
    const [selectedClassIds, setSelectedClassIds] = useState<number[]>([]);
    const [selectedSectionIds, setSelectedSectionIds] = useState<number[]>([]);
    const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
    const [selectedAcademicYears, setSelectedAcademicYears] = useState<string[]>([]);
    const [isPinned, setIsPinned] = useState(false);
    // TAFSD-457: expiry is an explicit choice; "never" posts stay until removed.
    const [expiryMode, setExpiryMode] = useState<"never" | "on">("never");
    const [expiresAt, setExpiresAt] = useState("");
    const [uploadedMedia, setUploadedMedia] = useState<{ url: string; type: string; name: string }[]>([]);
    const [notificationOnly, setNotificationOnly] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    // Student targeting state
    const [studentTargetOpen, setStudentTargetOpen] = useState(false);
    const [studentSearchQuery, setStudentSearchQuery] = useState("");
    const [studentSearchResults, setStudentSearchResults] = useState<SimpleStudentSearchResult[]>([]);
    const [selectedStudents, setSelectedStudents] = useState<{ cc: number; full_name: string; gr_number: string }[]>([]);
    const [searchingStudents, setSearchingStudents] = useState(false);
    const [ccPasteText, setCcPasteText] = useState("");
    const searchTimerRef = useRef<NodeJS.Timeout | null>(null);
    const [isDemoOpen, setIsDemoOpen] = useState(false);
    const [pendingCount, setPendingCount] = useState<number | null>(null);
    const needsApproval = !access.isSuperAdmin;
    const expiryMissing = expiryMode === "on" && (!expiresAt || new Date(expiresAt).getTime() <= Date.now());
    const [sendMode, setSendMode] = useState<"now" | "later">("now");
    const [sendAt, setSendAt] = useState("");
    const sendAtMissing = sendMode === "later" && (!sendAt || new Date(sendAt).getTime() <= Date.now());
    const expiresBeforeSend = sendMode === "later" && !sendAtMissing && expiryMode === "on" && !expiryMissing
        && new Date(expiresAt).getTime() <= new Date(sendAt).getTime();

    useEffect(() => {
        fetchCampuses();
        dispatch(fetchClasses());
        dispatch(fetchSections());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // TAFSD-507: a filter change reloads at once and is written to the URL.
    const firstFilterRun = useRef(true);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const put = (k: string, v: string | undefined) => (v ? params.set(k, v) : params.delete(k));
        put("view", sentOnly ? "sent" : undefined);
        put("campus_id", serializeIds(campusFilter));
        put("class_id", serializeIds(classFilter));
        put("section_id", serializeIds(sectionFilter));
        const qs = params.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        if (firstFilterRun.current) {
            firstFilterRun.current = false;
            return;
        }
        void fetchPosts(activeQueryRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filterKey]);

    // Reload the list whenever the search settles (and once on first load).
    useEffect(() => {
        const q = boardQuery.trim();
        const t = setTimeout(() => {
            setActiveQuery(q);
            void fetchPosts(q);
        }, q === activeQuery ? 0 : 350);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [boardQuery]);

    // TAFSD-429: a notification links here as ?post=<id>; open that post's
    // panel (status, rejection reason, edit history) once the list is in.
    const searchParams = useSearchParams();
    const linkedPostId = Number(searchParams.get("post")) || null;
    const openedLinkRef = useRef<number | null>(null);
    useEffect(() => {
        if (!linkedPostId || loading || openedLinkRef.current === linkedPostId) return;
        openedLinkRef.current = linkedPostId;
        const post = posts.find(p => p.id === linkedPostId);
        if (post) void loadStats(post);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [linkedPostId, loading, posts]);

    useEffect(() => {
        if (!access.isSuperAdmin) return;
        api.get("v1/admin/notice-board/review/count")
            .then(res => setPendingCount(res.data?.pending ?? 0))
            .catch(() => setPendingCount(null));
    }, [access.isSuperAdmin]);

    async function fetchPosts(q = activeQuery) {
        // A newer search replaces an older one still in flight.
        listAbortRef.current?.abort();
        const ctrl = new AbortController();
        listAbortRef.current = ctrl;
        setLoading(true);
        try {
            const page = (await noticeBoardService.listPosts({ q, ...listFiltersRef.current }, ctrl.signal)) as Post[];
            if (ctrl.signal.aborted) return;
            setPosts(page);
            nextCursorRef.current = nextCursorOf(page);
            setHasMore(nextCursorRef.current !== undefined);
        } catch (err) {
            if (!ctrl.signal.aborted) throw err;
        } finally {
            if (!ctrl.signal.aborted) setLoading(false);
        }
    }

    // TAFSD-457: pinned posts all come on the first page; later pages are
    // unpinned posts older than the last one loaded, with the holiday notices
    // that fall among them (TAFSD-580), so appending keeps the board in order.
    async function loadMorePosts() {
        const cursor = nextCursorRef.current;
        if (cursor === undefined) return;
        setLoadingMore(true);
        try {
            const q = activeQuery;
            const key = JSON.stringify(listFiltersRef.current);
            const page = (await noticeBoardService.listPosts({ cursor, q, ...listFiltersRef.current })) as Post[];
            // the search or filters changed meanwhile
            if (q !== activeQueryRef.current || key !== JSON.stringify(listFiltersRef.current)) return;
            setPosts(prev => {
                const seen = new Set(prev.map(p => p.id));
                return [...prev, ...page.filter(p => !seen.has(p.id))];
            });
            nextCursorRef.current = nextCursorOf(page);
            setHasMore(nextCursorRef.current !== undefined);
        } finally {
            setLoadingMore(false);
        }
    }

    async function fetchCampuses() {
        try {
            const res = await api.get("v1/campuses");
            setCampuses(Array.isArray(res.data) ? res.data : res.data?.data ?? []);
        } catch {}
    }

    async function loadStats(post: Post) {
        setSelectedPost(post);
        setEditDraft(null);
        setReadStats(null);
        setActivityLogs([]);
        setPanelMode("stats");
        if (post.viewer_can_manage !== false) {
            try {
                const res = await api.get(`v1/admin/notice-board/${post.id}/reads`);
                setReadStats(res.data);
            } catch {}
        }
        await loadHistory(post);
    }

    // TAFSD-416: a notice's own history (rejection reasons, full before/after
    // of edits) — its author can read it without activity-log access.
    async function loadHistory(post: Post) {
        try {
            if (String(post.id).startsWith("holiday-")) {
                const logs = await auditLogsService.list({ entity_type: "NOTICE", entity_id: String(post.id), limit: 20 });
                setActivityLogs((logs.data ?? []).map((l: AuditLog) => ({ id: l.id, action: l.action, by: formatAuditActor(l), at: l.changed_at, note: l.note })));
            } else {
                const res = await api.get(`v1/admin/notice-board/${post.id}/history`);
                setActivityLogs([...(res.data?.events ?? [])].reverse());
            }
        } catch {
            setActivityLogs([]);
        }
    }

    async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
        if (!access.can("create")) return;
        const files = Array.from(e.target.files ?? []);
        if (!files.length) return;
        setUploading(true);
        try {
            for (const file of files) {
                const form = new FormData();
                form.append("file", file);
                const res = await api.post("v1/admin/notice-board/upload", form, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
                setUploadedMedia(prev => [...prev, { url: res.data.url, type: res.data.type, name: file.name }]);
            }
        } finally {
            setUploading(false);
            if (fileRef.current) fileRef.current.value = "";
        }
    }

    async function handleSubmit() {
        if (!body.trim()) return;
        if (!access.can("create")) return;
        if (audienceMissing || expiryMissing || sendAtMissing || expiresBeforeSend) return;
        setSubmitting(true);
        try {
            const res = await api.post("v1/admin/notice-board", {
                title: title.trim() || undefined,
                body: body.trim(),
                campus_ids: selectedCampusIds,
                class_ids: selectedClassIds,
                section_ids: selectedSectionIds,
                student_statuses: selectedStatuses,
                academic_years: selectedAcademicYears,
                student_ccs: selectedStudents.map(s => s.cc),
                media_urls: uploadedMedia.map(m => m.url),
                media_types: uploadedMedia.map(m => m.type),
                is_pinned: isPinned,
                notification_only: notificationOnly,
                // datetime-local has no zone; send the instant as the poster meant it.
                expires_at: expiryMode === "on" && expiresAt ? new Date(expiresAt).toISOString() : undefined,
                ...(sendMode === "later" ? { scheduled_for: new Date(sendAt).toISOString() } : {}),
            });
            setPosts(prev => [res.data, ...prev]);
            resetCompose();
            setPanelMode("list");
        } catch (err) {
            alert((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Could not post the notice.");
        } finally {
            setSubmitting(false);
        }
    }

    async function togglePin(post: Post) {
        if (!access.can("edit")) return;
        const nextPinned = !post.is_pinned;
        await api.patch(`v1/admin/notice-board/${post.id}`, { is_pinned: nextPinned });
        setPosts(prev => prev.map(p => p.id === post.id ? { ...p, is_pinned: nextPinned } : p));
        setSelectedPost(prev => prev && prev.id === post.id ? { ...prev, is_pinned: nextPinned } : prev);
    }

    async function saveExpiry(post: Post, expires: string | null) {
        if (!access.can("edit")) return;
        try {
            await api.patch(`v1/admin/notice-board/${post.id}`, { expires_at: expires });
            setPosts(prev => prev.map(p => p.id === post.id ? { ...p, expires_at: expires } : p));
            setSelectedPost(prev => prev && prev.id === post.id ? { ...prev, expires_at: expires } : prev);
            loadHistory(post);
        } catch (err) {
            alert((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Could not change the expiry.");
        }
    }

    /** TAFSD-880: move a waiting notice to another time; null = send now, or as soon as it is approved. */
    async function saveSchedule(post: Post, scheduledFor: string | null) {
        const mine = !(access.can("edit") && post.viewer_can_manage !== false) && isOwnUnapproved(post);
        try {
            const res = await api.patch(`v1/admin/notice-board/${post.id}${mine ? "/mine" : ""}`, { scheduled_for: scheduledFor });
            const patch = { scheduled_for: res.data.scheduled_for as string | null, posted_at: res.data.posted_at as string, status: res.data.status as Post["status"] };
            setPosts(prev => prev.map(p => p.id === post.id ? { ...p, ...patch } : p));
            setSelectedPost(prev => prev && prev.id === post.id ? { ...prev, ...patch } : prev);
            loadHistory(post);
        } catch (err) {
            alert((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Could not change when it goes out.");
        }
    }

    async function deletePost(post: Post) {
        if (!canDeletePost(post)) return;
        if (!confirm(`Delete "${post.title || "this post"}"?${isWaiting(post) ? " It won't be sent to families." : ""}`)) return;
        // Without the delete permission, your own unapproved notice goes through /mine.
        const mine = !access.can("delete") && isOwnUnapproved(post);
        await api.delete(`v1/admin/notice-board/${post.id}${mine ? "/mine" : ""}`);
        setPosts(prev => prev.filter(p => p.id !== post.id));
        if (selectedPost?.id === post.id) setPanelMode("list");
    }

    // TAFSD-405: add files to the notice being edited (same upload as compose).
    async function handleEditUpload(e: React.ChangeEvent<HTMLInputElement>) {
        const files = Array.from(e.target.files ?? []);
        if (!files.length || !access.can("create")) return;
        setEditUploading(true);
        try {
            for (const file of files) {
                const form = new FormData();
                form.append("file", file);
                const res = await api.post("v1/admin/notice-board/upload", form, {
                    headers: { "Content-Type": "multipart/form-data" },
                });
                setEditDraft((d) => d && { ...d, media: [...d.media, { url: res.data.url, type: res.data.type }] });
            }
        } catch (err) {
            alert((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Could not upload the file.");
        } finally {
            setEditUploading(false);
            if (editFileRef.current) editFileRef.current.value = "";
        }
    }

    async function saveEdit(post: Post) {
        if (!editDraft || !canEditContent(post)) return;
        if (!editDraft.body.trim()) return;
        setSavingEdit(true);
        try {
            const mine = !access.can("edit") && isOwnUnapproved(post);
            const res = await api.patch(`v1/admin/notice-board/${post.id}${mine ? "/mine" : ""}`, {
                title: editDraft.title.trim() || undefined,
                body: editDraft.body,
                media_urls: editDraft.media.map((m) => m.url),
                media_types: editDraft.media.map((m) => m.type),
            });
            const patch = {
                title: editDraft.title.trim() || null,
                body: editDraft.body,
                media_urls: editDraft.media.map((m) => m.url),
                media_types: editDraft.media.map((m) => m.type),
                ...(res.data?.status ? { status: res.data.status as Post["status"] } : {}),
            };
            setPosts(prev => prev.map(p => p.id === post.id ? { ...p, ...patch } : p));
            setSelectedPost(prev => prev && prev.id === post.id ? { ...prev, ...patch } : prev);
            setEditDraft(null);
            loadHistory(post);
        } catch (err) {
            alert((err as { response?: { data?: { message?: string } } }).response?.data?.message || "Could not save the notice.");
        } finally {
            setSavingEdit(false);
        }
    }

    function resetCompose() {
        setTitle(""); setBody(""); setSelectedCampusIds([]); setSelectedClassIds([]);
        setSelectedSectionIds([]); setSelectedStatuses([]); setSelectedAcademicYears([]);
        setIsPinned(false); setNotificationOnly(false);
        setExpiryMode("never"); setExpiresAt(""); setSendMode("now"); setSendAt(""); setUploadedMedia([]);
        setSelectedStudents([]); setStudentSearchQuery(""); setStudentSearchResults([]);
        setCcPasteText(""); setStudentTargetOpen(false);
    }

    const searchStudents = useCallback((q: string) => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        const term = q.trim();
        if (term.length < 2) { setStudentSearchResults([]); return; }
        searchTimerRef.current = setTimeout(async () => {
            setSearchingStudents(true);
            try {
                setStudentSearchResults(await studentsService.searchSimple({ q: term }));
            } catch { setStudentSearchResults([]); }
            finally { setSearchingStudents(false); }
        }, 300);
    }, []);

    function addStudent(s: { cc: number; full_name: string; gr_number: string }) {
        if (selectedStudents.some(x => x.cc === s.cc)) return;
        setSelectedStudents(prev => [...prev, s]);
        // Student targeting is exclusive — clear campus/class/section/status/academic year.
        setSelectedCampusIds([]);
        setSelectedClassIds([]);
        setSelectedSectionIds([]);
        setSelectedStatuses([]);
        setSelectedAcademicYears([]);
        setStudentSearchQuery("");
        setStudentSearchResults([]);
    }

    function removeStudent(cc: number) {
        setSelectedStudents(prev => prev.filter(s => s.cc !== cc));
    }

    async function parseCcPaste() {
        const raw = ccPasteText.split(/[,\n\r]+/).map(s => s.trim()).filter(Boolean);
        const ccs = raw.map(Number).filter(n => Number.isInteger(n) && n > 0);
        const newCcs = ccs.filter(cc => !selectedStudents.some(s => s.cc === cc));
        if (!newCcs.length) return;
        const resolved: { cc: number; full_name: string; gr_number: string }[] = [];
        for (const cc of newCcs) {
            try {
                const res = await api.get("/v1/students/search-simple", { params: { q: String(cc) } });
                const list = res.data?.data ?? res.data ?? [];
                const match = list.find((s: any) => s.cc === cc);
                if (match) resolved.push(match);
                else resolved.push({ cc, full_name: `C.C. # ${cc}`, gr_number: "" });
            } catch {
                resolved.push({ cc, full_name: `C.C. # ${cc}`, gr_number: "" });
            }
        }
        setSelectedStudents(prev => [...prev, ...resolved]);
        setSelectedCampusIds([]);
        setSelectedClassIds([]);
        setSelectedSectionIds([]);
        setSelectedStatuses([]);
        setSelectedAcademicYears([]);
        setCcPasteText("");
    }

    const nameMaps = buildNameMaps(campuses);
    const { classNameMap, sectionNameMap } = nameMaps;

    function scopeLabel(post: Post) {
        const places = post.holiday && holidayPlacesLabel(post.holiday);
        if (places) return places;
        if (post.student_ccs?.length) {
            return `${post.student_ccs.length} Student${post.student_ccs.length > 1 ? "s" : ""} Targeted`;
        }
        if (!post.campus_ids.length && !post.class_ids.length && !post.section_ids.length && !post.student_statuses?.length && !post.academic_years?.length) return "School-wide";
        const parts: string[] = [];
        if (post.campus_ids.length) {
            const names = campuses.filter(c => post.campus_ids.includes(c.id)).map((c: any) => c.campus_name);
            parts.push(names.join(", "));
        }
        if (post.class_ids.length) {
            const names = post.class_ids.map(id => classNameMap.get(id)).filter(Boolean);
            if (names.length) parts.push(names.join(", "));
        }
        if (post.section_ids.length) {
            const names = post.section_ids.map(id => sectionNameMap.get(id)).filter(Boolean);
            if (names.length) parts.push(names.join(", "));
        }
        if (post.student_statuses?.length) {
            const names = post.student_statuses.map(s => STATUS_OPTIONS.find(o => o.id === s)?.label).filter(Boolean);
            if (names.length) parts.push(names.join(", "));
        }
        if (post.academic_years?.length) {
            parts.push(post.academic_years.join(", "));
        }
        return parts.join(" · ") || "Targeted";
    }

    function scopeBadges(post: Post) {
        return audienceBadges(post, campuses, nameMaps);
    }

    // Live scope preview in compose
    function composeScopeLabel() {
        if (selectedStudents.length === 1) {
            const s = selectedStudents[0];
            return `Only ${s.full_name} (${s.cc}) — not school-wide`;
        }
        if (selectedStudents.length > 1) {
            return `Only ${selectedStudents.length} selected students — not school-wide`;
        }
        if (!selectedStatuses.length || !selectedAcademicYears.length)
            return "Choose at least one student status and one academic year";
        const parts: string[] = [];
        parts.push(
            selectedCampusIds.length
                ? campuses.filter(c => selectedCampusIds.includes(c.id)).map((c: any) => c.campus_name).join(", ")
                : "All campuses",
        );
        if (selectedStatuses.length) {
            const names = selectedStatuses.map(s => STATUS_OPTIONS.find(o => o.id === s)?.label).filter(Boolean);
            parts.push(names.join(", "));
        }
        if (selectedAcademicYears.length) {
            parts.push(selectedAcademicYears.join(", "));
        }
        return `Families in: ${parts.join(" · ") || "selected scope"}`;
    }

    // TAFSD-553: an audience notice names at least one status and one academic year.
    // Notices to named students skip both; the server checks each student's status.
    const audienceMissing =
        selectedStudents.length === 0 && (selectedStatuses.length === 0 || selectedAcademicYears.length === 0);

    // Derive available classes for selected campuses
    const availableClasses = campuses
        .filter(c => selectedCampusIds.includes(c.id))
        .flatMap((c: any) => (c.offered_classes ?? []).map((oc: any) => ({ id: oc.id, name: oc.description })))
        .filter((c: any) => c.id)
        .filter((c, i, arr) => arr.findIndex(x => x.id === c.id) === i);

    const availableSections = campuses
        .filter(c => selectedCampusIds.includes(c.id))
        .flatMap((c: any) => (c.offered_classes ?? [])
            .filter((oc: any) => selectedClassIds.includes(oc.id))
            .flatMap((oc: any) => (oc.sections ?? []).map((s: any) => ({ id: s.id, name: s.description }))))
        .filter((s: any) => s.id)
        .filter((s, i, arr) => arr.findIndex(x => x.id === s.id) === i);

    function toggleId(arr: number[], id: number, setter: (v: number[]) => void) {
        setter(arr.includes(id) ? arr.filter(x => x !== id) : [...arr, id]);
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-end">
                <button
                    type="button"
                    onClick={() => setIsDemoOpen(true)}
                    className="flex items-center gap-1.5 px-4 h-9 text-[11px] font-bold text-zinc-700 bg-white border border-zinc-200 rounded-xl hover:bg-zinc-50 transition-colors shrink-0 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
                >
                    <Play className="h-3.5 w-3.5" />
                    DEMO
                </button>
            </div>
        <div className="h-[calc(100vh-200px)] flex gap-6">
            {/* Left: post list */}
            <div className="w-80 flex-shrink-0 flex flex-col bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                    <span className="font-bold text-zinc-800 dark:text-zinc-100 text-sm">Notice Board</span>
                    <div className="flex items-center gap-2">
                    {access.isSuperAdmin && (
                        <Link
                            href="/notice-board/review"
                            className="flex items-center gap-1.5 text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 px-3 py-1.5 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors"
                        >
                            <ShieldCheck className="h-3.5 w-3.5" /> Review
                            {!!pendingCount && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-black flex items-center justify-center">{pendingCount}</span>
                            )}
                        </Link>
                    )}
                    {access.can("create") && (
                        <button
                            onClick={() => { resetCompose(); setPanelMode("compose"); }}
                            className="flex items-center gap-1.5 text-xs font-semibold bg-primary text-white px-3 py-1.5 rounded-lg hover:opacity-90 transition-opacity"
                        >
                            <Plus className="h-3.5 w-3.5" /> New Post
                        </button>
                    )}
                    </div>
                </div>
                <div className="px-3 py-2 border-b border-zinc-100 dark:border-zinc-800 space-y-2">
                    <div className="flex items-center gap-2">
                        <div role="tablist" aria-label="Which notices" className="flex flex-1 p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-900">
                            {([["all", "All notices"], ["sent", "My sent"]] as const).map(([id, label]) => {
                                const on = (id === "sent") === sentOnly;
                                return (
                                    <button
                                        key={id}
                                        type="button"
                                        role="tab"
                                        aria-selected={on}
                                        onClick={() => setSentOnly(id === "sent")}
                                        className={`flex-1 h-7 rounded-md text-[11px] font-bold transition-colors ${on ? "bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"}`}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                        <button
                            type="button"
                            onClick={() => setFiltersOpen((o) => !o)}
                            aria-expanded={filtersOpen}
                            className={`flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-bold transition-colors ${placementCount ? "border-primary/40 bg-primary/5 text-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900"}`}
                        >
                            <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
                            {placementCount > 0 && <span className="min-w-[16px] h-4 px-1 rounded-full bg-primary text-white text-[9px] flex items-center justify-center">{placementCount}</span>}
                        </button>
                    </div>
                    {filtersOpen && (
                        <div className="space-y-2 rounded-xl border border-zinc-100 dark:border-zinc-800 p-2">
                            <FilterDropdown label="Campus" icon={Building2} value={campusFilter} options={campuses.map((c: { id: number; campus_name: string }) => ({ id: c.id, label: c.campus_name }))} placeholder="All campuses" onToggle={(id) => setCampusFilter((v) => toggleFilterId(v, id))} onClear={() => setCampusFilter([])} />
                            <FilterDropdown label="Class" icon={GraduationCap} value={classFilter} options={classItems.map((c: { id: number; description: string }) => ({ id: c.id, label: c.description }))} placeholder="All classes" onToggle={(id) => setClassFilter((v) => toggleFilterId(v, id))} onClear={() => setClassFilter([])} />
                            <FilterDropdown label="Section" icon={Layers} value={sectionFilter} options={sectionItems.map((x: { id: number; description: string }) => ({ id: x.id, label: x.description }))} placeholder="All sections" onToggle={(id) => setSectionFilter((v) => toggleFilterId(v, id))} onClear={() => setSectionFilter([])} />
                            <div className="flex items-center justify-between gap-2 px-1">
                                <p className="text-[10px] text-zinc-400">Shows notices that reached a student there, including school-wide ones.</p>
                                {placementCount > 0 && (
                                    <button type="button" onClick={() => { setCampusFilter([]); setClassFilter([]); setSectionFilter([]); }} className="shrink-0 text-[10px] font-black uppercase tracking-widest text-primary hover:underline">
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-400" />
                        <input
                            type="search"
                            value={boardQuery}
                            onChange={(e) => setBoardQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Escape") setBoardQuery(""); }}
                            placeholder="Search C.C. #, G.R. #, family, class, title or text"
                            aria-label="Search notices"
                            className="w-full h-8 pl-8 pr-8 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 outline-none focus:ring-2 focus:ring-primary/20 [&::-webkit-search-cancel-button]:hidden"
                        />
                        {boardQuery && (
                            <button
                                type="button"
                                onClick={() => setBoardQuery("")}
                                aria-label="Clear search"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                    {(activeQuery || placementCount > 0 || sentOnly) && !loading && (
                        <p className="text-[10px] font-semibold text-zinc-500">
                            {posts.length} notice{posts.length === 1 ? "" : "s"}{hasMore ? " so far" : ""}
                            {activeQuery ? <> for &ldquo;{activeQuery}&rdquo;</> : null}
                            {sentOnly ? " sent by you" : null}
                            {placementCount ? " in the chosen filters" : null}
                        </p>
                    )}
                </div>
                <div className="flex-1 overflow-y-auto">
                    {loading || boardQuery.trim() !== activeQuery ? (
                        <div className="flex items-center justify-center h-32 gap-2 text-xs text-zinc-400">
                            <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
                            {boardQuery.trim() ? "Searching…" : null}
                        </div>
                    ) : posts.length === 0 ? (
                        <p className="text-center text-zinc-400 text-sm py-12 px-4">
                            {activeQuery ? <>No notices match &ldquo;{activeQuery}&rdquo;.</> : sentOnly ? "You haven't sent any notices yet." : placementCount ? "No notices reached those filters." : "No posts yet."}
                        </p>
                    ) : posts.map(post => (
                        <div
                            key={post.id}
                            onClick={() => loadStats(post)}
                            className={`p-4 border-b border-zinc-100 dark:border-zinc-800 cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors ${selectedPost?.id === post.id ? "bg-zinc-50 dark:bg-zinc-900" : ""}`}
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                        {post.is_pinned && <Pin className="h-3 w-3 text-primary flex-shrink-0" />}
                                        {isExpired(post) && <span className="text-[9px] font-bold text-zinc-500 bg-zinc-100 dark:bg-zinc-800 rounded px-1 py-px flex-shrink-0">EXPIRED</span>}
                                        {post.notification_only && <span className="text-[9px] font-bold text-orange-600 bg-orange-100 dark:bg-orange-900/40 dark:text-orange-300 rounded px-1 py-px flex-shrink-0">NOTIF ONLY</span>}
                                        {isWaiting(post) && <span className="text-[9px] font-bold text-primary bg-primary/10 rounded px-1 py-px flex-shrink-0">SCHEDULED</span>}
                                        <ReviewStatusBadge status={post.status} size="xs" />
                                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 min-w-0 truncate">{scopeLabel(post)}</span>
                                    </div>
                                    {post.title && <p className="text-sm font-bold text-zinc-800 dark:text-zinc-100 truncate">{post.title}</p>}
                                    <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5">{post.body}</p>
                                </div>
                                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                                    <span className="text-xs text-zinc-400">{post.holiday ? holidayShortDates(post.holiday) : isWaiting(post) ? noticeShortTime(post.scheduled_for!) : formatDistanceToNow(new Date(post.posted_at), { addSuffix: true })}</span>
                                    {typeof post.total_reached === "number" ? (
                                        <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                                            {post._count?.post_reads ?? 0}/{post.total_reached} read
                                        </span>
                                    ) : post.student_ccs && post.student_ccs.length > 0 ? (
                                        (post._count?.post_reads ?? 0) > 0 ? (
                                            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded">READ</span>
                                        ) : (
                                            <span className="text-[10px] font-bold text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-1.5 py-0.5 rounded">UNREAD</span>
                                        )
                                    ) : (
                                        <span className="text-xs text-zinc-400">{post._count?.post_reads ?? 0} read</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                    {!loading && hasMore && (
                        <button
                            type="button"
                            onClick={loadMorePosts}
                            disabled={loadingMore}
                            className="w-full py-3 text-xs font-semibold text-primary hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-50 flex items-center justify-center gap-2"
                        >
                            {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            Load older posts
                        </button>
                    )}
                </div>
            </div>

            {/* Right: compose / stats panel */}
            <div className="flex-1 bg-white dark:bg-zinc-950 rounded-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col">
                {panelMode === "list" && (
                    <div className="flex-1 flex items-center justify-center text-zinc-400 text-sm flex-col gap-3">
                        <Eye className="h-10 w-10 opacity-20" />
                        <p>Select a post to view analytics, or create a new one.</p>
                    </div>
                )}

                {panelMode === "compose" && (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                            <span className="font-bold text-zinc-800 dark:text-zinc-100">New Post</span>
                            <button onClick={() => setPanelMode("list")} className="text-zinc-400 hover:text-zinc-600">
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
                            {/* 1. Write */}
                            <div className="flex flex-col gap-3">
                                <input
                                    value={title}
                                    onChange={e => setTitle(e.target.value)}
                                    placeholder="Title (optional)"
                                    className="w-full border border-zinc-200 dark:border-zinc-700 rounded-xl px-4 py-2.5 text-sm font-semibold bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                                />
                                <textarea
                                    value={body}
                                    onChange={e => setBody(e.target.value)}
                                    placeholder="Write your notice here…"
                                    rows={5}
                                    className="w-full border border-zinc-200 dark:border-zinc-700 rounded-xl px-4 py-2.5 text-sm bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                                />
                            </div>

                            {/* 2. Attach */}
                            <div>
                                <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Attachments</p>
                                <div
                                    className="border-2 border-dashed border-zinc-200 dark:border-zinc-700 rounded-xl p-4 text-center cursor-pointer hover:border-primary/50 transition-colors"
                                    onClick={() => fileRef.current?.click()}
                                >
                                    {uploading ? (
                                        <Loader2 className="h-5 w-5 animate-spin text-zinc-400 mx-auto" />
                                    ) : (
                                        <>
                                            <Upload className="h-5 w-5 text-zinc-300 mx-auto mb-1" />
                                            <p className="text-xs text-zinc-400">Click or drag to attach images, videos, or PDFs</p>
                                        </>
                                    )}
                                </div>
                                <input ref={fileRef} type="file" multiple accept="image/*,video/*,application/pdf" className="hidden" onChange={handleUpload} />
                                {uploadedMedia.length > 0 && (
                                    <div className="flex flex-wrap gap-2 mt-2">
                                        {uploadedMedia.map((m, i) => (
                                            <div key={i} className="flex items-center gap-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-lg px-2.5 py-1.5 text-xs">
                                                <span className="truncate max-w-[120px]">{m.name}</span>
                                                <button onClick={() => setUploadedMedia(prev => prev.filter((_, j) => j !== i))}>
                                                    <X className="h-3.5 w-3.5 text-zinc-400" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* 3. Scope */}
                            <div>
                                <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Scope</p>
                                <div className="flex flex-col gap-3">
                                    <div>
                                        <p className="text-xs text-zinc-500 mb-1">Campus</p>
                                        <div className="flex flex-wrap gap-2">
                                            {campuses.map((c: any) => (
                                                <button
                                                    key={c.id}
                                                    onClick={() => toggleId(selectedCampusIds, c.id, v => { setSelectedCampusIds(v); setSelectedClassIds([]); setSelectedSectionIds([]); })}
                                                    className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${selectedCampusIds.includes(c.id) ? "bg-primary text-white border-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-primary/50"}`}
                                                >
                                                    {c.campus_name}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    {selectedCampusIds.length > 0 && availableClasses.length > 0 && (
                                        <div>
                                            <p className="text-xs text-zinc-500 mb-1">Class</p>
                                            <div className="flex flex-wrap gap-2">
                                                {availableClasses.map((c: any) => (
                                                    <button
                                                        key={c.id}
                                                        onClick={() => toggleId(selectedClassIds, c.id, v => { setSelectedClassIds(v); setSelectedSectionIds([]); })}
                                                        className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${selectedClassIds.includes(c.id) ? "bg-primary text-white border-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-primary/50"}`}
                                                    >
                                                        {c.name}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                    {selectedCampusIds.length > 0 && selectedClassIds.length > 0 && availableSections.length > 0 && (
                                        <div>
                                            <p className="text-xs text-zinc-500 mb-1">Section</p>
                                            <div className="flex flex-wrap gap-2">
                                                {availableSections.map((s: any) => (
                                                    <button
                                                        key={s.id}
                                                        onClick={() => toggleId(selectedSectionIds, s.id, setSelectedSectionIds)}
                                                        className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${selectedSectionIds.includes(s.id) ? "bg-primary text-white border-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-primary/50"}`}
                                                    >
                                                        {s.name}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                    <div>
                                        <p className="text-xs text-zinc-500 mb-1">
                                            Student Status <span className="text-rose-500">*</span>
                                            <span className="text-zinc-400"> — pick one or more</span>
                                        </p>
                                        {allowedStatusOptions.length === 0 ? (
                                            <p className="text-xs text-rose-600">
                                                You don&apos;t have permission to send notices to any student status. Ask an admin to grant one in People &amp; Access.
                                            </p>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                {allowedStatusOptions.map(s => (
                                                    <button
                                                        key={s.id}
                                                        onClick={() => setSelectedStatuses(prev => prev.includes(s.id) ? prev.filter(x => x !== s.id) : [...prev, s.id])}
                                                        className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${selectedStatuses.includes(s.id) ? "bg-primary text-white border-primary" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-primary/50"}`}
                                                    >
                                                        {s.label}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                    <div className="max-w-xs">
                                        <FilterDropdown<string>
                                            label="Academic Year *"
                                            icon={Calendar}
                                            hint="pick one or more"
                                            value={selectedAcademicYears}
                                            options={ACADEMIC_YEAR_OPTIONS.map(y => ({ id: y, label: y }))}
                                            placeholder="Choose academic years"
                                            onToggle={(y) => setSelectedAcademicYears(prev => prev.includes(y) ? prev.filter(x => x !== y) : [...prev, y])}
                                            onClear={() => setSelectedAcademicYears([])}
                                            onSetValue={setSelectedAcademicYears}
                                        />
                                    </div>
                                    <p className="text-xs text-primary font-medium">
                                        Will be visible to: {composeScopeLabel()}
                                    </p>
                                </div>
                            </div>

                            {/* 3b. Student targeting */}
                            <div>
                                <button
                                    type="button"
                                    onClick={() => setStudentTargetOpen(prev => !prev)}
                                    className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-wider hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors"
                                >
                                    <UserPlus className="h-3.5 w-3.5" />
                                    Target specific students
                                    {selectedStudents.length > 0 && (
                                        <span className="bg-primary/10 text-primary font-black text-[10px] rounded-full px-2 py-0.5">
                                            {selectedStudents.length}
                                        </span>
                                    )}
                                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${studentTargetOpen ? "rotate-180" : ""}`} />
                                </button>

                                {studentTargetOpen && (
                                    <div className="mt-3 flex flex-col gap-3">
                                        {/* Search */}
                                        <div className="relative">
                                            <div className="flex items-center gap-2 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2">
                                                <Search className="h-4 w-4 text-zinc-400 flex-shrink-0" />
                                                <input
                                                    value={studentSearchQuery}
                                                    onChange={e => { setStudentSearchQuery(e.target.value); searchStudents(e.target.value); }}
                                                    placeholder={STUDENT_SEARCH_PLACEHOLDER}
                                                    className="flex-1 text-sm bg-transparent outline-none"
                                                />
                                                {searchingStudents && <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />}
                                            </div>
                                            {studentSearchResults.length > 0 && (
                                                <div className="absolute z-10 top-full left-0 right-0 mt-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-lg overflow-hidden">
                                                    {studentSearchResults.map(s => (
                                                        <button
                                                            key={s.cc}
                                                            onClick={() => addStudent({ cc: s.cc, full_name: s.full_name ?? `C.C. # ${s.cc}`, gr_number: s.gr_number ?? "" })}
                                                            disabled={selectedStudents.some(x => x.cc === s.cc)}
                                                            className="w-full text-left px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors flex items-center justify-between disabled:opacity-40"
                                                        >
                                                            <span className="min-w-0">
                                                                <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-100">{s.full_name}</span>
                                                                <StudentMatchReason matchedOn={s.matched_on} />
                                                            </span>
                                                            <span className="text-xs text-zinc-400 shrink-0 ml-2">{s.gr_number ? `G.R. # ${s.gr_number}` : `C.C. # ${s.cc}`}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>

                                        {/* Chip list */}
                                        {selectedStudents.length > 0 && (
                                            <div className="flex flex-wrap gap-2">
                                                {selectedStudents.map(s => (
                                                    <span
                                                        key={s.cc}
                                                        className="inline-flex items-center gap-1.5 bg-primary/10 text-primary rounded-lg px-2.5 py-1 text-xs font-semibold"
                                                    >
                                                        {s.full_name}
                                                        {s.gr_number && <span className="text-primary/60">({s.gr_number})</span>}
                                                        <button onClick={() => removeStudent(s.cc)} className="hover:text-red-500 transition-colors">
                                                            <X className="h-3 w-3" />
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {/* Paste CCs */}
                                        <div className="flex gap-2">
                                            <textarea
                                                value={ccPasteText}
                                                onChange={e => setCcPasteText(e.target.value)}
                                                placeholder="Paste comma-separated CCs (e.g. 1001, 1002, 1003)"
                                                rows={2}
                                                className="flex-1 border border-zinc-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-xs bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
                                            />
                                            <button
                                                type="button"
                                                onClick={parseCcPaste}
                                                disabled={!ccPasteText.trim()}
                                                className="self-end px-4 py-2 text-xs font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-xl hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors disabled:opacity-40"
                                            >
                                                Parse
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* 4. Options */}
                            <div className="flex items-center gap-2 flex-wrap">
                                <Clock className="h-4 w-4 text-zinc-400" />
                                <label htmlFor="notice-send-mode" className="text-sm text-zinc-600 dark:text-zinc-400">Send</label>
                                <select
                                    id="notice-send-mode"
                                    value={sendMode}
                                    onChange={e => setSendMode(e.target.value as "now" | "later")}
                                    className="text-xs border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                                >
                                    <option value="now">{needsApproval ? "As soon as it is approved" : "Now"}</option>
                                    <option value="later">Later, on a date…</option>
                                </select>
                                {sendMode === "later" && (
                                    <input
                                        type="datetime-local"
                                        aria-label="Date and time to send"
                                        value={sendAt}
                                        min={toLocalInput(new Date())}
                                        onChange={e => setSendAt(e.target.value)}
                                        className="text-xs border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                                    />
                                )}
                                {sendAtMissing ? (
                                    <span className="text-xs text-amber-600">Pick a future date and time.</span>
                                ) : expiresBeforeSend ? (
                                    <span className="text-xs text-amber-600">It would expire before it goes out. Change one of the dates.</span>
                                ) : sendMode === "later" && (
                                    <span className="text-xs text-zinc-500">Families see it and get the notification then, not before.</span>
                                )}
                            </div>
                            <div className="flex items-center gap-6 flex-wrap">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={isPinned}
                                        onChange={e => { setIsPinned(e.target.checked); if (e.target.checked) setNotificationOnly(false); }}
                                        className="rounded"
                                    />
                                    <span className="text-sm text-zinc-600 dark:text-zinc-400">Pin post</span>
                                </label>
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={notificationOnly}
                                        onChange={e => { setNotificationOnly(e.target.checked); if (e.target.checked) setIsPinned(false); }}
                                        className="rounded"
                                    />
                                    <span className="text-sm text-zinc-600 dark:text-zinc-400">Notification only</span>
                                    <span className="text-[10px] text-zinc-400">(don&apos;t show on notice board)</span>
                                </label>
                                <div className="flex items-center gap-2 flex-wrap">
                                    <Calendar className="h-4 w-4 text-zinc-400" />
                                    <span className="text-sm text-zinc-600 dark:text-zinc-400">Expires</span>
                                    <select
                                        value={expiryMode}
                                        onChange={e => setExpiryMode(e.target.value as "never" | "on")}
                                        className="text-xs border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                                    >
                                        <option value="never">Never (stays until removed)</option>
                                        <option value="on">On a date…</option>
                                    </select>
                                    {expiryMode === "on" && (
                                        <input
                                            type="datetime-local"
                                            value={expiresAt}
                                            min={toLocalInput(new Date())}
                                            onChange={e => setExpiresAt(e.target.value)}
                                            className="text-xs border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                                        />
                                    )}
                                    {expiryMissing && (
                                        <span className="text-[10px] text-amber-600">Pick a future date and time, or choose Never.</span>
                                    )}
                                </div>
                            </div>
                        </div>

                        <div className="p-5 border-t border-zinc-100 dark:border-zinc-800">
                            {needsApproval && (
                                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-3 flex items-center gap-1.5">
                                    <Clock className="h-3.5 w-3.5 flex-shrink-0" />
                                    A superadmin approves this before families see it or get a notification.
                                </p>
                            )}
                            {audienceMissing && (
                                <p className="text-xs text-rose-600 mb-3">
                                    Choose at least one student status and one academic year, or target specific students.
                                </p>
                            )}
                            <button
                                onClick={handleSubmit}
                                disabled={submitting || !body.trim() || expiryMissing || audienceMissing || sendAtMissing || expiresBeforeSend}
                                className="w-full bg-primary text-white font-bold py-3 rounded-xl hover:opacity-90 transition-opacity disabled:opacity-40 flex items-center justify-center gap-2"
                            >
                                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                                {needsApproval ? "Submit for Approval" : sendMode === "later" ? "Schedule Notice" : "Post to Notice Board"}
                            </button>
                        </div>
                    </div>
                )}

                {panelMode === "stats" && selectedPost && (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <BarChart2 className="h-5 w-5 text-primary" />
                                <span className="font-bold text-zinc-800 dark:text-zinc-100">Post Analytics</span>
                            </div>
                            <div className="flex items-center gap-2">
                                {access.can("edit") && selectedPost.viewer_can_manage !== false && (
                                    <button
                                        onClick={() => togglePin(selectedPost)}
                                        className={`p-2 rounded-lg transition-colors ${selectedPost.is_pinned ? "bg-primary/10 text-primary" : "text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
                                        title={selectedPost.is_pinned ? "Unpin" : "Pin"}
                                    >
                                        <Pin className="h-4 w-4" />
                                    </button>
                                )}
                                {canEditContent(selectedPost) && !editDraft && (
                                    <button
                                        onClick={() => startEdit(selectedPost)}
                                        className="p-2 rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 transition-colors"
                                        title={isOwnUnapproved(selectedPost) ? `Edit (you can change it until it ${isWaiting(selectedPost) ? "goes out" : "is approved"})` : "Edit"}
                                    >
                                        <Pencil className="h-4 w-4" />
                                    </button>
                                )}
                                {canDeletePost(selectedPost) && (
                                    <button
                                        onClick={() => deletePost(selectedPost)}
                                        className="p-2 rounded-lg text-zinc-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/30 transition-colors"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-6">
                            {selectedPost.status === "PENDING" && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
                                    <Clock className="h-4 w-4 mt-0.5 flex-shrink-0" />
                                    <p>Awaiting superadmin approval. Families can&apos;t see this post yet.</p>
                                </div>
                            )}
                            {selectedPost.status === "REJECTED" && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/30 px-4 py-3 text-sm text-rose-800 dark:text-rose-300">
                                    <Ban className="h-4 w-4 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <p className="font-semibold">Not approved{selectedPost.reviewer?.full_name ? ` by ${selectedPost.reviewer.full_name}` : ""}</p>
                                        {selectedPost.review_reason && <p className="mt-0.5">{selectedPost.review_reason}</p>}
                                    </div>
                                </div>
                            )}
                            {/* Post preview */}
                            <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-4">
                                <div className="flex flex-wrap items-center gap-1.5 mb-2">
                                    {scopeBadges(selectedPost).map((b, i) => (
                                        <span key={i} className={`text-xs font-bold rounded-full px-2.5 py-0.5 ${b.color}`}>{b.label}</span>
                                    ))}
                                    {selectedPost.is_pinned && <span className="text-xs font-bold text-primary bg-primary/10 rounded-full px-2 py-0.5 flex items-center gap-1"><Pin className="h-3 w-3" />Pinned</span>}
                                    {selectedPost.notification_only && <span className="text-xs font-bold text-orange-600 bg-orange-100 dark:bg-orange-900/40 dark:text-orange-300 rounded-full px-2.5 py-0.5">Notification only</span>}
                                    <ReviewStatusBadge status={selectedPost.status} />
                                </div>
                                {editDraft ? (
                                    <div className="flex flex-col gap-2">
                                        <input
                                            value={editDraft.title}
                                            onChange={(e) => setEditDraft((d) => d && { ...d, title: e.target.value })}
                                            placeholder="Title (optional)"
                                            className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-semibold outline-none focus:border-primary"
                                        />
                                        <textarea
                                            value={editDraft.body}
                                            onChange={(e) => setEditDraft((d) => d && { ...d, body: e.target.value })}
                                            rows={6}
                                            className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm outline-none focus:border-primary"
                                        />
                                        <NoticeAttachments
                                            media={editDraft.media}
                                            onRemove={(i) => setEditDraft((d) => d && { ...d, media: d.media.filter((_, j) => j !== i) })}
                                        />
                                        {access.can("create") && (
                                            <div>
                                                <button
                                                    type="button"
                                                    onClick={() => editFileRef.current?.click()}
                                                    disabled={editUploading}
                                                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                                                >
                                                    {editUploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} Add files
                                                </button>
                                                <input ref={editFileRef} type="file" multiple accept="image/*,video/*,application/pdf" className="hidden" onChange={handleEditUpload} />
                                            </div>
                                        )}
                                        {selectedPost.status === "REJECTED" && (
                                            <p className="text-xs text-zinc-500">Saving sends it back to a superadmin for approval.</p>
                                        )}
                                        <div className="flex justify-end gap-2">
                                            <button onClick={() => setEditDraft(null)} className="h-9 px-3 rounded-lg text-sm font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">Cancel</button>
                                            <button
                                                onClick={() => saveEdit(selectedPost)}
                                                disabled={savingEdit || !editDraft.body.trim()}
                                                className="h-9 px-4 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-1.5"
                                            >
                                                {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save
                                            </button>
                                        </div>
                                    </div>
                                ) : (
                                    <>
                                        {selectedPost.title && <p className="font-bold text-zinc-800 dark:text-zinc-100 mb-1">{selectedPost.title}</p>}
                                        <p className="text-sm text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">{selectedPost.body}</p>
                                        <NoticeAttachments media={postMedia(selectedPost)} />
                                    </>
                                )}
                                <p className="text-xs text-zinc-400 mt-2">
                                    {isWaiting(selectedPost) ? "Written" : "Posted"} by {selectedPost.users.full_name}{selectedPost.holiday ? null : <> · {formatDistanceToNow(new Date(selectedPost.posted_at), { addSuffix: true })}</>}
                                </p>
                                {selectedPost.scheduled_for && (
                                    <ScheduleControl
                                        key={`send-${selectedPost.id}`}
                                        post={selectedPost}
                                        canEdit={canEditContent(selectedPost)}
                                        onSave={(v) => saveSchedule(selectedPost, v)}
                                    />
                                )}
                                {typeof selectedPost.id === "number" && (
                                    <ExpiryControl
                                        key={selectedPost.id}
                                        post={selectedPost}
                                        canEdit={access.can("edit") && selectedPost.viewer_can_manage !== false}
                                        onSave={(v) => saveExpiry(selectedPost, v)}
                                    />
                                )}
                            </div>

                            {selectedPost.holiday && (
                                <HolidayPlaces holiday={selectedPost.holiday} campuses={campuses} names={nameMaps} />
                            )}
                            {selectedPost.holiday?.can_delete === false && access.can("delete") && (
                                <p className="text-xs text-zinc-500">
                                    To remove this holiday, or some of its days, use the{" "}
                                    <Link href="/hr/calendar" className="font-semibold text-primary hover:underline">Calendar page</Link>.
                                </p>
                            )}

                            {/* Targeted Students list (shown only if read receipt list is not loaded yet) */}
                            {selectedPost.targeted_students && selectedPost.targeted_students.length > 0 && !readStats?.targeted_reads && (
                                <div>
                                    <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-2">Targeted Students</p>
                                    <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
                                        {selectedPost.targeted_students.map((s) => (
                                            <div key={s.cc} className="p-3 bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-150 dark:border-zinc-800 flex items-center justify-between text-xs">
                                                <div>
                                                    <p className="font-bold text-zinc-800 dark:text-zinc-200">{s.full_name}</p>
                                                    <p className="text-zinc-500 font-medium mt-0.5">Family: <span className="font-bold">{s.household_name || "Unknown"}</span></p>
                                                </div>
                                                <div className="text-right">
                                                    <p className="font-bold text-primary">C.C. # {s.cc}</p>
                                                    {s.gr_number && <p className="text-zinc-450 font-bold mt-0.5">G.R. # {s.gr_number}</p>}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Read stats — always show reached/read aggregates */}
                            {selectedPost.viewer_can_manage === false ? (
                                <p className="text-sm text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900 rounded-xl p-4">
                                    This notice also went to families outside your scope, so you can read it but not edit it or see who read it.
                                </p>
                            ) : readStats ? (
                                <div>
                                    <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3">Delivery Analytics</p>
                                    <div className="grid grid-cols-2 gap-4 mb-4">
                                        <div className="bg-zinc-50 dark:bg-zinc-900 rounded-xl p-4 text-center">
                                            <p className="text-2xl font-black text-zinc-800 dark:text-zinc-100">{readStats.total_reached}</p>
                                            <p className="text-xs text-zinc-400 mt-1">Families Reached</p>
                                        </div>
                                        <div className="bg-primary/5 rounded-xl p-4 text-center">
                                            <p className="text-2xl font-black text-primary">{readStats.total_read}</p>
                                            <p className="text-xs text-zinc-400 mt-1">Families Read</p>
                                        </div>
                                    </div>
                                    {readStats.total_reached > 0 && (
                                        <div className="mb-4">
                                            <div className="flex justify-between text-xs text-zinc-500 mb-1">
                                                <span>Read rate</span>
                                                <span>{Math.round((readStats.total_read / readStats.total_reached) * 100)}%</span>
                                            </div>
                                            <div className="h-2 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                                                <div
                                                    className="h-full bg-primary rounded-full transition-all duration-500"
                                                    style={{ width: `${Math.round((readStats.total_read / readStats.total_reached) * 100)}%` }}
                                                />
                                            </div>
                                        </div>
                                    )}
                                    {readStats.targeted_reads && readStats.targeted_reads.length > 0 && (
                                        <div className="flex flex-col gap-2 max-h-60 overflow-y-auto">
                                            {readStats.targeted_reads.map((s) => (
                                                <div key={s.cc} className="p-3 bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-150 dark:border-zinc-800 flex items-center justify-between text-xs">
                                                    <div>
                                                        <p className="font-bold text-zinc-800 dark:text-zinc-200">{s.full_name}</p>
                                                        <p className="text-zinc-500 font-medium mt-0.5">Family: <span className="font-bold">{s.household_name || "Unknown"}</span></p>
                                                    </div>
                                                    <div className="text-right flex flex-col items-end gap-1">
                                                        <div className="flex items-center gap-1.5">
                                                            <span className="font-bold text-primary">C.C. # {s.cc}</span>
                                                            {s.read_at ? (
                                                                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 rounded font-black text-[9px] uppercase tracking-wider">READ</span>
                                                            ) : (
                                                                <span className="px-2 py-0.5 bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 rounded font-black text-[9px] uppercase tracking-wider">UNREAD</span>
                                                            )}
                                                        </div>
                                                        {s.read_at ? (
                                                            <span className="text-[10px] text-zinc-400 font-medium">Read {formatDistanceToNow(new Date(s.read_at), { addSuffix: true })}</span>
                                                        ) : (
                                                            s.gr_number && <span className="text-[10px] text-zinc-400 font-bold">G.R. # {s.gr_number}</span>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="flex items-center gap-2 text-zinc-400 text-sm">
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                    Loading analytics…
                                </div>
                            )}

                            {activityLogs.length > 0 && (
                                <div>
                                    <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                                        <ScrollText className="h-3.5 w-3.5" /> History
                                    </p>
                                    <div className="flex flex-col gap-2">
                                        {activityLogs.map((log) => (
                                            <div key={log.id} className="flex items-start justify-between gap-3 rounded-xl border border-zinc-100 dark:border-zinc-800 px-3 py-2.5">
                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`text-[9px] font-black uppercase tracking-wider rounded px-1.5 py-0.5 ${
                                                            log.action === "CREATED" || log.action === "APPROVED" || log.action === "SENT" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                                            : log.action === "DELETED" || log.action === "REJECTED" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
                                                            : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                                                        }`}>{log.action}</span>
                                                        <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">{log.by}</span>
                                                    </div>
                                                    {log.action === "REJECTED" && log.reason ? (
                                                        <p className="text-xs text-rose-700 dark:text-rose-300 mt-1"><span className="font-semibold">Reason:</span> {log.reason}</p>
                                                    ) : log.before && log.after ? (
                                                        <WordingChange before={log.before} after={log.after} />
                                                    ) : log.note && (
                                                        <p className="text-[11px] text-zinc-500 mt-1 line-clamp-2">{log.note}</p>
                                                    )}
                                                </div>
                                                <span className="text-[10px] text-zinc-400 whitespace-nowrap" title={new Date(log.at).toLocaleString()}>
                                                    {formatDistanceToNow(new Date(log.at), { addSuffix: true })}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>

            <VideoDemoModal
                isOpen={isDemoOpen}
                onClose={() => setIsDemoOpen(false)}
                videoUrl={noticeBoardDemoVideoUrl}
                title="Notice Board Demo"
            />
        </div>
    );
}

// TAFSD-405: a notice's attachments, shown in the post panel and while editing.
type NoticeMedia = { url: string; type: string };

/** TAFSD-416: what an edit changed — the title and body, before and after. */
function WordingChange({ before, after }: { before: NonNullable<NoticeEvent["before"]>; after: NonNullable<NoticeEvent["after"]> }) {
    const titleChanged = (before.title ?? "") !== (after.title ?? "");
    const bodyChanged = before.body !== after.body;
    if (!titleChanged && !bodyChanged) return null;
    return (
        <details className="mt-1 text-[11px]">
            <summary className="cursor-pointer text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300">
                Changed the {titleChanged && bodyChanged ? "title and text" : titleChanged ? "title" : "text"}
            </summary>
            <div className="mt-1.5 grid gap-1.5">
                {[{ label: "Before", v: before, cls: "border-rose-200 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/20" }, { label: "After", v: after, cls: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/20" }].map(({ label, v, cls }) => (
                    <div key={label} className={`rounded-lg border px-2.5 py-1.5 ${cls}`}>
                        <p className="text-[9px] font-black uppercase tracking-wider text-zinc-400 mb-0.5">{label}</p>
                        {titleChanged && <p className="font-semibold text-zinc-700 dark:text-zinc-200">{v.title || "(no title)"}</p>}
                        {bodyChanged && <p className="text-zinc-600 dark:text-zinc-400 whitespace-pre-wrap">{v.body}</p>}
                    </div>
                ))}
            </div>
        </details>
    );
}

/** TAFSD-457: shows when a notice leaves the parents' board, and lets an editor change it. */
/** TAFSD-880: when a waiting notice goes out, with "Change" and "Send now". */
function ScheduleControl({ post, canEdit, onSave }: { post: Post; canEdit: boolean; onSave: (scheduledFor: string | null) => Promise<void> }) {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(post.scheduled_for ? toLocalInput(new Date(post.scheduled_for)) : "");
    const [saving, setSaving] = useState(false);
    const valid = !!value && new Date(value).getTime() > Date.now();
    const approved = post.status === "APPROVED";

    async function save(scheduledFor: string | null) {
        if (scheduledFor === null && approved && !confirm(`Send "${post.title || "this notice"}" to families now?`)) return;
        setSaving(true);
        try {
            await onSave(scheduledFor);
            setEditing(false);
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-zinc-500 dark:text-zinc-400">{goesOutLabel(post)}</span>
            {canEdit && !editing && (
                <>
                    <button type="button" onClick={() => setEditing(true)} className="font-semibold text-primary hover:underline">
                        Change
                    </button>
                    <button type="button" disabled={saving} onClick={() => save(null)} className="font-semibold text-primary hover:underline disabled:opacity-40">
                        {approved ? "Send now" : "Send once approved"}
                    </button>
                </>
            )}
            {editing && (
                <>
                    <input
                        type="datetime-local"
                        aria-label="Date and time to send"
                        value={value}
                        min={toLocalInput(new Date())}
                        onChange={e => setValue(e.target.value)}
                        className="border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    <button
                        type="button"
                        disabled={saving || !valid}
                        onClick={() => save(new Date(value).toISOString())}
                        className="font-semibold text-white bg-primary rounded-lg px-2 py-1 disabled:opacity-40"
                    >
                        Set time
                    </button>
                    <button type="button" onClick={() => setEditing(false)} className="text-zinc-400 hover:text-zinc-600">
                        Cancel
                    </button>
                </>
            )}
        </div>
    );
}

function ExpiryControl({ post, canEdit, onSave }: { post: Post; canEdit: boolean; onSave: (expires: string | null) => Promise<void> }) {
    const [editing, setEditing] = useState(false);
    const [value, setValue] = useState(post.expires_at ? toLocalInput(new Date(post.expires_at)) : "");
    const [saving, setSaving] = useState(false);
    const expires = post.expires_at ? new Date(post.expires_at) : null;
    const label = !expires
        ? "Never expires"
        : expires.getTime() <= Date.now()
            ? `Expired ${formatDistanceToNow(expires, { addSuffix: true })} (hidden from parents)`
            : `Expires ${formatDistanceToNow(expires, { addSuffix: true })} (${expires.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })})`;
    const valid = !!value && new Date(value).getTime() > Date.now();

    async function save(expiresAt: string | null) {
        setSaving(true);
        try {
            await onSave(expiresAt);
            setEditing(false);
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="mt-2 flex items-center gap-2 flex-wrap text-xs">
            <Calendar className="h-3.5 w-3.5 text-zinc-400" />
            <span className={expires && expires.getTime() <= Date.now() ? "text-amber-600" : "text-zinc-500 dark:text-zinc-400"}>{label}</span>
            {canEdit && !editing && (
                <button type="button" onClick={() => setEditing(true)} className="font-semibold text-primary hover:underline">
                    Change
                </button>
            )}
            {editing && (
                <>
                    <input
                        type="datetime-local"
                        value={value}
                        min={toLocalInput(new Date())}
                        onChange={e => setValue(e.target.value)}
                        className="border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 bg-transparent focus:outline-none focus:ring-2 focus:ring-primary/30"
                    />
                    <button
                        type="button"
                        disabled={saving || !valid}
                        onClick={() => save(new Date(value).toISOString())}
                        className="font-semibold text-white bg-primary rounded-lg px-2 py-1 disabled:opacity-40"
                    >
                        Set date
                    </button>
                    <button
                        type="button"
                        disabled={saving}
                        onClick={() => save(null)}
                        className="font-semibold border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 disabled:opacity-40"
                    >
                        Never expire
                    </button>
                    <button type="button" onClick={() => setEditing(false)} className="text-zinc-400 hover:text-zinc-600">
                        Cancel
                    </button>
                </>
            )}
        </div>
    );
}

function postMedia(p: Post): NoticeMedia[] {
    return (p.media_urls ?? []).map((url, i) => ({ url, type: p.media_types?.[i] ?? "misc" }));
}

function fileName(url: string): string {
    try {
        return decodeURIComponent(new URL(url).pathname.split("/").pop() || "Attachment");
    } catch {
        return "Attachment";
    }
}

function NoticeAttachments({ media, onRemove }: { media: NoticeMedia[]; onRemove?: (index: number) => void }) {
    if (media.length === 0) return null;
    return (
        <div className="mt-3 flex flex-wrap gap-2">
            {media.map((m, i) => (
                <div key={`${m.url}-${i}`} className="relative group">
                    <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open in a new tab"
                        className="block rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden bg-white dark:bg-zinc-950 hover:border-primary/50"
                    >
                        {m.type === "image" ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.url} alt="" className="h-20 w-20 object-cover" />
                        ) : m.type === "video" ? (
                            <video src={m.url} className="h-20 w-28 object-cover" muted />
                        ) : (
                            <span className="flex items-center gap-1.5 h-10 px-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300 max-w-[200px]">
                                <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                                <span className="truncate">{fileName(m.url)}</span>
                            </span>
                        )}
                    </a>
                    {onRemove && (
                        <button
                            type="button"
                            onClick={() => onRemove(i)}
                            title="Remove attachment"
                            className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-zinc-900 text-white flex items-center justify-center shadow hover:bg-red-600"
                        >
                            <X className="h-3 w-3" />
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}
