export interface OfferedSectionLike {
    id: number;
    description: string;
    is_active?: boolean;
}

export interface OfferedClassLike {
    id: number;
    is_active?: boolean;
    sections?: OfferedSectionLike[];
}

export interface CampusLike {
    id: number;
    offered_classes?: OfferedClassLike[];
}

export interface ScheduleClassLike {
    id: number;
    description: string;
    doc_type: string;
}

export interface SectionLike {
    id: number;
    description: string;
}

export interface RosterCampusOptionsResult<C extends ScheduleClassLike> {
    classes: C[];
    sections: { id: number; label: string }[];
    hasOfferedMetadata: boolean;
}

/**
 * TAFSD-680: narrow Exam Documents roster Class and Section dropdown options
 * to what the selected campus(es) actively offer. Falls back cleanly when
 * offered_classes metadata is missing for any active campus.
 */
export function computeRosterCampusOptions<C extends ScheduleClassLike>(input: {
    campuses: CampusLike[];
    campusIds: number[];
    classIds: number[];
    yourCampuses: number[];
    yourClasses: number[];
    scheduleClasses: C[];
    allSections: SectionLike[];
}): RosterCampusOptionsResult<C> {
    const {
        campuses,
        campusIds,
        classIds,
        yourCampuses,
        yourClasses,
        scheduleClasses,
        allSections,
    } = input;

    const effectiveCampusIds = [...new Set(campusIds.length > 0 ? campusIds : yourCampuses)];
    const activeCampuses = campuses.filter((c) => effectiveCampusIds.includes(c.id));
    // Require complete offered_classes metadata across every active campus so a
    // single campus missing metadata never silently drops its classes/sections.
    const hasMeta =
        activeCampuses.length > 0 &&
        activeCampuses.length === effectiveCampusIds.length &&
        activeCampuses.every((c) => Array.isArray(c.offered_classes));

    const offeredClassIds = new Set<number>();
    if (hasMeta) {
        for (const campus of activeCampuses) {
            for (const oc of campus.offered_classes ?? []) {
                if (oc.is_active !== false) offeredClassIds.add(oc.id);
            }
        }
    }

    const yourClassSet = new Set(yourClasses);
    const scopedClasses = scheduleClasses.filter((c) => {
        if (!yourClassSet.has(c.id)) return false;
        if (campusIds.length > 0 && hasMeta && !offeredClassIds.has(c.id)) return false;
        return true;
    });

    let scopedSections: { id: number; label: string }[];
    if (hasMeta) {
        const scopedClassIdSet = new Set(scopedClasses.map((c) => c.id));
        // Intersect selected classes with valid scoped classes so switching to a
        // campus that doesn't offer the old class doesn't wipe valid sections.
        const validSelectedClassIds = classIds.filter((id) => scopedClassIdSet.has(id));
        const targetClassIds = new Set<number>(
            validSelectedClassIds.length > 0 ? validSelectedClassIds : scopedClasses.map((c) => c.id),
        );
        const seen = new Map<number, string>();
        for (const campus of activeCampuses) {
            for (const oc of campus.offered_classes ?? []) {
                if (oc.is_active === false || !targetClassIds.has(oc.id)) continue;
                for (const sec of oc.sections ?? []) {
                    if (sec.is_active === false) continue;
                    seen.set(sec.id, sec.description);
                }
            }
        }
        scopedSections = [...seen.entries()]
            .map(([id, label]) => ({ id, label }))
            .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    } else {
        scopedSections = allSections.map((s) => ({ id: s.id, label: s.description }));
    }

    return {
        classes: scopedClasses,
        sections: scopedSections,
        hasOfferedMetadata: hasMeta,
    };
}

export function pruneIds(prev: number[], allowed: Set<number>): number[] {
    const next = prev.filter((id) => allowed.has(id));
    return next.length === prev.length ? prev : next;
}
