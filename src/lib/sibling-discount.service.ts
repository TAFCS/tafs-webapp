import api from "./api";

/**
 * TAFSD-757: sibling discount by child number, SHOWN at admission and never
 * applied. The child number (admission order among the family's enrolled
 * children) and the percentages are the backend's; this only carries requests.
 */

export type SiblingDiscountTier = "second" | "third" | "fourthPlus";

/** Each tier's % of MTF, or null while the school hasn't set it yet. */
export type SiblingDiscountPercentages = Record<SiblingDiscountTier, number | null>;

export interface SiblingSummary {
    cc: number;
    full_name: string;
    class_name: string | null;
    campus_name: string | null;
}

export interface SiblingDiscount {
    /** 1 for a family's first child, 2 for the second, and so on. */
    child_number: number;
    /** Enrolled siblings admitted before this child. */
    siblings: SiblingSummary[];
    tier: SiblingDiscountTier | null;
    /** A percentage applies to this child but hasn't been set yet. */
    percentage_pending: boolean;
    discount_percentage: number | null;
}

export const SIBLING_TIER_LABELS: Record<SiblingDiscountTier, string> = {
    second: "2nd child",
    third: "3rd child",
    fourthPlus: "4th child and later",
};

/** Registration: the family found by a parent's CNIC, before the student exists. */
export async function getSiblingDiscountForFamily(familyId: number): Promise<SiblingDiscount> {
    const { data } = await api.get(`/v1/admissions/sibling-discount/family/${familyId}`);
    return data.data;
}

/** Studentwise Fees: a registered student, counting siblings admitted before them. */
export async function getSiblingDiscountForStudent(cc: number): Promise<SiblingDiscount> {
    const { data } = await api.get(`/v1/discount-presets/sibling-discount/student/${cc}`);
    return data.data;
}

export async function getSiblingDiscountPercentages(): Promise<SiblingDiscountPercentages> {
    const { data } = await api.get("/v1/discount-presets/sibling-discount/settings");
    return data.data;
}

/** Leave a tier out to keep it; null clears it back to "not set yet". */
export async function updateSiblingDiscountPercentages(
    updates: Partial<SiblingDiscountPercentages>,
): Promise<SiblingDiscountPercentages> {
    const { data } = await api.patch("/v1/discount-presets/sibling-discount/settings", updates);
    return data.data;
}

export function ordinal(n: number): string {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    switch (n % 10) {
        case 1: return `${n}st`;
        case 2: return `${n}nd`;
        case 3: return `${n}rd`;
        default: return `${n}th`;
    }
}
