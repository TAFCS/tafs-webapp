import api from "./api";

/** TAFSD-877: every girl, or every boy, from one section to another. Super admin only. */
export interface SeparateGender {
    gender: "MALE" | "FEMALE";
    from_section_id: number;
    to_section_id: number;
}

/** TAFSD-881: one student picked by hand, and the section they go to. */
export interface PickedMove {
    student_id: number;
    to_section_id: number;
}

export interface SectionBalanceScope {
    campus_id: number;
    class_id: number;
    section_ids: number[];
    separate?: SeparateGender;
    /** Move exactly these students instead of evening the sections out. */
    picks?: PickedMove[];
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
    /** Only with `separate`: students there is no room for; the server refuses the move above 0. */
    over_by?: number;
    /** Only with `separate`: the target is marked for the other gender. */
    needs_gender_confirm?: boolean;
    /** Only with `separate`: they stay put because no gender is saved. */
    unknown_gender?: BalanceStudent[];
    /** Only with `picks`: C.C. numbers going to a section marked for the other gender. */
    gender_conflicts?: number[];
}

export const sectionBalancerService = {
    async preview(scope: SectionBalanceScope, keepStudentIds: number[]): Promise<SectionBalancePreview> {
        const { data } = await api.post<{ data: SectionBalancePreview }>("/v1/section-balancer/preview", {
            ...scope,
            keep_student_ids: keepStudentIds,
        });
        return data.data;
    },

    async apply({ picks, ...scope }: SectionBalanceScope, preview: SectionBalancePreview, confirmGenderRule = false): Promise<{ moves_count: number }> {
        const { data } = await api.post<{ data: { moves_count: number } }>("/v1/section-balancer/apply", {
            ...scope,
            roster_fingerprint: preview.roster_fingerprint,
            ...(picks ? { by_hand: true } : {}),
            ...(confirmGenderRule ? { confirm_gender_rule: true } : {}),
            moves: preview.moves.map((m) => ({ student_id: m.student_id, to_section_id: m.to_section_id })),
        });
        return data.data;
    },
};
