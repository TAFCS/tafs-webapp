import api from './api';
import { StudentListItem } from '../store/slices/studentsSlice';

export interface SectionRosterStudent extends StudentListItem {
    cc: number;
    gender: string | null;
    demographic?: {
        gender?: string | null;
    };
}

export interface SimpleStudentSearchResult {
    cc: number;
    full_name: string | null;
    gr_number: string | null;
    photograph_url?: string | null;
    section_id?: number | null;
    status?: string;
    classes?: { description: string | null } | null;
    sections?: { description: string | null } | null;
    campuses?: { campus_name: string | null } | null;
    /** Why the search matched, e.g. "Father phone: MUHAMMAD ATIF FARIDI" (TAFSD-344). */
    matched_on?: string;
}

interface PaginatedEnvelope<T> {
    data: {
        items: T[];
        meta: {
            page: number;
            limit: number;
            total: number;
            pages: number;
        };
    };
}

export const studentsService = {
    async getById(id: number): Promise<StudentListItem> {
        const { data } = await api.get(`/v1/students/${id}`);
        return data.data;
    },

    async unexpel(id: number): Promise<void> {
        await api.patch(`/v1/students/${id}/unexpel`);
    },

    async undoLeft(id: number): Promise<void> {
        await api.patch(`/v1/students/${id}/undo-left`);
    },

    async listSectionRoster(params: {
        campus_id?: string | number;
        class_id?: string | number;
        section_id: number | string;
    }): Promise<SectionRosterStudent[]> {
        const { data } = await api.get<PaginatedEnvelope<SectionRosterStudent>>(
            '/v1/students',
            {
                params: {
                    campus_id: params.campus_id,
                    class_id: params.class_id,
                    section_id: params.section_id,
                    fields: 'core,demographic',
                    limit: 500,
                    page: 1,
                },
            },
        );
        return data.data.items.map((student) => ({
            ...student,
            cc: Number(student.cc ?? student.id),
            gender: student.demographic?.gender ?? student.gender ?? null,
        }));
    },

    async searchSimple(params: {
        q: string;
        campus_id?: string | number;
        class_id?: string | number;
        section_id?: string | number;
        segment_id?: string | number;
    }): Promise<SimpleStudentSearchResult[]> {
        const { data } = await api.get<{ data: SimpleStudentSearchResult[] }>(
            '/v1/students/search-simple',
            {
                params: {
                    q: params.q,
                    campus_id: params.campus_id,
                    class_id: params.class_id,
                    section_id: params.section_id,
                    segment_id: params.segment_id,
                },
            },
        );
        return data?.data ?? [];
    },

    async moveToSection(
        studentCc: number,
        assignment: { campus_id: number; class_id: number; section_id: number },
    ): Promise<void> {
        await api.patch(`/v1/students/${studentCc}/assignment`, assignment);
    },
};

// ─── Bulk student photos (TAFSD-483) ───────────────────────────────────────
// Files are named by CC ("1234.jpg"). Each uploaded photo becomes the student's
// current photo; earlier photos stay in the photo progression.

export type BulkPhotoStatus =
    | "ready"
    | "uploaded"
    | "already_uploaded"
    | "invalid_name"
    | "not_found"
    | "duplicate_cc"
    | "error";

export interface BulkPhotoRow {
    file: string;
    cc: number | null;
    status: BulkPhotoStatus;
    message?: string;
    student?: {
        full_name: string;
        gr_number: string | null;
        class_name: string | null;
        section_name: string | null;
        current_photo_url: string | null;
    };
    url?: string;
}

/** Files per upload request; the backend accepts up to 20. */
export const BULK_PHOTO_CHUNK = 10;

const unwrap = <T,>(body: T | { data: T }): T =>
    body && typeof body === "object" && !Array.isArray(body) && "data" in body ? body.data : (body as T);

export interface PhotoHistoryItem {
    id: number;
    url: string;
    uploaded_at: string;
    uploaded_by?: string | null;
}

export interface DeletePreviousPhotoResult {
    id: number;
    file_deleted: boolean;
    /** The row went but the file stayed, because another record still uses it. */
    file_kept_in_use: boolean;
}

export const studentPhotosService = {
    async previewBulk(filenames: string[]): Promise<BulkPhotoRow[]> {
        const { data } = await api.post("/v1/media/students/photos/bulk/preview", { filenames });
        return unwrap<BulkPhotoRow[]>(data);
    },

    async uploadBulkChunk(files: File[]): Promise<BulkPhotoRow[]> {
        const form = new FormData();
        for (const f of files) form.append("files", f, f.name);
        const { data } = await api.post("/v1/media/students/photos/bulk", form, {
            headers: { "Content-Type": "multipart/form-data" },
            timeout: 120_000,
        });
        return unwrap<BulkPhotoRow[]>(data);
    },

    /** Every photo a student has had, oldest first (TAFSD-483). */
    async history(cc: number): Promise<PhotoHistoryItem[]> {
        const { data } = await api.get(`/v1/staff-editing/students/${cc}/photo-history`);
        const list = unwrap<PhotoHistoryItem[]>(data);
        return Array.isArray(list) ? list : [];
    },

    /**
     * TAFSD-737: delete a PREVIOUS photo for good: its history row and its
     * stored file. Super admins only; the current photo is refused. The file
     * is kept only when another record still uses it.
     */
    async deletePrevious(cc: number, id: number): Promise<DeletePreviousPhotoResult> {
        const { data } = await api.delete(`/v1/media/student/${cc}/photo-history/${id}`);
        return unwrap<DeletePreviousPhotoResult>(data);
    },

    /**
     * TAFSD-527: override the "needs a school uniform photo" flag. `false` when
     * the admission photo is already in uniform, `true` to chase it again.
     * Uploading a new photo after admission clears it on its own.
     */
    async setUniformPhotoPending(cc: number, pending: boolean): Promise<{ cc: number; uniform_photo_pending: boolean }> {
        const { data } = await api.patch(`/v1/uniform-photos/${cc}`, { pending });
        return unwrap(data);
    },
};

/** First CC the uniform photo follow-up applies to (after Ayan Jahangir, CC 7525). */
export const UNIFORM_PHOTO_FROM_CC = 7526;
