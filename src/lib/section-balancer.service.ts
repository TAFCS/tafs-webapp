import api from "./api";

export interface SectionBalanceScope {
    campus_id: number;
    class_id: number;
    section_ids: number[];
}

export interface BalancedSection {
    section_id: number;
    name: string;
    student_capacity: number | null;
    gender_mode: "COED" | "BOYS_ONLY" | "GIRLS_ONLY";
    current_count: number;
    proposed_count: number;
}

export interface BalanceStudent {
    student_id: number;
    student_name: string | null;
    gr_number: string | null;
    gender: string | null;
    from_section_id: number;
}

export interface SectionBalancePreview {
    roster_fingerprint: string;
    student_count: number;
    sections: BalancedSection[];
    moves: Array<BalanceStudent & { to_section_id: number }>;
    kept: BalanceStudent[];
}

export const sectionBalancerService = {
    async preview(scope: SectionBalanceScope, keepStudentIds: number[]): Promise<SectionBalancePreview> {
        const { data } = await api.post<{ data: SectionBalancePreview }>("/v1/section-balancer/preview", {
            ...scope,
            keep_student_ids: keepStudentIds,
        });
        return data.data;
    },

    async apply(scope: SectionBalanceScope, preview: SectionBalancePreview): Promise<{ moves_count: number }> {
        const { data } = await api.post<{ data: { moves_count: number } }>("/v1/section-balancer/apply", {
            ...scope,
            roster_fingerprint: preview.roster_fingerprint,
            moves: preview.moves.map((m) => ({ student_id: m.student_id, to_section_id: m.to_section_id })),
        });
        return data.data;
    },
};
