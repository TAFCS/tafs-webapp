import api from './api';
import { fetchCampusesOnce, invalidateCampusesCache } from './campuses-cache';

export type SectionGenderMode = 'COED' | 'BOYS_ONLY' | 'GIRLS_ONLY';

export interface CampusClassInfo {
    id: number;
    description: string;
    class_code: string;
    academic_system: string;
}

export interface SectionInfo {
    id: number;
    description: string;
}

export interface OfferedSection extends SectionInfo {
    campus_section_id: number;
    is_active: boolean;
    student_capacity?: number | null;
    gender_mode?: SectionGenderMode;
    enrolled_count?: number;
    remaining_seats?: number | null;
    is_full?: boolean;
    male_count?: number;
    female_count?: number;
    unknown_count?: number;
    capacity_conflict_count?: number;
    gender_conflict_count?: number;
}

export interface OfferedClass extends CampusClassInfo {
    campus_class_id: number;
    is_active: boolean;
    sections: OfferedSection[];
}

/** TAFSD-549: a campus UAN is written 111-XXX-XXX. The backend accepts nothing else. */
export const UAN_PATTERN = /^111-\d{3}-\d{3}$/;

/** Format what is typed into 111-XXX-XXX as it goes: digits only, dashes added, nine digits at most. */
export function formatUan(raw: string): string {
    const d = raw.replace(/\D/g, "").slice(0, 9);
    return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join("-");
}

/**
 * TAFSD-672: a student G.R. prefix is uppercase letters/digits in hyphen-separated
 * parts that ends with a hyphen, e.g. K-1-. The backend accepts nothing else.
 */
export const GR_PREFIX_PATTERN = /^[A-Z0-9]+(-[A-Z0-9]+)*-$/;
export const GR_PREFIX_MAX = 20;

/** Uppercase what is typed and drop anything a G.R. prefix cannot hold. */
export function formatGrPrefix(raw: string): string {
    return raw.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, GR_PREFIX_MAX);
}

/** How a legacy (unconfigured) series reads in a hint: '' is the bare-digits series. */
export function describeGrSeries(prefix: string | null | undefined): string {
    return prefix ? `${prefix}…` : "digits only";
}

export interface Campus {
    id: number;
    campus_code: string;
    campus_name: string;
    address?: string;
    /** TAFSD-549: printed on the campus's statements of entry and admit cards. */
    uan_number?: string | null;
    campus_prefix?: string | null;
    /** TAFSD-672: the campus's student G.R. series, e.g. K-1-. Null: the legacy series still applies. */
    gr_prefix?: string | null;
    /** TAFSD-672: the prefix used while gr_prefix is null (non-A-Level students). '' means digits only. */
    legacy_gr_prefix?: string;
    /** TAFSD-603: the footer the campus's official documents print, one entry a line. Empty: each document's own. */
    document_footer?: string[];
    offered_classes?: OfferedClass[];
}

/** TAFSD-603: one footer line as a document prints it. */
export interface DocumentFooterLineFit {
    text: string;
    size: number;
    full_size: number;
    /** Printed smaller than usual so it stays on one line. */
    shrunk: boolean;
    /** Too wide even at the smallest size: the footer cannot be saved. */
    overflow: boolean;
}

/** TAFSD-603: the bottom of one kind of document as it prints with the draft footer. */
export interface DocumentFooterPreviewArea {
    id: "EXAM_DOCUMENT" | "LEAVING_CERTIFICATE";
    label: string;
    /** The draft's lines print, or (draft empty) the document's own footer. */
    source: "CAMPUS_FOOTER" | "DOCUMENT_DEFAULT";
    fits: boolean;
    lines: DocumentFooterLineFit[];
    /** Size of the strip in points. */
    width: number;
    height: number;
    pdf_base64: string;
}

export interface DocumentFooterPreview {
    lines: string[];
    max_lines: number;
    max_chars: number;
    /** Why the draft cannot be saved; empty when it can. */
    problems: string[];
    areas: DocumentFooterPreviewArea[];
}

export interface CreateCampusPayload {
    campus_code: string;
    campus_name: string;
    address?: string;
    uan_number?: string;
    campus_prefix?: string;
    /** TAFSD-672: '' clears it (back to the legacy series). */
    gr_prefix?: string;
}

/**
 * TAFSD-672: a part of a campus (Johar's Campus 2/3/4, TAFSAL). Students stay on the
 * campus; a sub-campus reaches them only through the classes it covers. Its own
 * address / UAN / G.R. prefix are overrides: null inherits the campus's.
 */
export interface SubCampus {
    id: number;
    campus_id: number;
    code: string;
    name: string;
    address: string | null;
    uan_number: string | null;
    gr_prefix: string | null;
    is_active: boolean;
    class_ids: number[];
    /** Own value, else the campus's. */
    effective: {
        address: string | null;
        uan_number: string | null;
        gr_prefix: string | null;
    };
}

export interface CreateSubCampusPayload {
    code: string;
    name: string;
    address?: string;
    uan_number?: string;
    gr_prefix?: string;
    class_ids?: number[];
}

/** '' or null on address / uan_number / gr_prefix means inherit from the campus. */
export interface UpdateSubCampusPayload {
    code?: string;
    name?: string;
    address?: string | null;
    uan_number?: string | null;
    gr_prefix?: string | null;
    is_active?: boolean;
    /** Replaces the covered set. */
    class_ids?: number[];
}

/** TAFSD-672: the G.R. series a new student of this campus (and class) is numbered in. */
export interface GrSeries {
    prefix: string;
    mode: 'CONFIGURED' | 'LEGACY';
    source: 'SUB_CAMPUS' | 'CAMPUS' | 'LEGACY';
    sub_campus: { id: number; name: string } | null;
    next_gr: string;
}

export type UpdateCampusPayload = Partial<CreateCampusPayload>;

export interface BulkUpdateCampusesPayload {
    items: (UpdateCampusPayload & { id: number })[];
}

export interface UpsertCampusSectionPayload {
    is_active?: boolean;
    student_capacity?: number | null;
    gender_mode?: SectionGenderMode;
}

interface ApiEnvelope<T> {
    data: T;
    status: number;
    message: string;
}

/**
 * TAFSD-672: G.R. series answers, cached per (campus, class, academic system) so a
 * form that re-renders does not re-ask. Cleared by every campus write, since a
 * prefix, a sub-campus or a covered class can all change the answer, and kept for a
 * minute at most because next_gr moves as students are numbered.
 */
const GR_SERIES_TTL_MS = 60_000;
const grSeriesCache = new Map<string, { at: number; request: Promise<GrSeries> }>();

function grSeriesKey(campusId: number, classId?: number | null, academicSystem?: string | null): string {
    return `${campusId}|${classId ?? ''}|${(academicSystem ?? '').trim()}`;
}

function invalidateCampusCaches(): void {
    invalidateCampusesCache();
    grSeriesCache.clear();
}

export const campusesService = {
    async list(): Promise<Campus[]> {
        return fetchCampusesOnce(async () => {
            const { data } = await api.get<ApiEnvelope<Campus[]>>('/v1/campuses');
            return data.data;
        });
    },

    async getById(id: number): Promise<Campus> {
        const { data } = await api.get<ApiEnvelope<Campus>>(`/v1/campuses/${id}`);
        return data.data;
    },

    async create(payload: CreateCampusPayload): Promise<Campus> {
        const { data } = await api.post<ApiEnvelope<Campus>>('/v1/campuses', payload);
        invalidateCampusCaches();
        return data.data;
    },

    async update(id: number, payload: UpdateCampusPayload): Promise<Campus> {
        const { data } = await api.patch<ApiEnvelope<Campus>>(`/v1/campuses/${id}`, payload);
        invalidateCampusCaches();
        return data.data;
    },

    async bulkUpdate(payload: BulkUpdateCampusesPayload): Promise<Campus[]> {
        const { data } = await api.patch<ApiEnvelope<Campus[]>>('/v1/campuses/bulk', payload);
        invalidateCampusCaches();
        return data.data;
    },

    /** TAFSD-603: lay out an unsaved footer on each kind of document, as it prints. Saves nothing. */
    async previewDocumentFooter(id: number, lines: string[], signal?: AbortSignal): Promise<DocumentFooterPreview> {
        const { data } = await api.post<ApiEnvelope<DocumentFooterPreview>>(`/v1/campuses/${id}/document-footer/preview`, { lines }, { signal });
        return data.data;
    },

    /** TAFSD-603: save the campus's document footer. No lines puts every document back on its own footer. */
    async saveDocumentFooter(id: number, lines: string[]): Promise<string[]> {
        const { data } = await api.put<ApiEnvelope<{ id: number; document_footer: string[] }>>(`/v1/campuses/${id}/document-footer`, { lines });
        invalidateCampusCaches();
        return data.data.document_footer;
    },

    async delete(id: number): Promise<void> {
        await api.delete(`/v1/campuses/${id}`);
        invalidateCampusCaches();
    },

    async upsertCampusClass(campusId: number, classId: number, isActive: boolean = true): Promise<Campus> {
        const { data } = await api.put<ApiEnvelope<Campus>>(`/v1/campuses/${campusId}/classes/${classId}`, { is_active: isActive });
        invalidateCampusCaches();
        return data.data;
    },

    async removeClassFromCampus(campusId: number, classId: number): Promise<Campus> {
        const { data } = await api.delete<ApiEnvelope<Campus>>(`/v1/campuses/${campusId}/classes/${classId}`);
        invalidateCampusCaches();
        return data.data;
    },

    async listAllClasses(): Promise<CampusClassInfo[]> {
        const { data } = await api.get<ApiEnvelope<CampusClassInfo[]>>('/v1/classes');
        return data.data;
    },

    async listAllSections(): Promise<SectionInfo[]> {
        const { data } = await api.get<ApiEnvelope<SectionInfo[]>>('/v1/sections');
        return data.data;
    },

    async upsertCampusSection(
        campusId: number,
        classId: number,
        sectionId: number,
        payload: UpsertCampusSectionPayload | boolean = true,
    ): Promise<Campus> {
        const body: UpsertCampusSectionPayload =
            typeof payload === 'boolean' ? { is_active: payload } : payload;
        const { data } = await api.put<ApiEnvelope<Campus>>(
            `/v1/campuses/${campusId}/classes/${classId}/sections/${sectionId}`,
            body,
        );
        invalidateCampusCaches();
        return data.data;
    },

    async removeSectionFromCampus(campusId: number, classId: number, sectionId: number): Promise<Campus> {
        const { data } = await api.delete<ApiEnvelope<Campus>>(`/v1/campuses/${campusId}/classes/${classId}/sections/${sectionId}`);
        invalidateCampusCaches();
        return data.data;
    },

    /** TAFSD-672: the campus's sub-campuses, with what each inherits resolved. */
    async listSubCampuses(campusId: number): Promise<SubCampus[]> {
        const { data } = await api.get<ApiEnvelope<SubCampus[]>>(`/v1/campuses/${campusId}/sub-campuses`);
        return data.data;
    },

    async createSubCampus(campusId: number, payload: CreateSubCampusPayload): Promise<SubCampus> {
        const { data } = await api.post<ApiEnvelope<SubCampus>>(`/v1/campuses/${campusId}/sub-campuses`, payload);
        invalidateCampusCaches();
        return data.data;
    },

    async updateSubCampus(subCampusId: number, payload: UpdateSubCampusPayload): Promise<SubCampus> {
        const { data } = await api.patch<ApiEnvelope<SubCampus>>(`/v1/campuses/sub-campuses/${subCampusId}`, payload);
        invalidateCampusCaches();
        return data.data;
    },

    async deleteSubCampus(subCampusId: number): Promise<void> {
        await api.delete(`/v1/campuses/sub-campuses/${subCampusId}`);
        invalidateCampusCaches();
    },

    /**
     * TAFSD-672: the G.R. series for a new student of this campus, narrowed by class
     * (a sub-campus covers classes) and academic system. Cached per combination;
     * a failed answer is dropped so the next call asks again.
     */
    getGrSeries(campusId: number, classId?: number | null, academicSystem?: string | null): Promise<GrSeries> {
        const key = grSeriesKey(campusId, classId, academicSystem);
        const hit = grSeriesCache.get(key);
        if (hit && Date.now() - hit.at < GR_SERIES_TTL_MS) return hit.request;
        const params: Record<string, string | number> = {};
        if (classId) params.class_id = classId;
        if (academicSystem?.trim()) params.academic_system = academicSystem.trim();
        const request = api
            .get<ApiEnvelope<GrSeries>>(`/v1/campuses/${campusId}/gr-series`, { params })
            .then(({ data }) => data.data);
        grSeriesCache.set(key, { at: Date.now(), request });
        request.catch(() => {
            if (grSeriesCache.get(key)?.request === request) grSeriesCache.delete(key);
        });
        return request;
    },
};
