"use client";

import { useEffect, useMemo } from "react";
import { useScopedCampusPicker } from "@/hooks/use-scoped-campus-picker";
import { useUserScope } from "@/hooks/use-tile-access";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchCampuses, type CampusItem } from "@/store/slices/campusesSlice";
import { choices } from "./report-toolbar";

export type ScopeIds = { campus: number[]; class: number[]; section: number[] };

export const NO_SCOPE: ScopeIds = { campus: [], class: [], section: [] };

/**
 * Campus, Class and Section for a report's toolbar (TAFSD-848), each taking
 * several values. Classes are those the picked campuses offer and sections
 * those of the picked classes; a pick no longer on offer is dropped. Someone
 * limited to one campus sees its name instead of a Campus filter.
 */
export function useScopeFilters(
    value: ScopeIds,
    onChange: (next: ScopeIds) => void,
    /** What an empty filter says, for a report that needs one picked. */
    empty: { campus?: string; class?: string } = {},
) {
    const dispatch = useAppDispatch();
    const all: CampusItem[] = useAppSelector((s) => s.campuses.items);
    const { options: campuses, lockedCampus } = useScopedCampusPicker(all);
    const { filterOptions } = useUserScope();

    useEffect(() => {
        if (!all.length) dispatch(fetchCampuses());
    }, [all.length, dispatch]);

    const offered = useMemo(
        () => (scope: ScopeIds) => {
            const classes = new Map<number, string>();
            const sections = new Map<number, string>();
            for (const campus of campuses) {
                if (scope.campus.length && !scope.campus.includes(campus.id)) continue;
                for (const cls of filterOptions("classes", campus.offered_classes ?? [], (c) => c.id)) {
                    if (cls.is_active === false) continue;
                    classes.set(cls.id, cls.description);
                    if (scope.class.length && !scope.class.includes(cls.id)) continue;
                    for (const s of filterOptions("sections", cls.sections ?? [], (x) => x.id)) {
                        if (s.is_active !== false) sections.set(s.id, s.description);
                    }
                }
            }
            return {
                classes: [...classes].map(([id, label]) => ({ id, label })),
                sections: [...sections].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label)),
            };
        },
        [campuses, filterOptions],
    );
    const { classes, sections } = offered(value);

    const change = (patch: Partial<ScopeIds>) => {
        const next = { ...value, ...patch };
        next.class = next.class.filter((id) => offered(next).classes.some((c) => c.id === id));
        next.section = next.section.filter((id) => offered(next).sections.some((s) => s.id === id));
        onChange(next);
    };

    return {
        filters: [
            ...(lockedCampus
                ? []
                : [choices("Campus", value.campus, campuses.map((c) => ({ id: c.id, label: c.campus_name })), (campus) => change({ campus }), empty.campus ?? "All campuses")]),
            choices("Class", value.class, classes, (v) => change({ class: v }), empty.class ?? "All classes"),
            choices("Section", value.section, sections, (section) => change({ section }), "All sections"),
        ],
        locked: lockedCampus && <span className="text-[13px] font-semibold text-ink-2">{lockedCampus.campus_name}</span>,
        lockedCampus,
    };
}
