"use client";

// People & Access filters (CLAUDE.md Rule 1): every one multi-select, empty
// means all, and the whole set round-trips through the URL as comma-joined
// params (?role=TEACHER,PRINCIPAL&status=active&campus=1,2) so a filtered view
// can be shared and reloaded.
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { serializeIds, toggleId } from "@/components/filters/filter-params";

export type StaffRole =
    | "SUPER_ADMIN" | "CAMPUS_ADMIN" | "PRINCIPAL" | "FINANCE_CLERK"
    | "RECEPTIONIST" | "TEACHER" | "STAFF_EDITOR" | "GENERAL_RESPONDENT" | "EMPLOYEE";

export const STAFF_ROLES: StaffRole[] = [
    "EMPLOYEE", "TEACHER", "RECEPTIONIST", "FINANCE_CLERK", "PRINCIPAL",
    "STAFF_EDITOR", "GENERAL_RESPONDENT", "CAMPUS_ADMIN", "SUPER_ADMIN",
];

/** "FINANCE_CLERK" -> "Finance clerk". */
export const roleLabel = (role: string) =>
    role.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

export const PERSON_STATUSES = ["active", "inactive"] as const;
export type PersonStatus = (typeof PERSON_STATUSES)[number];

export const PAYROLL_STATES = ["on", "off"] as const;
export type PayrollState = (typeof PAYROLL_STATES)[number];

export interface PeopleFilters {
    roles: StaffRole[];
    statuses: PersonStatus[];
    campusIds: number[];
    departmentIds: number[];
    payroll: PayrollState[];
}

export const EMPTY_FILTERS: PeopleFilters = { roles: [], statuses: [], campusIds: [], departmentIds: [], payroll: [] };

const PARAM: Record<keyof PeopleFilters, string> = {
    roles: "role",
    statuses: "status",
    campusIds: "campus",
    departmentIds: "department",
    payroll: "payroll",
};

const listOf = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
/** Positive ids within Postgres int4; anything else in a shared URL is dropped, not sent. */
const idsOf = (v: string | null) => listOf(v).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n <= 2_147_483_647);
const oneOf = <T extends string>(allowed: readonly T[], v: string | null) =>
    listOf(v).filter((s): s is T => (allowed as readonly string[]).includes(s));

function readFilters(sp: { get: (k: string) => string | null }): PeopleFilters {
    return {
        roles: oneOf(STAFF_ROLES, sp.get(PARAM.roles)),
        statuses: oneOf(PERSON_STATUSES, sp.get(PARAM.statuses)),
        campusIds: idsOf(sp.get(PARAM.campusIds)),
        departmentIds: idsOf(sp.get(PARAM.departmentIds)),
        payroll: oneOf(PAYROLL_STATES, sp.get(PARAM.payroll)),
    };
}

/** The page's filters, read from the URL once and written back on every change. */
export function usePeopleFilters() {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();
    const [filters, setFilters] = useState<PeopleFilters>(() => readFilters(searchParams));

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        (Object.keys(PARAM) as Array<keyof PeopleFilters>).forEach((k) => {
            const v = serializeIds(filters[k]);
            if (v) params.set(PARAM[k], v);
            else params.delete(PARAM[k]);
        });
        const next = params.toString();
        if (next !== window.location.search.replace(/^\?/, "")) {
            router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
        }
    }, [filters, pathname, router]);

    const set = useCallback(<K extends keyof PeopleFilters>(key: K, value: PeopleFilters[K]) => {
        setFilters((f) => ({ ...f, [key]: value }));
    }, []);
    const toggle = useCallback(<K extends keyof PeopleFilters>(key: K, id: PeopleFilters[K][number]) => {
        setFilters((f) => ({ ...f, [key]: toggleId(f[key] as Array<string | number>, id) }));
    }, []);
    const clear = useCallback(() => setFilters(EMPTY_FILTERS), []);

    return { filters, set, toggle, clear };
}
