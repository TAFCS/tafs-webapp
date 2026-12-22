"use client";

import { useMemo } from "react";
import { useTileAccess } from "./use-tile-access";

export const EXAM_DOCUMENTS_TILE = "student.exam_documents";

/**
 * TAFSD-510: sub-permissions of Student → Exam Documents (manage_schedules,
 * issue, change_fee_dates, override_dues, release, unissue). Nobody holds the tile by
 * default; it is granted per person in People & Access.
 *
 * TAFSD-691: every control backed by one of these is hidden when it is denied, not
 * just disabled. Changing a schedule itself (edit, publish, delete, its fee date,
 * auto-release) also needs the whole schedule inside your scope: `canChange`.
 *
 * Same contract as the other use-*-access hooks: an affordance, not the
 * boundary. Fails open for a session that predates sub-permissions.
 */
export function useExamDocumentsAccess() {
    const tile = useTileAccess(EXAM_DOCUMENTS_TILE);

    return useMemo(() => {
        const staleSession = tile.hasTile && !tile.can("view");
        const can = (actionId: string) => staleSession || tile.can(actionId);
        /** The grant, and every campus and class of the schedule inside your scope. */
        const canChange = (actionId: string, schedule: { fully_in_your_scope?: boolean } | null | undefined) =>
            can(actionId) && schedule?.fully_in_your_scope !== false;
        return {
            can,
            canChange,
            /** The schedule's own fee date: creating and editing schedules, plus changing fee dates. */
            canChangeScheduleFeeDate: (schedule: { fully_in_your_scope?: boolean } | null | undefined) =>
                canChange("manage_schedules", schedule) && can("change_fee_dates"),
            hasTile: tile.hasTile,
            isSuperAdmin: tile.isSuperAdmin,
            staleSession,
        };
    }, [tile]);
}
